import { CommonModule } from '@angular/common';
import {
  Component,
  OnDestroy,
  OnInit,
  TemplateRef,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { Router, RouterLink } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, GridApi, ICellRendererParams } from 'ag-grid-community';
import { catchError, finalize, map } from 'rxjs/operators';
import { AuthService } from '../../../../core/services/auth.service';
import { PermissionCacheService } from '../../../../core/services/permission-cache.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import { ToastService } from '../../../../core/api/services/toast.service';
import {
  GTS_GRID_DEFAULT_COL_DEF,
  GTS_GRID_SERVER_COL_DEF,
  gtsActionsColumn,
  gtsDash,
  gtsEscapeHtml,
  gtsGridOptions,
  gtsPillColumn,
  gtsServerPagedGridOptions,
  injectGtsGridTheme,
} from '../../../../shared/grid';
import {
  GtsGridTemplateRenderer,
  type GtsGridTemplateContext,
  type GtsGridTemplateParams,
} from '../../../../shared/grid';
import { EstacionamentoService } from '../../../cadastro/services/estacionamento.service';
import { formatTelefone } from '../../../cadastro/directives/telefone-format.directive';
import { formatPlacaDisplay } from '../../../cadastro/utils/placa-br';
import { TransportadoraLookupFieldComponent } from '../../../movimentos/entrada-saida/components/transportadora-lookup-field/transportadora-lookup-field.component';
import {
  CadastroConfirmDialogComponent,
  CadastroConfirmDialogData,
} from '../../../cadastro/components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';
import { AGENDAMENTO_PAINEL_ROUTE, DESTINACAO_ROUTE, JANELAS_ROUTE } from '../../agendamento-rotas';
import { EntradaAgendadaAvisosService } from '../../../movimentos/services/entrada-agendada-avisos.service';
import { AgendamentoService } from '../../services/agendamento.service';
import {
  AgendamentoSearchItem,
  EntradaSaidaStatus,
  entradaSaidaStatusLabel,
  parseEntradaSaidaStatus,
} from '../../models/agendamento.models';
import { baixarPdfReciboAgendamento } from '../../recibo/agendamento-recibo-pdf';
import { AgendamentoNovoModalComponent } from '../../components/agendamento-novo-modal/agendamento-novo-modal.component';
import type { JanelaDisponibilidade } from '../../models/janela-agendamento.models';
import { JanelaAgendamentoService } from '../../services/janela-agendamento.service';
import { JanelaDisponibilidadeRealtimeService } from '../../services/janela-disponibilidade-realtime.service';
import { VagaDisponibilidadeService } from '../../services/vaga-disponibilidade.service';
import {
  diasDoPeriodo,
  formatIsoDateBr,
  mapTimelineDias,
  periodoSemOcupacao,
  mapTimelineSlots,
  modalidadeApi,
  parseIsoDateLocal,
  somarDestinacaoCifFob,
  somarDiasIso,
  toIsoDateLocal,
  type AgendamentoModalidadeUi,
  type AgendamentoTimelineSlot,
} from './agendamento-dashboard.util';
import {
  exportarPainelAgendamentosExcel,
  exportarPainelAgendamentosPdf,
} from './agendamento-painel-export';
import { mensagemErroApi } from '../../../../shared/utils/mensagem-erro-api';
import {
  PeriodoDataPickerComponent,
  type PeriodoDataSelecionado,
} from '../../../../shared/ui/periodo-data-picker/periodo-data-picker.component';
import { EntradaSaidaService } from '../../../movimentos/entrada-saida/entrada-saida.service';
import { gtsPlacaRenderer } from '../../../../shared/grid/gts-grid-placa.renderer';
import { CampoBuscaComponent } from '../../../../shared/ui/campo-busca/campo-busca.component';

/** Limite da API de disponibilidade por período. */
const MAX_DIAS_PERIODO = 62;

type Nivel = 'ok' | 'warn' | 'danger';

interface TotaisDia {
  capacidade: number;
  ocupadas: number;
  noPatio: number;
  disponiveis: number;
}

const TOTAIS_VAZIOS: TotaisDia = { capacidade: 0, ocupadas: 0, noPatio: 0, disponiveis: 0 };

/** Uma linha da linha do tempo: janela de horário ou, na consulta de vários dias, um dia. */
interface LinhaTempo {
  key: string;
  /** `yyyy-MM-dd` quando a linha é um dia. */
  dia: string | null;
  titulo: string;
  inicio: string;
  fim: string;
  capacidade: number;
  agendados: number;
  noPatio: number;
  livres: number;
  pAgendado: number;
  pPatio: number;
  pct: number;
  nivel: Nivel;
  nivelLabel: string;
  vazio: boolean;
  agora: boolean;
  passou: boolean;
}

const pct = (parte: number, total: number): number =>
  total > 0 ? Math.max(0, Math.min(100, Math.round((parte / total) * 100))) : 0;
/** Âmbar a partir de 70% e vermelho a partir de 90% de ocupação. */
const nivelDe = (p: number): Nivel => (p >= 90 ? 'danger' : p >= 70 ? 'warn' : 'ok');
const NIVEL_LABEL: Record<Nivel, string> = { ok: 'Com folga', warn: 'Atenção', danger: 'Lotando' };
const horaAtualHHmm = (): string => new Date().toTimeString().slice(0, 5);

@Component({
  selector: 'app-agendamentos-page',
  standalone: true,
  imports: [CampoBuscaComponent, 
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatMenuModule,
    RouterLink,
    AgendamentoNovoModalComponent,
    TransportadoraLookupFieldComponent,
    PeriodoDataPickerComponent,
    AgGridAngular,
  ],
  templateUrl: './agendamentos-page.component.html',
  styleUrls: ['./agendamentos-page.component.scss', './painel-patio.scss'],
})
export class AgendamentosPageComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly sessionAccess = inject(SessionAccessService);
  private readonly permissions = inject(PermissionCacheService);
  private readonly router = inject(Router);
  private readonly api = inject(AgendamentoService);
  private readonly movimentos = inject(EntradaSaidaService);
  private readonly estacionamentoService = inject(EstacionamentoService);
  private readonly janelasApi = inject(JanelaAgendamentoService);
  private readonly janelasRealtime = inject(JanelaDisponibilidadeRealtimeService);
  private readonly vagasApi = inject(VagaDisponibilidadeService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly entradaAgendadaAvisos = inject(EntradaAgendadaAvisosService);
  private timelineSub?: Subscription;
  private destinacaoSub?: Subscription;
  private patioSub?: Subscription;

  readonly isAdmin = this.auth.isAdmin();
  readonly isTransportadora = this.auth.isTransportadoraRole();

  get canVisualizar(): boolean {
    return (
      this.sessionAccess.canAccessRoute(this.router.url) ||
      this.sessionAccess.canAccessRoute(AGENDAMENTO_PAINEL_ROUTE) ||
      this.permissions.allows('agendamentos', 'visualizar')
    );
  }

  /**
   * POST /Agendamento — claim da tela Pátio `agendamentos.gravar`
   * (aceita também `agendar.gravar` se o perfil só tiver a outra tela).
   */
  get podeCriar(): boolean {
    return (
      this.canVisualizar &&
      (this.permissions.allows('agendamentos', 'gravar') ||
        this.permissions.allows('agendar', 'gravar'))
    );
  }

  /** PATCH cancelar — claim `agendamentos.alterar|excluir`. */
  get podeCancelar(): boolean {
    return (
      this.canVisualizar &&
      (this.permissions.allows('agendamentos', 'alterar') ||
        this.permissions.allows('agendamentos', 'excluir'))
    );
  }

  get podeOperarPatio(): boolean {
    return this.canVisualizar && !this.isTransportadora;
  }

  readonly janelasRoute = JANELAS_ROUTE;

  /** Atalho para Janelas: operador de pátio com acesso à rota/claim `janelas.visualizar`. */
  get podeVerJanelas(): boolean {
    return (
      this.podeOperarPatio &&
      (this.sessionAccess.canAccessRoute(JANELAS_ROUTE) ||
        this.permissions.allows('janelas', 'visualizar'))
    );
  }

  /** PATCH confirmar-entrada — claim `agendamentos.alterar` + operação de pátio. */
  get podeConfirmarEntrada(): boolean {
    return this.podeOperarPatio && this.permissions.allows('agendamentos', 'alterar');
  }

  readonly loadingList = signal(false);
  readonly jaBuscou = signal(false);
  readonly erroList = signal<string | null>(null);
  readonly showForm = signal(false);

  readonly items = signal<AgendamentoSearchItem[]>([]);
  readonly totalCount = signal(0);
  readonly numeroPagina = signal(1);
  readonly tamanhoPagina = signal(20);
  readonly modalidadeUi = signal<AgendamentoModalidadeUi>('estacionamento');
  readonly maxDiasPeriodo = MAX_DIAS_PERIODO;
  /** Início do período; com um dia só, é igual a `dataFinalIso`. */
  readonly dataSelecionadaIso = signal(toIsoDateLocal(new Date()));
  readonly dataFinalIso = signal(toIsoDateLocal(new Date()));
  readonly variosDias = computed(() => this.dataFinalIso() !== this.dataSelecionadaIso());
  readonly timelineSlots = signal<AgendamentoTimelineSlot[]>([]);
  /**
   * Totais do dia (BE) da modalidade ativa — mesma fonte da linha do tempo.
   * `ocupadas` = agendados + no pátio; `noPatio` = já entraram (Entrada/Suspenso).
   */
  readonly totaisDia = signal<TotaisDia>(TOTAIS_VAZIOS);
  /**
   * Quem está fisicamente no pátio agora, com a mesma contagem da tela Entrada e saída.
   * Não depende da data: `totaisDia.noPatio` só tem quem chegou no período consultado.
   */
  readonly patioAgora = signal<{ noPatio: number; suspensos: number } | null>(null);
  /** Destinação CIF/FOB — soma de reservas ativas no dia/filtro. */
  readonly kpiDestinacaoCifFob = signal<{ cif: number; fob: number }>({ cif: 0, fob: 0 });
  readonly loadingTimeline = signal(false);
  readonly erroTimeline = signal<string | null>(null);

  // ─── UI do painel ───────────────────────────────────────────────────
  /** Celular: filtros secundários recolhidos atrás do botão "Filtros". */
  readonly filtrosAbertos = signal(false);
  readonly soComMovimento = signal(false);
  /** 'HH:mm' atual — marca o horário "agora" quando o dia exibido é hoje. */
  readonly horaAtual = signal(horaAtualHHmm());
  private relogio?: ReturnType<typeof setInterval>;
  /** Transportadora do filtro (signal espelho para o contador de filtros ativos). */
  private readonly transportadoraFiltrada = signal(false);

  readonly dataSelecionadaLabel = computed(() => {
    const inicio = formatIsoDateBr(this.dataSelecionadaIso());
    return this.variosDias() ? `${inicio} a ${formatIsoDateBr(this.dataFinalIso())}` : inicio;
  });
  readonly ehHoje = computed(
    () => !this.variosDias() && this.dataSelecionadaIso() === toIsoDateLocal(new Date())
  );
  readonly dataPorExtenso = computed(() => {
    if (this.variosDias()) return this.dataSelecionadaLabel();
    const d = parseIsoDateLocal(this.dataSelecionadaIso());
    const txt = d.toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    return txt.charAt(0).toUpperCase() + txt.slice(1);
  });
  /** Filtros escondidos no celular que estão ativos (badge do botão "Filtros"). */
  readonly filtrosAtivos = computed(
    () => Number(this.transportadoraFiltrada() && this.podeOperarPatio) + Number(!this.ehHoje())
  );

  readonly kpiCapacidade = computed(() => this.totaisDia().capacidade);
  /** Chegaram no período consultado e continuam no pátio. */
  readonly kpiChegaram = computed(() => this.totaisDia().noPatio);
  /** Agendados que ainda não entraram (ocupadas − no pátio). */
  readonly kpiAgendados = computed(() =>
    Math.max(0, this.totaisDia().ocupadas - this.totaisDia().noPatio)
  );
  /** Vagas livres do dia (BE: capacidade − ocupadas − holds, respeitando destinação). */
  readonly kpiDisponiveis = computed(() => this.totaisDia().disponiveis);
  readonly ocupacaoPct = computed(() =>
    pct(this.kpiCapacidade() - this.kpiDisponiveis(), this.kpiCapacidade())
  );
  readonly nivel = computed(() => nivelDe(this.ocupacaoPct()));
  readonly nivelLabel = computed(() => NIVEL_LABEL[this.nivel()]);
  readonly kpiCifGeral = computed(() => this.kpiDestinacaoCifFob().cif);
  readonly kpiFobGeral = computed(() => this.kpiDestinacaoCifFob().fob);
  /** % da barra do card principal (agendados | no pátio | resto = livre). */
  readonly barraDia = computed(() => ({
    agendado: pct(this.kpiAgendados(), this.kpiCapacidade()),
    patio: pct(this.kpiChegaram(), this.kpiCapacidade()),
  }));

  readonly linhas = computed<LinhaTempo[]>(() => {
    const agora = this.ehHoje() ? this.horaAtual() : '';
    const hoje = toIsoDateLocal(new Date());
    return this.timelineSlots().map((s) => {
      const cap = s.cadastrado;
      const p = pct(cap - s.disponiveis, cap);
      const nivel = nivelDe(p);
      return {
        key: s.key,
        dia: s.dia ?? null,
        titulo: s.dia ? s.label : `${s.horaInicio}–${s.horaFim}`,
        inicio: s.horaInicio,
        fim: s.horaFim,
        capacidade: cap,
        agendados: s.agendado,
        noPatio: s.ocupado,
        livres: s.disponiveis,
        pAgendado: pct(s.agendado, cap),
        pPatio: pct(s.ocupado, cap),
        pct: p,
        nivel,
        nivelLabel: NIVEL_LABEL[nivel],
        vazio: s.agendado + s.ocupado === 0,
        agora: s.dia ? s.dia === hoje : !!agora && agora >= s.horaInicio && agora < s.horaFim,
        passou: s.dia ? s.dia < hoje : !!agora && s.horaFim <= agora,
      };
    });
  });
  readonly linhasVisiveis = computed(() =>
    this.soComMovimento() ? this.linhas().filter((l) => !l.vazio || l.agora) : this.linhas()
  );
  readonly ocultas = computed(() => this.linhas().length - this.linhasVisiveis().length);
  readonly linhaAgora = computed(() => this.linhas().find((l) => l.agora && !l.dia) ?? null);
  /** Horário (ou dia, no período) mais cheio — 4º indicador. */
  readonly pico = computed(() => {
    const ls = this.linhas();
    if (!ls.length) return null;
    const p = ls.reduce((m, l) => (l.pct > m.pct ? l : m), ls[0]);
    return p.pct > 0 ? p : null;
  });

  /** Placa, nome do motorista ou CPF. */
  filtroBusca = '';
  filtroDataInicial = '';
  filtroDataFinal = '';
  filtroTransportadoraId: number | null = null;
  filtroTransportadoraNome = '';
  readonly gerandoReciboId = signal<number | null>(null);
  readonly exportando = signal(false);

  /* ---------- Grades (shared/grid) ---------- */
  readonly gridTheme = injectGtsGridTheme();

  @ViewChild('tlHoraTpl', { static: true })
  private tlHoraTpl?: TemplateRef<GtsGridTemplateContext<LinhaTempo>>;
  @ViewChild('tlBarTpl', { static: true })
  private tlBarTpl?: TemplateRef<GtsGridTemplateContext<LinhaTempo>>;

  /** Linha do tempo: lista curta sem paginação (ordem cronológica até o usuário ordenar). */
  readonly timelineDefaultColDef = GTS_GRID_DEFAULT_COL_DEF;
  readonly timelineGridOptions = gtsGridOptions<LinhaTempo>(
    {},
    {
      pagination: false,
      domLayout: 'autoHeight',
      rowHeight: 44,
      enableCellTextSelection: false,
      getRowId: (p) => p.data.key,
      rowClassRules: {
        'tl-row--agora': (p) => !!p.data?.agora,
        'tl-row--passou': (p) => !!p.data?.passou,
        'tl-row--vazio': (p) => !!p.data?.vazio,
      },
    },
  );
  readonly timelineColumnDefs = computed<ColDef<LinhaTempo>[]>(() => [
    {
      headerName: this.variosDias() ? 'Dia' : 'Horário',
      colId: 'horario',
      width: 210,
      minWidth: 190,
      // Ordena pela chave ISO: "Seg, 28/12" como texto sairia fora de ordem.
      valueGetter: (p) => p.data?.dia ?? p.data?.titulo ?? '',
      cellRenderer: GtsGridTemplateRenderer,
      cellRendererParams: {
        template: () => this.tlHoraTpl,
      } satisfies GtsGridTemplateParams<LinhaTempo>,
    },
    {
      headerName: 'Ocupação',
      colId: 'ocupacao',
      flex: 1,
      minWidth: 200,
      valueGetter: (p) => p.data?.pct ?? null,
      cellRenderer: GtsGridTemplateRenderer,
      cellRendererParams: {
        template: () => this.tlBarTpl,
      } satisfies GtsGridTemplateParams<LinhaTempo>,
    },
    {
      headerName: 'Agend.',
      field: 'agendados',
      width: 100,
      minWidth: 90,
      cellClass: 'gts-grid__num tl-num',
      headerClass: 'gts-grid__th-right',
    },
    {
      headerName: 'Chegaram',
      headerTooltip: 'Chegaram nesse horário e continuam no pátio',
      field: 'noPatio',
      width: 120,
      minWidth: 115,
      cellClass: 'gts-grid__num tl-num',
      headerClass: 'gts-grid__th-right',
    },
    {
      headerName: 'Livres',
      field: 'livres',
      width: 110,
      minWidth: 100,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      cellRenderer: (p: ICellRendererParams<LinhaTempo>) =>
        p.data
          ? `<span><strong>${p.data.livres}</strong><span class="gts-grid__muted">/${p.data.capacidade}</span></span>`
          : '',
    },
  ]);

  /** Veículos agendados: paginação pela API (rodapé da tela). */
  private listaApi?: GridApi<AgendamentoSearchItem>;
  readonly listaDefaultColDef = GTS_GRID_SERVER_COL_DEF;
  readonly listaGridOptions = gtsServerPagedGridOptions<AgendamentoSearchItem>(
    { emptyMessage: 'Nenhum agendamento encontrado.' },
    {
      getRowId: (p) => String(p.data.id),
      onGridReady: (e) => {
        this.listaApi = e.api;
        this.atualizarGradeLista();
      },
      onGridPreDestroyed: () => (this.listaApi = undefined),
    },
  );
  readonly listaColumnDefs: ColDef<AgendamentoSearchItem>[] = [
    {
      headerName: 'ID',
      field: 'id',
      width: 90,
      minWidth: 80,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
    },
    {
      headerName: 'Placa',
      cellRenderer: gtsPlacaRenderer,
      field: 'placaVeiculo',
      width: 130,
      minWidth: 124,
      cellClass: 'gts-grid__key',
      valueFormatter: (p) => this.formatPlaca(p.value),
    },
    {
      headerName: 'Motorista',
      field: 'nomeMotorista',
      flex: 1.4,
      minWidth: 160,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipValueGetter: (p) => (p.value ? String(p.value) : null),
    },
    {
      headerName: 'Telefone',
      colId: 'telefone',
      field: 'celularMotorista',
      width: 150,
      minWidth: 140,
      valueFormatter: (p) => this.formatCelularMotorista(p.value),
    },
    {
      headerName: 'Transportadora',
      colId: 'transportadora',
      field: 'nomeTransportadora',
      flex: 1.6,
      minWidth: 200,
      cellRenderer: (p: ICellRendererParams<AgendamentoSearchItem>) => {
        const r = p.data;
        if (!r) return '';
        const nome = gtsEscapeHtml(gtsDash(r.nomeTransportadora));
        if (r.tipoPagador !== 2) return nome;
        const pagador = gtsEscapeHtml(r.pagadorNome || 'terceiro');
        return `<span class="gts-grid__icon-list"><span>${nome}</span><span class="gts-pill" data-tone="info">Paga: ${pagador}</span></span>`;
      },
      tooltipValueGetter: (p) =>
        p.data?.tipoPagador === 2
          ? `Fatura para ${p.data.pagadorNome || 'terceiro'}; vaga e movimento da transportadora`
          : p.data?.nomeTransportadora || null,
    },
    {
      headerName: 'Data agendada',
      field: 'dataHoraEntrada',
      width: 170,
      minWidth: 160,
      valueFormatter: (p) => this.formatDateTime(p.value),
    },
    gtsPillColumn<AgendamentoSearchItem>(
      'Status',
      (r) => ({ label: this.statusLabel(r.status), tone: 'info' }),
      { minWidth: 120 },
    ),
    {
      headerName: 'Observação',
      field: 'observacao',
      flex: 1.4,
      minWidth: 160,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipValueGetter: (p) => (p.value ? String(p.value) : null),
    },
    gtsActionsColumn<AgendamentoSearchItem>({
      rowLabel: (r) => 'agendamento ' + r.id,
      actions: [
        {
          id: 'entrada',
          icon: 'login',
          label: 'Entrada',
          display: 'text',
          variant: 'primary',
          hidden: () => !this.podeConfirmarEntrada,
          disabled: (r) => !this.podeConfirmarItem(r),
          run: (r) => this.confirmarEntrada(r),
        },
        {
          id: 'recibo',
          icon: 'receipt_long',
          label: 'Recibo',
          display: 'text',
          hidden: () => !this.canVisualizar,
          disabled: (r) => this.gerandoReciboId() === r.id,
          run: (r) => this.emitirRecibo(r),
        },
        {
          id: 'cancelar',
          icon: 'cancel',
          label: 'Cancelar agendamento',
          variant: 'danger',
          overflow: true,
          hidden: () => !this.podeCancelar,
          disabled: (r) => !this.podeCancelarItem(r),
          run: (r) => this.cancelar(r),
        },
      ],
    }),
  ];

  /** Coluna Transportadora só para o operador do pátio; ações refletem o recibo em geração. */
  private atualizarGradeLista(): void {
    const api = this.listaApi;
    if (!api || api.isDestroyed()) return;
    const operaPatio = this.podeOperarPatio;
    if (api.getColumn('transportadora')?.isVisible() !== operaPatio) {
      api.setColumnsVisible(['transportadora'], operaPatio);
    }
    api.refreshCells({ columns: ['acoes'], force: true });
  }

  constructor() {
    // Recarrega a timeline ao mudar modalidade/data ou quando janelas mudarem (hub/CRUD).
    effect((onCleanup) => {
      const data = this.dataSelecionadaIso();
      const fim = this.dataFinalIso();
      const modalidade = this.modalidadeUi();
      this.janelasRealtime.versao();
      onCleanup(() => this.timelineSub?.unsubscribe());
      untracked(() => {
        if (!this.canVisualizar) return;
        this.carregarTimeline(data, fim, modalidade);
      });
    });
    // Lista recarregada ou recibo em geração → atualiza colunas/ações da grade.
    effect(() => {
      this.items();
      this.gerandoReciboId();
      untracked(() => this.atualizarGradeLista());
    });
  }

  ngOnInit(): void {
    if (!this.canVisualizar) return;

    if (this.auth.needsEstacionamentoSelection()) {
      const msg = 'Selecione o estacionamento da sessão antes de consultar agendamentos.';
      this.erroList.set(msg);
      this.toast.error(msg);
      return;
    }

    if (this.isTransportadora && !this.isAdmin) {
      this.filtroTransportadoraId = this.auth.resolveTransportadoraId();
    }

    this.filtroDataInicial = this.dataSelecionadaIso();
    this.filtroDataFinal = this.dataFinalIso();
    this.onBuscar();
    // Atualiza o destaque "agora" da linha do tempo a cada 30s.
    this.relogio = setInterval(() => this.horaAtual.set(horaAtualHHmm()), 30_000);
  }

  ngOnDestroy(): void {
    this.timelineSub?.unsubscribe();
    this.destinacaoSub?.unsubscribe();
    this.patioSub?.unsubscribe();
    if (this.relogio) clearInterval(this.relogio);
  }

  onFiltroTransportadoraId(id: number | null): void {
    this.filtroTransportadoraId = id && id > 0 ? id : null;
    this.transportadoraFiltrada.set(this.filtroTransportadoraId != null);
  }

  /** Setas: um dia ou, com vários dias, o período inteiro para trás/frente. */
  mudarDia(n: number): void {
    const [inicio, fim] = [this.dataSelecionadaIso(), this.dataFinalIso()];
    const passo = n * diasDoPeriodo(inicio, fim).length;
    this.aplicarPeriodo(somarDiasIso(inicio, passo), somarDiasIso(fim, passo));
  }

  irParaHoje(): void {
    this.verDia(toIsoDateLocal(new Date()));
  }

  verDia(iso: string): void {
    this.aplicarPeriodo(iso, iso);
  }

  /** O painel sempre tem um período: vazio não é aceito. */
  onPeriodo(p: PeriodoDataSelecionado): void {
    if (p.ativo) this.aplicarPeriodo(p.dataInicial, p.dataFinal);
  }

  private aplicarPeriodo(inicio: string, fim: string): void {
    if (inicio === this.dataSelecionadaIso() && fim === this.dataFinalIso()) return;
    this.filtroDataInicial = inicio;
    this.filtroDataFinal = fim;
    // A linha do tempo recarrega pelo effect (datas); aqui só lista e CIF/FOB.
    this.dataSelecionadaIso.set(inicio);
    this.dataFinalIso.set(fim);
    this.numeroPagina.set(1);
    this.carregar();
    this.carregarKpisDestinacao();
  }

  /** Buscar a partir da barra (no celular também recolhe os filtros). */
  buscarPelaBarra(): void {
    this.filtrosAbertos.set(false);
    this.onBuscar();
  }

  onFiltroTransportadoraNome(nome: string): void {
    this.filtroTransportadoraNome = nome || '';
  }

  selecionarModalidade(ui: AgendamentoModalidadeUi): void {
    this.modalidadeUi.set(ui);
  }

  private carregarPatioAgora(): void {
    this.patioSub?.unsubscribe();
    this.patioSub = this.movimentos.resumoPortaria().subscribe({
      next: ({ noPatio, suspensos }) => this.patioAgora.set({ noPatio, suspensos }),
      // Sem resposta mostra "—": zero faria parecer que o pátio está vazio.
      error: () => this.patioAgora.set(null),
    });
  }

  private carregarTimeline(data: string, fim: string, ui: AgendamentoModalidadeUi): void {
    this.carregarPatioAgora();

    // Transportadora autenticada: backend resolve destinacão; passa id da sessão.
    // Filtro de transportadora do operador NÃO entra aqui — KPIs de vagas = janelas do pátio.
    const transportadoraId =
      this.isTransportadora && !this.isAdmin
        ? this.auth.resolveTransportadoraId()
        : null;

    this.loadingTimeline.set(true);
    this.erroTimeline.set(null);
    this.timelineSub?.unsubscribe();

    const modalidadeAtual = modalidadeApi(ui);
    const consulta$ =
      fim === data
        ? // Painel = grade completa do dia (horários lotados também aparecem).
          this.janelasApi
            .disponibilidade(data, modalidadeAtual, transportadoraId, { incluirEsgotados: true })
            .pipe(map((atual) => ({ slots: mapTimelineSlots(atual.slots ?? []), atual })))
        : this.janelasApi
            .disponibilidadePeriodo(data, fim, modalidadeAtual, transportadoraId, { painel: true })
            .pipe(
              map((dias) => {
                if (periodoSemOcupacao(dias)) {
                  throw { message: 'O servidor ainda não consulta vários dias. Escolha um dia por vez.' };
                }
                return { slots: mapTimelineDias(dias), atual: {} as Partial<JanelaDisponibilidade> };
              })
            );
    this.timelineSub = consulta$
      .pipe(finalize(() => this.loadingTimeline.set(false)))
      .subscribe({
        next: ({ slots, atual }) => {
          this.timelineSlots.set(slots);
          const soma = (f: (s: AgendamentoTimelineSlot) => number) =>
            slots.reduce((acc, s) => acc + f(s), 0);
          this.totaisDia.set({
            capacidade: atual.totalCapacidade ?? soma((s) => s.cadastrado),
            ocupadas: atual.totalOcupadas ?? soma((s) => s.agendado + s.ocupado),
            noPatio: atual.totalNoPatio ?? soma((s) => s.ocupado),
            disponiveis: atual.totalDisponiveis ?? soma((s) => s.disponiveis),
          });
          this.erroTimeline.set(null);
        },
        error: (err: { message?: string } | unknown) => {
          this.timelineSlots.set([]);
          this.totaisDia.set(TOTAIS_VAZIOS);
          const msg =
            err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
              ? err.message
              : 'Não foi possível carregar as janelas do dia.';
          this.erroTimeline.set(msg);
        },
      });
  }

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.totalCount() / this.tamanhoPagina()));
  }

  get intervaloLista(): { de: number; ate: number } {
    const total = this.totalCount();
    if (total === 0) return { de: 0, ate: 0 };
    const de = (this.numeroPagina() - 1) * this.tamanhoPagina() + 1;
    const ate = Math.min(this.numeroPagina() * this.tamanhoPagina(), total);
    return { de, ate };
  }

  onBuscar(): void {
    this.numeroPagina.set(1);
    this.carregar();
    // Ocupação das grades e KPIs de janelas acompanham a busca (novo/cancelamento/confirmação).
    this.carregarTimeline(this.dataSelecionadaIso(), this.dataFinalIso(), this.modalidadeUi());
    this.carregarKpisDestinacao();
  }

  private carregarKpisDestinacao(): void {
    if (!this.podeOperarPatio) {
      this.kpiDestinacaoCifFob.set({ cif: 0, fob: 0 });
      return;
    }
    const dias = diasDoPeriodo(this.dataSelecionadaIso(), this.dataFinalIso());
    const transportadoraId =
      this.isTransportadora && !this.isAdmin
        ? this.auth.resolveTransportadoraId()
        : this.filtroTransportadoraId;

    this.destinacaoSub?.unsubscribe();
    this.destinacaoSub = this.vagasApi.listarReservas().subscribe({
      next: (reservas) => {
        this.kpiDestinacaoCifFob.set(
          dias
            .map((dataIso) => somarDestinacaoCifFob(reservas, { dataIso, transportadoraId }))
            .reduce((t, d) => ({ cif: t.cif + d.cif, fob: t.fob + d.fob }), { cif: 0, fob: 0 })
        );
      },
      error: () => this.kpiDestinacaoCifFob.set({ cif: 0, fob: 0 }),
    });
  }

  exportarPdf(): void {
    this.executarExportacao('pdf');
  }

  exportarExcel(): void {
    this.executarExportacao('excel');
  }

  private executarExportacao(tipo: 'pdf' | 'excel'): void {
    if (!this.canVisualizar || this.exportando()) return;
    if (this.loadingTimeline() || this.loadingList()) {
      this.toast.error('Aguarde o carregamento dos dados da tela antes de exportar.');
      return;
    }

    const entrada = {
      dataLabel: this.dataSelecionadaLabel(),
      modalidadeLabel: this.modalidadeUi() === 'limpeza' ? 'Limpeza' : 'Estacionamento',
      transportadoraNome: this.filtroTransportadoraNome.trim() || null,
      busca: this.filtroBusca.trim() || null,
      kpis: {
        agendados: this.kpiAgendados(),
        disponiveis: this.kpiDisponiveis(),
        noPatio: this.patioAgora()?.noPatio ?? null,
        cif: this.kpiCifGeral(),
        fob: this.kpiFobGeral(),
      },
      slots: this.timelineSlots(),
      porDia: this.variosDias(),
      emitidoEm: new Date(),
    };

    this.exportando.set(true);
    try {
      if (tipo === 'pdf') {
        exportarPainelAgendamentosPdf(entrada);
        this.toast.success('Abra a impressão do navegador e salve como PDF.');
      } else {
        exportarPainelAgendamentosExcel(entrada);
        this.toast.success('Excel gerado.');
      }
    } catch {
      this.toast.error(
        tipo === 'pdf' ? 'Não foi possível gerar o PDF.' : 'Não foi possível gerar o Excel.'
      );
    } finally {
      this.exportando.set(false);
    }
  }

  carregar(): void {
    if (!this.canVisualizar) return;

    if (this.auth.needsEstacionamentoSelection()) {
      const msg = 'Selecione o estacionamento da sessão antes de consultar agendamentos.';
      this.erroList.set(msg);
      this.toast.error(msg);
      this.items.set([]);
      this.totalCount.set(0);
      this.jaBuscou.set(true);
      return;
    }

    this.loadingList.set(true);
    this.erroList.set(null);
    this.jaBuscou.set(true);

    this.api
      .buscar({
        busca: this.filtroBusca.trim() || undefined,
        dataInicial: this.filtroDataInicial || this.filtroDataFinal || undefined,
        dataFinal: this.filtroDataFinal || this.filtroDataInicial || undefined,
        transportadoraId: this.podeOperarPatio ? this.filtroTransportadoraId ?? undefined : undefined,
        numeroPagina: this.numeroPagina(),
        tamanhoPagina: this.tamanhoPagina(),
      })
      .subscribe({
        next: (res) => {
          this.items.set(res.items);
          this.totalCount.set(res.totalCount);
          this.loadingList.set(false);
        },
        error: (err: { message?: string } | unknown) => {
          this.loadingList.set(false);
          this.items.set([]);
          this.totalCount.set(0);
          const msg =
            err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
              ? err.message
              : 'Não foi possível carregar os agendamentos.';
          this.erroList.set(msg);
          this.toast.error(msg);
        },
      });
  }

  abrirDestinarVagas(): void {
    if (!this.podeOperarPatio) return;
    void this.router.navigateByUrl(DESTINACAO_ROUTE);
  }

  abrirNovo(): void {
    if (!this.podeCriar) {
      this.toast.error('Sem permissão para criar agendamento (agendamentos.gravar).');
      return;
    }
    this.showForm.set(true);
  }

  fecharForm(): void {
    this.showForm.set(false);
  }

  onNovoSalvo(): void {
    this.showForm.set(false);
    this.onBuscar();
  }

  podeConfirmarItem(item: AgendamentoSearchItem): boolean {
    return this.podeConfirmarEntrada && this.isStatusAgendado(item);
  }

  podeCancelarItem(item: AgendamentoSearchItem): boolean {
    return this.podeCancelar && this.isStatusAgendado(item);
  }

  emitirRecibo(item: AgendamentoSearchItem): void {
    if (!this.canVisualizar || !item?.id) return;
    if (this.gerandoReciboId() === item.id) return;

    const session = this.auth.getSessionEstacionamento();
    const estId = this.auth.resolveEstacionamentoId();
    const base = {
      id: item.id,
      placa: item.placaVeiculo,
      dataHoraAgendada: item.dataHoraEntrada,
      motoristaNome: item.nomeMotorista || '—',
      motoristaCpf: item.cpfMotorista || '',
      transportadoraNome: item.nomeTransportadora || null,
      observacao: item.observacao || null,
      estacionamentoNome:
        session?.nome?.trim() ||
        session?.razaoSocial?.trim() ||
        'Estacionamento',
      estacionamentoCnpj: session?.cnpj || null,
      enderecoLinha1: null as string | null,
      enderecoLinha2: null as string | null,
    };

    this.gerandoReciboId.set(item.id);
    const loadEndereco$ =
      estId && estId > 0
        ? this.estacionamentoService.obterPorId(estId, session?.codExportacao).pipe(
            map((det) => {
              if (!det) return base;
              const end = det.enderecos?.[0] as
                | {
                    logradouro?: string;
                    numero?: string;
                    bairro?: string;
                    cidade?: string;
                    estado?: string;
                    uf?: string;
                    cep?: string;
                  }
                | undefined;
              const linha1 = end
                ? [end.logradouro, end.numero].filter(Boolean).join(', ')
                : '';
              const linha2 = end
                ? [end.bairro, end.cidade, end.estado || end.uf, end.cep]
                    .filter(Boolean)
                    .join(' - ')
                : '';
              return {
                ...base,
                estacionamentoNome:
                  det.pessoa?.nomeFantasia?.trim() ||
                  det.pessoa?.nomeRazaoSocial?.trim() ||
                  det.descricao?.trim() ||
                  base.estacionamentoNome,
                estacionamentoCnpj: det.pessoa?.cnpj || base.estacionamentoCnpj,
                enderecoLinha1: linha1 || null,
                enderecoLinha2: linha2 || null,
              };
            }),
            catchError(() => of(base))
          )
        : of(base);

    loadEndereco$.pipe(finalize(() => this.gerandoReciboId.set(null))).subscribe({
      next: (dados) => {
        try {
          baixarPdfReciboAgendamento(dados);
          this.toast.success('Recibo gerado.');
        } catch {
          this.toast.error('Não foi possível gerar o recibo PDF.');
        }
      },
      error: () => this.toast.error('Não foi possível gerar o recibo PDF.'),
    });
  }

  confirmarEntrada(item: AgendamentoSearchItem): void {
    if (!this.podeConfirmarItem(item)) return;
    if (!item.id || item.id <= 0) {
      this.toast.error('Agendamento sem id válido para confirmar a entrada.');
      return;
    }
    const pergunta = `Confirmar entrada do veículo ${this.formatPlaca(item.placaVeiculo)} no pátio?`;
    this.entradaAgendadaAvisos.confirmar(item.id, pergunta).subscribe((ok) => {
      if (!ok) return;
      this.api.confirmarEntrada(item.id).subscribe({
        next: (res) => {
          if (!res.success) {
            if (!res.toastShown) {
              this.toast.error(res.message || 'Não foi possível confirmar a entrada.');
            }
            this.onBuscar();
            return;
          }
          this.toast.success(res.message || 'Entrada confirmada.');
          this.onBuscar();
        },
        error: (err: unknown) => this.toast.error(mensagemErroApi(err, 'Não foi possível confirmar a entrada.')),
      });
    });
  }

  cancelar(item: AgendamentoSearchItem): void {
    if (!this.podeCancelarItem(item)) return;
    if (!item.id || item.id <= 0) {
      this.toast.error('Agendamento sem id válido para cancelar.');
      return;
    }
    const ref = this.dialog.open(CadastroConfirmDialogComponent, {
      width: '420px',
      maxWidth: '96vw',
      autoFocus: 'dialog',
      panelClass: 'cad-confirm-dialog-panel',
      data: {
        titulo: 'Cancelar agendamento',
        mensagem: `Cancelar o agendamento de ${this.formatPlaca(item.placaVeiculo)}?`,
        confirmLabel: 'Cancelar agendamento',
        confirmColor: 'warn',
      } satisfies CadastroConfirmDialogData,
    });
    ref.afterClosed().subscribe((ok) => {
      if (!ok) return;
      this.api.cancelar(item.id).subscribe({
        next: (res) => {
          if (!res.success) {
            if (!res.toastShown) {
              this.toast.error(res.message || 'Não foi possível cancelar.');
            }
            this.onBuscar();
            return;
          }
          this.toast.success(res.message || 'Agendamento cancelado.');
          this.onBuscar();
        },
        error: (err: unknown) => this.toast.error(mensagemErroApi(err, 'Não foi possível cancelar.')),
      });
    });
  }

  irParaPagina(p: number): void {
    if (p < 1 || p > this.totalPaginas) return;
    this.numeroPagina.set(p);
    this.carregar();
  }

  statusLabel(value: AgendamentoSearchItem['status']): string {
    return entradaSaidaStatusLabel(value) || '—';
  }

  formatPlaca(placa: string | null | undefined): string {
    return formatPlacaDisplay(placa) || placa || '—';
  }

  formatCelularMotorista(raw: string | null | undefined): string {
    const digits = String(raw ?? '').replace(/\D/g, '');
    if (digits.length < 10) return '—';
    return formatTelefone(digits);
  }

  formatDateTime(iso: string | null | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('pt-BR');
  }

  private isStatusAgendado(item: AgendamentoSearchItem): boolean {
    return parseEntradaSaidaStatus(item.status) === EntradaSaidaStatus.Agendado;
  }

}
