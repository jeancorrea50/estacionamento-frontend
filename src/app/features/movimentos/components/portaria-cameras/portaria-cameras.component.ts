import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChildren,
} from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatDialog, type MatDialogRef } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import {
  Observable,
  catchError,
  defer,
  filter,
  finalize,
  fromEvent,
  last,
  map,
  of,
  repeat,
  switchMap,
  take,
  takeUntil,
  takeWhile,
  timer,
} from 'rxjs';

import { ToastService } from '../../../../core/api/services/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import { PlacaComponent } from '../../../../shared/ui/placa/placa.component';
import { mensagemErroApi } from '../../../../shared/utils/mensagem-erro-api';
import {
  DecisaoLeitura,
  ResultadoLeitura,
  SituacaoLeitura,
  TipoFonteCamera,
  type VisionCamera,
} from '../../../configuracoes/models/vision.models';
import { estadoCamera } from '../../../configuracoes/models/estado-camera.util';
import { VisionService } from '../../../configuracoes/services/vision.service';
import { camerasDoAparelho } from '../../../leitura-placas/aparelho';
import { ConexaoService } from '../../../leitura-placas/conexao.service';
import { FilaLeituras, type AndamentoLeitura } from '../../../leitura-placas/fila-leituras';
import { LeitorAparelhoComponent } from '../../../leitura-placas/leitor-aparelho.component';
import { JANELAS_ROUTE } from '../../../agendamento/agendamento-rotas';
import {
  CameraAmpliadaDialogComponent,
  cameraAmpliadaConfig,
  type CameraAmpliadaData,
  type FonteCamera,
} from '../camera-ampliada-dialog/camera-ampliada-dialog.component';
import { AvisoPassagemService } from '../aviso-passagem/aviso-passagem.service';
import { LeiturasDialogComponent, leiturasDialogConfig } from '../leituras-dialog/leituras-dialog.component';
import { sentidoLeitura } from '../leituras-dialog/leitura-texto.util';
import { PlacaLidaDialogComponent, placaLidaDialogConfig } from '../placa-lida-dialog/placa-lida-dialog.component';
import type { DecisaoPlaca, PendenteCamera, PlacaLidaDialogData } from '../placa-lida-dialog/placa-lida.util';

/** Enquanto alguém está lendo placas ou há veículo esperando a decisão do operador. */
const INTERVALO_LENDO_MS = 5_000;
/** Câmera parada: basta perceber quando voltar. */
const INTERVALO_PARADA_MS = 15_000;
const INTERVALO_SEM_CAMERA_MS = 60_000;
/** Acima disso, uma leitura nova não abre a janela sozinha; fica o botão. */
const CONSULTA_RECENTE_MS = 60_000;
/** O veículo parado é lido várias vezes: a mesma placa não abre a janela nem avisa de novo antes disso. */
const REPETIR_MS = 5 * 60_000;
/** Tempo para a câmera terminar a entrada automática antes de perguntar ao operador. */
const ESPERA_AUTOMATICA_MS = 4_000;
/** O computador da leitura avisa a cada 15 s e o navegador a cada 30 s; o limite dá folga para isso. */
const VERIFICAR_LIMITE_MS = 45_000;
const VERIFICAR_INTERVALO_MS = 2_500;
const ROTA_CONFIGURACAO = '/app/configuracoes/cameras';

/** O que mostrar enquanto a leitura deste aparelho não chega ao servidor. */
const ANDAMENTO: Record<Exclude<AndamentoLeitura['etapa'], 'registrada'>, string> = {
  lida: 'Consultando...',
  semInternet: 'Guardada neste aparelho. Será enviada quando a internet voltar.',
  recusada: 'Leitura não aceita. Use Registrar entrada.',
};

/** Câmeras na grade do PC. */
const MAX_NA_TELA = 6;
/** Limite do navegador por endereço (HTTP/1.1). */
const MAX_CONEXOES = 6;
/** Imagem vazia: trocar o endereço do vídeo por ela fecha a conexão sem contar como falha. */
const SEM_IMAGEM = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/**
 * Câmeras de Entrada e saída: consulta o servidor, avisa o que aconteceu e abre a decisão do operador.
 * A fila é desenhada pela tela. O cadastro fica em Configurações → Câmeras.
 */
@Component({
  selector: 'app-portaria-cameras',
  standalone: true,
  imports: [LeitorAparelhoComponent, PlacaComponent, RouterLink],
  templateUrl: './portaria-cameras.component.html',
  styleUrls: ['./portaria-cameras.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortariaCamerasComponent implements OnInit {
  private readonly api = inject(VisionService);
  private readonly conexao = inject(ConexaoService);
  private readonly fila = inject(FilaLeituras);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toast = inject(ToastService);
  private readonly aviso = inject(AvisoPassagemService);
  private readonly dialog = inject(MatDialog);
  private readonly acesso = inject(SessionAccessService);
  private readonly destroyRef = inject(DestroyRef);

  /** Fuso do pátio; sem ele, usa o do navegador. */
  readonly timeZoneId = input<string | null>(null);
  /** Uma entrada ou saída foi registrada, pela câmera ou por um operador. */
  readonly entrou = output<void>();
  /** Perfil só de consulta acompanha as leituras, sem decidir. */
  readonly podeDecidir = input(true);
  /** A tela tem outra janela aberta: a decisão não abre por cima dela. */
  readonly ocupado = input(false);
  /** O operador escolheu algo que a tela executa (formulário de entrada, saída, suspensão). */
  readonly decidiu = output<DecisaoPlaca>();

  readonly rotaConfiguracao = ROTA_CONFIGURACAO;
  readonly podeConfigurar = inject(AuthService).isAdmin() || this.acesso.canAccessRoute(ROTA_CONFIGURACAO);

  private readonly podeMudarJanela = this.acesso.canAccessRoute(JANELAS_ROUTE);

  readonly cameras = signal<VisionCamera[]>([]);
  /**
   * No PC, até 6, na ordem do cadastro; as demais ficam em "Ver todas". No tablet e no celular o carrossel tem todas.
   * A câmera lida por este aparelho nunca sai: sem o vídeo aberto, a leitura para.
   */
  readonly naTela = computed(() => {
    const cameras = this.cameras();
    if (!this.telaGrande()) return cameras;
    let vagas = MAX_NA_TELA - cameras.filter((c) => this.nesteAparelho(c)).length;
    return cameras.filter((c) => this.nesteAparelho(c) || vagas-- > 0);
  });
  readonly ligadas = computed(() => this.cameras().filter((c) => c.agenteOnline && c.conectada).length);
  /** Câmera em primeiro no carrossel (tablet e celular). */
  readonly visivel = signal(0);
  /** `videoUrl` que não abriu: o token muda quando o agente reinicia, e aí a tela tenta de novo sozinha. */
  readonly videosComFalha = signal<ReadonlySet<string>>(new Set());
  /** Acima de 1200px as câmeras ficam em grade ao lado; abaixo, em carrossel (mesmo limite do CSS). */
  private readonly telaGrande = toSignal(
    inject(BreakpointObserver).observe('(min-width: 1201px)').pipe(map((r) => r.matches)),
    { requireSync: true }
  );
  private readonly janelaAberta = signal(false);
  /**
   * O navegador abre até 6 conexões por endereço, e cada vídeo ocupa uma. Com a janela das câmeras aberta,
   * o último vídeo da tela cede a dele para ela mostrar as que ficaram de fora.
   */
  readonly pausada = computed<number | null>(() => {
    if (!this.janelaAberta()) return null;
    const comVideo = (c: VisionCamera) => !this.noNavegador(c) && this.temVideo(c);
    const naTela = this.naTela();
    const abertos = naTela.filter(comVideo);
    const falta = this.cameras().some((c) => comVideo(c) && !naTela.includes(c));
    return falta && abertos.length >= MAX_CONEXOES ? abertos[abertos.length - 1].id : null;
  });
  readonly semImagem = SEM_IMAGEM;
  /** Fila do operador, do que espera há mais tempo ao mais recente. */
  readonly pendentes = computed<PendenteCamera[]>(() =>
    this.cameras()
      .flatMap((c) => (c.pendentes ?? []).map((p) => ({ ...p, cameraId: c.id, camera: c.descricao })))
      .sort((a, b) => a.dataHoraUtc.localeCompare(b.dataHoraUtc) || a.leituraId - b.leituraId)
  );
  /** Câmera cuja conexão está sendo verificada. */
  readonly verificandoId = signal<number | null>(null);

  /** Câmeras lidas por este navegador. */
  private readonly doAparelho = camerasDoAparelho();

  private readonly videos = viewChildren<ElementRef<HTMLImageElement>>('video');
  private readonly leitores = viewChildren(LeitorAparelhoComponent);
  private falhou = false;

  /** Placa lida neste aparelho que o servidor ainda não respondeu. */
  readonly andamento = signal<Record<number, { placa: string; texto: string } | undefined>>({});
  /** Câmeras que já estavam na lista, com o último estado da conexão. */
  private readonly conexoes = new Map<number, boolean>();
  /** Leitura + situação já tratadas: a situação pode mudar depois da leitura. */
  private readonly avisadas = new Set<string>();
  /** Leituras vistas antes de alguém registrar a entrada ou a saída. */
  private readonly semResultado = new Set<number>();
  private readonly avisosPorPlaca = new Map<string, number>();
  /** Decisões que já abriram ou que já estavam na fila ao abrir a tela. */
  private readonly oferecidas = new Set<number>();
  private readonly abertas = new Map<string, number>();
  private readonly vistaDesde = new Map<number, number>();
  private ultimaConsulta: number | null = null;
  private decisaoAberta = false;
  private ampliada: MatDialogRef<CameraAmpliadaDialogComponent> | null = null;

  constructor() {
    // Sem isto o navegador mantém aberta a conexão do vídeo depois de sair da tela.
    this.destroyRef.onDestroy(() => this.videos().forEach((v) => (v.nativeElement.src = '')));
  }

  ngOnInit(): void {
    this.fila.iniciar();
    this.fila.andamento.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((a) => this.acompanhar(a));
    defer(() => this.conexao.medir(this.api.listarCameras()).pipe(catchError(() => of(null))))
      .pipe(
        repeat({ delay: () => timer(this.intervalo()).pipe(switchMap(() => this.abaVisivel())) }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((cameras) => {
        this.falhou = cameras === null;
        if (cameras) this.aplicar(cameras);
      });
  }

  verRegistros(): void {
    const cameras = this.cameras().map(({ id, descricao }) => ({ id, descricao }));
    this.dialog.open(
      LeiturasDialogComponent,
      leiturasDialogConfig({ cameras, cameraId: null, timeZoneId: this.timeZoneId() })
    );
  }

  aoRolar(lista: HTMLElement): void {
    const fim = lista.scrollLeft + lista.clientWidth >= lista.scrollWidth - 4;
    const indice = Math.round(lista.scrollLeft / passoDoCarrossel(lista));
    this.visivel.set(fim && lista.scrollLeft > 0 ? this.naTela().length - 1 : indice);
  }

  mover(lista: HTMLElement, passo: 1 | -1): void {
    lista.scrollBy({ left: passo * passoDoCarrossel(lista), behavior: 'smooth' });
  }

  /** Abre em tamanho grande a mesma imagem que a tela já mostra. */
  ampliar(c: VisionCamera): void {
    this.abrirCameras(c.id);
  }

  /** Quadro com todas as câmeras ao mesmo tempo. */
  verTodas(): void {
    this.abrirCameras(null);
  }

  private abrirCameras(cameraId: number | null): void {
    const data: CameraAmpliadaData = {
      cameraId,
      cameras: this.cameras,
      fonte: (x) => this.fonte(x),
      quadro: (id) => this.quadro(id),
      falhou: (url) => this.videoFalhou(url),
      timeZoneId: this.timeZoneId(),
    };
    const ref = this.dialog.open<CameraAmpliadaDialogComponent, CameraAmpliadaData>(
      CameraAmpliadaDialogComponent,
      cameraAmpliadaConfig(data)
    );
    this.ampliada = ref;
    this.janelaAberta.set(true);
    ref.afterClosed().subscribe(() => {
      this.ampliada = null;
      this.janelaAberta.set(false);
    });
  }

  private fonte(c: VisionCamera): FonteCamera {
    if (this.nesteAparelho(c)) {
      const stream = this.leitores().find((l) => l.camera().id === c.id)?.imagem();
      return stream ? { stream } : null;
    }
    return this.temVideo(c) ? { url: c.videoUrl! } : null;
  }

  private quadro(cameraId: number): HTMLVideoElement | HTMLImageElement | null {
    if (cameraId === this.pausada()) return null;
    return this.host.nativeElement.querySelector(`[data-camera="${cameraId}"] :is(video, img)`);
  }

  temVideo(c: VisionCamera): boolean {
    return c.agenteOnline && c.conectada && !!c.videoUrl && !this.videosComFalha().has(c.videoUrl);
  }

  noNavegador(c: VisionCamera): boolean {
    return c.tipoFonte === TipoFonteCamera.Navegador;
  }

  nesteAparelho(c: VisionCamera): boolean {
    return this.noNavegador(c) && c.enderecoExibicao in this.doAparelho;
  }

  videoFalhou(url: string): void {
    this.videosComFalha.update((s) => new Set(s).add(url));
  }

  tentarVideo(url: string): void {
    this.videosComFalha.update((s) => {
      const novo = new Set(s);
      novo.delete(url);
      return novo;
    });
  }

  readonly estado = estadoCamera;

  /**
   * Espera o próximo aviso de quem lê a câmera, em vez de repetir o último estado gravado: ele diz
   * se a imagem está chegando agora. Quem está fora do ar não vai avisar, e a resposta sai na hora.
   */
  verificarConexao(c: VisionCamera): void {
    if (this.verificandoId() !== null) return;
    this.verificandoId.set(c.id);
    let contatoInicial: string | null | undefined;
    let consultas = 0;
    defer(() => this.api.listarCameras())
      .pipe(
        map((cameras) => {
          this.aplicar(cameras);
          const atual = cameras.find((x) => x.id === c.id);
          if (consultas++ === 0) contatoInicial = atual?.ultimoContatoUtc;
          const respondeu = !atual?.agenteOnline || !contatoInicial || atual.ultimoContatoUtc !== contatoInicial;
          return { atual, respondeu };
        }),
        repeat({ delay: VERIFICAR_INTERVALO_MS }),
        takeWhile((r) => !r.respondeu, true),
        takeUntil(timer(VERIFICAR_LIMITE_MS)),
        last(),
        finalize(() => this.verificandoId.set(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ atual, respondeu }) => {
          if (!atual) return;
          if (!respondeu) {
            this.toast.error(`${c.descricao}: quem lê a câmera não respondeu. Confira o computador e a internet dele.`);
            return;
          }
          const { tom, detalhe } = estadoCamera(atual);
          this.toast[tom === 'erro' ? 'error' : 'success'](`${c.descricao}: ${detalhe}`);
        },
        error: (err: unknown) => this.toast.error(mensagemErroApi(err, 'Não foi possível verificar a câmera.')),
      });
  }

  readonly sentido = sentidoLeitura;

  private intervalo(): number {
    const cameras = this.cameras();
    if (!cameras.length) return this.falhou ? INTERVALO_PARADA_MS : INTERVALO_SEM_CAMERA_MS;
    const lendo = cameras.some((c) => c.ocrAtivo && (c.agenteOnline || this.nesteAparelho(c)));
    return lendo || this.pendentes().length ? INTERVALO_LENDO_MS : INTERVALO_PARADA_MS;
  }

  /** Aba escondida não consulta o servidor; ao voltar, consulta na hora. */
  private abaVisivel(): Observable<void> {
    if (!document.hidden) return of(undefined);
    return fromEvent(document, 'visibilitychange').pipe(
      filter(() => !document.hidden),
      take(1),
      map(() => undefined)
    );
  }

  /** Placa lida neste aparelho: mostra que está em andamento e, ao registrar, busca o resultado na hora. */
  acompanhar({ cameraId, placa, etapa }: AndamentoLeitura): void {
    const andamento = etapa === 'registrada' ? undefined : { placa, texto: ANDAMENTO[etapa] };
    this.andamento.update((a) => ({ ...a, [cameraId]: andamento }));
    if (etapa === 'registrada') this.atualizar();
    if (etapa === 'semInternet')
      void this.aviso.mostrar({ tipo: 'guardado', placa, detalhe: 'Será enviado quando a internet voltar.' });
  }

  /** Consulta agora, sem esperar o próximo intervalo. */
  atualizar(): void {
    this.api
      .listarCameras()
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((cameras) => {
        if (cameras) this.aplicar(cameras);
      });
  }

  private aplicar(cameras: VisionCamera[]): void {
    this.cameras.set(cameras);
    const agora = performance.now();
    // Tela recém-aberta ou muito tempo sem consultar (aba escondida, sem internet): o que já estava lá não avisa.
    const recente = this.ultimaConsulta !== null && agora - this.ultimaConsulta < CONSULTA_RECENTE_MS;
    this.ultimaConsulta = agora;

    this.avisarConexoes(cameras, recente);
    this.avisarLeituras(cameras, recente);
    this.atualizarFila(recente);
  }

  /** Avisa só na queda. */
  private avisarConexoes(cameras: VisionCamera[], recente: boolean): void {
    for (const c of cameras) {
      const conectada = c.agenteOnline && c.conectada;
      if (recente && !conectada && this.conexoes.get(c.id))
        this.toast.show(`Câmera ${c.descricao} desconectada. ${estadoCamera(c).detalhe}`, 'warning');
      this.conexoes.set(c.id, conectada);
    }
  }

  private avisarLeituras(cameras: VisionCamera[], recente: boolean): void {
    let entrou = false;
    for (const { ultimaLeitura: l, descricao } of cameras) {
      const chave = l && `${l.id}:${l.situacao}:${l.resultado ?? ''}`;
      if (!chave || this.avisadas.has(chave)) continue;
      this.avisadas.add(chave);
      const registradaAgora = !!l.resultado && this.semResultado.delete(l.id);
      if (!l.resultado) this.semResultado.add(l.id);
      if (!recente) continue;
      if (l.situacao === SituacaoLeitura.EntradaAutomatica) {
        void this.aviso.mostrar({ tipo: 'entrada', placa: l.placa, detalhe: `${descricao} · automática` });
        entrou = true;
      } else if (registradaAgora) {
        // Registrada por outro operador; a deste aparelho já foi avisada e não repete.
        const tipo = l.resultado === ResultadoLeitura.Saida ? 'saida' : 'entrada';
        void this.aviso.mostrar({ tipo, placa: l.placa, detalhe: descricao });
        entrou = true;
      } else if (l.situacao === SituacaoLeitura.Bloqueada && this.passouTempo(this.avisosPorPlaca, l.placa)) {
        this.avisosPorPlaca.set(l.placa, performance.now());
        this.toast.error('Entrada bloqueada: este pátio só recebe veículos agendados.', l.placa);
      }
    }
    if (entrou) this.entrou.emit();
  }

  /** Só busca a lista quando algo mudou nas câmeras ou na fila. */
  private atualizarFila(recente: boolean): void {
    const fila = this.pendentes();
    const agora = performance.now();
    for (const p of fila) {
      if (!this.vistaDesde.has(p.leituraId)) this.vistaDesde.set(p.leituraId, agora);
      if (!recente) this.oferecidas.add(p.leituraId);
    }
    this.oferecerProxima();
  }

  /** Abre sozinha a próxima decisão, uma por vez, sem interromper outra janela: a fila continua na tela. */
  private oferecerProxima(): void {
    if (!this.podeDecidir() || this.ocupado() || this.decisaoAberta || this.aviso.atual()) return;
    // A câmera ampliada é só para olhar: dá lugar à decisão.
    if (this.dialog.openDialogs.some((d) => d !== this.ampliada)) return;
    const p = this.pendentes().find(
      (x) =>
        !this.oferecidas.has(x.leituraId) && this.passouTempo(this.abertas, x.placa) && !this.cameraRegistrando(x)
    );
    if (p) this.decidirPendente(p);
  }

  private cameraRegistrando(p: PendenteCamera): boolean {
    if (p.motivo || p.decisao === DecisaoLeitura.Saida || p.decisao === DecisaoLeitura.Retorno) return false;
    const automatica = this.cameras().some((c) => c.id === p.cameraId && c.entradaAutomatica);
    return automatica && performance.now() - (this.vistaDesde.get(p.leituraId) ?? 0) < ESPERA_AUTOMATICA_MS;
  }

  private passouTempo(quando: Map<string, number>, placa: string): boolean {
    const antes = quando.get(placa);
    return antes === undefined || performance.now() - antes > REPETIR_MS;
  }

  decidirPendente(p: PendenteCamera): void {
    if (this.decisaoAberta) return;
    this.ampliada?.close();
    this.decisaoAberta = true;
    this.oferecidas.add(p.leituraId);
    this.abertas.set(p.placa, performance.now());
    const fila = this.pendentes();
    const data: PlacaLidaDialogData = {
      pendente: p,
      posicao: Math.max(1, fila.findIndex((x) => x.leituraId === p.leituraId) + 1),
      total: Math.max(1, fila.length),
      timeZoneId: this.timeZoneId(),
      podeMudarJanela: this.podeMudarJanela,
    };
    this.dialog
      .open<PlacaLidaDialogComponent, PlacaLidaDialogData, DecisaoPlaca>(
        PlacaLidaDialogComponent,
        placaLidaDialogConfig(data)
      )
      .afterClosed()
      .subscribe((decisao) => {
        this.decisaoAberta = false;
        if (decisao?.acao === 'darEntrada') this.entradaRegistrada(p);
        else if (decisao?.acao === 'recusar') this.entradaRecusada(p);
        else if (decisao) this.decidiu.emit(decisao);
        // A próxima da fila espera a tela terminar o que esta decisão abriu.
        if (!decisao || decisao.acao === 'recusar') this.oferecerProxima();
      });
  }

  private entradaRegistrada(p: PendenteCamera): void {
    this.tirarDaFila(p);
    void this.aviso.mostrar({ tipo: 'entrada', placa: p.placa, detalhe: p.camera }).then(() => this.oferecerProxima());
    this.entrou.emit();
    this.atualizar();
  }

  private entradaRecusada(p: PendenteCamera): void {
    this.tirarDaFila(p);
    this.toast.success('Entrada recusada.', p.placa);
    this.atualizar();
  }

  private tirarDaFila(p: PendenteCamera): void {
    this.cameras.update((lista) =>
      lista.map((c) => ({ ...c, pendentes: c.pendentes?.filter((x) => x.leituraId !== p.leituraId) }))
    );
  }
}

function passoDoCarrossel(lista: HTMLElement): number {
  const [primeira, segunda] = Array.from(lista.children) as HTMLElement[];
  return segunda ? segunda.offsetLeft - primeira.offsetLeft || 1 : 1;
}
