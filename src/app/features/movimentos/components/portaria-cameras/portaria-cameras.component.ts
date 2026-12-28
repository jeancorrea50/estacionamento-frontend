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
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { Observable, catchError, defer, filter, finalize, fromEvent, map, of, repeat, switchMap, take, timer } from 'rxjs';

import { ToastService } from '../../../../core/api/services/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import { mensagemErroApi } from '../../../../shared/utils/mensagem-erro-api';
import {
  HorarioAgendamento,
  SituacaoLeitura,
  TipoFonteCamera,
  type LeituraAgendada,
  type VisionCamera,
} from '../../../configuracoes/models/vision.models';
import { VisionService } from '../../../configuracoes/services/vision.service';
import { camerasDoAparelho } from '../../../leitura-placas/aparelho';
import { LeitorAparelhoComponent } from '../../../leitura-placas/leitor-aparelho.component';
import { NovaCameraAparelhoComponent } from '../../../leitura-placas/nova-camera-aparelho.component';
import { EntradaSaidaService } from '../../entrada-saida/entrada-saida.service';
import { EntradaAgendadaAvisosService } from '../../services/entrada-agendada-avisos.service';
import { CameraPreviewComponent } from '../camera-preview/camera-preview.component';
import { horaLeitura, sentidoLeitura, situacaoLeitura } from '../leituras-dialog/leitura-texto.util';
import { LeiturasDialogComponent, leiturasDialogConfig } from '../leituras-dialog/leituras-dialog.component';

/** Enquanto alguém está lendo placas ou há veículo esperando a decisão do operador. */
const INTERVALO_LENDO_MS = 5_000;
/** Câmera parada: basta perceber quando voltar. */
const INTERVALO_PARADA_MS = 15_000;
const INTERVALO_SEM_CAMERA_MS = 60_000;
const ROTA_CONFIGURACAO = '/app/configuracoes/cameras';

/** Câmeras da Portaria: leitura de placas quando configurada; senão, a webcam do navegador. */
@Component({
  selector: 'app-portaria-cameras',
  standalone: true,
  imports: [CameraPreviewComponent, LeitorAparelhoComponent, NovaCameraAparelhoComponent, RouterLink],
  templateUrl: './portaria-cameras.component.html',
  styleUrls: ['./portaria-cameras.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortariaCamerasComponent implements OnInit {
  private readonly api = inject(VisionService);
  private readonly movimentos = inject(EntradaSaidaService);
  private readonly avisos = inject(EntradaAgendadaAvisosService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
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

  private readonly videos = viewChildren<ElementRef<HTMLImageElement>>('video');
  private falhou = false;

  constructor() {
    // Sem isto o navegador mantém aberta a conexão do vídeo depois de sair da tela.
    this.destroyRef.onDestroy(() => this.videos().forEach((v) => (v.nativeElement.src = '')));
  }

  ngOnInit(): void {
    defer(() => this.api.listarCameras().pipe(catchError(() => of(null))))
      .pipe(
        repeat({ delay: () => timer(this.intervalo()).pipe(switchMap(() => this.abaVisivel())) }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((cameras) => {
        this.carregado.set(true);
        this.falhou = cameras === null;
        this.semComunicacao.set(cameras === null && this.cameras().length > 0);
        if (cameras) this.aplicar(cameras);
      });

  }

  /** `null` = busca em todas as câmeras. */
  verRegistros(cameraId: number | null): void {
    const cameras = this.cameras().map(({ id, descricao }) => ({ id, descricao }));
    this.dialog.open(
      LeiturasDialogComponent,
      leiturasDialogConfig({ cameras, cameraId, timeZoneId: this.timeZoneId() })
    );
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

  readonly sentido = sentidoLeitura;
  readonly situacao = situacaoLeitura;

  hora(utc: string): string {
    return horaLeitura(utc, this.timeZoneId());
  }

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

  private aplicar(cameras: VisionCamera[]): void {
    this.avisarEntradaAutomatica(cameras);
    this.cameras.set(cameras);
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
