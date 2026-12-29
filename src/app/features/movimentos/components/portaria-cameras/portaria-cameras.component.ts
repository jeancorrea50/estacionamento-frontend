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
import { mensagemErroApi } from '../../../../shared/utils/mensagem-erro-api';
import {
  HorarioAgendamento,
  SituacaoLeitura,
  TipoFonteCamera,
  type LeituraAgendada,
  type LeituraPlaca,
  type VisionCamera,
} from '../../../configuracoes/models/vision.models';
import { estadoCamera } from '../../../configuracoes/models/estado-camera.util';
import { VisionService } from '../../../configuracoes/services/vision.service';
import { camerasDoAparelho } from '../../../leitura-placas/aparelho';
import type { AndamentoLeitura } from '../../../leitura-placas/fila-leituras';
import { LeitorAparelhoComponent } from '../../../leitura-placas/leitor-aparelho.component';
import { JANELAS_ROUTE } from '../../../agendamento/agendamento-rotas';
import { EntradaSaidaService } from '../../entrada-saida/entrada-saida.service';
import { ANDAMENTO, resultadoLeitura, type ProcessoLeitura } from './processo-leitura.util';
import { horaLeitura, sentidoLeitura } from '../leituras-dialog/leitura-texto.util';
import { PlacaLidaDialogComponent, placaLidaDialogConfig } from '../placa-lida-dialog/placa-lida-dialog.component';
import {
  casoDaLeitura,
  dataHoraPatio,
  type CasoPlaca,
  type DecisaoPlaca,
  type PlacaLidaDialogData,
} from '../placa-lida-dialog/placa-lida.util';
import { LeiturasDialogComponent, leiturasDialogConfig } from '../leituras-dialog/leituras-dialog.component';

/** Enquanto alguém está lendo placas ou há veículo esperando a decisão do operador. */
const INTERVALO_LENDO_MS = 5_000;
/** Câmera parada: basta perceber quando voltar. */
const INTERVALO_PARADA_MS = 15_000;
const INTERVALO_SEM_CAMERA_MS = 60_000;
/** Acima disso, uma leitura nova não abre a janela sozinha; fica o botão. */
const CONSULTA_RECENTE_MS = 60_000;
const REABRIR_MS = 5 * 60_000;
/** O computador da leitura avisa a cada 15 s e o navegador a cada 30 s; o limite dá folga para isso. */
const VERIFICAR_LIMITE_MS = 45_000;
const VERIFICAR_INTERVALO_MS = 2_500;
const ROTA_CONFIGURACAO = '/app/configuracoes/cameras';

/** Câmeras da Portaria. Sem câmera configurada, não mostra nada: o cadastro fica em Configurações → Câmeras. */
@Component({
  selector: 'app-portaria-cameras',
  standalone: true,
  imports: [LeitorAparelhoComponent, RouterLink],
  templateUrl: './portaria-cameras.component.html',
  styleUrls: ['./portaria-cameras.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortariaCamerasComponent implements OnInit {
  private readonly api = inject(VisionService);
  private readonly movimentos = inject(EntradaSaidaService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly acesso = inject(SessionAccessService);
  private readonly destroyRef = inject(DestroyRef);

  /** Fuso do pátio; sem ele, usa o do navegador. */
  readonly timeZoneId = input<string | null>(null);
  /** Uma entrada foi registrada, pela câmera ou pelo operador nesta lista. */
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
  readonly semComunicacao = signal(false);
  /** `videoUrl` que não abriu: o token muda quando o agente reinicia, e aí a tela tenta de novo sozinha. */
  readonly videosComFalha = signal<ReadonlySet<string>>(new Set());
  readonly pendentes = computed(() => this.cameras().flatMap((c) => c.pendentes ?? []));
  readonly temEntradaAutomatica = computed(() => this.cameras().some((c) => c.entradaAutomatica));
  /** Câmera cuja conexão está sendo verificada. */
  readonly verificandoId = signal<number | null>(null);

  /** Câmeras lidas por este navegador. */
  private readonly doAparelho = camerasDoAparelho();

  private readonly videos = viewChildren<ElementRef<HTMLImageElement>>('video');
  private falhou = false;

  /** Última placa de cada câmera, passo a passo, desde que a tela abriu. */
  readonly processos = signal<Record<number, ProcessoLeitura | undefined>>({});
  /** Maior leitura já tratada em cada câmera. */
  private readonly vistas = new Map<number, number>();
  private readonly abertas = new Map<string, number>();
  private ultimaConsulta = 0;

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
        this.falhou = cameras === null;
        this.semComunicacao.set(cameras === null && this.cameras().length > 0);
        if (cameras) this.aplicar(cameras);
      });
  }

  verRegistros(cameraId: number): void {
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
    return this.noNavegador(c) && c.enderecoExibicao in this.doAparelho;
  }

  decidirPendente(p: LeituraAgendada): void {
    const camera = this.cameras().find((c) => c.pendentes?.includes(p));
    if (!camera) return;
    const lida = camera.ultimaLeitura?.entradaSaidaId === p.entradaSaidaId ? camera.ultimaLeitura : null;
    this.abrirDecisao({
      caso: 'agendado',
      placa: lida?.placa ?? p.placa,
      cameraId: camera.id,
      leituraId: lida?.id ?? null,
      placaCadastro: lida?.placaCadastro ?? null,
      entradaSaidaId: p.entradaSaidaId,
      veiculoCadastrado: true,
      soAgendado: false,
      agendado: p,
      podeMudarJanela: this.podeMudarJanela,
    });
  }

  decidirLeitura(l: LeituraPlaca, caso: CasoPlaca | null = casoDaLeitura(l)): void {
    if (!caso || caso === 'agendado') return;
    this.abrirDecisao({
      caso,
      placa: l.placa,
      cameraId: l.cameraId,
      leituraId: l.id,
      placaCadastro: l.placaCadastro,
      entradaSaidaId: l.entradaSaidaId,
      veiculoCadastrado: l.situacao !== SituacaoLeitura.SemCadastro,
      soAgendado: l.situacao === SituacaoLeitura.Agendado,
      agendado: null,
      podeMudarJanela: this.podeMudarJanela,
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

  readonly horaAgendada = dataHoraPatio;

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

  hora(utc: string | null | undefined): string {
    return utc ? horaLeitura(utc, this.timeZoneId(), false) : 'ainda não houve';
  }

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

  /** Placa lida neste aparelho: mostra cada passo e, ao registrar, busca o resultado na hora. */
  acompanhar({ cameraId, placa, etapa }: AndamentoLeitura): void {
    if (etapa === 'registrada') {
      this.atualizarCameras();
      return;
    }
    this.mostrar(cameraId, {
      placa,
      concluido: etapa === 'recusada',
      ...ANDAMENTO[etapa],
    });
  }

  private atualizarCameras(): void {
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

  private mostrar(cameraId: number, processo: ProcessoLeitura): void {
    this.processos.update((p) => ({ ...p, [cameraId]: processo }));
  }

  private aplicar(cameras: VisionCamera[]): void {
    this.cameras.set(cameras);
    // Muito tempo sem consultar (aba escondida, sem internet): o veículo pode já ter saído dali.
    const agora = performance.now();
    const recente = agora - this.ultimaConsulta < CONSULTA_RECENTE_MS;
    this.ultimaConsulta = agora;

    let entrou = false;
    for (const c of cameras) {
      const id = c.ultimaLeitura?.id ?? 0;
      const vista = this.vistas.get(c.id);
      // A câmera ainda está registrando esta entrada: o resultado vem na próxima consulta.
      if (vista !== undefined && id > vista && this.registrandoSozinha(c)) continue;
      this.vistas.set(c.id, Math.max(id, vista ?? 0));
      // Câmera que não estava na lista: a tela acabou de abrir, e a leitura pode ser antiga.
      if (vista === undefined || id <= vista) continue;

      const leitura = c.ultimaLeitura!;
      this.mostrar(c.id, resultadoLeitura(leitura));
      if (leitura.situacao === SituacaoLeitura.EntradaAutomatica) {
        this.toast.success(`Entrada de ${leitura.placa} registrada pela câmera.`);
        entrou = true;
      }
      if (recente) this.oferecerDecisao(leitura);
    }
    if (entrou) this.entrou.emit();
  }

  private registrandoSozinha(c: VisionCamera): boolean {
    const l = c.ultimaLeitura!;
    if (!c.entradaAutomatica || l.situacao !== SituacaoLeitura.Agendado) return false;
    const p = this.pendentes().find((x) => x.entradaSaidaId === l.entradaSaidaId);
    return p?.horario === HorarioAgendamento.NoHorario && !p.motivo;
  }

  /** Abre a decisão sozinha, sem interromper outra janela: nesse caso a placa continua no painel, com o botão. */
  private oferecerDecisao(l: LeituraPlaca): void {
    if (!this.podeAbrirSozinha(l.placa)) return;
    const caso = casoDaLeitura(l);
    if (caso === 'agendado') {
      const p = this.pendentes().find((x) => x.entradaSaidaId === l.entradaSaidaId);
      if (p) this.decidirPendente(p);
    } else if (caso) {
      this.decidirLeitura(l);
    } else if (l.situacao === SituacaoLeitura.NoPatio && l.entradaSaidaId) {
      this.oferecerRetorno(l, l.entradaSaidaId);
    }
  }

  /** Lido na entrada e já no pátio: só há o que decidir se a permanência estiver suspensa. */
  private oferecerRetorno(l: LeituraPlaca, entradaSaidaId: number): void {
    this.movimentos
      .getById(entradaSaidaId)
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((d) => {
        if (!d?.permanenciaSuspensa || d.finalizado) return;
        this.mostrar(l.cameraId, {
          placa: l.placa,
          concluido: true,
          tom: 'alerta',
          titulo: 'Permanência suspensa',
          detalhe: 'O veículo está voltando ao pátio.',
          leitura: l,
          caso: 'suspenso',
        });
        if (this.podeAbrirSozinha(l.placa)) this.decidirLeitura(l, 'suspenso');
      });
  }

  /** O veículo parado na câmera é lido várias vezes: a janela não reabre depois que o operador a fecha. */
  private podeAbrirSozinha(placa: string): boolean {
    if (!this.podeDecidir() || this.ocupado() || this.dialog.openDialogs.length > 0) return false;
    const anterior = this.abertas.get(placa);
    return anterior === undefined || performance.now() - anterior > REABRIR_MS;
  }

  private abrirDecisao(data: PlacaLidaDialogData): void {
    this.abertas.set(data.placa, performance.now());
    this.dialog
      .open<PlacaLidaDialogComponent, PlacaLidaDialogData, DecisaoPlaca>(
        PlacaLidaDialogComponent,
        placaLidaDialogConfig(data)
      )
      .afterClosed()
      .subscribe((decisao) => {
        if (!decisao) return;
        if (decisao.acao === 'darEntrada') this.entradaRegistrada(data);
        else this.decidiu.emit(decisao);
      });
  }

  private entradaRegistrada({ entradaSaidaId, placa, cameraId }: PlacaLidaDialogData): void {
    this.cameras.update((lista) =>
      lista.map((c) => ({
        ...c,
        pendentes: c.pendentes?.filter((x) => x.entradaSaidaId !== entradaSaidaId),
      }))
    );
    this.mostrar(cameraId, {
      placa,
      concluido: true,
      tom: 'ok',
      titulo: 'Entrada registrada',
      detalhe: 'O operador registrou a entrada.',
    });
    this.toast.success(`Entrada de ${placa} registrada.`);
    this.entrou.emit();
  }
}
