import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import type { VisionCamera } from '../configuracoes/models/vision.models';
import { VisionService } from '../configuracoes/services/vision.service';
import { abrirCamera, camerasDoAparelho, mensagemErroCamera, pararCamera } from './aparelho';
import { FilaLeituras, type AndamentoLeitura } from './fila-leituras';
import type { PedidoLeitor, RespostaLeitor } from './leitor.models';

const INTERVALO_QUADRO_MS = 250;
const INTERVALO_STATUS_MS = 30_000;
const NOVA_TENTATIVA_MS = 10_000;

/** Mostra a câmera deste aparelho e lê as placas aqui mesmo. Só lê com a página aberta e visível. */
@Component({
  selector: 'app-leitor-aparelho',
  standalone: true,
  template: `
    <video
      #video
      autoplay
      muted
      playsinline
      [attr.aria-label]="'Câmera deste aparelho: ' + camera().descricao"
    ></video>
    @if (mensagem(); as m) {
      <div class="leitor__aviso" role="status">
        <p>{{ m }}</p>
        @if (falhou()) {
          <button type="button" class="btn btn--secondary btn--sm" (click)="iniciar()">
            Tentar de novo
          </button>
        }
      </div>
    }
    @if (fila.pendentes() > 1) {
      <span class="leitor__fila">{{ fila.pendentes() }} leituras aguardando envio</span>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      width: 100%;
      height: 100%;
    }
    video {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
    .leitor__aviso {
      position: absolute;
      z-index: 2;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 12px;
      text-align: center;
      background: rgb(0 0 0 / 65%);
      color: #fff;
    }
    .leitor__aviso p {
      margin: 0;
    }
    .leitor__fila {
      position: absolute;
      left: 8px;
      bottom: 8px;
      padding: 2px 8px;
      border-radius: 6px;
      font-size: 0.75rem;
      background: rgb(0 0 0 / 65%);
      color: #fff;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeitorAparelhoComponent implements OnInit, OnDestroy {
  private readonly api = inject(VisionService);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');

  readonly camera = input.required<VisionCamera>();
  readonly mensagem = signal('Abrindo a câmera...');
  readonly falhou = signal(false);
  /** Cada passo da placa lida aqui, do quadro da câmera até o registro. */
  readonly andamento = output<AndamentoLeitura>();
  readonly fila = new FilaLeituras(this.api, (a) => this.andamento.emit(a));

  private worker: Worker | null = null;
  private stream: MediaStream | null = null;
  /** A mesma imagem, para mostrar em tamanho grande sem abrir a câmera de novo nem parar a leitura. */
  readonly imagem = signal<MediaStream | null>(null);
  private telaLigada: WakeLockSentinel | null = null;
  private soltarTrava: (() => void) | null = null;
  private abrindo = false;
  private jaMostrada = false;
  private encerrado = false;
  private timerTentativa: ReturnType<typeof setTimeout> | undefined;
  private timerStatus: ReturnType<typeof setInterval> | undefined;
  private timerQuadro: ReturnType<typeof setTimeout> | undefined;

  private readonly aoMudarVisibilidade = () => {
    if (document.hidden || this.falhou()) return;
    void this.manterTelaLigada();
    // O celular encerra a câmera quando a página fica em segundo plano.
    if (this.stream?.getVideoTracks()[0]?.readyState === 'ended') void this.iniciar();
  };

  ngOnInit(): void {
    document.addEventListener('visibilitychange', this.aoMudarVisibilidade);
    this.timerStatus = setInterval(() => {
      if (!document.hidden) this.avisarServidor();
    }, INTERVALO_STATUS_MS);
    void this.iniciar();
  }

  ngOnDestroy(): void {
    this.encerrado = true;
    document.removeEventListener('visibilitychange', this.aoMudarVisibilidade);
    clearInterval(this.timerStatus);
    clearTimeout(this.timerTentativa);
    clearTimeout(this.timerQuadro);
    if (this.soltarTrava) this.avisarServidor(false);
    this.worker?.terminate();
    pararCamera(this.stream);
    this.fila.encerrar();
    this.soltarTrava?.();
    void this.telaLigada?.release();
  }

  async iniciar(): Promise<void> {
    if (this.abrindo || this.encerrado) return;
    this.abrindo = true;
    clearTimeout(this.timerTentativa);
    this.falhou.set(false);
    try {
      if (!(await this.travar()))
        throw new Error('Esta câmera já está aberta em outra aba deste navegador.');

      this.mensagem.set('Abrindo a câmera...');
      pararCamera(this.stream);
      const stream = await abrirCamera(camerasDoAparelho()[this.camera().enderecoExibicao] ?? null);
      if (this.encerrado) return pararCamera(stream);
      this.stream = stream;
      this.imagem.set(stream);
      stream.getVideoTracks()[0].onended = () => {
        if (!document.hidden) this.falha(new Error('A câmera foi desconectada.'));
      };
      this.video().nativeElement.srcObject = stream;

      if (!this.worker) {
        this.mensagem.set('Preparando a leitura. Na primeira vez pode levar alguns segundos...');
        await this.prepararLeitor();
        if (this.encerrado) return;
      }
      this.mensagem.set('');
      this.mostrarNoCelular();
      void this.manterTelaLigada();
      this.avisarServidor();
      this.agendarQuadro(0);
    } catch (e) {
      this.falha(e);
    } finally {
      this.abrindo = false;
    }
  }

  private falha(erro: unknown): void {
    if (this.encerrado) return;
    clearTimeout(this.timerQuadro);
    this.falhou.set(true);
    this.imagem.set(null);
    this.mensagem.set(mensagemErroCamera(erro));
    if (this.soltarTrava) this.avisarServidor(false);
    // Bloqueio pelo usuário só se resolve com ele; o resto (cabo solto, câmera ocupada) pode voltar sozinho.
    if ((erro as Error)?.name !== 'NotAllowedError') {
      clearTimeout(this.timerTentativa);
      this.timerTentativa = setTimeout(() => void this.iniciar(), NOVA_TENTATIVA_MS);
    }
  }

  private async prepararLeitor(): Promise<void> {
    if (typeof OffscreenCanvas === 'undefined') {
      throw new Error('Atualize o navegador para ler placas neste aparelho.');
    }
    const worker = new Worker(new URL('./leitor.worker', import.meta.url), { type: 'module' });
    this.worker = worker;
    const r = await this.pedir({
      tipo: 'iniciar',
      base: new URL('assets/vision/', document.baseURI).href,
    });
    if (r.tipo === 'erro') {
      worker.terminate();
      this.worker = null;
      throw new Error(`Não foi possível preparar a leitura. Confira a internet. (${r.mensagem})`);
    }
  }

  private pedir(pedido: PedidoLeitor, transferir: Transferable[] = []): Promise<RespostaLeitor> {
    return new Promise((resolve) => {
      const w = this.worker!;
      w.onmessage = (e: MessageEvent<RespostaLeitor>) => resolve(e.data);
      w.onerror = (e) => resolve({ tipo: 'erro', mensagem: e.message });
      w.postMessage(pedido, transferir);
    });
  }

  private agendarQuadro(espera: number): void {
    clearTimeout(this.timerQuadro);
    this.timerQuadro = setTimeout(async () => {
      const inicio = performance.now();
      try {
        await this.lerQuadro();
      } catch (e) {
        return this.falha(e);
      }
      if (!this.encerrado && !this.falhou()) {
        this.agendarQuadro(Math.max(20, INTERVALO_QUADRO_MS - (performance.now() - inicio)));
      }
    }, espera);
  }

  private async lerQuadro(): Promise<void> {
    const video = this.video().nativeElement;
    const c = this.camera();
    if (document.hidden || !c.ocrAtivo || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA)
      return;

    const [l, a] = [video.videoWidth, video.videoHeight];
    const imagem =
      c.areaX === null
        ? await createImageBitmap(video)
        : await createImageBitmap(
            video,
            Math.floor(c.areaX * l),
            Math.floor(c.areaY! * a),
            Math.max(1, Math.floor(c.areaLargura! * l)),
            Math.max(1, Math.floor(c.areaAltura! * a)),
          );
    const r = await this.pedir({ tipo: 'quadro', imagem, confiancaMinima: c.confiancaMinima }, [
      imagem,
    ]);
    if (this.encerrado) return;
    if (r.tipo === 'erro') throw new Error(`A leitura parou. (${r.mensagem})`);
    if (r.tipo === 'quadro') r.passagens.forEach((p) => this.fila.adicionar(c.id, p));
  }

  /** No celular a câmera fica no fim da página; sem vê-la não dá para enquadrar a placa. */
  private mostrarNoCelular(): void {
    if (this.jaMostrada || !matchMedia('(pointer: coarse)').matches) return;
    this.jaMostrada = true;
    this.video().nativeElement.scrollIntoView({ block: 'center' });
  }

  private avisarServidor(conectada = !this.falhou() && !this.mensagem()): void {
    this.api
      .registrarStatus(this.camera().id, conectada, conectada ? null : this.mensagem() || null)
      .subscribe({ error: () => undefined });
  }

  /** Uma aba por vez: duas lendo a mesma câmera gravariam a placa em dobro. */
  private async travar(): Promise<boolean> {
    if (this.soltarTrava || !navigator.locks) return true;
    return new Promise((resolve) => {
      void navigator.locks.request(
        `gtv-${this.camera().enderecoExibicao}`,
        { ifAvailable: true },
        (trava) => {
          if (!trava || this.encerrado) return resolve(false);
          return new Promise<void>((soltar) => {
            this.soltarTrava = soltar;
            resolve(true);
          });
        },
      );
    });
  }

  private async manterTelaLigada(): Promise<void> {
    try {
      if (!this.telaLigada || this.telaLigada.released) {
        const trava = await navigator.wakeLock?.request('screen');
        if (this.encerrado) void trava?.release();
        else this.telaLigada = trava ?? null;
      }
    } catch {
      // Bateria fraca ou navegador sem suporte: a leitura segue, mas a tela pode apagar.
    }
  }
}
