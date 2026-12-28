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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, catchError, exhaustMap, filter, finalize, of, switchMap, timer } from 'rxjs';

import { ToastService } from '../../../../core/api/services/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import { mensagemErroApi } from '../../../../shared/utils/mensagem-erro-api';
import {
  HorarioAgendamento,
  SentidoCamera,
  SituacaoLeitura,
  TipoFonteCamera,
  type LeituraAgendada,
  type LeituraPlaca,
  type VisionCamera,
} from '../../../configuracoes/models/vision.models';
import { VisionService } from '../../../configuracoes/services/vision.service';
import { camerasDoAparelho } from '../../../leitura-placas/aparelho';
import { LeitorAparelhoComponent } from '../../../leitura-placas/leitor-aparelho.component';
import { NovaCameraAparelhoComponent } from '../../../leitura-placas/nova-camera-aparelho.component';
import { EntradaSaidaService } from '../../entrada-saida/entrada-saida.service';
import { EntradaAgendadaAvisosService } from '../../services/entrada-agendada-avisos.service';
import { CameraPreviewComponent } from '../camera-preview/camera-preview.component';

const INTERVALO_MS = 5000;
const POR_PAGINA = 10;
const ROTA_CONFIGURACAO = '/app/configuracoes/cameras';

/** Câmeras da Portaria: leitura de placas quando configurada; senão, a webcam do navegador. */
@Component({
  selector: 'app-portaria-cameras',
  standalone: true,
  imports: [CameraPreviewComponent, FormsModule, LeitorAparelhoComponent, NovaCameraAparelhoComponent, RouterLink],
  templateUrl: './portaria-cameras.component.html',
  styleUrls: ['./portaria-cameras.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortariaCamerasComponent implements OnInit {
  private readonly api = inject(VisionService);
  private readonly movimentos = inject(EntradaSaidaService);
  private readonly avisos = inject(EntradaAgendadaAvisosService);
  private readonly toast = inject(ToastService);
  private readonly acesso = inject(SessionAccessService);
  private readonly destroyRef = inject(DestroyRef);

  /** Fuso do pátio; sem ele, usa o do navegador. */
  readonly timeZoneId = input<string | null>(null);
  /** Uma entrada foi registrada, pela câmera ou pelo operador nesta lista. */
  readonly entrou = output<void>();

  readonly rotaConfiguracao = ROTA_CONFIGURACAO;
  readonly podeConfigurar = inject(AuthService).isAdmin() || this.acesso.canAccessRoute(ROTA_CONFIGURACAO);

  readonly cameras = signal<VisionCamera[]>([]);
  readonly carregado = signal(false);
  readonly semComunicacao = signal(false);
  readonly mostrarWebcam = signal(false);
  /** `videoUrl` que não abriu: o token muda quando o agente reinicia, e aí a tela tenta de novo sozinha. */
  readonly videosComFalha = signal<ReadonlySet<string>>(new Set());
  readonly pendentes = computed(() => this.cameras().flatMap((c) => c.pendentes ?? []));
  readonly temEntradaAutomatica = computed(() => this.cameras().some((c) => c.entradaAutomatica));
  /** Agendamento cuja entrada está sendo registrada. */
  readonly registrandoId = signal<number | null>(null);
  readonly alternando = signal<ReadonlySet<number>>(new Set());

  /** Câmeras lidas por este navegador. */
  private readonly doAparelho = signal(camerasDoAparelho());
  readonly vinculandoId = signal<number | null>(null);

  readonly leituras = signal<LeituraPlaca[]>([]);
  readonly totalLeituras = signal(0);
  readonly pagina = signal(1);
  readonly totalPaginas = computed(() => Math.max(1, Math.ceil(this.totalLeituras() / POR_PAGINA)));
  readonly filtroPlaca = signal('');
  readonly filtroSentido = signal<number | null>(null);
  readonly foto = signal<{ leitura: LeituraPlaca; url: string } | null>(null);

  private readonly buscarLeituras$ = new Subject<void>();
  private readonly videos = viewChildren<ElementRef<HTMLImageElement>>('video');
  private ultimasLeituras = '';

  constructor() {
    // Sem isto o navegador mantém aberta a conexão do vídeo depois de sair da tela.
    this.destroyRef.onDestroy(() => this.videos().forEach((v) => (v.nativeElement.src = '')));
  }

  ngOnInit(): void {
    timer(0, INTERVALO_MS)
      .pipe(
        // Aba escondida não consulta o servidor.
        exhaustMap(() =>
          document.hidden && this.carregado()
            ? of(undefined)
            : this.api.listarCameras().pipe(catchError(() => of(null)))
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((cameras) => {
        if (cameras === undefined) return;
        this.carregado.set(true);
        this.semComunicacao.set(cameras === null && this.cameras().length > 0);
        if (cameras) this.aplicar(cameras);
      });

    this.buscarLeituras$
      .pipe(
        switchMap(() =>
          this.api
            .listarLeituras({
              placa: this.filtroPlaca().trim(),
              sentido: this.filtroSentido(),
              numeroPagina: this.pagina(),
              tamanhoPagina: POR_PAGINA,
            })
            .pipe(catchError(() => of(null)))
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((p) => {
        if (!p) return;
        this.leituras.set(p.data ?? []);
        this.totalLeituras.set(p.rowCount ?? 0);
      });
  }

  filtrar(): void {
    this.irPara(1);
  }

  irPara(pagina: number): void {
    this.pagina.set(pagina);
    this.buscarLeituras$.next();
  }

  noNavegador(c: VisionCamera): boolean {
    return c.tipoFonte === TipoFonteCamera.Navegador;
  }

  nesteAparelho(c: VisionCamera): boolean {
    return this.noNavegador(c) && c.enderecoExibicao in this.doAparelho();
  }

  vinculada(): void {
    this.api
      .listarCameras()
      .pipe(catchError(() => of(null)))
      .subscribe((cameras) => {
        this.doAparelho.set(camerasDoAparelho());
        if (cameras) this.aplicar(cameras);
        this.vinculandoId.set(null);
      });
  }

  alternarOcr(camera: VisionCamera): void {
    if (this.alternando().has(camera.id)) return;
    const ativo = !camera.ocrAtivo;
    this.alternando.update((s) => new Set(s).add(camera.id));
    this.api
      .alternarOcr(camera.id, ativo)
      .pipe(
        finalize(() =>
          this.alternando.update((s) => {
            const novo = new Set(s);
            novo.delete(camera.id);
            return novo;
          })
        )
      )
      .subscribe({
        next: () =>
          this.cameras.update((lista) => lista.map((c) => (c.id === camera.id ? { ...c, ocrAtivo: ativo } : c))),
        error: (err: unknown) =>
          this.toast.error(mensagemErroApi(err, 'Não foi possível alterar a leitura desta câmera.')),
      });
  }

  darEntrada(p: LeituraAgendada): void {
    if (this.registrandoId() !== null) return;
    this.registrandoId.set(p.entradaSaidaId);
    this.avisos
      .confirmar(p.entradaSaidaId)
      .pipe(
        filter(Boolean),
        switchMap(() => this.movimentos.entrarPeloAgendamento(p.entradaSaidaId)),
        finalize(() => this.registrandoId.set(null))
      )
      .subscribe({
        next: () => {
          this.cameras.update((lista) =>
            lista.map((c) => ({
              ...c,
              pendentes: c.pendentes?.filter((x) => x.entradaSaidaId !== p.entradaSaidaId),
            }))
          );
          this.toast.success(`Entrada de ${p.placa} registrada.`);
          this.entrou.emit();
        },
        error: (err: unknown) => this.toast.error(mensagemErroApi(err, 'Não foi possível registrar a entrada.')),
      });
  }

  antecipado(p: LeituraAgendada): boolean {
    return p.horario === HorarioAgendamento.Antecipado;
  }

  explicacao(p: LeituraAgendada): string {
    if (p.motivo) return p.motivo;
    if (p.horario === HorarioAgendamento.NoHorario) return 'Está no horário agendado.';
    return this.antecipado(p) ? 'Chegou antes do horário agendado.' : 'O horário agendado já passou.';
  }

  /** O agendamento já vem na hora do pátio: não converte. */
  horaAgendada(local: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(local);
    return m ? `${m[3]}/${m[2]}/${m[1]} às ${m[4]}` : '—';
  }

  verFoto(leitura: LeituraPlaca): void {
    this.api.obterFoto(leitura.id).subscribe({
      next: (url) => this.foto.set({ leitura, url }),
      error: (err: unknown) => this.toast.error(mensagemErroApi(err, 'Não foi possível abrir a foto.')),
    });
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

  estado(c: VisionCamera): { texto: string; tom: 'ok' | 'alerta' | 'off' } {
    if (!c.agenteOnline) return { texto: this.noNavegador(c) ? 'Leitura parada' : 'Computador offline', tom: 'alerta' };
    if (!c.conectada) return { texto: 'Câmera desconectada', tom: 'alerta' };
    return c.ocrAtivo ? { texto: 'Lendo placas', tom: 'ok' } : { texto: 'Leitura desligada', tom: 'off' };
  }

  sentido(s: number): string {
    return s === SentidoCamera.Entrada ? 'Entrada' : 'Saída';
  }

  situacao(l: LeituraPlaca): string {
    switch (l.situacao) {
      case SituacaoLeitura.EntradaAutomatica:
        return 'Entrada registrada';
      case SituacaoLeitura.Agendado:
        return 'Agendado';
      case SituacaoLeitura.NoPatio:
        return 'No pátio';
      case SituacaoLeitura.SaidaSemEntrada:
        return 'Saída sem entrada';
      case SituacaoLeitura.VeiculoCadastrado:
        return 'Veículo cadastrado';
      default:
        return 'Sem cadastro';
    }
  }

  confianca(l: LeituraPlaca): string {
    return `${Math.round(l.confianca * 100)}%`;
  }

  /** Diferente das datas de movimento, a leitura vem em UTC de verdade. */
  hora(utc: string): string {
    const data = new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(utc) ? utc : `${utc}Z`);
    if (Number.isNaN(data.getTime())) return '—';
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: this.timeZoneId()?.trim() || undefined,
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(data);
  }

  private aplicar(cameras: VisionCamera[]): void {
    this.avisarEntradaAutomatica(cameras);
    this.cameras.set(cameras);
    // Só rebusca o histórico quando chegou leitura ou foto nova.
    const marca = cameras.map((c) => `${c.id}:${c.ultimaLeitura?.id ?? 0}:${c.ultimaLeitura?.temFoto ?? ''}`).join();
    if (cameras.length && marca !== this.ultimasLeituras) {
      this.ultimasLeituras = marca;
      this.buscarLeituras$.next();
    }
  }

  private avisarEntradaAutomatica(cameras: VisionCamera[]): void {
    const anteriores = new Map(this.cameras().map((c) => [c.id, c.ultimaLeitura?.id]));
    const novas = cameras.filter(
      (c) =>
        c.ultimaLeitura?.situacao === SituacaoLeitura.EntradaAutomatica &&
        // Câmera que não estava na lista: a tela acabou de abrir, e a entrada pode ser antiga.
        anteriores.has(c.id) &&
        anteriores.get(c.id) !== c.ultimaLeitura.id
    );
    if (!novas.length) return;
    novas.forEach((c) => this.toast.success(`Entrada de ${c.ultimaLeitura!.placa} registrada pela câmera.`));
    this.entrou.emit();
  }
}
