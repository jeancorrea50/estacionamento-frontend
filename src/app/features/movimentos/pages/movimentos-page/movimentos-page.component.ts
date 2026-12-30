import {
  Component,
  LOCALE_ID,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { CommonModule, formatDate } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { EntradaSaidaService } from '../../entrada-saida/entrada-saida.service';
import { EntradaAgendadaAvisosService } from '../../services/entrada-agendada-avisos.service';
import { MovimentoService } from '../../entrada-saida/movimento.service';
import { PATIO_ENTRADA_SAIDA_ROUTE } from '../../../patio/patio-rotas';
import {
  EntradaSaidaFiltro,
  EntradaSaidaOutput,
  EntradaSaidaPagedResult,
  EntradaSaidaSearchOutput,
  EntradaSaidaSuspensaoOutput,
  EntradaSaidaStatus,
  entradaSaidaStatusLabel,
  ModoRecibo,
  parseEntradaSaidaStatus,
  TipoTarifaEstacionamento
} from '../../models/entrada-saida.models';
import { ToastService } from '../../../../core/api/services/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import { ApiError } from '../../../../core/api/models';
import type { DecisaoPlaca } from '../../components/placa-lida-dialog/placa-lida.util';
import { abrirConfirmacaoCadastro } from '../../../cadastro/components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';
import { AvisoPassagemComponent } from '../../components/aviso-passagem/aviso-passagem.component';
import { AvisoPassagemService } from '../../components/aviso-passagem/aviso-passagem.service';
import { ConexaoService } from '../../../leitura-placas/conexao.service';
import { FilaLeituras } from '../../../leitura-placas/fila-leituras';
import { FaixaConexaoComponent } from '../../components/faixa-conexao/faixa-conexao.component';
import { PortariaCamerasComponent } from '../../components/portaria-cameras/portaria-cameras.component';
import {
  SaidaPagamentoDialogComponent,
  type SaidaPagamentoDialogResult
} from '../../components/saida-pagamento-dialog/saida-pagamento-dialog.component';
import { AgGridAngular } from 'ag-grid-angular';
import type {
  ColDef,
  GridApi,
  GridOptions,
  GridReadyEvent,
  ICellRendererParams,
  IsFullWidthRowParams,
  RowClickedEvent,
  SortChangedEvent
} from 'ag-grid-community';
import {
  GTS_GRID_DEFAULT_COL_DEF,
  GTS_GRID_SERVER_COL_DEF,
  gtsActionsColumn,
  gtsDash,
  gtsEscapeHtml,
  gtsGridOptions,
  gtsPillColumn,
  gtsPostSortKeepDetails,
  gtsZebraPorRegistro,
  gtsServerPagedGridOptions,
  injectGtsGridTheme,
  type GtsPill
} from '../../../../shared/grid';
import {
  TelefoneFormatDirective,
  formatTelefone
} from '../../../cadastro/directives/telefone-format.directive';
import { TransportadoraService } from '../../../cadastro/services/transportadora.service';
import { MotoristaService } from '../../../cadastro/services/motorista.service';
import { formatPlacaDisplay, normalizePlaca, placaCompleta } from '../../../cadastro/utils/placa-br';
import { Observable, Subject, Subscription, forkJoin, fromEvent, map, of, switchMap, throwError } from 'rxjs';
import { auditTime, catchError, filter, finalize, skip, take, takeUntil, tap } from 'rxjs/operators';
import { EntradaSaidaPostInput } from '../../models/entrada-saida.models';
import { SignalrDashboardService } from '../../../../core/services/signalr-dashboard.service';
import { PortariaAlertasStore } from '../../services/portaria-alertas.store';
import { MovimentacaoAtualizadaItem } from '../../../../core/models/dashboard.models';
import {
  datetimeLocalInputToApiIso,
  formatDateTimeInTimeZone,
  toDateTimeLocalInputValueInTimeZone,
  toLocalIsoDateTime
} from '../../../../shared/utils/local-iso-datetime';
import { EstacionamentoConfiguracaoService } from '../../../configuracoes/services/estacionamento-configuracao.service';
import { EstacionamentoService } from '../../../cadastro/services/estacionamento.service';
import { mapBuscarPorPlacaParaRegistroRapido, extrairMotoristasVinculados } from '../../mappers/entrada-saida-buscar-por-placa.mapper';
import { EntradaSaidaMotoristaVinculoItem } from '../../models/entrada-saida-buscar-por-placa.models';
import {
  mapearTipoCargaParaEnum as toTipoCargaEnum,
  TIPO_CARGA_LABELS,
  tipoCargaLabel
} from '../../../../shared/models/tipo-carga';
import { FaturaService } from '../../../financeiro/services/fatura.service';
import { ModalidadeRecebimento } from '../../../financeiro/models/fatura.models';
import {
  formatarBrl,
  parseBrl
} from '../../../financeiro/pages/faturamento-page/config-cobranca/config-cobranca-moeda.util';
import {
  calcularQuantidadeUnidades,
  calcularTotalDiarias
} from '../../utils/calcular-diarias';
import { MovimentosFiltrosPanelComponent } from './movimentos-filtros-panel/movimentos-filtros-panel.component';
import {
  MovimentosFiltrosAvancados,
  criarDataHoje,
  criarFiltrosAvancadosVazios,
  toIsoDateTimeEnd,
  toIsoDateTimeStart
} from './movimentos-filtros.util';
import {
  exportacaoExigeEntradaReal,
  montarFiltroMovimentacoesExportacao,
  rotulosFiltroMovimentacoesExportacao,
} from './movimentos-exportacao.util';
import { MovimentacaoRelatorioService } from '../../../patio/services/movimentacao-relatorio.service';
import { MovimentacaoRelatorioPdfService } from '../../../patio/services/movimentacao-relatorio-pdf.service';
import { ReciboPdfService } from '../../recibo/recibo-pdf.service';
import { isModalidadeFaturamento } from '../../recibo/recibo-pdf.helpers';
import type {
  MovimentacaoRelatorioFiltro,
  MovimentacaoRelatorioOutput
} from '../../../patio/pages/movimentacao-relatorio/movimentacao-relatorio.types';
import { ResponsavelFaturamentoLookupFieldComponent } from '../../../cadastro/components/responsavel-faturamento-lookup-field/responsavel-faturamento-lookup-field.component';
import { ResponsavelFaturamentoService } from '../../../cadastro/services/responsavel-faturamento.service';
import { StatusConfiguracaoCobranca } from '../../../financeiro/models/configuracao-cobranca.models';
import { ConfiguracaoCobrancaService } from '../../../financeiro/services/configuracao-cobranca.service';
import { filtrarItensEntradaReal } from '../../../patio/pages/movimentacao-relatorio/movimentacao-relatorio-pdf.helpers';
import {
  KPI_TENDENCIA_VAZIA,
  KpiTendencia,
  sparklineArea,
  sparklineLinha,
  tendenciaDaSerie
} from './kpi-tendencia.util';
import { CampoDataComponent } from '../../../../shared/ui/campo-data/campo-data.component';
import { gtsPlacaRenderer } from '../../../../shared/grid/gts-grid-placa.renderer';
import { PlacaComponent } from '../../../../shared/ui/placa/placa.component';
import { CabecalhoPaginaComponent } from '../../../../shared/ui/cabecalho-pagina/cabecalho-pagina.component';
import { desenharPlaca } from '../../../../shared/ui/placa/placa.util';
import { DadosObrigatoriosEntrada, type ParametrosEntrada } from '../../../configuracoes/models/parametros-entrada.models';
import { ParametrosEntradaService } from '../../../configuracoes/services/parametros-entrada.service';
import { FilaDecisoesComponent, UltimasPassagensComponent } from '../../components/portaria-cameras/portaria-leituras.component';
import { CampoBuscaComponent } from '../../../../shared/ui/campo-busca/campo-busca.component';

type PermanenciaAcao = 'suspender' | 'retornar' | 'finalizar';
type StatusMonitoramento = 'entrada' | 'saida' | 'aberto';
type MovimentosViewMode = 'portaria' | 'operacao';
type FiltroResumoChip = 'noPatio' | 'suspensos' | 'entradasHoje' | 'agendados' | 'todos';

const CONTAGENS_CHIPS_VAZIAS: Readonly<Record<FiltroResumoChip, number | null>> = {
  noPatio: null,
  suspensos: null,
  entradasHoje: null,
  agendados: null,
  todos: null
};
type MovimentosListaSortCol =
  | 'placa'
  | 'motorista'
  | 'transportadora'
  | 'entrada'
  | 'saida'
  | 'status'
  | 'acordo';

/** Item do hub `movimentacaoAtualizada` já normalizado para a UI. */
interface MovimentacaoTempoRealVm {
  /** Guid do hub (ou fallback estável por índice). */
  id: string;
  horario: string;
  /** Epoch ms para ordenação (mais recente primeiro). */
  horarioSortMs: number;
  placa: string;
  motorista: string;
  transportadora: string;
  status: StatusMonitoramento;
  statusLabel: string;
  dataHoraEntrada: string;
  dataHoraSaida: string | null;
}

interface MonitoramentoItemVm {
  id: string;
  data: string;
  horario: string;
  placa: string;
  motorista: string;
  transportadora: string;
  status: StatusMonitoramento;
  statusLabel: string;
}

interface AlertaItemVm {
  id: string;
  titulo: string;
  /** Quando a descrição é "Placa X - transportadora": a placa vai desenhada. */
  placa: string | null;
  descricao: string;
  tempoRelativo: string;
}

/** Linha de detalhe (full width) abaixo do movimento: histórico de suspensões. */
interface HistoricoDetalheRow {
  __detalhe: true;
  id: string;
  linhas: string[];
}

type HistoricoGridRow = EntradaSaidaSearchOutput | HistoricoDetalheRow;

function ehDetalheHistorico(row: HistoricoGridRow | null | undefined): row is HistoricoDetalheRow {
  return !!row && '__detalhe' in row;
}

/** Movimento da linha da grade (null na linha de detalhe). */
function movimentoDaLinha(row: HistoricoGridRow | null | undefined): EntradaSaidaSearchOutput | null {
  return row && !ehDetalheHistorico(row) ? row : null;
}

/** colId da grade → coluna de ordenação enviada à API. */
const HISTORICO_SORT_COLS: Readonly<Record<string, MovimentosListaSortCol>> = {
  placa: 'placa',
  motorista: 'motorista',
  transportadora: 'transportadora',
  entrada: 'entrada',
  saida: 'saida',
  status: 'status',
  acordo: 'acordo'
};

const MONITOR_STATUS_TONE: Readonly<Record<StatusMonitoramento, GtsPill['tone']>> = {
  entrada: 'success',
  saida: 'danger',
  aberto: 'warning'
};

@Component({
  selector: 'app-movimentos-page',
  standalone: true,
  imports: [CampoBuscaComponent, 
    CabecalhoPaginaComponent,
    FilaDecisoesComponent,
    PlacaComponent,
    UltimasPassagensComponent,
    CampoDataComponent,
    CommonModule,
    FormsModule,
    PortariaCamerasComponent,
    FaixaConexaoComponent,
    AvisoPassagemComponent,
    TelefoneFormatDirective,
    MovimentosFiltrosPanelComponent,
    AgGridAngular,
    ResponsavelFaturamentoLookupFieldComponent
  ],
  templateUrl: './movimentos-page.component.html',
  styleUrls: ['./movimentos-page.component.scss']
})
export class MovimentosPageComponent implements OnInit, OnDestroy {
  private readonly entradaSaidaService = inject(EntradaSaidaService);
  private readonly movimentoService = inject(MovimentoService);
  private readonly entradaAgendadaAvisos = inject(EntradaAgendadaAvisosService);
  private readonly signalrDashboardService = inject(SignalrDashboardService);
  private readonly portariaAlertas = inject(PortariaAlertasStore);
  private readonly parametrosEntradaService = inject(ParametrosEntradaService);
  private readonly transportadoraService = inject(TransportadoraService);
  private readonly motoristaService = inject(MotoristaService);
  private readonly toast = inject(ToastService);
  private readonly avisoPassagem = inject(AvisoPassagemService);
  private readonly auth = inject(AuthService);
  private readonly sessionAccess = inject(SessionAccessService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly movimentacaoRelatorio = inject(MovimentacaoRelatorioService);
  private readonly movimentacaoRelatorioPdf = inject(MovimentacaoRelatorioPdfService);
  private readonly reciboPdf = inject(ReciboPdfService);
  private readonly estacionamentoConfig = inject(EstacionamentoConfiguracaoService);
  private readonly estacionamentoService = inject(EstacionamentoService);
  private readonly dialog = inject(MatDialog);
  private readonly faturaService = inject(FaturaService);

  /** Fuso de Gerenciamento → Horário (`America/Cuiaba`, etc.). */
  readonly timeZoneId = signal<string | null>(null);
  readonly fila = inject(FilaLeituras);
  private readonly conexao = inject(ConexaoService);
  /** Hora da última resposta do servidor, só enquanto está sem conexão. */
  readonly numerosDe = computed(() => {
    const quando = this.conexao.ultimoContato();
    if (this.conexao.estado() !== 'sem' || quando === null) return '';
    const timeZone = this.timeZoneId()?.trim() || undefined;
    return new Date(quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone });
  });
  /** Tolerância (min) de Configuração Valores do estacionamento. */
  readonly minutosToleranciaPermanencia = signal<number | null>(null);

  /** Operação (movimentações) → `/api/Movimento`; portaria → `/api/EntradaSaida`. */
  private get service(): EntradaSaidaService {
    return this.viewMode() === 'operacao' ? this.movimentoService : this.entradaSaidaService;
  }

  /** Acesso derivado do payload `menus` do login (não do claim JWT `permission`). */
  get canVisualizar(): boolean {
    return this.sessionAccess.canAccessRoute(this.router.url);
  }

  /**
   * Perfil Transportadora: consulta + recibo apenas (sem Suspender/Saída/registro operacional).
   */
  get podeAcoesOperacionaisPatio(): boolean {
    return !this.auth.isTransportadoraRole();
  }

  get isPerfilTransportadora(): boolean {
    return this.auth.isTransportadoraRole();
  }

  get canGravar(): boolean {
    return this.canVisualizar && this.podeAcoesOperacionaisPatio;
  }

  get canAlterar(): boolean {
    return this.canVisualizar && this.podeAcoesOperacionaisPatio;
  }

  /** O servidor também confere. */
  get canExcluir(): boolean {
    return this.canVisualizar && this.auth.isAdmin();
  }

  private readonly viewMode = signal<MovimentosViewMode>('portaria');
  readonly isOperacaoView = computed(() => this.viewMode() === 'operacao');
  readonly isPortariaView = computed(() => this.viewMode() === 'portaria');

  readonly filtroResumoChip = signal<FiltroResumoChip>('noPatio');
  readonly resumoMovimentoId = signal<number | null>(null);
  readonly resumoDetalhe = signal<EntradaSaidaOutput | null>(null);
  readonly resumoLoading = signal(false);
  readonly suspensaoHistoricoPorMovimento = signal<Record<number, EntradaSaidaSuspensaoOutput[]>>({});
  readonly permanenciaProcessandoId = signal<number | null>(null);
  readonly sortCol = signal<MovimentosListaSortCol>('entrada');
  readonly sortDir = signal<'Asc' | 'Desc'>('Desc');

  readonly registrosLista = computed(() => this.ordenarRegistros(this.registros()));

  readonly registrosExibidos = computed(() => {
    const items = this.registros();
    const chip = this.filtroResumoChip();
    const excedente = this.filtrosAvancados().excedente;
    let filtered = items;
    if (chip === 'suspensos') {
      filtered = items.filter((item) => this.estaSuspenso(item));
    } else if (chip === 'agendados') {
      filtered = items.filter(
        (item) => parseEntradaSaidaStatus(item.status) === EntradaSaidaStatus.Agendado
      );
    } else if (chip === 'entradasHoje') {
      // Entrada real do dia — Agendado/Cancelado não contam como entrada no pátio.
      filtered = items.filter(
        (item) => this.isEntradaHoje(item.dataHoraEntrada) && this.contaComoEntradaReal(item.status)
      );
    }
    // Fallback local se a API ainda não filtrar por ehExcedente.
    if (excedente === 'sim') {
      filtered = filtered.filter((item) => item.ehExcedente === true);
    } else if (excedente === 'nao') {
      filtered = filtered.filter((item) => item.ehExcedente !== true);
    }
    return this.ordenarRegistros(filtered);
  });

  /** Totais dos chips (GET `/api/Movimento` do pátio); null = ainda sem resposta ou falha. */
  readonly contagensChips = signal<Readonly<Record<FiltroResumoChip, number | null>>>(
    CONTAGENS_CHIPS_VAZIAS
  );
  private contagensChipsSub: Subscription | null = null;

  /** Limite para textos livres no registro rápido (nome, razão social, observação etc.). */
  readonly registroRapidoMaxTexto = 100;
  /** Limite visual para telefone com máscara BR `(00) 00000-0000` (15 caracteres). */
  readonly registroRapidoMaxTelefone = 15;

  /** KPIs e monitoramento reativos ao hub (zoneless). */
  private readonly dashboardTempoReal = this.signalrDashboardService.dashboardAtualizado;
  /**
   * Snapshot HTTP do pátio da sessão (JWT / X-Empresa-Id).
   * Usado quando o hub não envia itens escopados (broadcast global).
   */
  private readonly monitoramentoHttpSeed = signal<MovimentacaoTempoRealVm[]>([]);
  private readonly cancelarMonitoramentoPortaria$ = new Subject<void>();
  /** Lista ao vivo da portaria: com pátio selecionado, HTTP do pátio é a fonte da verdade (hub não mistura outros pátios). */
  private readonly movimentacoesTempoReal = computed(() => {
    const sessionId = this.auth.resolveEstacionamentoId();
    const fromHttp = this.monitoramentoHttpSeed();

    if (this.isPortariaView() && sessionId != null && sessionId > 0) {
      return fromHttp;
    }

    const fromHub = this.signalrDashboardService
      .movimentacoes()
      .map((item, index) => this.mapMovimentacaoHubParaVm(item, index))
      .filter((item): item is MovimentacaoTempoRealVm => item != null);

    const byId = new Map<string, MovimentacaoTempoRealVm>();
    for (const item of fromHttp) {
      byId.set(item.id, item);
    }
    for (const item of fromHub) {
      byId.set(item.id, item);
    }

    return [...byId.values()].sort((a, b) => b.horarioSortMs - a.horarioSortMs);
  });

  private movimentoNoHubEm = 0;
  private monitoramentoCarregadoEm = 0;
  /**
   * O hub não informa o pátio, então a portaria não usa os dados dele; usa o evento só como aviso
   * de que houve movimento. No máximo uma recarga a cada 10 s, e nenhuma com a aba escondida.
   */
  private readonly movimentoNoHubSub = toObservable(this.signalrDashboardService.movimentacoes)
    .pipe(
      skip(1),
      tap(() => (this.movimentoNoHubEm = Date.now())),
      auditTime(10_000),
      // A tela já recarregou depois do aviso (ex.: entrada feita aqui mesmo).
      filter(() => this.monitoramentoCarregadoEm < this.movimentoNoHubEm),
      switchMap(() =>
        document.hidden
          ? fromEvent(document, 'visibilitychange').pipe(filter(() => !document.hidden), take(1))
          : of(null)
      ),
      takeUntilDestroyed()
    )
    .subscribe(() => {
      if (this.canVisualizar && this.isPortariaView()) this.carregarMonitoramentoDoPatio();
    });

  filtro = { descricao: '', somenteEmAberto: true };
  /** Filtros avançados do painel (AND com busca rápida / chips). */
  readonly filtrosAvancados = signal<MovimentosFiltrosAvancados>(criarFiltrosAvancadosVazios());

  /** Histórico via HTTP `/EntradaSaida` — signals para UI zoneless atualizar ao clicar Buscar. */
  readonly registros = signal<EntradaSaidaSearchOutput[]>([]);
  readonly numeroPagina = signal(1);
  readonly tamanhoPagina = signal(20);
  readonly totalCount = signal(0);
  readonly loading = signal(false);
  /** Exportação PDF/Excel via MovimentacaoRelatorio. */
  readonly exportando = signal(false);
  readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.totalCount() / this.tamanhoPagina()))
  );

  permanenciaOpen = signal(false);
  permanenciaAcao: PermanenciaAcao = 'suspender';
  registroSelecionado = signal<EntradaSaidaOutput | null>(null);
  permanenciaDataHora = '';
  /** Valor unitário (hora ou diária — config ou digitado). */
  saidaValorDiaria = signal<number | null>(null);
  /** Valor unitário formatado pt-BR. */
  saidaValorDiariaTexto = signal('');
  /** Quantidade de unidades cobradas (horas ou diárias). */
  saidaQuantidadeDiarias = signal(1);
  /** Tipo de tarifa da cobrança: 1=Hora, 2=Diaria. */
  saidaTipoTarifa = signal<TipoTarifaEstacionamento | null>(null);
  /** Tipo de cobrança exibido (Avulso | Faturado). */
  saidaTipoCobranca = signal('Avulso');
  /** Total do recibo = unitário × quantidade. */
  saidaValor = signal<number | null>(null);
  saidaValorBloqueado = signal(false);
  saidaValorLoading = signal(false);
  saidaProcessando = signal(false);
  /** Quando true, o total veio da API e não é recalculado na tela. */
  private saidaValorDefinidoPelaApi = false;

  readonly saidaLabelValorUnitario = computed(() =>
    this.saidaTipoTarifa() === 1 ? 'Valor da hora' : 'Valor da diária'
  );
  readonly saidaLabelQuantidade = computed(() =>
    this.saidaTipoTarifa() === 1 ? 'Quantidade de horas' : 'Quantidade de diárias'
  );
  readonly saidaLabelTipoTarifa = computed(() => {
    const tipo = this.saidaTipoTarifa();
    if (tipo === 1) return 'Por hora';
    if (tipo === 2) return 'Por diária';
    return null;
  });
  readonly saidaHintCobranca = computed(() => {
    const unidade = this.saidaTipoTarifa() === 1 ? 'hora' : 'diária';
    const plural = this.saidaTipoTarifa() === 1 ? 'horas' : 'dias';
    const tolerancia = this.minutosToleranciaPermanencia();
    const trechoTolerancia =
      tolerancia != null && tolerancia > 0
        ? ` Tolerância de ${tolerancia} min sem cobrança.`
        : '';
    if (this.saidaQuantidadeDiarias() === 0 && tolerancia != null && tolerancia > 0) {
      return `Permanência dentro da tolerância de ${tolerancia} min. Total R$ 0,00.`;
    }
    if (this.saidaValorBloqueado()) {
      return `Tarifa por ${unidade} definida pela configuração. O total é ${unidade} × ${plural} desde a entrada.${trechoTolerancia}`;
    }
    return `Informe o valor da ${unidade}. O total (${unidade} × ${plural}) será enviado no recibo.${trechoTolerancia}`;
  });
  /** Pré-visualização do recibo PDF (object URL sanitizado). */
  readonly reciboPreviewOpen = signal(false);
  readonly reciboPreviewUrl = signal<SafeResourceUrl | null>(null);
  readonly reciboPreviewFileName = signal('recibo.pdf');
  private reciboPreviewBlob: Blob | null = null;
  private reciboPreviewObjectUrl: string | null = null;
  /** Confirmação "imprimir recibo?" centralizada na tabela de histórico. */
  readonly reciboConfirmOpen = signal(false);
  readonly reciboConfirmMensagem = signal('Deseja visualizar o recibo agora?');
  private reciboConfirmResolver: ((aceitar: boolean) => void) | null = null;
  /** Id do movimento com download de recibo em andamento. */
  readonly reciboBaixandoId = signal<number | null>(null);
  /** Id/transportadora do movimento em aberto no registro rápido (para recibo). */
  registroRapidoEntradaId = 0;
  /** Id do agendamento da placa digitada; vale só com `placaComAgendamentoPendente`. */
  private agendamentoPendenteId = 0;
  private registroRapidoTransportadoraId = 0;

  // ─── Quem paga (fatura) na entrada ────────────────────────────────────
  // Vem do agendamento (destinação) ou da regra de cobrança; o X libera para trocar.
  readonly entradaPagadorId = signal<number | null>(null);
  readonly entradaPagadorNome = signal('');
  readonly entradaPagadorBloqueado = signal(false);
  readonly entradaPagadorOrigem = signal<'agendamento' | 'cobranca' | 'manual' | null>(null);
  private readonly configuracaoCobrancaService = inject(ConfiguracaoCobrancaService);
  private readonly responsavelFaturamentoService = inject(ResponsavelFaturamentoService);
  processandoRegistroRapido = signal(false);
  buscandoPlacaRegistroRapido = false;
  camposBloqueadosPorPlaca = false;
  existeEntradaEmAbertoPorPlaca = false;
  /** Placa possui agendamento no pátio (entrada converte o agendamento). */
  placaComAgendamentoPendente = false;
  /** Movimento em aberto da placa consultada está com permanência suspensa. */
  registroRapidoSuspenso = false;
  alertaAcordoRegistroRapido = '';
  alertaAcordoExcedente = false;
  buscandoMotoristaPorCpf = false;
  motoristaAutoPreenchidoPorCpf = false;
  buscandoTransportadoraPorCnpj = false;
  transportadoraAutoPreenchidaPorCnpj = false;
  /** Modal: escolher motorista quando a placa tem mais de um vínculo. */
  readonly showSelecionarMotoristaPlaca = signal(false);
  motoristasVinculadosPlaca: EntradaSaidaMotoristaVinculoItem[] = [];
  private entradaPendenteSelecaoMotorista: EntradaSaidaOutput | null = null;
  private ultimaConsultaCpfRegistroRapido = '';
  private consultaCpfSequencia = 0;
  private ultimaConsultaCnpjRegistroRapido = '';
  private consultaCnpjSequencia = 0;
  private ultimaPlacaConsultadaRegistroRapido = '';
  /** Cancela GET valor-estacionamento ao fechar/reabrir o modal (evita corrida). */
  private readonly cancelarValorEstacionamento$ = new Subject<void>();
  /** Cancela busca de veículos em aberto no modal de saída. */
  private readonly cancelarSaidaModalLista$ = new Subject<void>();
  registroRapido = {
    placa: '',
    motorista: '',
    motoristaCpf: '',
    motoristaTelefone: '',
    transportadoraRazaoSocial: '',
    transportadoraCnpj: '',
    transportadoraResponsavelNome: '',
    transportadoraResponsavelTelefone: '',
    tipoCarga: '',
    observacao: ''
  };

  /** Opções do enum `TipoCarga` do backend (Seca, Refrigerada, …). */
  readonly tipoCargaOpcoes = TIPO_CARGA_LABELS;

  /** Modal portaria: registrar entrada. */
  readonly entradaModalOpen = signal(false);
  readonly entradaPelaCamera = signal(false);
  private readonly parametrosEntrada = signal<ParametrosEntrada | null>(null);
  /** Configurações → Parâmetros. Sem resposta do servidor, pede o cadastro completo, como sempre foi. */
  readonly motoristaObrigatorio = computed(
    () => this.parametrosEntrada()?.dadosObrigatoriosEntrada !== DadosObrigatoriosEntrada.SomentePlaca
  );
  /** Modal portaria: lista de veículos em aberto para saída. */
  readonly saidaModalOpen = signal(false);
  readonly saidaModalLoading = signal(false);
  readonly saidaModalItens = signal<EntradaSaidaSearchOutput[]>([]);
  readonly saidaModalPagina = signal(1);
  readonly saidaModalPageSize = 10;
  readonly saidaModalSelecionadoId = signal<number | null>(null);
  readonly saidaModalFiltroTipo = signal<string | null>(null);
  readonly saidaFiltrosVisiveis = signal(true);
  readonly saidaModalBusca = signal('');

  readonly saidaModalFiltrados = computed(() => {
    const qRaw = this.saidaModalBusca().trim();
    const q = qRaw.toLowerCase();
    const qPlaca = normalizePlaca(qRaw);
    const tipo = this.saidaModalFiltroTipo();
    return this.saidaModalItens().filter((item) => {
      if (tipo) {
        const key = this.chaveTipoVeiculoSaida(item);
        if (key !== tipo) return false;
      }
      if (!q) return true;
      const placaNorm = normalizePlaca(item.placaVeiculo);
      if (qPlaca && placaNorm.includes(qPlaca)) return true;
      const hay = [item.placaVeiculo, item.nomeMotorista, item.nomeTransportadora, item.tipoVeiculo]
        .map((v) => String(v ?? '').toLowerCase())
        .join(' ');
      return hay.includes(q);
    });
  });

  /** Itens após busca textual (sem chip de tipo) — base dos contadores. */
  readonly saidaModalAposBusca = computed(() => {
    const qRaw = this.saidaModalBusca().trim();
    const q = qRaw.toLowerCase();
    const qPlaca = normalizePlaca(qRaw);
    if (!q) return this.saidaModalItens();
    return this.saidaModalItens().filter((item) => {
      const placaNorm = normalizePlaca(item.placaVeiculo);
      if (qPlaca && placaNorm.includes(qPlaca)) return true;
      const hay = [item.placaVeiculo, item.nomeMotorista, item.nomeTransportadora, item.tipoVeiculo]
        .map((v) => String(v ?? '').toLowerCase())
        .join(' ');
      return hay.includes(q);
    });
  });

  readonly saidaModalTotalFiltrado = computed(() => this.saidaModalFiltrados().length);

  readonly saidaModalTotalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.saidaModalTotalFiltrado() / this.saidaModalPageSize))
  );

  readonly saidaModalPaginaItens = computed(() => {
    const page = this.saidaModalPagina();
    const size = this.saidaModalPageSize;
    const start = (page - 1) * size;
    return this.saidaModalFiltrados().slice(start, start + size);
  });

  readonly saidaModalMostrandoDe = computed(() => {
    if (this.saidaModalTotalFiltrado() === 0) return 0;
    return (this.saidaModalPagina() - 1) * this.saidaModalPageSize + 1;
  });

  readonly saidaModalMostrandoAte = computed(() =>
    Math.min(this.saidaModalPagina() * this.saidaModalPageSize, this.saidaModalTotalFiltrado())
  );

  readonly saidaModalChips = computed(() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const item of this.saidaModalAposBusca()) {
      const key = this.chaveTipoVeiculoSaida(item);
      if (!key) continue;
      const label = this.labelTipoVeiculoSaida(item) || key;
      const cur = counts.get(key);
      if (cur) cur.count += 1;
      else counts.set(key, { label, count: 1 });
    }
    return [...counts.entries()]
      .map(([key, v]) => ({ key, label: v.label, count: v.count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));
  });

  readonly saidaModalTotalBusca = computed(() => this.saidaModalAposBusca().length);

  readonly saidaModalPaginasVisiveis = computed(() => {
    const total = this.saidaModalTotalPaginas();
    const current = this.saidaModalPagina();
    const pages: number[] = [];
    const window = 4;
    let start = Math.max(1, current - Math.floor(window / 2));
    let end = Math.min(total, start + window - 1);
    start = Math.max(1, end - window + 1);
    for (let p = start; p <= end; p++) pages.push(p);
    return pages;
  });

  ngOnInit(): void {
    const dataView = this.route.snapshot.data['movimentosView'] as MovimentosViewMode | undefined;
    if (dataView === 'operacao' || dataView === 'portaria') {
      this.viewMode.set(dataView);
    }
    if (!this.canVisualizar) return;
    this.carregarFusoPatio();
    void this.signalrDashboardService.connect();
    if (this.viewMode() === 'operacao') {
      this.aplicarFiltroResumo('noPatio');
    } else {
      this.carregarParametrosEntrada();
      this.carregarMonitoramentoDoPatio();
    }
  }

  private carregarParametrosEntrada(): void {
    this.parametrosEntradaService.obter().subscribe({
      next: (p) => this.parametrosEntrada.set(p),
      error: () => undefined
    });
  }

  placaDesenhada(placa: string): boolean {
    return desenharPlaca(placa).modelo !== 'outra';
  }

  /** Fuso do pátio para exibir as datas. A tolerância só é buscada ao abrir a saída, que é onde ela é usada. */
  private carregarFusoPatio(): void {
    this.estacionamentoConfig
      .obterAtual()
      .pipe(catchError(() => of(null)))
      .subscribe((config) => {
        const tz = config?.timeZoneId?.trim();
        if (tz) this.timeZoneId.set(tz);
      });
  }

  /**
   * Atualiza fuso + tolerância do pátio (sempre refetch ao abrir saída,
   * para respeitar Configuração Valores do cadastro).
   */
  private garantirFusoPatio(): Observable<string | null> {
    return this.estacionamentoConfig.obterAtual().pipe(
      catchError(() => of(null)),
      switchMap((config) => {
        const tz = config?.timeZoneId?.trim();
        if (tz) this.timeZoneId.set(tz);

        const tolConfig = config?.minutosToleranciaPermanencia;
        if (tolConfig != null && Number.isFinite(Number(tolConfig)) && Number(tolConfig) >= 0) {
          this.minutosToleranciaPermanencia.set(Math.trunc(Number(tolConfig)));
          return of(this.timeZoneId());
        }

        // Fallback: Configuração Valores no cadastro do estacionamento.
        const estId = this.estacionamentoIdDaSessao();
        if (estId == null || estId <= 0) {
          this.minutosToleranciaPermanencia.set(0);
          return of(this.timeZoneId());
        }
        return this.estacionamentoService.obterPorId(estId).pipe(
          catchError(() => of(null)),
          tap((est) => {
            const tolCadastro = est?.minutosToleranciaPermanencia;
            this.minutosToleranciaPermanencia.set(
              tolCadastro != null &&
                Number.isFinite(Number(tolCadastro)) &&
                Number(tolCadastro) >= 0
                ? Math.trunc(Number(tolCadastro))
                : 0
            );
          }),
          map(() => this.timeZoneId())
        );
      })
    );
  }

  private agoraNoPatioDateTimeLocal(): string {
    return toDateTimeLocalInputValueInTimeZone(new Date(), this.timeZoneId());
  }

  ngOnDestroy(): void {
    this.cancelarValorEstacionamento$.next();
    this.cancelarValorEstacionamento$.complete();
    this.cancelarSaidaModalLista$.next();
    this.cancelarSaidaModalLista$.complete();
    this.cancelarMonitoramentoPortaria$.next();
    this.cancelarMonitoramentoPortaria$.complete();
    this.contagensChipsSub?.unsubscribe();
    this.fecharReciboConfirm(false);
    this.fecharPreviewRecibo();
  }

  /** Recarrega só o que a visão atual mostra: a portaria não exibe a lista de movimentos. */
  atualizarTela(): void {
    if (this.isPortariaView()) this.carregarMonitoramentoDoPatio();
    else this.buscar();
  }

  /** Atualiza a lista e os totais dos chips. Paginação e ordenação só recarregam a lista. */
  buscar(): void {
    this.carregarContagensChips();
    this.carregarLista();
  }

  /**
   * Conta no banco, no escopo do pátio da sessão. O hub não serve para isso: o resumo dele
   * fica na memória do worker, zera a cada reinício e soma todos os pátios.
   */
  private carregarContagensChips(): void {
    this.contagensChipsSub?.unsubscribe();
    if (!this.isOperacaoView() || this.auth.needsEstacionamentoSelection()) {
      this.contagensChips.set(CONTAGENS_CHIPS_VAZIAS);
      return;
    }

    const transportadoraId = this.auth.isTransportadoraRole()
      ? this.auth.resolveTransportadoraId()
      : null;
    const contar = (filtro: Partial<EntradaSaidaFiltro> = {}): Observable<number | null> =>
      this.service
        .buscar({
          numeroPagina: 1,
          tamanhoPagina: 1,
          estacionamentoId: this.estacionamentoIdDaSessao() ?? undefined,
          transportadoraId: transportadoraId || undefined,
          ...filtro
        })
        .pipe(
          map((paged) => paged.totalCount ?? 0),
          catchError(() => of(null))
        );

    const hoje = criarDataHoje();
    // Entrada real do dia: Agendado/Cancelado usam a data só como previsão.
    const entradaHoje = (status: EntradaSaidaStatus) =>
      contar({ status, dataInicial: toIsoDateTimeStart(hoje), dataFinal: toIsoDateTimeEnd(hoje) });

    this.contagensChipsSub = forkJoin({
      noPatio: contar({ status: EntradaSaidaStatus.Entrada, somenteEmAberto: true }),
      suspensos: contar({ status: EntradaSaidaStatus.Suspenso, somenteEmAberto: true }),
      agendados: contar({ status: EntradaSaidaStatus.Agendado }),
      todos: contar(),
      hojeEntrada: entradaHoje(EntradaSaidaStatus.Entrada),
      hojeSuspenso: entradaHoje(EntradaSaidaStatus.Suspenso),
      hojeSaida: entradaHoje(EntradaSaidaStatus.Saida)
    }).subscribe(({ hojeEntrada, hojeSuspenso, hojeSaida, ...totais }) =>
      this.contagensChips.set({
        ...totais,
        entradasHoje:
          hojeEntrada == null || hojeSuspenso == null || hojeSaida == null
            ? null
            : hojeEntrada + hojeSuspenso + hojeSaida
      })
    );
  }

  private carregarLista(): void {
    if (this.auth.needsEstacionamentoSelection()) {
      this.loading.set(false);
      this.handleApiError(
        { message: 'Selecione o estacionamento da sessão antes de consultar movimentações.' } as ApiError,
        'Selecione o estacionamento da sessão antes de consultar movimentações.'
      );
      return;
    }

    this.loading.set(true);
    const col = this.sortCol();
    const transportadoraSessao = this.auth.isTransportadoraRole()
      ? this.auth.resolveTransportadoraId()
      : null;
    const avancados = this.filtrosAvancados();
    const placaRapida = this.filtro.descricao.trim();
    const placaAvancada = avancados.placa.trim();
    const placaRaw = placaAvancada || placaRapida;
    const placa = placaRaw ? formatPlacaDisplay(normalizePlaca(placaRaw)) : undefined;
    const transportadoraId =
      transportadoraSessao != null && transportadoraSessao > 0
        ? transportadoraSessao
        : avancados.transportadoraId != null && avancados.transportadoraId > 0
          ? avancados.transportadoraId
          : undefined;

    const chip = this.filtroResumoChip();
    // Chips pedem Status/data na API para paginação coerente; filtro local permanece como rede de segurança.
    let statusChip: EntradaSaidaStatus | undefined;
    if (chip === 'suspensos') statusChip = EntradaSaidaStatus.Suspenso;
    else if (chip === 'agendados') statusChip = EntradaSaidaStatus.Agendado;

    let dataInicial = avancados.periodoAtivo
      ? toIsoDateTimeStart(avancados.dataInicio)
      : undefined;
    let dataFinal = avancados.periodoAtivo
      ? toIsoDateTimeEnd(avancados.dataFim)
      : undefined;
    if (chip === 'entradasHoje' && !avancados.periodoAtivo) {
      const hoje = criarDataHoje();
      dataInicial = toIsoDateTimeStart(hoje);
      dataFinal = toIsoDateTimeEnd(hoje);
    }

    const filtroBusca: EntradaSaidaFiltro = {
      placa: placa || undefined,
      somenteEmAberto: this.filtro.somenteEmAberto,
      status: statusChip,
      motoristaId:
        avancados.motoristaId != null && avancados.motoristaId > 0
          ? avancados.motoristaId
          : undefined,
      transportadoraId,
      estacionamentoId: this.estacionamentoIdDaSessao() ?? undefined,
      dataInicial,
      dataFinal,
      numeroPagina: this.numeroPagina(),
      tamanhoPagina: this.tamanhoPagina(),
      propriedade: this.mapSortColToPropriedade(col),
      sort: this.sortDir()
    };

    this.service.buscar(filtroBusca).subscribe({
      next: (paged) => this.applyPagedResult(paged),
      error: (err: ApiError) => this.handleApiError(err, 'Erro ao carregar movimentos.')
    });
  }

  /**
   * Ordena pela API. Sem `dir`, alterna a direção (mesma coluna) ou começa em Asc;
   * a grade informa a direção escolhida no cabeçalho.
   */
  ordenarPor(col: MovimentosListaSortCol, dir?: 'Asc' | 'Desc'): void {
    const proxima = dir ?? (this.sortCol() === col && this.sortDir() === 'Asc' ? 'Desc' : 'Asc');
    if (this.sortCol() === col && this.sortDir() === proxima) return;
    this.sortCol.set(col);
    this.sortDir.set(proxima);
    this.numeroPagina.set(1);
    this.carregarLista();
  }

  abrirNovo(): void {
    if (this.isOperacaoView()) {
      void this.router.navigate([PATIO_ENTRADA_SAIDA_ROUTE]);
      return;
    }
    this.toast.success('Use o bloco "Registro Rápido de Movimentação" nesta tela para novos registros.');
  }

  aplicarFiltroResumo(chip: FiltroResumoChip): void {
    this.filtroResumoChip.set(chip);
    if (chip === 'noPatio') {
      this.filtro.somenteEmAberto = true;
    } else if (chip === 'suspensos') {
      this.filtro.somenteEmAberto = true;
    } else {
      this.filtro.somenteEmAberto = false;
    }
    this.numeroPagina.set(1);
    this.buscar();
  }

  isFiltroResumoAtivo(chip: FiltroResumoChip): boolean {
    return this.filtroResumoChip() === chip;
  }

  selecionarMovimento(item: EntradaSaidaSearchOutput): void {
    if (!item?.id) return;
    this.resumoMovimentoId.set(item.id);
    this.resumoLoading.set(true);
    this.resumoDetalhe.set(null);
    this.service.getById(item.id).subscribe({
      next: (detalhe) => {
        this.resumoLoading.set(false);
        if (!detalhe?.id) {
          this.toast.error('Não foi possível carregar o movimento.');
          return;
        }
        this.resumoDetalhe.set(detalhe);
      },
      error: (err: ApiError) => {
        this.resumoLoading.set(false);
        this.handleApiError(err, 'Erro ao carregar resumo do movimento.');
      }
    });
  }

  isMovimentoSelecionado(id: number): boolean {
    return this.resumoMovimentoId() === id;
  }

  /** O detalhe traz os nomes dentro da pessoa; a linha da lista cobre o que vier vazio. */
  nomeMotoristaDetalhe(d: EntradaSaidaOutput | null): string {
    if (!d) return '—';
    const m = Array.isArray(d.motorista) ? d.motorista[0] : d.motorista;
    return (
      this.primeiroTexto(m?.pessoaFisica?.['nome'], m?.nome, this.registroDaLista(d.id)?.nomeMotorista) || '—'
    );
  }

  nomeTransportadoraDetalhe(d: EntradaSaidaOutput | null): string {
    if (!d) return '—';
    const t = d.transportadora;
    return (
      this.primeiroTexto(
        t?.pessoa?.['nomeRazaoSocial'],
        t?.pessoa?.['nomeFantasia'],
        t?.razaoSocial,
        this.registroDaLista(d.id)?.nomeTransportadora
      ) || '—'
    );
  }

  private primeiroTexto(...valores: unknown[]): string {
    return valores.map((v) => (typeof v === 'string' ? v.trim() : '')).find(Boolean) ?? '';
  }

  private registroDaLista(id: number): EntradaSaidaSearchOutput | undefined {
    return this.registros().find((r) => r.id === id);
  }

  formatarDataHora(raw: string | null | undefined): string {
    return formatDateTimeInTimeZone(raw, this.timeZoneId());
  }

  placaDetalhe(d: EntradaSaidaOutput | null): string {
    if (!d) return '—';
    const v = d.veiculo;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const placa = (v as { placa?: string; Placa?: string }).placa ?? (v as { Placa?: string }).Placa;
      if (placa?.trim()) return this.formatarPlaca(placa);
    }
    const search = this.registroDaLista(d.id);
    if (search) return this.formatarPlaca(search.placaVeiculo);
    return '—';
  }

  resumoItemLista(): EntradaSaidaSearchOutput | null {
    const id = this.resumoMovimentoId();
    if (!id) return null;
    return this.registros().find((r) => r.id === id) ?? null;
  }

  onAplicarFiltrosAvancados(filtros: MovimentosFiltrosAvancados): void {
    const placaNorm = filtros.placa.trim()
      ? formatPlacaDisplay(normalizePlaca(filtros.placa))
      : '';
    this.filtrosAvancados.set({ ...filtros, placa: placaNorm });
    // Uma fonte de verdade: painel aplicado espelha a busca rápida de placa.
    this.filtro.descricao = placaNorm;
    this.numeroPagina.set(1);
    this.buscar();
  }

  onLimparFiltrosAvancados(): void {
    this.filtrosAvancados.set(criarFiltrosAvancadosVazios());
    this.filtro.descricao = '';
    this.numeroPagina.set(1);
    this.buscar();
  }

  exportarPdf(): void {
    this.exportarFiltro('pdf');
  }

  exportarExcel(): void {
    this.exportarFiltro('excel');
  }

  private exportarFiltro(tipo: 'pdf' | 'excel'): void {
    if (this.auth.needsEstacionamentoSelection()) {
      this.toast.error('Selecione o estacionamento da sessão antes de exportar.');
      return;
    }

    this.exportando.set(true);
    const filtro = this.montarFiltroExportacao();
    const chip = this.filtroResumoChip();
    const somenteEntradaReal = exportacaoExigeEntradaReal(chip);
    if (tipo === 'pdf') {
      this.movimentacaoRelatorioPdf
        .gerar(filtro, this.rotulosFiltroExportacao(filtro), undefined, { somenteEntradaReal })
        .pipe(finalize(() => this.exportando.set(false)))
        .subscribe({
          next: (resultado) => {
            this.downloadBlob(resultado.blob, 'movimentacoes.pdf');
            if (resultado.truncado) {
              this.toast.error(
                `PDF limitado a ${resultado.limiteAplicado} registros. Refine os filtros para exportar tudo.`
              );
            }
          },
          error: () => this.toast.error('Falha ao gerar PDF.')
        });
      return;
    }

    // Entradas hoje: Excel do backend não filtra multi-status — gera planilha local pós-filtro.
    if (somenteEntradaReal) {
      this.movimentacaoRelatorio
        .buscar(filtro)
        .pipe(finalize(() => this.exportando.set(false)))
        .subscribe({
          next: (relatorio) => {
            const { itens } = filtrarItensEntradaReal(relatorio.itens);
            this.downloadBlob(
              this.montarExcelEntradaReal(itens),
              'movimentacoes-entradas-hoje.xls'
            );
            if (relatorio.truncado) {
              this.toast.error(
                `Excel limitado a ${relatorio.limiteAplicado} registros. Refine os filtros para exportar tudo.`
              );
            }
          },
          error: () => this.toast.error('Falha ao gerar EXCEL.')
        });
      return;
    }

    this.movimentacaoRelatorio
      .baixarExcel(filtro)
      .pipe(finalize(() => this.exportando.set(false)))
      .subscribe({
        next: (blob) => this.downloadBlob(blob, 'movimentacoes.xlsx'),
        error: () => this.toast.error('Falha ao gerar EXCEL.')
      });
  }

  /** Planilha HTML simples (abre no Excel) só com entrada real. */
  private montarExcelEntradaReal(
    itens: MovimentacaoRelatorioOutput['itens']
  ): Blob {
    const esc = (v: string) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const linhas = itens
      .map(
        (i) =>
          `<tr><td>${esc(i.placaVeiculo)}</td><td>${esc(i.nomeMotorista)}</td><td>${esc(
            i.nomeTransportadora
          )}</td><td>${esc(i.statusDescricao || String(i.status))}</td><td>${esc(
            i.dataHoraEntrada || ''
          )}</td><td>${esc(i.dataHoraSaida || '')}</td></tr>`
      )
      .join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /></head><body><table><thead><tr><th>Placa</th><th>Motorista</th><th>Transportadora</th><th>Status</th><th>Entrada</th><th>Saída</th></tr></thead><tbody>${linhas}</tbody></table></body></html>`;
    return new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8' });
  }

  private rotulosFiltroExportacao(filtro: MovimentacaoRelatorioFiltro): string[] {
    return rotulosFiltroMovimentacoesExportacao(filtro, this.filtroResumoChip());
  }

  /** Mapeia filtros da tela (chips + Em aberto + avançados) para MovimentacaoRelatorio. */
  private montarFiltroExportacao(): MovimentacaoRelatorioFiltro {
    const transportadoraSessao = this.auth.isTransportadoraRole()
      ? this.auth.resolveTransportadoraId()
      : null;
    return montarFiltroMovimentacoesExportacao({
      filtrosAvancados: this.filtrosAvancados(),
      placaRapida: this.filtro.descricao,
      somenteEmAberto: this.filtro.somenteEmAberto,
      chip: this.filtroResumoChip(),
      transportadoraSessaoId: transportadoraSessao,
      estacionamentoId: this.estacionamentoIdDaSessao(),
      limiteMinimo: Math.max(this.totalCount() || 0, 1000),
    });
  }

  onMotoristaCpfInput(value: string): void {
    const masked = this.aplicarMascaraCpf(value);
    this.registroRapido.motoristaCpf = masked;
    const cpfDigits = masked.replace(/\D/g, '');

    if (this.motoristaAutoPreenchidoPorCpf && cpfDigits !== this.ultimaConsultaCpfRegistroRapido) {
      this.motoristaAutoPreenchidoPorCpf = false;
      this.registroRapido.motorista = '';
    }

    if (!this.cpfPossui11Digitos(cpfDigits)) {
      this.ultimaConsultaCpfRegistroRapido = '';
      return;
    }

    if (cpfDigits === this.ultimaConsultaCpfRegistroRapido) {
      return;
    }

    this.ultimaConsultaCpfRegistroRapido = cpfDigits;
    this.buscarMotoristaPorCpfRegistroRapido(cpfDigits);
  }

  onTransportadoraCnpjInput(value: string): void {
    const masked = this.aplicarMascaraCnpj(value);
    this.registroRapido.transportadoraCnpj = masked;
    const cnpjDigits = masked.replace(/\D/g, '');

    if (this.transportadoraAutoPreenchidaPorCnpj && cnpjDigits !== this.ultimaConsultaCnpjRegistroRapido) {
      this.transportadoraAutoPreenchidaPorCnpj = false;
      this.limparCamposDetalheTransportadoraRegistroRapido();
    }

    if (!this.cnpjPossui14Digitos(cnpjDigits)) {
      this.ultimaConsultaCnpjRegistroRapido = '';
      return;
    }

    if (cnpjDigits === this.ultimaConsultaCnpjRegistroRapido) {
      return;
    }

    this.ultimaConsultaCnpjRegistroRapido = cnpjDigits;
    this.buscarTransportadoraPorCnpjRegistroRapido(cnpjDigits);
  }

  onRegistroRapidoPlacaInput(value: string): void {
    const placaFormatada = formatPlacaDisplay(normalizePlaca(value));
    this.registroRapido.placa = placaFormatada;
    this.camposBloqueadosPorPlaca = false;
    this.existeEntradaEmAbertoPorPlaca = false;
    this.placaComAgendamentoPendente = false;
    const placaNorm = normalizePlaca(placaFormatada);
    if (!placaCompleta(placaNorm)) {
      this.ultimaPlacaConsultadaRegistroRapido = '';
      this.limparCamposVinculadosPlacaRegistroRapido();
      return;
    }
    if (this.ultimaPlacaConsultadaRegistroRapido === placaNorm) {
      return;
    }
    this.ultimaPlacaConsultadaRegistroRapido = placaNorm;
    this.buscarDadosRegistroRapidoPorPlaca(placaNorm);
  }

  abrirEditar(id: number): void {
    if (!this.canAlterar) return;
    void this.router.navigate([String(id)], { relativeTo: this.route.parent });
  }

  /** Suspende ou retorna ao pátio imediatamente, com data/hora atual (sem modal). */
  /** Laranja para suspender, verde para retornar ao pátio. */
  private corSuspenderOuRetornar(item: EntradaSaidaSearchOutput | null | undefined): 'warning' | 'success' {
    return item && this.estaSuspenso(item) ? 'success' : 'warning';
  }

  private dicaSuspenderOuRetornar(item: EntradaSaidaSearchOutput | null | undefined): string {
    return item && this.estaSuspenso(item)
      ? 'Retornar o veículo ao pátio'
      : 'Suspender a permanência do veículo';
  }

  executarSuspensaoOuRetorno(item: EntradaSaidaSearchOutput): void {
    if (!this.podeAcoesOperacionaisPatio) {
      this.toast.error('Perfil Transportadora não pode suspender ou retornar movimentos.');
      return;
    }
    if (!item?.id || item.id <= 0) {
      this.toast.error('Registro sem id válido para atualizar permanência.');
      return;
    }
    if (item.dataHoraSaida) return;

    const retornar = this.estaSuspenso(item);
    this.permanenciaProcessandoId.set(item.id);

    // Sem data/hora: o backend usa o relógio do pátio (o do computador pode estar errado).
    const request$ = retornar
      ? this.service.finalizarPermanencia(item.id)
      : this.service.suspenderPermanencia(item.id, { retornarAoPatio: false });

    request$
      .pipe(finalize(() => this.permanenciaProcessandoId.set(null)))
      .subscribe({
        next: () => {
          const placa = item.placaVeiculo?.trim() || 'não informada';
          if (retornar) void this.avisoPassagem.mostrar({ tipo: 'retorno', placa });
          else this.toast.success('Permanência suspensa com sucesso.');
          const transportadora = item.nomeTransportadora?.trim() || '—';
          this.portariaAlertas.push({
            id: `${retornar ? 'retorno' : 'suspensao'}-${item.id}-${Date.now()}`,
            titulo: retornar ? 'Retorno ao pátio' : 'Permanência suspensa',
            descricao: `Placa ${placa} - ${transportadora}`
          });
          this.atualizarTela();
          if (this.saidaModalOpen()) {
            this.carregarVeiculosEmAbertoSaida();
          }
          if (this.registroRapidoEntradaId === item.id) {
            this.registroRapidoSuspenso = !retornar;
          }
          if (this.resumoMovimentoId() === item.id) {
            this.selecionarMovimento(item);
          }
        },
        error: (err: ApiError) =>
          this.handleApiError(
            err,
            retornar ? 'Erro ao finalizar suspensão.' : 'Erro ao atualizar permanência.'
          )
      });
  }

  historicoSuspensoes(id: number): EntradaSaidaSuspensaoOutput[] {
    return this.suspensaoHistoricoPorMovimento()[id] ?? [];
  }

  formatarResumoSuspensao(s: EntradaSaidaSuspensaoOutput): string {
    const inicio = this.formatarDataHoraCurta(s.dataHoraInicioSuspensao);
    if (!s.dataHoraFimSuspensao) {
      return `Suspenso desde ${inicio} (em andamento)`;
    }
    const fim = this.formatarDataHoraCurta(s.dataHoraFimSuspensao);
    const duracao = this.formatarMinutos(s.tempoSuspensaoMinutos);
    return `Suspenso ${inicio} → ${fim} (${duracao})`;
  }

  formatarDataHoraCurta(raw: string | null | undefined): string {
    if (!raw?.trim()) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  resumoStatusTexto(d: EntradaSaidaOutput): string {
    if (d.finalizado) return 'Movimento finalizado';
    if (d.permanenciaSuspensa) return 'Permanência suspensa';
    return 'Em aberto no pátio';
  }

  resumoStatusIcon(d: EntradaSaidaOutput): string {
    if (d.finalizado) return 'check_circle';
    if (d.permanenciaSuspensa) return 'pause_circle';
    return 'local_parking';
  }

  resumoPermanenciaPercent(d: EntradaSaidaOutput): number {
    const min = d.tempoPermanenciaMinutos ?? 0;
    if (min <= 0) return 0;
    return Math.min(100, Math.round((min / (24 * 60)) * 100));
  }

  resumoPermanenciaHint(d: EntradaSaidaOutput): string {
    if (d.finalizado) {
      return 'Saída registrada. O tempo total inclui permanência e suspensões.';
    }
    if (d.permanenciaSuspensa) {
      if (!this.podeAcoesOperacionaisPatio) {
        return 'Suspensão ativa neste movimento.';
      }
      return 'Suspensão ativa. Use Retornar para voltar ao pátio.';
    }
    return 'Veículo em permanência no pátio.';
  }

  resumoTipTexto(d: EntradaSaidaOutput): string {
    if (d.finalizado) {
      return 'Este movimento já possui saída registrada.';
    }
    if (!this.podeAcoesOperacionaisPatio) {
      return 'Use o botão Recibo na lista para visualizar o comprovante deste movimento.';
    }
    if (d.permanenciaSuspensa) {
      const total = d.suspensoes?.length ?? 0;
      return total > 0
        ? `${total} suspensão(ões) registrada(s) neste movimento.`
        : 'Permanência suspensa sem histórico anterior.';
    }
    return 'Use Suspender ou Saída para ações operacionais neste movimento.';
  }

  abrirPermanencia(item: EntradaSaidaSearchOutput, acao: PermanenciaAcao = 'finalizar'): void {
    if (acao === 'suspender' || acao === 'retornar') {
      this.executarSuspensaoOuRetorno(item);
      return;
    }
    if (!this.podeAcoesOperacionaisPatio) {
      this.toast.error('Perfil Transportadora não pode registrar saída.');
      return;
    }
    if (!item?.id || item.id <= 0) {
      this.toast.error('Registro sem id válido para registrar saída.');
      return;
    }
    this.permanenciaAcao = 'finalizar';
    this.resetSaidaValorState();
    this.garantirFusoPatio()
      .pipe(switchMap(() => this.service.getById(item.id)))
      .subscribe({
        next: (detalhe) => {
          if (!detalhe?.id) {
            this.toast.error('Não foi possível carregar o registro selecionado.');
            return;
          }
          // Fallback: detalhe sem DataHoraEntrada usa a da lista.
          const entrada =
            detalhe.dataHoraEntrada?.trim() || item.dataHoraEntrada?.trim() || detalhe.dataHoraEntrada;
          this.registroSelecionado.set({ ...detalhe, dataHoraEntrada: entrada });
          this.permanenciaDataHora = this.agoraNoPatioDateTimeLocal();
          this.permanenciaOpen.set(true);
          this.carregarValorEstacionamentoParaSaida(detalhe.id);
        },
        error: (err: ApiError) => this.handleApiError(err, 'Erro ao carregar registro.'),
      });
  }

  fecharPermanencia(): void {
    this.permanenciaOpen.set(false);
    this.resetSaidaValorState();
  }

  confirmarPermanencia(): void {
    const item = this.registroSelecionado();
    if (!item?.id || item.id <= 0) {
      this.toast.error('Registro sem id válido para atualizar permanência.');
      return;
    }
    this.confirmarSaidaComRecibo(item);
  }

  excluir(item: EntradaSaidaSearchOutput): void {
    if (!this.canExcluir) return;
    abrirConfirmacaoCadastro(this.dialog, {
      titulo: 'Excluir movimento',
      mensagem:
        `Excluir o movimento da placa ${this.formatarPlaca(item.placaVeiculo)}?\n\n` +
        'A vaga volta a ficar livre e a cobrança sem pagamento é cancelada. O registro e as fotos somem das telas e dos relatórios, e não dá para desfazer por aqui.',
      confirmLabel: 'Excluir',
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.service.excluir(item.id))
      )
      .subscribe({
        next: () => {
          this.toast.success('Movimento excluído.', item.placaVeiculo);
          if (this.resumoMovimentoId() === item.id) {
            this.resumoMovimentoId.set(null);
            this.resumoDetalhe.set(null);
          }
          this.atualizarTela();
        },
        error: (err: ApiError) => this.handleApiError(err, 'Não foi possível excluir o movimento.')
      });
  }

  irParaPagina(pagina: number): void {
    const p = Math.min(this.totalPaginas(), Math.max(1, pagina));
    if (p === this.numeroPagina()) return;
    this.numeroPagina.set(p);
    this.carregarLista();
  }

  statusLabel(item: EntradaSaidaSearchOutput): string {
    const fromStatus = entradaSaidaStatusLabel(item.status);
    if (fromStatus) return fromStatus;
    return item.dataHoraSaida ? 'Saida' : 'Entrada';
  }

  /** Rótulo visual da grade. O enum do backend continua em `statusLabel`. */
  statusTabelaLabel(item: EntradaSaidaSearchOutput): string {
    if (this.ehStatusSaida(item)) return 'Saída';
    const status = parseEntradaSaidaStatus(item.status);
    if (status === EntradaSaidaStatus.Suspenso || this.estaSuspenso(item)) return 'Suspenso';
    if (status === EntradaSaidaStatus.Agendado) return 'Agendado';
    if (status === EntradaSaidaStatus.Cancelado) return 'Cancelado';
    return 'No pátio';
  }

  /** Pill da coluna Status: No pátio verde, Suspenso âmbar, demais (Saída/Agendado/Cancelado) neutras. */
  statusTabelaPill(item: EntradaSaidaSearchOutput): GtsPill {
    const label = this.statusTabelaLabel(item);
    if (label === 'No pátio') return { label, tone: 'success' };
    if (label === 'Suspenso') return { label, tone: 'warning' };
    return { label, tone: 'neutral' };
  }

  /**
   * Permanência entre entrada efetiva e saída, ou até agora se ainda no pátio.
   * Agendado/Cancelado usam DataHoraEntrada só como previsão — não contam tempo no pátio.
   */
  /** Minutos no pátio para ordenação (-1 quando não se aplica). */
  private minutosNoPatio(item: EntradaSaidaSearchOutput | null): number {
    if (!item?.dataHoraEntrada || !this.contaComoEntradaReal(item.status)) return -1;
    const inicio = new Date(item.dataHoraEntrada).getTime();
    const fim = item.dataHoraSaida ? new Date(item.dataHoraSaida).getTime() : Date.now();
    return Number.isFinite(inicio) && Number.isFinite(fim) ? Math.max(0, fim - inicio) / 60_000 : -1;
  }

  tempoNoPatioItem(item: EntradaSaidaSearchOutput): string {
    if (!this.contaComoEntradaReal(item.status)) return '—';
    if (!item.dataHoraEntrada) return '—';
    const inicio = new Date(item.dataHoraEntrada).getTime();
    if (!Number.isFinite(inicio)) return '—';
    const fimMs = item.dataHoraSaida ? new Date(item.dataHoraSaida).getTime() : Date.now();
    if (!Number.isFinite(fimMs)) return this.tempoNoPatioDesde(item.dataHoraEntrada);
    const minutos = Math.max(0, Math.floor((fimMs - inicio) / 60_000));
    return this.formatarMinutos(minutos);
  }

  /* ---------- Grades (shared/grid) ---------- */
  private readonly locale = inject(LOCALE_ID);
  readonly gridTheme = injectGtsGridTheme();
  /** Lista inteira no cliente (modal de seleção de motorista). */
  readonly gridColDefCliente = GTS_GRID_DEFAULT_COL_DEF;
  /** Listas já paginadas/ordenadas fora da grade (monitoramento, modal de saída). */
  readonly gridColDefServidor = GTS_GRID_SERVER_COL_DEF;
  /** Movimentos: ordenação pelo cabeçalho repassada à API (sem estado "sem ordenação"). */
  readonly historicoDefaultColDef: ColDef = {
    ...GTS_GRID_SERVER_COL_DEF,
    sortingOrder: ['asc', 'desc']
  };
  private historicoGridApi: GridApi<HistoricoGridRow> | null = null;
  private saidaGridApi: GridApi<EntradaSaidaSearchOutput> | null = null;

  /** Movimentos + linha de detalhe "Suspenso desde ..." logo abaixo de cada registro. */
  readonly historicoLinhas = computed<HistoricoGridRow[]>(() => {
    const rows: HistoricoGridRow[] = [];
    for (const item of this.registrosExibidos()) {
      rows.push(item);
      const suspensoes = this.historicoSuspensoes(item.id);
      if (suspensoes.length) {
        rows.push({
          __detalhe: true,
          id: `detalhe-${item.id}`,
          linhas: suspensoes.map((s) => this.formatarResumoSuspensao(s))
        });
      }
    }
    return rows;
  });

  /** Entrada e tempo logo após o status: em notebook (1366px) ficam visíveis sem rolar. */
  readonly historicoColumnDefs: ColDef<HistoricoGridRow>[] = [
    {
      ...this.colunaOrdenavelHistorico('placa'),
      headerName: 'Placa',
      cellRenderer: gtsPlacaRenderer,
      width: 130,
      minWidth: 124,
      cellClass: 'gts-grid__key',
      cellClassRules: {
        'historico-placa--excedente': (p) => !!movimentoDaLinha(p.data)?.ehExcedente
      },
      valueGetter: (p) => {
        const m = movimentoDaLinha(p.data);
        return m ? this.formatarPlaca(m.placaVeiculo) : '';
      },
      tooltipValueGetter: (p) => p.value || null
    },
    gtsPillColumn<HistoricoGridRow>(
      'Status',
      (r) => {
        const m = movimentoDaLinha(r);
        return m ? this.statusTabelaPill(m) : null;
      },
      { ...this.colunaOrdenavelHistorico('status'), width: 120, minWidth: 110 }
    ),
    {
      ...this.colunaOrdenavelHistorico('entrada'),
      headerName: 'Entrada',
      width: 145,
      minWidth: 140,
      valueGetter: (p) =>
        this.formatarDataGrade(movimentoDaLinha(p.data)?.dataHoraEntrada, 'dd/MM/yyyy HH:mm'),
      valueFormatter: (p) => gtsDash(p.value),
      tooltipValueGetter: (p) =>
        this.formatarDataGrade(movimentoDaLinha(p.data)?.dataHoraEntrada, 'dd/MM/yyyy HH:mm') || null
    },
    {
      colId: 'tempo',
      headerName: 'Tempo no pátio',
      headerTooltip: 'Tempo no pátio',
      width: 125,
      minWidth: 115,
      cellClass: 'gts-grid__strong',
      valueGetter: (p) => {
        const m = movimentoDaLinha(p.data);
        return m ? this.tempoNoPatioItem(m) : '';
      },
      valueFormatter: (p) => gtsDash(p.value),
      // Ordena pela duração (minutos), não pelo texto "59h 54min".
      comparator: (_a, _b, nodeA, nodeB) =>
        this.minutosNoPatio(movimentoDaLinha(nodeA.data)) -
        this.minutosNoPatio(movimentoDaLinha(nodeB.data))
    },
    {
      ...this.colunaOrdenavelHistorico('motorista'),
      headerName: 'Motorista',
      flex: 1.2,
      minWidth: 140,
      valueGetter: (p) => movimentoDaLinha(p.data)?.nomeMotorista ?? '',
      valueFormatter: (p) => gtsDash(p.value),
      tooltipValueGetter: (p) => p.value || null
    },
    {
      ...this.colunaOrdenavelHistorico('transportadora'),
      headerName: 'Transportadora',
      flex: 1.3,
      minWidth: 150,
      valueGetter: (p) => movimentoDaLinha(p.data)?.nomeTransportadora ?? '',
      valueFormatter: (p) => gtsDash(p.value),
      tooltipValueGetter: (p) => p.value || null
    },
    {
      ...this.colunaOrdenavelHistorico('saida'),
      headerName: 'Saída',
      width: 145,
      minWidth: 140,
      valueGetter: (p) =>
        this.formatarDataGrade(movimentoDaLinha(p.data)?.dataHoraSaida, 'dd/MM/yyyy HH:mm'),
      valueFormatter: (p) => gtsDash(p.value),
      tooltipValueGetter: (p) =>
        this.formatarDataGrade(movimentoDaLinha(p.data)?.dataHoraSaida, 'dd/MM/yyyy HH:mm') || null
    },
    {
      colId: 'telefone',
      headerName: 'Telefone',
      width: 140,
      minWidth: 130,
      valueGetter: (p) => {
        const m = movimentoDaLinha(p.data);
        return m ? this.formatarCelularMotorista(m.celularMotorista) : '';
      },
      valueFormatter: (p) => gtsDash(p.value),
      tooltipValueGetter: (p) => p.value || null
    },
    {
      ...this.colunaOrdenavelHistorico('acordo'),
      headerName: 'Cobertura',
      width: 160,
      minWidth: 140,
      valueGetter: (p) => {
        const m = movimentoDaLinha(p.data);
        return m ? this.coberturaRotulos(m).join(' · ') : '';
      },
      cellRenderer: (p: ICellRendererParams<HistoricoGridRow>) => {
        const m = movimentoDaLinha(p.data);
        return m ? this.coberturaHtml(m) : '';
      },
      tooltipValueGetter: (p) => {
        const m = movimentoDaLinha(p.data);
        return m ? this.coberturaTooltip(m) : null;
      }
    },
    gtsActionsColumn<HistoricoGridRow>({
      rowLabel: (r) => 'do movimento ' + this.formatarPlaca(movimentoDaLinha(r)?.placaVeiculo),
      actions: [
        {
          id: 'saida',
          icon: 'logout',
          label: 'Saída',
          display: 'text',
          variant: 'primary',
          // Perfil Transportadora: só recibo (regra existente).
          hidden: () => !this.podeAcoesOperacionaisPatio,
          disabled: (r) => !this.estaAbertoNoPatio(movimentoDaLinha(r)),
          run: (r) => {
            const m = movimentoDaLinha(r);
            if (m) this.abrirPermanencia(m, 'finalizar');
          }
        },
        {
          id: 'recibo',
          icon: 'receipt_long',
          label: (r) => (this.reciboBaixandoId() === movimentoDaLinha(r)?.id ? '...' : 'Recibo'),
          display: 'text',
          title: (r) =>
            movimentoDaLinha(r)?.dataHoraSaida
              ? 'Visualizar recibo de saída (PDF)'
              : 'Visualizar recibo de entrada (PDF)',
          disabled: (r) => {
            const m = movimentoDaLinha(r);
            return !m || !this.podeVisualizarRecibo(m) || this.reciboEmCarregamento();
          },
          run: (r) => {
            const m = movimentoDaLinha(r);
            if (m) this.abrirReciboHistorico(m);
          }
        },
        {
          id: 'suspender',
          icon: 'pause_circle',
          label: (r) => {
            const m = movimentoDaLinha(r);
            if (!m) return 'Suspender';
            if (this.permanenciaProcessandoId() === m.id) return '...';
            return this.estaSuspenso(m) ? 'Retornar' : 'Suspender';
          },
          display: 'text',
          variant: (r) => this.corSuspenderOuRetornar(movimentoDaLinha(r)),
          title: (r) => this.dicaSuspenderOuRetornar(movimentoDaLinha(r)),
          // Veículo que já saiu não tem o que suspender.
          hidden: (r) =>
            !this.podeAcoesOperacionaisPatio || !this.estaAbertoNoPatio(movimentoDaLinha(r)),
          disabled: (r) => {
            const m = movimentoDaLinha(r);
            return !m || !this.estaAbertoNoPatio(m) || this.permanenciaProcessandoId() === m.id;
          },
          run: (r) => {
            const m = movimentoDaLinha(r);
            if (m) this.executarSuspensaoOuRetorno(m);
          }
        },
        {
          id: 'excluir',
          icon: 'delete',
          label: 'Excluir',
          overflow: true,
          variant: 'danger',
          hidden: () => !this.canExcluir,
          run: (r) => {
            const m = movimentoDaLinha(r);
            if (m) this.excluir(m);
          }
        }
      ]
    })
  ];

  readonly historicoGridOptions: GridOptions<HistoricoGridRow> =
    gtsServerPagedGridOptions<HistoricoGridRow>(
      { emptyMessage: 'Nenhum movimento encontrado.' },
      {
        getRowId: (p) => String(p.data.id),
        getRowHeight: (p) =>
          ehDetalheHistorico(p.data) ? 12 + p.data.linhas.length * 18 : 46,
        getRowClass: (p) => (ehDetalheHistorico(p.data) ? undefined : 'historico-row--clickable'),
        isFullWidthRow: (p: IsFullWidthRowParams<HistoricoGridRow>) =>
          ehDetalheHistorico(p.rowNode.data),
        // Colunas ordenadas localmente (Telefone, Tempo no pátio): o detalhe de suspensão acompanha o movimento.
        ...gtsZebraPorRegistro<HistoricoGridRow>((r) => ehDetalheHistorico(r)),
        postSortRows: gtsPostSortKeepDetails<HistoricoGridRow>(
          (r) => String(r.id),
          (r) => (ehDetalheHistorico(r) ? r.id.replace(/^detalhe-/, '') : null)
        ),
        fullWidthCellRenderer: (p: ICellRendererParams<HistoricoGridRow>) =>
          ehDetalheHistorico(p.data)
            ? `<div class="gts-grid__detail-row"><div>${p.data.linhas
                .map((l) => gtsEscapeHtml(l))
                .join('<br>')}</div></div>`
            : '',
        rowSelection: { mode: 'singleRow', checkboxes: false, enableClickSelection: false },
        onGridReady: (e: GridReadyEvent<HistoricoGridRow>) => {
          this.historicoGridApi = e.api;
          this.sincronizarSelecaoGrades();
        },
        onRowDataUpdated: () => this.sincronizarSelecaoGrades(),
        onRowClicked: (e: RowClickedEvent<HistoricoGridRow>) => {
          if (this.cliqueEmControle(e.event)) return;
          const item = movimentoDaLinha(e.data);
          if (item) this.selecionarMovimento(item);
        },
        onSortChanged: (e: SortChangedEvent<HistoricoGridRow>) => {
          const estado = e.api.getColumnState().find((c) => !!c.sort);
          const col = estado ? HISTORICO_SORT_COLS[estado.colId] : undefined;
          if (!estado?.sort || !col) return;
          this.ordenarPor(col, estado.sort === 'asc' ? 'Asc' : 'Desc');
        }
      }
    );

  /** Portaria → "Monitoramento em Tempo Real" (5 itens mais recentes, já ordenados). */
  readonly monitorColumnDefs: ColDef<MonitoramentoItemVm>[] = [
    gtsPillColumn<MonitoramentoItemVm>(
      'Status',
      (r) => ({ label: this.labelStatusMonitoramento(r), tone: MONITOR_STATUS_TONE[r.status] }),
      { minWidth: 120 }
    ),
    { headerName: 'Data', field: 'data', width: 100, minWidth: 90, valueFormatter: (p) => gtsDash(p.value) },
    { headerName: 'Horário', field: 'horario', width: 95, minWidth: 85, valueFormatter: (p) => gtsDash(p.value) },
    {
      headerName: 'Veículo',
      colId: 'placa',
      cellRenderer: gtsPlacaRenderer,
      width: 130,
      minWidth: 124,
      cellClass: 'gts-grid__key',
      valueGetter: (p) => (p.data ? this.formatarPlaca(p.data.placa) : '')
    },
    {
      headerName: 'Motorista',
      field: 'motorista',
      flex: 1,
      minWidth: 130,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'motorista'
    },
    {
      headerName: 'Transportadora',
      field: 'transportadora',
      flex: 1,
      minWidth: 130,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'transportadora'
    }
  ];

  readonly monitorGridOptions = gtsGridOptions<MonitoramentoItemVm>(
    { emptyMessage: 'Sem dados de monitoramento no momento.' },
    { pagination: false, domLayout: 'autoHeight', getRowId: (p) => p.data.id }
  );

  /**
   * Modal "Registrar saída": página atual de veículos em aberto (paginador próprio do modal).
   * Entrada e tempo vêm antes: em tela estreita, o que rola para fora é o telefone.
   */
  readonly saidaColumnDefs: ColDef<EntradaSaidaSearchOutput>[] = [
    {
      headerName: 'Placa',
      cellRenderer: gtsPlacaRenderer,
      colId: 'placa',
      width: 130,
      minWidth: 124,
      cellClass: 'gts-grid__key',
      valueGetter: (p) => (p.data ? this.formatarPlaca(p.data.placaVeiculo) : '')
    },
    {
      headerName: 'Motorista',
      field: 'nomeMotorista',
      flex: 1.2,
      minWidth: 130,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'nomeMotorista'
    },
    {
      headerName: 'Entrada',
      headerTooltip: 'Data e hora de entrada',
      colId: 'entrada',
      width: 145,
      minWidth: 140,
      valueGetter: (p) => this.formatarDataGrade(p.data?.dataHoraEntrada, 'dd/MM/yyyy HH:mm'),
      valueFormatter: (p) => gtsDash(p.value)
    },
    {
      headerName: 'Tempo no pátio',
      colId: 'tempo',
      width: 135,
      minWidth: 130,
      cellClass: 'gts-grid__strong',
      valueGetter: (p) => (p.data ? this.tempoNoPatioDesde(p.data.dataHoraEntrada) : ''),
      valueFormatter: (p) => gtsDash(p.value)
    },
    {
      headerName: 'Transportadora',
      field: 'nomeTransportadora',
      flex: 1.2,
      minWidth: 130,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'nomeTransportadora'
    },
    {
      headerName: 'Telefone',
      colId: 'telefone',
      width: 140,
      minWidth: 130,
      valueGetter: (p) => (p.data ? this.formatarCelularMotorista(p.data.celularMotorista) : ''),
      valueFormatter: (p) => gtsDash(p.value)
    },
    gtsActionsColumn<EntradaSaidaSearchOutput>({
      rowLabel: (r) => 'do veículo ' + this.formatarPlaca(r.placaVeiculo),
      actions: [
        {
          id: 'saida',
          icon: 'logout',
          label: 'Dar saída',
          display: 'text',
          variant: 'primary',
          disabled: () => !this.canGravar,
          run: (r) => this.darSaidaDoModal(r)
        },
        {
          id: 'suspender',
          icon: 'pause_circle',
          label: (r) => {
            if (this.permanenciaProcessandoId() === r.id) return '...';
            return this.estaSuspenso(r) ? 'Retornar' : 'Suspender';
          },
          display: 'text',
          variant: (r) => this.corSuspenderOuRetornar(r),
          title: (r) => this.dicaSuspenderOuRetornar(r),
          disabled: (r) => !this.canGravar || this.permanenciaProcessandoId() === r.id,
          run: (r) => this.suspenderOuRetomarDoModalSaida(r)
        }
      ]
    })
  ];

  readonly saidaGridOptions = gtsServerPagedGridOptions<EntradaSaidaSearchOutput>(
    { emptyMessage: 'Nenhum veículo em aberto encontrado.' },
    {
      getRowId: (p) => String(p.data.id),
      rowClass: 'historico-row--clickable',
      rowSelection: { mode: 'singleRow', checkboxes: false, enableClickSelection: false },
      onGridReady: (e: GridReadyEvent<EntradaSaidaSearchOutput>) => {
        this.saidaGridApi = e.api;
        this.sincronizarSelecaoGrades();
      },
      onRowDataUpdated: () => this.sincronizarSelecaoGrades(),
      onRowClicked: (e: RowClickedEvent<EntradaSaidaSearchOutput>) => {
        if (this.cliqueEmControle(e.event) || !e.data) return;
        this.selecionarLinhaSaida(e.data.id);
      }
    }
  );

  /** Modal "Selecionar motorista do veículo". */
  readonly motoristaPlacaColumnDefs: ColDef<EntradaSaidaMotoristaVinculoItem>[] = [
    {
      headerName: 'ID',
      field: 'id',
      width: 80,
      minWidth: 70,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueFormatter: (p) => gtsDash(p.value)
    },
    {
      headerName: 'Nome',
      field: 'nome',
      flex: 1.5,
      minWidth: 160,
      cellClass: 'gts-grid__strong',
      valueFormatter: (p) => (p.value as string | null | undefined) || 'Motorista',
      tooltipField: 'nome'
    },
    {
      headerName: 'CPF',
      colId: 'cpf',
      width: 140,
      minWidth: 130,
      cellClass: 'gts-grid__mono',
      valueGetter: (p) => this.formatarCpfListaMotorista(p.data?.cpf)
    },
    {
      headerName: 'Principal',
      colId: 'principal',
      width: 120,
      minWidth: 110,
      valueGetter: (p) => this.formatarPrincipalListaMotorista(p.data?.principal),
      cellRenderer: (p: ICellRendererParams<EntradaSaidaMotoristaVinculoItem>) =>
        p.data?.principal === true
          ? '<span class="gts-pill" data-tone="info"><span class="gts-pill__dot" aria-hidden="true"></span>Principal</span>'
          : gtsEscapeHtml(p.value)
    },
    gtsActionsColumn<EntradaSaidaMotoristaVinculoItem>({
      rowLabel: (m) => 'do motorista ' + (m.nome || m.id || ''),
      actions: [
        {
          id: 'selecionar',
          icon: 'check',
          label: 'Selecionar',
          display: 'text',
          variant: 'primary',
          run: (m) => this.selecionarMotoristaVinculadoPlaca(m)
        }
      ]
    })
  ];

  readonly motoristaPlacaGridOptions = gtsGridOptions<EntradaSaidaMotoristaVinculoItem>(
    { emptyMessage: 'Nenhum motorista vinculado.' },
    { pagination: false, domLayout: 'autoHeight' }
  );

  /** Seleção visual das linhas e rótulos/estados das ações acompanham os signals da página. */
  private readonly gradesSyncEffect = effect(() => {
    this.resumoMovimentoId();
    this.saidaModalSelecionadoId();
    this.reciboBaixandoId();
    this.permanenciaProcessandoId();
    untracked(() => {
      this.sincronizarSelecaoGrades();
      for (const api of [this.historicoGridApi, this.saidaGridApi]) {
        if (api && !api.isDestroyed()) api.refreshCells({ columns: ['acoes'], force: true });
      }
    });
  });

  private colunaOrdenavelHistorico(colId: string): Partial<ColDef<HistoricoGridRow>> {
    const ativa = this.sortCol() === HISTORICO_SORT_COLS[colId];
    return {
      colId,
      sortable: true,
      // A API já devolve a página ordenada; a grade só mantém a ordem recebida.
      comparator: () => 0,
      initialSort: ativa ? (this.sortDir() === 'Asc' ? 'asc' : 'desc') : undefined
    };
  }

  private sincronizarSelecaoGrades(): void {
    const resumoId = this.resumoMovimentoId();
    const saidaId = this.saidaModalSelecionadoId();
    this.selecionarNaGrade(this.historicoGridApi, (r) => movimentoDaLinha(r)?.id === resumoId);
    this.selecionarNaGrade(this.saidaGridApi, (r) => r.id === saidaId);
  }

  private selecionarNaGrade<T>(api: GridApi<T> | null, selecionada: (row: T) => boolean): void {
    if (!api || api.isDestroyed()) return;
    api.forEachNode((node) => {
      const sel = !!node.data && selecionada(node.data);
      if (!!node.isSelected() !== sel) node.setSelected(sel);
    });
  }

  /** Cliques em botões da célula de ações não devem disparar o clique da linha. */
  private cliqueEmControle(evento: Event | null | undefined): boolean {
    const alvo = evento?.target;
    return alvo instanceof Element && !!alvo.closest('button, a, input, select');
  }

  private formatarDataGrade(raw: string | null | undefined, formato: string): string {
    if (!raw) return '';
    try {
      return formatDate(raw, formato, this.locale);
    } catch {
      return '';
    }
  }

  private coberturaRotulos(item: EntradaSaidaSearchOutput): string[] {
    const rotulos: string[] = [];
    if (item.ehExcedente) rotulos.push('Excedente');
    else if (item.acordoCobrancaId) rotulos.push('Acordo');
    if (item.tipoPagador === 2) rotulos.push(`Paga: ${item.pagadorNome || 'terceiro'}`);
    return rotulos;
  }

  private coberturaTooltip(item: EntradaSaidaSearchOutput): string | null {
    const dicas: string[] = [];
    if (item.ehExcedente) dicas.push('Entrada acima das vagas do acordo');
    else if (item.acordoCobrancaId) dicas.push('Dentro do acordo');
    if (item.tipoPagador === 2) {
      dicas.push(`Fatura para ${item.pagadorNome || 'terceiro'}; movimento da transportadora`);
    }
    return dicas.length ? dicas.join(' · ') : null;
  }

  /** Pills de cobertura (HTML em string: só classes globais de gts-grid.css). */
  private coberturaHtml(item: EntradaSaidaSearchOutput): string {
    const pill = (tone: GtsPill['tone'], label: string) =>
      `<span class="gts-pill" data-tone="${tone}"><span class="gts-pill__dot" aria-hidden="true"></span>${gtsEscapeHtml(label)}</span>`;
    const pills: string[] = [];
    if (item.ehExcedente) pills.push(pill('warning', 'Excedente'));
    else if (item.acordoCobrancaId) pills.push(pill('info', 'Acordo'));
    if (item.tipoPagador === 2) pills.push(pill('info', `Paga: ${item.pagadorNome || 'terceiro'}`));
    return pills.length ? `<span class="gts-grid__icon-list">${pills.join('')}</span>` : '—';
  }

  ehStatusSaida(item: EntradaSaidaSearchOutput): boolean {
    return (
      !!item.dataHoraSaida ||
      parseEntradaSaidaStatus(item.status) === EntradaSaidaStatus.Saida
    );
  }

  /** Contagens da portaria via GET `/api/EntradaSaida/resumo-portaria`. */
  readonly veiculosNoPatio = signal(0);
  readonly veiculosSuspensos = signal(0);
  /** Série dos últimos 7 dias. Sem histórico inventado. */
  readonly kpiEntradas = signal<KpiTendencia>(KPI_TENDENCIA_VAZIA);
  readonly kpiSaidas = signal<KpiTendencia>(KPI_TENDENCIA_VAZIA);
  readonly kpiAgendados = signal<KpiTendencia>(KPI_TENDENCIA_VAZIA);

  readonly tempoMedioPatio = computed(() => {
    const rawValue = this.dashboardTempoReal()?.['tempoMedioPatio'];
    if (typeof rawValue !== 'string') {
      return '00h 00m';
    }
    const raw = rawValue.trim();
    if (!raw) {
      return '00h 00m';
    }
    const parts = raw.split(':');
    if (parts.length >= 2) {
      return `${parts[0].padStart(2, '0')}h ${parts[1].padStart(2, '0')}m`;
    }
    return raw.includes('h') ? raw : `${raw}m`;
  });

  readonly monitoramentoItens = computed((): MonitoramentoItemVm[] =>
    this.movimentacoesTempoReal()
      .slice(0, 5)
      .map((item) => ({
        id: item.id,
        data: this.formatarDataMonitoramento(item.dataHoraSaida || item.dataHoraEntrada),
        horario: item.horario,
        placa: item.placa || '—',
        motorista: item.motorista || '—',
        transportadora: item.transportadora || '—',
        status: item.status,
        statusLabel: item.statusLabel?.trim() || ''
      }))
  );

  readonly ultimosAlertas = computed((): AlertaItemVm[] => {
    const locais = this.portariaAlertas.items().map((alerta) => ({
      id: alerta.id,
      titulo: alerta.titulo,
      descricao: alerta.descricao,
      tempoRelativo: this.tempoRelativo(new Date(alerta.createdAtMs).toISOString()),
      sortMs: alerta.createdAtMs
    }));

    const doFeed = this.movimentacoesTempoReal().map((item) => ({
      id: `feed-${item.id}`,
      titulo: this.tituloAlertaMonitoramento(item),
      descricao: `Placa ${item.placa || 'não informada'} - ${item.transportadora || '—'}`,
      tempoRelativo: this.tempoRelativo(item.dataHoraSaida || item.dataHoraEntrada),
      sortMs: item.horarioSortMs
    }));

    const byId = new Map<string, (typeof locais)[number]>();
    // A ação feita nesta tela já gerou o alerta, com a hora certa: não repete o mesmo pelo feed.
    const chave = (a: { titulo: string; descricao: string }) => `${a.titulo}|${a.descricao}`;
    const jaAvisados = new Set(locais.map(chave));
    for (const item of doFeed) {
      if (!jaAvisados.has(chave(item))) byId.set(item.id, item);
    }
    for (const item of locais) {
      byId.set(item.id, item);
    }

    return [...byId.values()]
      .sort((a, b) => b.sortMs - a.sortMs)
      .slice(0, 5)
      .map(({ id, titulo, descricao, tempoRelativo }) => {
        const [, placa = null, resto = descricao] = /^Placa ([A-Z]{3}-?\w{4}) - (.*)$/i.exec(descricao) ?? [];
        return { id, titulo, placa, descricao: resto, tempoRelativo };
      });
  });

  private tituloAlertaMonitoramento(item: MovimentacaoTempoRealVm): string {
    const label = (item.statusLabel || '').trim();
    const normalized = label
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

    if (item.status === 'saida' || normalized.includes('saida')) {
      return 'Saída registrada com sucesso';
    }
    if (normalized.includes('suspens')) {
      return 'Permanência suspensa';
    }
    if (normalized.includes('agend')) {
      return 'Agendamento registrado';
    }
    if (item.status === 'entrada' || normalized.includes('entrada')) {
      return 'Entrada registrada';
    }
    return label || 'Movimentação em andamento';
  }

  labelStatusMonitoramento(item: MonitoramentoItemVm | StatusMonitoramento): string {
    if (typeof item === 'object' && item?.statusLabel) {
      const label = item.statusLabel.trim();
      if (label) return label === 'Saida' ? 'Saída' : label;
    }
    const status = typeof item === 'object' ? item.status : item;
    if (status === 'saida') return 'Saída';
    if (status === 'aberto') return 'No pátio';
    return 'Entrada';
  }

  /**
   * Registro rápido de entrada: valida campos obrigatórios preenchidos e envia POST `/EntradaSaida`.
   */
  abrirRegistroEntradaRapida(): void {
    if (!this.canGravar || this.processandoRegistroRapido()) return;
    const erroObrigatorios = this.mensagemValidacaoCamposObrigatoriosEntrada();
    if (erroObrigatorios) {
      this.toast.error(erroObrigatorios);
      return;
    }
    if (this.alertaAcordoExcedente && this.alertaAcordoRegistroRapido) {
      const detalhe = this.alertaAcordoRegistroRapido;
      if (!confirm(`${detalhe}\n\nDeseja registrar a entrada mesmo assim?`)) return;
    }
    this.processandoRegistroRapido.set(true);
    if (!this.placaComAgendamentoPendente || this.agendamentoPendenteId <= 0) {
      this.postEntradaSaidaAposValidacao();
      return;
    }
    this.entradaAgendadaAvisos.confirmar(this.agendamentoPendenteId).subscribe((ok) => {
      if (ok) this.postEntradaSaidaAposValidacao();
      else this.processandoRegistroRapido.set(false);
    });
  }

  abrirModalEntrada(): void {
    if (!this.canGravar || this.processandoRegistroRapido()) return;
    this.limparRegistroRapido();
    this.entradaPelaCamera.set(false);
    this.carregarParametrosEntrada();
    this.entradaModalOpen.set(true);
  }

  /** O que o operador escolheu no modal da placa lida: usa os mesmos fluxos dos botões da tela. */
  executarDecisaoPlaca({ acao, placa, entradaSaidaId, suspenso }: DecisaoPlaca): void {
    const movimento: EntradaSaidaSearchOutput = {
      id: entradaSaidaId ?? 0,
      descricao: '',
      motoristaId: 0,
      nomeMotorista: '',
      transportadoraId: 0,
      nomeTransportadora: '',
      veiculoId: 0,
      placaVeiculo: placa,
      dataHoraEntrada: '',
      dataHoraSaida: null,
      status: suspenso ? EntradaSaidaStatus.Suspenso : EntradaSaidaStatus.Entrada
    };
    switch (acao) {
      case 'registrarEntrada':
        this.abrirEntradaPelaCamera(placa);
        return;
      case 'corrigirPlaca':
        this.abrirModalEntrada();
        return;
      case 'registrarSaida':
        this.abrirPermanencia(movimento, 'finalizar');
        return;
      case 'suspender':
      case 'retornar':
        this.executarSuspensaoOuRetorno(movimento);
    }
  }

  /** Placa lida sem agendamento. Não troca a que já está sendo registrada. */
  abrirEntradaPelaCamera(placa: string): void {
    if (this.entradaModalOpen()) return;
    this.abrirModalEntrada();
    if (!this.entradaModalOpen()) return;
    this.entradaPelaCamera.set(true);
    this.onRegistroRapidoPlacaInput(placa);
  }

  fecharModalEntrada(): void {
    if (this.processandoRegistroRapido()) return;
    this.entradaModalOpen.set(false);
  }

  confirmarEntradaModal(): void {
    this.abrirRegistroEntradaRapida();
  }

  abrirModalSaida(): void {
    if (!this.canGravar || this.processandoRegistroRapido()) return;
    this.saidaModalBusca.set('');
    this.saidaModalFiltroTipo.set(null);
    this.saidaModalPagina.set(1);
    this.saidaModalSelecionadoId.set(null);
    this.saidaFiltrosVisiveis.set(true);
    this.saidaModalOpen.set(true);
    this.carregarVeiculosEmAbertoSaida();
  }

  fecharModalSaida(): void {
    this.saidaModalOpen.set(false);
  }

  alternarFiltrosSaida(): void {
    this.saidaFiltrosVisiveis.update((v) => !v);
  }

  onSaidaModalBuscaChange(valor: string): void {
    this.saidaModalBusca.set(valor);
    this.saidaModalPagina.set(1);
  }

  aplicarFiltroTipoSaida(tipo: string | null): void {
    this.saidaModalFiltroTipo.set(tipo);
    this.saidaModalPagina.set(1);
  }

  irPaginaSaida(pagina: number): void {
    const total = this.saidaModalTotalPaginas();
    const next = Math.min(total, Math.max(1, pagina));
    this.saidaModalPagina.set(next);
  }

  selecionarLinhaSaida(id: number): void {
    this.saidaModalSelecionadoId.set(id);
  }

  darSaidaDoModal(item: EntradaSaidaSearchOutput): void {
    if (!this.canGravar) return;
    this.saidaModalSelecionadoId.set(item.id);
    this.saidaModalOpen.set(false);
    this.abrirPermanencia(item, 'finalizar');
  }

  suspenderOuRetomarDoModalSaida(item: EntradaSaidaSearchOutput): void {
    if (!this.canGravar) return;
    this.saidaModalSelecionadoId.set(item.id);
    this.executarSuspensaoOuRetorno(item);
  }

  /** Retoma permanência do movimento em aberto detectado pela placa no modal de entrada. */
  retomarDoModalEntrada(): void {
    if (!this.canGravar || !this.registroRapidoSuspenso || this.registroRapidoEntradaId <= 0) return;
    const item: EntradaSaidaSearchOutput = {
      id: this.registroRapidoEntradaId,
      descricao: '',
      motoristaId: 0,
      nomeMotorista: String(this.registroRapido.motorista ?? ''),
      transportadoraId: this.registroRapidoTransportadoraId,
      nomeTransportadora: String(this.registroRapido.transportadoraRazaoSocial ?? ''),
      veiculoId: 0,
      placaVeiculo: normalizePlaca(this.registroRapido.placa),
      dataHoraEntrada: '',
      dataHoraSaida: null,
      status: EntradaSaidaStatus.Suspenso
    };
    this.executarSuspensaoOuRetorno(item);
  }

  tempoNoPatioDesde(dataHoraEntrada: string | null | undefined): string {
    if (!dataHoraEntrada) return '—';
    const inicio = new Date(dataHoraEntrada).getTime();
    if (!Number.isFinite(inicio)) return '—';
    const minutos = Math.max(0, Math.floor((Date.now() - inicio) / 60_000));
    return this.formatarMinutos(minutos);
  }

  private carregarVeiculosEmAbertoSaida(): void {
    if (this.auth.needsEstacionamentoSelection()) {
      this.toast.error('Selecione o estacionamento da sessão antes de consultar veículos em aberto.');
      this.saidaModalItens.set([]);
      return;
    }
    this.cancelarSaidaModalLista$.next();
    this.saidaModalLoading.set(true);
    const pageSize = 100;
    const carregarPagina = (
      pagina: number,
      acumulado: EntradaSaidaSearchOutput[]
    ): void => {
      this.entradaSaidaService
        .buscar({
          somenteEmAberto: true,
          estacionamentoId: this.estacionamentoIdDaSessao() ?? undefined,
          numeroPagina: pagina,
          tamanhoPagina: pageSize,
          propriedade: 'DataHoraEntrada',
          sort: 'Desc'
        })
        .pipe(takeUntil(this.cancelarSaidaModalLista$))
        .subscribe({
          next: (page) => {
            const lote = (page.items ?? [])
              .filter((item) => !item.dataHoraSaida)
              .filter((item) => this.itemPertenceAoPatioSessao(item));
            const todos = [...acumulado, ...lote];
            const total = Number(page.totalCount) || todos.length;
            const temMais = todos.length < total && lote.length > 0;
            if (temMais && pagina < 50) {
              carregarPagina(pagina + 1, todos);
              return;
            }
            this.saidaModalItens.set(todos);
            this.saidaModalPagina.set(1);
            this.saidaModalLoading.set(false);
          },
          error: (err: ApiError) => {
            this.saidaModalItens.set([]);
            this.saidaModalLoading.set(false);
            this.toast.error(err?.message ?? 'Erro ao carregar veículos em aberto.');
          }
        });
    };
    carregarPagina(1, []);
  }

  private chaveTipoVeiculoSaida(item: EntradaSaidaSearchOutput): string | null {
    const tipo = String(item.tipoVeiculo ?? '').trim();
    if (tipo) return tipo.toLowerCase();
    const carga = item.tipoCarga;
    if (carga == null || carga === '') return null;
    return `carga:${String(carga).toLowerCase()}`;
  }

  private labelTipoVeiculoSaida(item: EntradaSaidaSearchOutput): string | null {
    const tipo = String(item.tipoVeiculo ?? '').trim();
    if (tipo) return tipo;
    if (item.tipoCarga == null || item.tipoCarga === '') return null;
    return tipoCargaLabel(item.tipoCarga) ?? String(item.tipoCarga);
  }

  /** POST `EntradaSaida` — chamado somente após `mensagemValidacaoCamposObrigatoriosEntrada()` retornar null. */
  private postEntradaSaidaAposValidacao(): void {
    const placaNorm = normalizePlaca(this.registroRapido.placa);
    this.montarPayloadEntradaSaidaAtualizado().subscribe({
      next: (payload) => {
        this.service.create(payload).subscribe({
          next: (criado) => {
            this.processandoRegistroRapido.set(false);
            void this.ofertarReciboAposOperacao({
              id: criado?.id ?? 0,
              modo: ModoRecibo.Entrada,
              placa: placaNorm,
              ehExcedente: criado?.ehExcedente === true,
              acordoCobrancaId: criado?.acordoCobrancaId ?? null,
              mensagem: 'Entrada registrada. Deseja visualizar o recibo de entrada?'
            });
            this.entradaModalOpen.set(false);
            this.atualizarTela();
            this.limparRegistroRapido();
          },
          error: (err: ApiError) => {
            this.processandoRegistroRapido.set(false);
            this.toast.error(err?.message ?? 'Erro ao registrar entrada.');
          }
        });
      },
      error: () => {
        this.processandoRegistroRapido.set(false);
        this.toast.error('Erro ao montar payload de entrada.');
      }
    });
  }

  private montarPayloadEntradaSaidaAtualizado() {
    const cpfDigits = String(this.registroRapido.motoristaCpf ?? '').replace(/\D/g, '');
    const cnpjDigits = String(this.registroRapido.transportadoraCnpj ?? '').replace(/\D/g, '');
    const placaNorm = normalizePlaca(this.registroRapido.placa);

    const motorista$ =
      this.cpfPossui11Digitos(cpfDigits) && this.registroRapidoTransportadoraId > 0
        ? this.motoristaService.obterPorCpf(cpfDigits, this.registroRapidoTransportadoraId)
        : of(null);
    const transportadora$ = this.cnpjPossui14Digitos(cnpjDigits)
      ? this.transportadoraService.obterTransportadoraPorCnpj(cnpjDigits)
      : of(null);

    return forkJoin({ motorista: motorista$, transportadora: transportadora$ }).pipe(
      map(({ motorista, transportadora }) => ({
        status: EntradaSaidaStatus.Entrada,
        dataHoraEntrada: toLocalIsoDateTime(),
        observacao: this.observacaoParaApi(this.registroRapido.observacao),
        // Pátio que exige só a placa: sem CPF, a entrada fica sem motorista.
        ...(cpfDigits
          ? {
              motorista: {
                id: Number(motorista?.id) > 0 ? Number(motorista?.id) : undefined,
                cpf: cpfDigits,
                nome: String(this.registroRapido.motorista ?? '').trim() || undefined
              }
            }
          : {}),
        transportadora: {
          id: Number(transportadora?.id) > 0 ? Number(transportadora?.id) : undefined,
          cnpj: cnpjDigits || undefined,
          razaoSocial: String(this.registroRapido.transportadoraRazaoSocial ?? '').trim() || undefined,
          responsavelLegal:
            String(this.registroRapido.transportadoraResponsavelNome ?? '').trim() || undefined,
          responsavelTelefone: this.telefoneSomenteDigitosParaApi(
            this.registroRapido.transportadoraResponsavelTelefone
          )
        },
        veiculo: {
          placa: placaNorm || undefined,
          tipoCarga: toTipoCargaEnum(this.registroRapido.tipoCarga)
        },
        // Só envia o pagador se o usuário trocou: sem isso o backend mantém o do agendamento.
        ...(this.entradaPagadorOrigem() === 'manual'
          ? { tipoPagador: this.entradaPagadorId() ? 2 : 1, responsavelFaturamentoId: this.entradaPagadorId() }
          : {})
      } satisfies EntradaSaidaPostInput))
    );
  }

  registrarSaidaRapida(): void {
    if (!this.canGravar || this.processandoRegistroRapido()) return;
    const placaNorm = normalizePlaca(this.registroRapido.placa);
    if (!placaCompleta(placaNorm)) {
      this.toast.error('Informe uma placa válida para registrar saída.');
      return;
    }
    const id = this.registroRapidoEntradaId;
    if (id > 0) {
      this.abrirPermanencia(
        {
          id,
          descricao: '',
          motoristaId: 0,
          nomeMotorista: '',
          transportadoraId: this.registroRapidoTransportadoraId,
          nomeTransportadora: '',
          veiculoId: 0,
          placaVeiculo: placaNorm,
          dataHoraEntrada: '',
          dataHoraSaida: null,
          avulso: true
        },
        'finalizar'
      );
      return;
    }
    this.processandoRegistroRapido.set(true);
    this.service.saida(placaNorm, this.registroRapidoEntradaId).subscribe({
      next: () => {
        this.processandoRegistroRapido.set(false);
        void this.avisoPassagem.mostrar({ tipo: 'saida', placa: placaNorm });
        this.atualizarTela();
        this.limparRegistroRapido();
      },
      error: (err: ApiError) => {
        this.processandoRegistroRapido.set(false);
        this.toast.error(err?.message ?? 'Erro ao registrar saída.');
      }
    });
  }

  limparRegistroRapido(): void {
    this.limparPagadorEntrada();
    this.registroRapido = {
      placa: '',
      motorista: '',
      motoristaCpf: '',
      motoristaTelefone: '',
      transportadoraRazaoSocial: '',
      transportadoraCnpj: '',
      transportadoraResponsavelNome: '',
      transportadoraResponsavelTelefone: '',
      tipoCarga: '',
      observacao: ''
    };
    this.buscandoMotoristaPorCpf = false;
    this.motoristaAutoPreenchidoPorCpf = false;
    this.ultimaConsultaCpfRegistroRapido = '';
    this.consultaCpfSequencia++;
    this.buscandoTransportadoraPorCnpj = false;
    this.transportadoraAutoPreenchidaPorCnpj = false;
    this.ultimaConsultaCnpjRegistroRapido = '';
    this.consultaCnpjSequencia++;
    this.ultimaPlacaConsultadaRegistroRapido = '';
    this.camposBloqueadosPorPlaca = false;
    this.existeEntradaEmAbertoPorPlaca = false;
    this.placaComAgendamentoPendente = false;
    this.registroRapidoSuspenso = false;
    this.alertaAcordoRegistroRapido = '';
    this.alertaAcordoExcedente = false;
    this.registroRapidoEntradaId = 0;
    this.registroRapidoTransportadoraId = 0;
    this.fecharSelecionarMotoristaPlaca();
  }

  private aplicarAlertaAcordoRegistroRapido(campos: {
    acordoMensagem: string;
    acordoEntradaGeraExcedente: boolean;
  }): void {
    this.alertaAcordoRegistroRapido = campos.acordoMensagem?.trim() || '';
    this.alertaAcordoExcedente = !!campos.acordoEntradaGeraExcedente;
  }

  formatarMinutos(minutos?: number | null): string {
    if (minutos == null || minutos <= 0) return '0 min';
    if (minutos < 60) return `${minutos} min`;
    const h = Math.floor(minutos / 60);
    const m = minutos % 60;
    return m ? `${h}h ${m}min` : `${h}h`;
  }

  /** Exibe placa com hífen (ABC-1234 / ABC-1D23). */
  formatarPlaca(placa: string | null | undefined): string {
    return formatPlacaDisplay(placa) || '—';
  }

  podeSuspenderOuRetornar(): boolean {
    const registro = this.registroSelecionado();
    if (!registro) return false;
    return !registro.finalizado;
  }

  podeFinalizar(): boolean {
    const registro = this.registroSelecionado();
    if (!registro) return false;
    if (registro.finalizado) return false;
    if (this.saidaValorLoading() || this.saidaProcessando()) return false;
    const valor = this.saidaValor();
    return valor != null && Number.isFinite(valor) && valor >= 0;
  }

  onPermanenciaDataHoraChange(value: string): void {
    this.permanenciaDataHora = value;
    if (this.permanenciaAcao === 'finalizar') {
      this.recalcularCobrancaSaida();
    }
  }

  onSaidaValorDiariaChange(raw: string | number | null): void {
    if (this.saidaValorBloqueado()) return;
    const texto = raw == null ? '' : String(raw);
    this.saidaValorDiariaTexto.set(texto);
    const n = parseBrl(texto);
    this.saidaValorDiaria.set(n != null && n >= 0 ? n : null);
    this.recalcularCobrancaSaida();
  }

  onSaidaValorDiariaBlur(): void {
    if (this.saidaValorBloqueado()) return;
    const n = this.saidaValorDiaria();
    this.saidaValorDiariaTexto.set(n != null ? formatarBrl(n) : '');
  }

  formatarMoeda(valor: number | null | undefined): string {
    if (valor == null || !Number.isFinite(valor)) return '—';
    return formatarBrl(valor);
  }

  formatarDataHoraEntrada(registro: EntradaSaidaOutput | null | undefined): string {
    return formatDateTimeInTimeZone(registro?.dataHoraEntrada, this.timeZoneId());
  }

  /** Recibo disponível com id válido: entrada (ticket) ou saída (com valor). */
  podeVisualizarRecibo(item: EntradaSaidaSearchOutput): boolean {
    return !!item?.id && item.id > 0;
  }

  /** Mantido como alias para templates/testes legados. */
  podeBaixarRecibo(item: EntradaSaidaSearchOutput): boolean {
    return this.podeVisualizarRecibo(item);
  }

  reciboEmCarregamento(): boolean {
    return this.reciboBaixandoId() != null;
  }

  abrirReciboHistorico(item: EntradaSaidaSearchOutput): void {
    if (!this.podeVisualizarRecibo(item) || this.reciboEmCarregamento()) return;
    if (!item?.id || item.id <= 0) {
      this.toast.error('Registro sem id válido para gerar o recibo.');
      return;
    }

    const placa = item.placaVeiculo || String(item.id);
    const temSaida = !!item.dataHoraSaida;

    // Sem saída: ticket de entrada (sem valor).
    if (!temSaida) {
      this.visualizarRecibo({
        id: item.id,
        modo: ModoRecibo.Entrada,
        placa,
        tipoCobranca:
          item.avulso === false ? 'Faturado' : item.avulso === true ? 'Avulso' : null,
        ehExcedente: item.ehExcedente === true,
        avulso: item.avulso,
        acordoCobrancaId: item.acordoCobrancaId ?? null
      });
      return;
    }

    // Com saída: avulso exige valor; faturamento/contrato omite valores no PDF.
    this.reciboBaixandoId.set(item.id);
    this.service
      .obterValorEstacionamento(item.id)
      .pipe(catchError((err: ApiError) => this.tratarErroValorEstacionamento(err, item.id)))
      .subscribe({
        next: (res) => {
          this.reciboBaixandoId.set(null);
          const tipoCobranca =
            res.tipoCobranca?.trim() ||
            (item.avulso === false ? 'Faturado' : item.avulso === true ? 'Avulso' : null);
          const valor =
            res.valor != null && Number.isFinite(Number(res.valor))
              ? Math.round(Number(res.valor) * 100) / 100
              : null;
          this.visualizarRecibo({
            id: item.id,
            modo: ModoRecibo.Saida,
            valor,
            placa,
            tipoCobranca,
            tipoTarifa: res.tipoTarifa === 1 || res.tipoTarifa === 2 ? res.tipoTarifa : null,
            ehExcedente: item.ehExcedente === true,
            avulso: item.avulso,
            acordoCobrancaId: item.acordoCobrancaId ?? null
          });
        },
        error: (err: ApiError) => {
          this.reciboBaixandoId.set(null);
          this.handleApiError(err, 'Erro ao consultar valor do estacionamento.');
        }
      });
  }

  /** @deprecated Use {@link abrirReciboHistorico}. */
  baixarReciboHistorico(item: EntradaSaidaSearchOutput): void {
    this.abrirReciboHistorico(item);
  }

  aceitarReciboConfirm(): void {
    this.fecharReciboConfirm(true);
  }

  recusarReciboConfirm(): void {
    this.fecharReciboConfirm(false);
  }

  private fecharReciboConfirm(aceitar: boolean): void {
    this.reciboConfirmOpen.set(false);
    const resolver = this.reciboConfirmResolver;
    this.reciboConfirmResolver = null;
    resolver?.(aceitar);
  }

  private perguntarImprimirRecibo(mensagem: string): Promise<boolean> {
    if (this.reciboConfirmResolver) {
      this.reciboConfirmResolver(false);
      this.reciboConfirmResolver = null;
    }
    this.reciboConfirmMensagem.set(mensagem);
    this.reciboConfirmOpen.set(true);
    return new Promise<boolean>((resolve) => {
      this.reciboConfirmResolver = resolve;
    });
  }

  /**
   * Pergunta imediatamente; só resolve id / chama recibo se o usuário aceitar.
   */
  private async ofertarReciboAposOperacao(opts: {
    id: number;
    modo: ModoRecibo;
    valor?: number | null;
    placa: string;
    mensagem: string;
    tipoCobranca?: string | null;
    tipoTarifa?: TipoTarifaEstacionamento | null;
    ehExcedente?: boolean | null;
    avulso?: boolean | null;
    acordoCobrancaId?: number | null;
  }): Promise<void> {
    // O aviso confirma o registro; a pergunta do recibo vem depois, sem ficar atrás dele.
    await this.avisoPassagem.mostrar({
      tipo: opts.modo === ModoRecibo.Saida ? 'saida' : 'entrada',
      placa: opts.placa
    });
    const aceitar = await this.perguntarImprimirRecibo(opts.mensagem);
    if (!aceitar) return;

    let id = opts.id;
    if ((!id || id <= 0) && opts.placa) {
      id = await this.resolverIdMovimentoPorPlaca(opts.placa);
    }
    this.visualizarRecibo({
      id,
      modo: opts.modo,
      valor: opts.valor,
      placa: opts.placa,
      tipoCobranca: opts.tipoCobranca,
      tipoTarifa: opts.tipoTarifa,
      ehExcedente: opts.ehExcedente,
      avulso: opts.avulso,
      acordoCobrancaId: opts.acordoCobrancaId
    });
  }

  private visualizarRecibo(opts: {
    id: number;
    modo: ModoRecibo;
    valor?: number | null;
    placa: string;
    tipoCobranca?: string | null;
    tipoTarifa?: TipoTarifaEstacionamento | null;
    ehExcedente?: boolean | null;
    avulso?: boolean | null;
    acordoCobrancaId?: number | null;
  }): void {
    const id = opts.id;
    if (!id || id <= 0) {
      this.toast.error('Não foi possível identificar o movimento para gerar o recibo.');
      return;
    }

    this.reciboBaixandoId.set(id);
    this.reciboPdf
      .gerar({
        id,
        modo: opts.modo,
        placa: opts.placa,
        valor: opts.modo === ModoRecibo.Saida ? opts.valor : null,
        // Sem fallback para signals de saída: evita contaminar recibo do histórico.
        tipoCobranca: opts.tipoCobranca?.trim() || null,
        tipoTarifa: opts.tipoTarifa === 1 || opts.tipoTarifa === 2 ? opts.tipoTarifa : null,
        ehExcedente: opts.ehExcedente === true,
        avulso: opts.avulso,
        acordoCobrancaId: opts.acordoCobrancaId ?? null
      })
      .pipe(finalize(() => this.reciboBaixandoId.set(null)))
      .subscribe({
        next: (blob) => {
          const prefixo = opts.modo === ModoRecibo.Entrada ? 'ticket-entrada' : 'recibo';
          this.abrirPreviewRecibo(blob, `${prefixo}-${opts.placa || id}.pdf`);
        },
        error: (err: ApiError | Error) => {
          if (err instanceof Error && !(err as ApiError).status) {
            this.toast.error(err.message || 'Falha ao gerar o recibo PDF.');
            return;
          }
          this.handleApiError(err as ApiError, 'Falha ao gerar o recibo PDF.');
        }
      });
  }

  private resolverIdMovimentoPorPlaca(placa: string): Promise<number> {
    return new Promise((resolve) => {
      this.service
        .buscar({
          placa,
          somenteEmAberto: true,
          estacionamentoId: this.estacionamentoIdDaSessao() ?? undefined,
          numeroPagina: 1,
          tamanhoPagina: 1
        })
        .subscribe({
          next: (paged) => {
            const item = (paged.items ?? []).find((row) => this.itemPertenceAoPatioSessao(row));
            resolve(item?.id ?? 0);
          },
          error: () => resolve(0)
        });
    });
  }

  fecharPreviewRecibo(): void {
    if (this.reciboPreviewObjectUrl) {
      URL.revokeObjectURL(this.reciboPreviewObjectUrl);
      this.reciboPreviewObjectUrl = null;
    }
    this.reciboPreviewBlob = null;
    this.reciboPreviewUrl.set(null);
    this.reciboPreviewOpen.set(false);
  }

  baixarReciboDaPreview(): void {
    const blob = this.reciboPreviewBlob;
    if (!blob) {
      this.toast.error('Recibo indisponível para download.');
      return;
    }
    this.downloadBlob(blob, this.reciboPreviewFileName());
  }

  imprimirReciboDaPreview(): void {
    const blob = this.reciboPreviewBlob;
    if (!blob) {
      this.toast.error('Recibo indisponível para impressão.');
      return;
    }

    // URL própria da impressão: sobrevive ao fechar o modal (não usa o object URL do iframe).
    const printUrl = URL.createObjectURL(blob);
    const printWin = window.open(printUrl, '_blank');
    if (!printWin) {
      URL.revokeObjectURL(printUrl);
      const frame = document.getElementById('recibo-preview-iframe') as HTMLIFrameElement | null;
      if (frame?.contentWindow) {
        try {
          frame.contentWindow.focus();
          frame.contentWindow.print();
          return;
        } catch {
          /* fallthrough */
        }
      }
      this.toast.error('Permita pop-ups para imprimir o recibo, ou use Download.');
      return;
    }

    window.setTimeout(() => URL.revokeObjectURL(printUrl), 60_000);

    const tentarPrint = (): void => {
      try {
        printWin.focus();
        printWin.print();
      } catch {
        /* Visualizador nativo: o usuário pode imprimir pelo menu da aba. */
      }
    };
    try {
      printWin.addEventListener('load', tentarPrint);
    } catch {
      /* ignore */
    }
    window.setTimeout(tentarPrint, 400);
  }

  estaSuspenso(item: EntradaSaidaSearchOutput | EntradaSaidaOutput | null | undefined): boolean {
    if (!item) return false;
    if ('permanenciaSuspensa' in item && typeof item.permanenciaSuspensa === 'boolean') {
      return item.permanenciaSuspensa;
    }
    return parseEntradaSaidaStatus((item as EntradaSaidaSearchOutput).status) === EntradaSaidaStatus.Suspenso;
  }

  /** Em aberto no pátio (Entrada/Suspenso): único caso em que a API aceita registrar a saída. */
  estaAbertoNoPatio(item: EntradaSaidaSearchOutput | null | undefined): boolean {
    if (!item || item.dataHoraSaida) return false;
    const situacao = this.statusTabelaLabel(item);
    return situacao === 'No pátio' || situacao === 'Suspenso';
  }

  placaSelecionada(): string {
    const veiculo = this.registroSelecionado()?.veiculo as
      | { placa?: string; Placa?: string }
      | undefined;
    return veiculo?.placa ?? veiculo?.Placa ?? '—';
  }

  private finalizarAcaoPermanencia(): void {
    this.permanenciaOpen.set(false);
    this.resetSaidaValorState();
    this.atualizarTela();
    const resumoId = this.resumoMovimentoId();
    if (resumoId) {
      const item = this.registros().find((r) => r.id === resumoId);
      if (item) {
        this.selecionarMovimento(item);
      }
    }
  }

  private isEntradaHoje(dataHora: string | null | undefined): boolean {
    if (!dataHora?.trim()) return false;
    const d = new Date(dataHora);
    if (Number.isNaN(d.getTime())) return false;
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  }

  /**
   * Movimento que já passou pela portaria (entrada efetiva).
   * Agendado/Cancelado usam DataHoraEntrada só como horário previsto — não contam como entrada.
   */
  private contaComoEntradaReal(
    status: EntradaSaidaStatus | number | string | null | undefined
  ): boolean {
    const parsed = parseEntradaSaidaStatus(status);
    return (
      parsed === EntradaSaidaStatus.Entrada ||
      parsed === EntradaSaidaStatus.Saida ||
      parsed === EntradaSaidaStatus.Suspenso
    );
  }

  private confirmarSaidaComRecibo(item: EntradaSaidaOutput): void {
    const placa = this.placaSelecionada();
    if (!placa || placa === '—') {
      this.toast.error('Placa não encontrada para registrar a saída.');
      return;
    }
    const tipoCobranca = this.saidaTipoCobranca();
    const faturamento = isModalidadeFaturamento({
      tipoCobranca,
      acordoCobrancaId: item.acordoCobrancaId,
      ehExcedente: item.ehExcedente
    });
    const valor = this.saidaValor();
    if (!faturamento && (valor == null || !Number.isFinite(valor) || valor < 0)) {
      this.toast.error(
        this.saidaTipoTarifa() === 1
          ? 'Informe o valor da hora para calcular o total do recibo.'
          : 'Informe o valor da diária para calcular o total do recibo.'
      );
      return;
    }
    if (this.saidaProcessando()) return;

    if (faturamento) {
      this.executarSaidaComPagamento(item, placa, tipoCobranca, faturamento, valor, null);
      return;
    }

    this.dialog
      .open(SaidaPagamentoDialogComponent, {
        width: '560px',
        maxWidth: '95vw',
        disableClose: true,
        data: { placa, valor: valor ?? 0 }
      })
      .afterClosed()
      .subscribe((result: SaidaPagamentoDialogResult | undefined) => {
        if (!result?.modalidadeRecebimento) return;
        this.executarSaidaComPagamento(
          item,
          placa,
          tipoCobranca,
          faturamento,
          valor,
          result.modalidadeRecebimento
        );
      });
  }

  private executarSaidaComPagamento(
    item: EntradaSaidaOutput,
    placa: string,
    tipoCobranca: string,
    faturamento: boolean,
    valor: number | null,
    modalidadeRecebimento: ModalidadeRecebimento | null
  ): void {
    let valorCobrado = valor;
    this.saidaProcessando.set(true);
    this.service
      .saida(placa, item.id)
      .pipe(
        switchMap(() => {
          if (faturamento || valor == null || !Number.isFinite(valor) || valor < 0) {
            return of(null);
          }
          return this.faturaService
            .gerarAvulso({
              entradaSaidaId: item.id,
              valor,
              modalidadeRecebimento
            })
            .pipe(
              tap((fatura) => {
                if (!fatura || fatura.valorTotal === valor) return;
                // Virou a hora/diária entre abrir a janela e confirmar: vale o valor do servidor.
                valorCobrado = fatura.valorTotal;
                this.toast.warning(
                  `Valor atualizado na saída: R$ ${this.formatarMoeda(fatura.valorTotal)} (a janela mostrava R$ ${this.formatarMoeda(valor)}).`
                );
              }),
              catchError((err: ApiError) => {
                this.handleApiError(
                  err,
                  'Saída registrada, mas não foi possível gravar valor/forma de pagamento.'
                );
                return of(null);
              })
            );
        }),
        finalize(() => this.saidaProcessando.set(false))
      )
      .subscribe({
        next: () => {
          void this.ofertarReciboAposOperacao({
            id: item.id,
            modo: ModoRecibo.Saida,
            valor: faturamento ? null : valorCobrado,
            placa,
            tipoCobranca,
            tipoTarifa: this.saidaTipoTarifa(),
            ehExcedente: item.ehExcedente === true,
            acordoCobrancaId: item.acordoCobrancaId ?? null,
            mensagem: 'Saída registrada. Deseja visualizar o recibo de saída?'
          });
          this.finalizarAcaoPermanencia();
          this.limparRegistroRapido();
        },
        error: (err: ApiError) => this.handleApiError(err, 'Erro ao registrar saída.')
      });
  }

  private carregarValorEstacionamentoParaSaida(entradaSaidaId: number): void {
    this.cancelarValorEstacionamento$.next();
    if (!entradaSaidaId || entradaSaidaId <= 0) {
      this.aplicarValorEstacionamento(null, false);
      return;
    }
    this.saidaValorLoading.set(true);
    this.service
      .obterValorEstacionamento(entradaSaidaId)
      .pipe(
        takeUntil(this.cancelarValorEstacionamento$),
        catchError((err: ApiError) => this.tratarErroValorEstacionamento(err, entradaSaidaId)),
        finalize(() => this.saidaValorLoading.set(false))
      )
      .subscribe({
        next: (res) => this.aplicarRespostaValorEstacionamento(res),
        error: (err: ApiError) => {
          this.aplicarValorEstacionamento(null, false);
          this.handleApiError(err, 'Erro ao consultar valor do estacionamento.');
        }
      });
  }

  /** 404/204 = sem config ativa (editável). Demais erros sobem para toast. */
  private tratarErroValorEstacionamento(err: ApiError, entradaSaidaId: number) {
    if (err?.status === 404 || err?.status === 204) {
      return of({
        entradaSaidaId,
        estacionamentoId: 0,
        transportadoraId: null,
        configuracaoCobrancaId: null,
        valor: null as number | null,
        origem: 'Indisponivel',
        valorUnitario: null as number | null,
        quantidadeUnidades: null as number | null,
        tipoTarifa: null as TipoTarifaEstacionamento | null,
        tipoCobranca: 'Avulso'
      });
    }
    return throwError(() => err);
  }

  private aplicarRespostaValorEstacionamento(res: {
    valor: number | null;
    valorUnitario: number | null;
    quantidadeUnidades: number | null;
    tipoTarifa: TipoTarifaEstacionamento | null;
    tipoCobranca?: string;
    origem: string;
  }): void {
    this.saidaValorDefinidoPelaApi = false;
    this.saidaTipoTarifa.set(res.tipoTarifa === 1 || res.tipoTarifa === 2 ? res.tipoTarifa : 2);
    this.saidaTipoCobranca.set(res.tipoCobranca?.trim() || 'Avulso');

    const valorTotal =
      res.valor != null && Number.isFinite(Number(res.valor))
        ? Math.round(Number(res.valor) * 100) / 100
        : null;
    const unitario =
      res.valorUnitario != null && Number.isFinite(Number(res.valorUnitario))
        ? Math.round(Number(res.valorUnitario) * 100) / 100
        : null;
    const qtdApi =
      res.quantidadeUnidades != null &&
      Number.isFinite(Number(res.quantidadeUnidades)) &&
      Number(res.quantidadeUnidades) >= 0
        ? Math.trunc(Number(res.quantidadeUnidades))
        : null;

    // Quem decide o valor é o servidor (relógio do pátio e tolerância); a tela só exibe.
    if (valorTotal != null) {
      const qtd = qtdApi ?? 1;
      const unitarioExibido =
        unitario ?? (qtd > 0 ? Math.round((valorTotal / qtd) * 100) / 100 : valorTotal);
      this.saidaValorDefinidoPelaApi = true;
      this.saidaValorBloqueado.set(true);
      this.saidaQuantidadeDiarias.set(qtd);
      this.saidaValorDiaria.set(unitarioExibido);
      this.saidaValorDiariaTexto.set(formatarBrl(unitarioExibido));
      this.saidaValor.set(valorTotal);
      return;
    }

    this.aplicarValorEstacionamento(null, false);
  }

  private aplicarValorEstacionamento(valorUnitario: number | null, bloqueado: boolean): void {
    this.saidaValorDiaria.set(valorUnitario);
    this.saidaValorDiariaTexto.set(valorUnitario != null ? formatarBrl(valorUnitario) : '');
    this.saidaValorBloqueado.set(bloqueado);
    this.recalcularCobrancaSaida();
  }

  private recalcularCobrancaSaida(): void {
    if (this.saidaValorDefinidoPelaApi) return;
    const entrada = this.registroSelecionado()?.dataHoraEntrada;
    const qtd = calcularQuantidadeUnidades(
      entrada,
      this.permanenciaDataHora,
      this.saidaTipoTarifa(),
      this.timeZoneId(),
      this.minutosToleranciaPermanencia()
    );
    this.saidaQuantidadeDiarias.set(qtd);
    this.saidaValor.set(calcularTotalDiarias(this.saidaValorDiaria(), qtd));
  }

  private resetSaidaValorState(): void {
    this.cancelarValorEstacionamento$.next();
    this.saidaValorDefinidoPelaApi = false;
    this.saidaValorDiaria.set(null);
    this.saidaValorDiariaTexto.set('');
    this.saidaQuantidadeDiarias.set(1);
    this.saidaTipoTarifa.set(null);
    this.saidaTipoCobranca.set('Avulso');
    this.saidaValor.set(null);
    this.saidaValorBloqueado.set(false);
    this.saidaValorLoading.set(false);
    this.saidaProcessando.set(false);
  }

  private downloadBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  private abrirPreviewRecibo(blob: Blob, fileName: string): void {
    this.fecharPreviewRecibo();
    const pdfBlob =
      blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
    this.reciboPreviewBlob = pdfBlob;
    this.reciboPreviewObjectUrl = URL.createObjectURL(pdfBlob);
    this.reciboPreviewFileName.set(fileName);
    this.reciboPreviewUrl.set(
      this.sanitizer.bypassSecurityTrustResourceUrl(this.reciboPreviewObjectUrl)
    );
    this.reciboPreviewOpen.set(true);
  }

  private applyPagedResult(paged: EntradaSaidaPagedResult<EntradaSaidaSearchOutput>): void {
    const items = (paged.items ?? []).filter((item) => this.itemPertenceAoPatioSessao(item));
    this.registros.set(items);
    this.totalCount.set(paged.totalCount ?? 0);
    this.numeroPagina.set(paged.numeroPagina ?? 1);
    this.tamanhoPagina.set(paged.tamanhoPagina ?? 20);
    this.loading.set(false);
    this.carregarHistoricosSuspensao(items.map((item) => item.id));
  }

  private mapSortColToPropriedade(col: MovimentosListaSortCol): string {
    switch (col) {
      case 'placa':
        return 'PlacaVeiculo';
      case 'motorista':
        return 'NomeMotorista';
      case 'transportadora':
        return 'NomeTransportadora';
      case 'entrada':
        return 'DataHoraEntrada';
      case 'saida':
        return 'DataHoraSaida';
      case 'status':
        return 'Status';
      case 'acordo':
        return 'EhExcedente';
      default:
        return 'DataHoraEntrada';
    }
  }

  private ordenarRegistros(items: EntradaSaidaSearchOutput[]): EntradaSaidaSearchOutput[] {
    const col = this.sortCol();
    const factor = this.sortDir() === 'Asc' ? 1 : -1;
    return [...items].sort((a, b) => this.compareRegistrosPorColuna(a, b, col) * factor);
  }

  private compareRegistrosPorColuna(
    a: EntradaSaidaSearchOutput,
    b: EntradaSaidaSearchOutput,
    col: MovimentosListaSortCol
  ): number {
    switch (col) {
      case 'placa':
        return this.compareStrings(
          normalizePlaca(a.placaVeiculo || ''),
          normalizePlaca(b.placaVeiculo || '')
        );
      case 'motorista':
        return this.compareStrings(a.nomeMotorista, b.nomeMotorista);
      case 'transportadora':
        return this.compareStrings(a.nomeTransportadora, b.nomeTransportadora);
      case 'entrada':
        return this.compareDates(a.dataHoraEntrada, b.dataHoraEntrada);
      case 'saida':
        return this.compareDatesOptional(a.dataHoraSaida, b.dataHoraSaida);
      case 'status':
        return this.statusSortKey(a) - this.statusSortKey(b);
      case 'acordo':
        return this.acordoSortKey(a) - this.acordoSortKey(b);
      default:
        return this.compareDates(a.dataHoraEntrada, b.dataHoraEntrada);
    }
  }

  private compareStrings(a: string, b: string): number {
    return (a || '').localeCompare(b || '', 'pt-BR', { sensitivity: 'base' });
  }

  private compareDates(a: string, b: string): number {
    const msA = Date.parse(a || '');
    const msB = Date.parse(b || '');
    const validA = !Number.isNaN(msA);
    const validB = !Number.isNaN(msB);
    if (!validA && !validB) return 0;
    if (!validA) return -1;
    if (!validB) return 1;
    return msA - msB;
  }

  private compareDatesOptional(a?: string | null, b?: string | null): number {
    const emptyA = !a?.trim();
    const emptyB = !b?.trim();
    if (emptyA && emptyB) return 0;
    if (emptyA) return -1;
    if (emptyB) return 1;
    return this.compareDates(a!, b!);
  }

  private statusSortKey(item: EntradaSaidaSearchOutput): number {
    const parsed = parseEntradaSaidaStatus(item.status);
    if (parsed != null) return parsed;
    return item.dataHoraSaida ? EntradaSaidaStatus.Saida : EntradaSaidaStatus.Entrada;
  }

  private acordoSortKey(item: EntradaSaidaSearchOutput): number {
    if (item.ehExcedente) return 2;
    if (item.acordoCobrancaId) return 1;
    return 0;
  }

  private carregarHistoricosSuspensao(ids: number[]): void {
    const validIds = ids.filter((id) => id > 0);
    if (!validIds.length) {
      this.suspensaoHistoricoPorMovimento.set({});
      return;
    }

    forkJoin(
      validIds.map((id) =>
        this.service.getById(id).pipe(
          catchError(() => of(null)),
          map((detalhe) => ({ id, suspensoes: detalhe?.suspensoes ?? [] }))
        )
      )
    ).subscribe((rows) => {
      const map: Record<number, EntradaSaidaSuspensaoOutput[]> = {};
      for (const row of rows) {
        if (row.suspensoes.length) {
          map[row.id] = row.suspensoes;
        }
      }
      this.suspensaoHistoricoPorMovimento.set(map);
    });
  }

  private handleApiError(err: ApiError, fallback: string, extra?: () => void): void {
    this.loading.set(false);
    extra?.();
    this.toast.error(err?.message ?? fallback);
  }

  private formatarHorario(valor: string | null | undefined): string {
    if (!valor?.trim()) return '--:--';
    const d = new Date(valor);
    if (Number.isNaN(d.getTime())) return '--:--';
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  private formatarDataMonitoramento(valor: string | null | undefined): string {
    if (!valor?.trim()) return '--/--/----';
    const d = new Date(valor);
    if (Number.isNaN(d.getTime())) return '--/--/----';
    return d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  }

  private tempoRelativo(valor: string | null | undefined): string {
    if (!valor?.trim()) return 'agora';
    const d = new Date(valor);
    if (Number.isNaN(d.getTime())) return 'agora';
    const diffMs = Math.max(0, Date.now() - d.getTime());
    const minutos = Math.floor(diffMs / 60000);
    if (minutos < 1) return 'agora';
    if (minutos < 60) return `${minutos} min atrás`;
    const horas = Math.floor(minutos / 60);
    return `${horas} h atrás`;
  }

  private buscarDadosRegistroRapidoPorPlaca(placaNorm: string): void {
    this.buscandoPlacaRegistroRapido = true;
    this.service.obterPorPlaca(placaNorm).subscribe({
      next: (entrada) => {
        this.buscandoPlacaRegistroRapido = false;
        const placaAtualNorm = normalizePlaca(this.registroRapido.placa);
        if (placaAtualNorm !== placaNorm) {
          return;
        }
        if (!entrada) {
          this.limparCamposVinculadosPlacaRegistroRapido();
          return;
        }
        this.aplicarRespostaEntradaPorPlacaNaTela(entrada);
      },
      error: () => {
        this.buscandoPlacaRegistroRapido = false;
        this.limparCamposVinculadosPlacaRegistroRapido();
      }
    });
  }

  private aplicarMascaraCpf(value: string | null | undefined): string {
    const digits = String(value ?? '').replace(/\D/g, '').slice(0, 11);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }

  /**
   * Valida todos os campos obrigatórios do registro rápido.
   * Só retorna null quando pode chamar `postEntradaSaidaAposValidacao` (POST EntradaSaida).
   * Ordem da primeira falha: placa, motorista e CPF.
   */
  private mensagemValidacaoCamposObrigatoriosEntrada(): string | null {
    const placaNorm = normalizePlaca(this.registroRapido.placa);
    if (!placaCompleta(placaNorm)) {
      return 'Informe uma placa válida.';
    }
    const nome = String(this.registroRapido.motorista ?? '').trim();
    const cpf = String(this.registroRapido.motoristaCpf ?? '').trim();
    if (!this.motoristaObrigatorio() && !nome && !cpf) return null;
    if (!nome) {
      return 'Informe o nome do motorista.';
    }
    if (!this.cpfPossui11Digitos(this.registroRapido.motoristaCpf)) {
      return 'Informe o CPF completo do motorista (11 dígitos).';
    }
    return null;
  }

  private cpfPossui11Digitos(valor: string | null | undefined): boolean {
    const digits = String(valor ?? '').replace(/\D/g, '');
    return digits.length === 11;
  }

  /** Telefone BR com DDD obrigatório: 10 dígitos (fixo) ou 11 (celular com 9). */
  private telefoneResponsavelValido(valor: string | null | undefined): boolean {
    const digits = String(valor ?? '').replace(/\D/g, '');
    return digits.length === 10 || digits.length === 11;
  }

  /** Somente dígitos para envio à API (sem máscara). */
  private telefoneSomenteDigitosParaApi(valor: string | null | undefined): string | undefined {
    const digits = String(valor ?? '').replace(/\D/g, '');
    if (digits.length !== 10 && digits.length !== 11) return undefined;
    return digits;
  }

  /** Validação do CNPJ no registro rápido (14 dígitos numéricos). */
  private cnpjPossui14Digitos(valor: string | null | undefined): boolean {
    const digits = String(valor ?? '').replace(/\D/g, '');
    return digits.length === 14;
  }

  private aplicarMascaraCnpj(value: string | null | undefined): string {
    const digits = String(value ?? '').replace(/\D/g, '').slice(0, 14);
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
    if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
    if (digits.length <= 12) {
      return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
    }
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }

  private buscarTransportadoraPorCnpjRegistroRapido(cnpjDigits: string): void {
    const seq = ++this.consultaCnpjSequencia;
    this.buscandoTransportadoraPorCnpj = true;
    this.transportadoraService.obterTransportadoraPorCnpj(cnpjDigits).subscribe({
      next: (dto) => {
        if (seq !== this.consultaCnpjSequencia) return;
        this.buscandoTransportadoraPorCnpj = false;
        const cnpjAtual = String(this.registroRapido.transportadoraCnpj ?? '').replace(/\D/g, '');
        if (cnpjAtual !== cnpjDigits) return;
        if (!dto) {
          this.transportadoraAutoPreenchidaPorCnpj = false;
          return;
        }
        this.registroRapido.transportadoraRazaoSocial = this.encurtarTextoLivre(
          dto.nomeFantasia || dto.razaoSocial || ''
        );
        this.registroRapido.transportadoraResponsavelNome = this.encurtarTextoLivre(dto.responsavelNome ?? '');
        this.registroRapido.transportadoraResponsavelTelefone = this.formatarTelefoneRegistroRapido(
          dto.responsavelCelular ?? dto.telefone ?? ''
        );
        this.transportadoraAutoPreenchidaPorCnpj = true;
      },
      error: () => {
        if (seq !== this.consultaCnpjSequencia) return;
        this.buscandoTransportadoraPorCnpj = false;
        this.transportadoraAutoPreenchidaPorCnpj = false;
      }
    });
  }

  private buscarMotoristaPorCpfRegistroRapido(cpfDigits: string): void {
    const seq = ++this.consultaCpfSequencia;
    const tid = this.registroRapidoTransportadoraId;
    if (!(tid > 0)) {
      this.buscandoMotoristaPorCpf = false;
      this.motoristaAutoPreenchidoPorCpf = false;
      return;
    }
    this.buscandoMotoristaPorCpf = true;
    this.motoristaService.obterPorCpf(cpfDigits, tid).subscribe({
      next: (dto) => {
        if (seq !== this.consultaCpfSequencia) return;
        this.buscandoMotoristaPorCpf = false;
        const cpfAtual = String(this.registroRapido.motoristaCpf ?? '').replace(/\D/g, '');
        if (cpfAtual !== cpfDigits) return;
        if (!dto) {
          this.motoristaAutoPreenchidoPorCpf = false;
          return;
        }
        this.registroRapido.motoristaCpf = this.aplicarMascaraCpf(dto.cpf || cpfDigits);
        this.registroRapido.motorista = this.encurtarTextoLivre(dto.nomeCompleto ?? '');
        this.motoristaAutoPreenchidoPorCpf = true;
      },
      error: () => {
        if (seq !== this.consultaCpfSequencia) return;
        this.buscandoMotoristaPorCpf = false;
        this.motoristaAutoPreenchidoPorCpf = false;
      }
    });
  }

  private limparCamposVinculadosPlacaRegistroRapido(): void {
    this.registroRapido.motorista = '';
    this.registroRapido.motoristaCpf = '';
    this.registroRapido.motoristaTelefone = '';
    this.motoristaAutoPreenchidoPorCpf = false;
    this.ultimaConsultaCpfRegistroRapido = '';
    this.consultaCpfSequencia++;
    this.registroRapido.transportadoraRazaoSocial = '';
    this.registroRapido.transportadoraCnpj = '';
    this.registroRapido.transportadoraResponsavelNome = '';
    this.registroRapido.transportadoraResponsavelTelefone = '';
    this.registroRapido.tipoCarga = '';
    this.transportadoraAutoPreenchidaPorCnpj = false;
    this.ultimaConsultaCnpjRegistroRapido = '';
    this.consultaCnpjSequencia++;
    this.camposBloqueadosPorPlaca = false;
    this.existeEntradaEmAbertoPorPlaca = false;
    this.placaComAgendamentoPendente = false;
    this.registroRapidoSuspenso = false;
    this.alertaAcordoRegistroRapido = '';
    this.alertaAcordoExcedente = false;
    this.registroRapidoEntradaId = 0;
    this.registroRapidoTransportadoraId = 0;
    this.fecharSelecionarMotoristaPlaca();
  }

  private limparCamposDetalheTransportadoraRegistroRapido(): void {
    this.registroRapido.transportadoraRazaoSocial = '';
    this.registroRapido.transportadoraResponsavelNome = '';
    this.registroRapido.transportadoraResponsavelTelefone = '';
  }

  private aplicarRespostaEntradaPorPlacaNaTela(entrada: EntradaSaidaOutput): void {
    const motoristas = extrairMotoristasVinculados(entrada);
    if (motoristas.length > 1) {
      this.aplicarCamposPlacaExcetoMotorista(entrada);
      this.entradaPendenteSelecaoMotorista = entrada;
      this.motoristasVinculadosPlaca = motoristas;
      this.showSelecionarMotoristaPlaca.set(true);
      return;
    }

    this.aplicarRespostaEntradaPorPlacaComMotorista(entrada, motoristas[0] ?? null);
  }

  /** Preenche veículo/transportadora/status sem sobrescrever motorista (aguardando seleção). */
  private aplicarCamposPlacaExcetoMotorista(entrada: EntradaSaidaOutput): void {
    const campos = mapBuscarPorPlacaParaRegistroRapido(entrada, null);
    if (campos.placa) {
      this.registroRapido.placa = campos.placa;
    }
    this.registroRapido.motorista = '';
    this.registroRapido.motoristaCpf = '';
    this.registroRapido.motoristaTelefone = '';
    this.motoristaAutoPreenchidoPorCpf = false;
    if (campos.transportadoraRazaoSocial) {
      this.registroRapido.transportadoraRazaoSocial = this.encurtarTextoLivre(
        campos.transportadoraRazaoSocial
      );
    }
    if (String(campos.transportadoraCnpj).replace(/\D/g, '').length > 0) {
      this.registroRapido.transportadoraCnpj = this.aplicarMascaraCnpj(campos.transportadoraCnpj);
    }
    if (campos.transportadoraResponsavelNome) {
      this.registroRapido.transportadoraResponsavelNome = this.encurtarTextoLivre(
        campos.transportadoraResponsavelNome
      );
    }
    if (campos.transportadoraResponsavelTelefone) {
      this.registroRapido.transportadoraResponsavelTelefone = campos.transportadoraResponsavelTelefone;
    }
    if (campos.tipoCargaLabel) {
      this.registroRapido.tipoCarga = campos.tipoCargaLabel;
    }
    this.existeEntradaEmAbertoPorPlaca = campos.existeEntradaEmAberto;
    this.placaComAgendamentoPendente =
      !campos.existeEntradaEmAberto &&
      parseEntradaSaidaStatus(entrada.status) === EntradaSaidaStatus.Agendado;
    this.agendamentoPendenteId = entrada.id;
    this.registroRapidoSuspenso = campos.existeEntradaEmAberto && this.estaSuspenso(entrada);
    this.aplicarAlertaAcordoRegistroRapido(campos);
    this.camposBloqueadosPorPlaca = true;
    this.registroRapidoEntradaId =
      campos.existeEntradaEmAberto && entrada.id > 0 ? entrada.id : 0;
    this.registroRapidoTransportadoraId =
      entrada.transportadoraId > 0
        ? entrada.transportadoraId
        : Number(entrada.transportadora?.id ?? 0) || 0;
    this.preencherPagadorEntrada(entrada);
  }

  private aplicarRespostaEntradaPorPlacaComMotorista(
    entrada: EntradaSaidaOutput,
    motorista: EntradaSaidaMotoristaVinculoItem | null
  ): void {
    const campos = mapBuscarPorPlacaParaRegistroRapido(entrada, motorista);
    if (campos.placa) {
      this.registroRapido.placa = campos.placa;
    }
    if (campos.motoristaNome) {
      this.registroRapido.motorista = this.encurtarTextoLivre(campos.motoristaNome);
      this.motoristaAutoPreenchidoPorCpf = true;
    } else {
      this.registroRapido.motorista = '';
      this.motoristaAutoPreenchidoPorCpf = false;
    }
    if (campos.motoristaCpf) {
      this.registroRapido.motoristaCpf = this.aplicarMascaraCpf(campos.motoristaCpf);
      this.ultimaConsultaCpfRegistroRapido = String(campos.motoristaCpf).replace(/\D/g, '');
    } else {
      this.registroRapido.motoristaCpf = '';
      this.ultimaConsultaCpfRegistroRapido = '';
    }
    this.registroRapido.motoristaTelefone = campos.motoristaTelefone;
    if (campos.transportadoraRazaoSocial) {
      this.registroRapido.transportadoraRazaoSocial = this.encurtarTextoLivre(
        campos.transportadoraRazaoSocial
      );
    }
    if (String(campos.transportadoraCnpj).replace(/\D/g, '').length > 0) {
      this.registroRapido.transportadoraCnpj = this.aplicarMascaraCnpj(campos.transportadoraCnpj);
    }
    if (campos.transportadoraResponsavelNome) {
      this.registroRapido.transportadoraResponsavelNome = this.encurtarTextoLivre(
        campos.transportadoraResponsavelNome
      );
    }
    if (campos.transportadoraResponsavelTelefone) {
      this.registroRapido.transportadoraResponsavelTelefone = campos.transportadoraResponsavelTelefone;
    }
    if (campos.tipoCargaLabel) {
      this.registroRapido.tipoCarga = campos.tipoCargaLabel;
    }
    this.existeEntradaEmAbertoPorPlaca = campos.existeEntradaEmAberto;
    this.placaComAgendamentoPendente =
      !campos.existeEntradaEmAberto &&
      parseEntradaSaidaStatus(entrada.status) === EntradaSaidaStatus.Agendado;
    this.agendamentoPendenteId = entrada.id;
    this.registroRapidoSuspenso = campos.existeEntradaEmAberto && this.estaSuspenso(entrada);
    this.aplicarAlertaAcordoRegistroRapido(campos);
    this.camposBloqueadosPorPlaca = true;
    this.registroRapidoEntradaId =
      campos.existeEntradaEmAberto && entrada.id > 0 ? entrada.id : 0;
    this.registroRapidoTransportadoraId =
      entrada.transportadoraId > 0
        ? entrada.transportadoraId
        : Number(entrada.transportadora?.id ?? 0) || 0;
    this.preencherPagadorEntrada(entrada);
  }

  // ─── Quem paga (fatura) na entrada ────────────────────────────────────
  temTransportadoraNoRegistro(): boolean {
    return (
      this.registroRapidoTransportadoraId > 0 ||
      String(this.registroRapido.transportadoraCnpj ?? '').replace(/\D/g, '').length === 14
    );
  }

  private limparPagadorEntrada(): void {
    this.entradaPagadorId.set(null);
    this.entradaPagadorNome.set('');
    this.entradaPagadorBloqueado.set(false);
    this.entradaPagadorOrigem.set(null);
  }

  /**
   * Padrão do "Quem paga" na entrada: agendamento da placa (pagador da destinação) >
   * regra de cobrança da transportadora (FOB) > a própria.
   */
  private preencherPagadorEntrada(entrada: EntradaSaidaOutput): void {
    this.limparPagadorEntrada();
    if (this.placaComAgendamentoPendente && entrada.tipoPagador) {
      const id = entrada.tipoPagador === 2 ? (entrada.responsavelFaturamentoId ?? null) : null;
      this.entradaPagadorOrigem.set('agendamento');
      if (!id) return; // agendamento pago pela própria transportadora
      this.entradaPagadorId.set(id);
      this.entradaPagadorBloqueado.set(true);
      this.entradaPagadorNome.set(entrada.pagadorNome || `Pagador #${id}`);
      if (!entrada.pagadorNome) {
        this.responsavelFaturamentoService
          .obterPorId(id)
          .pipe(catchError(() => of(null)))
          .subscribe((r) => {
            if (r && this.entradaPagadorId() === id) {
              this.entradaPagadorNome.set((r.nomeFantasia || r.razaoSocial || '').trim() || `Pagador #${id}`);
            }
          });
      }
      return;
    }
    this.carregarPagadorCobrancaEntrada(this.registroRapidoTransportadoraId);
  }

  private carregarPagadorCobrancaEntrada(transportadoraId: number): void {
    if (!(transportadoraId > 0)) return;
    this.configuracaoCobrancaService
      .listar({ transportadoraId, status: StatusConfiguracaoCobranca.Ativa, numeroPagina: 1, tamanhoPagina: 5 })
      .pipe(catchError(() => of(null)))
      .subscribe((page) => {
        if (transportadoraId !== this.registroRapidoTransportadoraId) return;
        if (this.entradaPagadorOrigem() === 'manual') return;
        const regra = page?.items?.[0];
        if (regra?.tipoPagador === 'terceiro' && regra.responsavelFaturamentoId) {
          this.entradaPagadorId.set(regra.responsavelFaturamentoId);
          this.entradaPagadorNome.set(
            regra.responsavelFaturamentoNome || `Pagador #${regra.responsavelFaturamentoId}`,
          );
          this.entradaPagadorBloqueado.set(true);
          this.entradaPagadorOrigem.set('cobranca');
        }
      });
  }

  /** X limpa (volta para "a própria") e libera a busca; escolher outro = manual. */
  onEntradaPagadorIdChange(id: number | null): void {
    this.entradaPagadorId.set(id && id > 0 ? id : null);
    if (!id) this.entradaPagadorNome.set('');
    this.entradaPagadorBloqueado.set(false);
    this.entradaPagadorOrigem.set('manual');
  }

  selecionarMotoristaVinculadoPlaca(item: EntradaSaidaMotoristaVinculoItem): void {
    const entrada = this.entradaPendenteSelecaoMotorista;
    this.fecharSelecionarMotoristaPlaca();
    if (!entrada) return;
    this.aplicarRespostaEntradaPorPlacaComMotorista(entrada, item);
  }

  fecharSelecionarMotoristaPlaca(): void {
    this.showSelecionarMotoristaPlaca.set(false);
    this.motoristasVinculadosPlaca = [];
    this.entradaPendenteSelecaoMotorista = null;
  }

  formatarCelularMotorista(raw: string | null | undefined): string {
    const digits = String(raw ?? '').replace(/\D/g, '');
    if (digits.length < 10) return '—';
    return formatTelefone(digits);
  }

  formatarCpfListaMotorista(cpf: string | null | undefined): string {
    return this.aplicarMascaraCpf(cpf) || '—';
  }

  formatarPrincipalListaMotorista(principal: boolean | null | undefined): string {
    if (principal === true) return 'Sim';
    if (principal === false) return 'Não';
    return '—';
  }

  private formatarTelefoneRegistroRapido(valor: string | null | undefined): string {
    return formatTelefone(String(valor ?? ''));
  }

  private encurtarTextoLivre(valor: string | null | undefined): string {
    return this.cortarAte(String(valor ?? ''), this.registroRapidoMaxTexto);
  }

  private cortarAte(texto: string, max: number): string {
    if (texto.length <= max) return texto;
    return texto.slice(0, max);
  }

  private observacaoParaApi(observacao: string | undefined): string | undefined {
    const t = observacao?.trim();
    if (!t) return undefined;
    return this.cortarAte(t, this.registroRapidoMaxTexto);
  }

  private toIsoOrUndefined(value: string | null | undefined): string | undefined {
    const iso = datetimeLocalInputToApiIso(value);
    return iso || undefined;
  }

  /**
   * Carrega monitoramento/alertas via HTTP no escopo do pátio (JWT + EstacionamentoId).
   * Na portaria Admin/Transportadora esta lista é a fonte da verdade (não usa hub cruzado).
   */
  private carregarMonitoramentoDoPatio(): void {
    if (!this.isPortariaView() || this.auth.needsEstacionamentoSelection()) {
      this.monitoramentoHttpSeed.set([]);
      this.veiculosNoPatio.set(0);
      this.veiculosSuspensos.set(0);
      this.kpiEntradas.set(KPI_TENDENCIA_VAZIA);
      this.kpiSaidas.set(KPI_TENDENCIA_VAZIA);
      this.kpiAgendados.set(KPI_TENDENCIA_VAZIA);
      return;
    }

    const hoje = criarDataHoje();
    this.monitoramentoCarregadoEm = Date.now();
    this.cancelarMonitoramentoPortaria$.next();
    this.carregarKpisPortaria();
    this.entradaSaidaService
      .buscar({
        numeroPagina: 1,
        tamanhoPagina: 10,
        estacionamentoId: this.estacionamentoIdDaSessao() ?? undefined,
        dataInicial: toIsoDateTimeStart(hoje),
        dataFinal: toIsoDateTimeEnd(hoje),
        propriedade: 'DataHoraEntrada',
        sort: 'Desc'
      })
      .pipe(takeUntil(this.cancelarMonitoramentoPortaria$))
      .subscribe({
        next: (paged) => {
          const mapped = (paged.items ?? [])
            .filter((item) => this.itemPertenceAoPatioSessao(item))
            .map((item, index) => this.mapSearchItemParaMonitoramento(item, index))
            .filter((item): item is MovimentacaoTempoRealVm => item != null)
            .sort((a, b) => b.horarioSortMs - a.horarioSortMs);
          this.monitoramentoHttpSeed.set(mapped);
        },
        error: () => {
          this.monitoramentoHttpSeed.set([]);
        }
      });
  }

  /** Totais do pátio e tendência dos últimos 7 dias, contados no banco em uma chamada só. */
  private carregarKpisPortaria(): void {
    this.entradaSaidaService
      .resumoPortaria()
      .pipe(takeUntil(this.cancelarMonitoramentoPortaria$))
      .subscribe({
        next: ({ noPatio, suspensos, dias }) => {
          this.veiculosNoPatio.set(noPatio);
          this.veiculosSuspensos.set(suspensos);
          this.kpiEntradas.set(tendenciaDaSerie(dias.map((d) => d.entradas)));
          this.kpiSaidas.set(tendenciaDaSerie(dias.map((d) => d.saidas)));
          this.kpiAgendados.set(tendenciaDaSerie(dias.map((d) => d.agendados)));
        },
        // Mantém os últimos números: zerar faria parecer que o pátio esvaziou.
        error: () => undefined
      });
  }

  linhaSpark(serie: number[]): string {
    return sparklineLinha(serie);
  }

  areaSpark(serie: number[]): string {
    return sparklineArea(serie);
  }

  /** EstacionamentoId da sessão (Admin/Transportadora) ou do vínculo fixo. */
  private estacionamentoIdDaSessao(): number | null {
    const id = this.auth.resolveEstacionamentoId();
    return id != null && id > 0 ? id : null;
  }

  /** Defesa no client quando a API ainda devolve itens de outro pátio. */
  private itemPertenceAoPatioSessao(item: EntradaSaidaSearchOutput): boolean {
    const sessionId = this.estacionamentoIdDaSessao();
    if (sessionId == null) return true;
    const itemId = item.estacionamentoId;
    if (itemId == null || itemId <= 0) {
      // Sem campo no DTO: confia no filtro da query/JWT.
      return true;
    }
    return itemId === sessionId;
  }

  private mapSearchItemParaMonitoramento(
    item: EntradaSaidaSearchOutput,
    index: number
  ): MovimentacaoTempoRealVm | null {
    if (!item) return null;
    const saidaIso = item.dataHoraSaida?.trim() || null;
    const entradaIso = item.dataHoraEntrada?.trim() || '';
    const statusLabel = entradaSaidaStatusLabel(parseEntradaSaidaStatus(item.status)) || '';
    const status = this.mapStatusHubParaMonitoramento(statusLabel, !!saidaIso);
    const sortIso = saidaIso || entradaIso;
    const horarioSortMs = sortIso ? Date.parse(sortIso) : 0;

    return {
      id: String(item.id || `${item.placaVeiculo || 'item'}-${entradaIso || index}`),
      horario: this.formatarHorario(saidaIso || entradaIso),
      horarioSortMs: Number.isNaN(horarioSortMs) ? 0 : horarioSortMs,
      placa: item.placaVeiculo?.trim() || '—',
      motorista: item.nomeMotorista?.trim() || '—',
      transportadora: item.nomeTransportadora?.trim() || '—',
      status,
      statusLabel:
        statusLabel || (status === 'saida' ? 'Saída' : status === 'aberto' ? 'Aberto' : 'Entrada'),
      dataHoraEntrada: entradaIso,
      dataHoraSaida: saidaIso
    };
  }

  private mapMovimentacaoHubParaVm(
    source: MovimentacaoAtualizadaItem | unknown,
    index: number
  ): MovimentacaoTempoRealVm | null {
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      return null;
    }

    const row = source as Record<string, unknown>;

    const asText = (value: unknown): string => {
      if (typeof value === 'string') return value.trim();
      if (typeof value === 'number' && Number.isFinite(value)) return String(value);
      if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
      return '';
    };

    const pickText = (...keys: string[]): string => {
      for (const key of keys) {
        const direct = asText(row[key] ?? row[key.charAt(0).toUpperCase() + key.slice(1)]);
        if (direct) return direct;

        const nested = row[key];
        if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
          const obj = nested as Record<string, unknown>;
          const nestedText =
            asText(obj['nome']) ||
            asText(obj['Nome']) ||
            asText(obj['placa']) ||
            asText(obj['Placa']) ||
            asText(obj['razaoSocial']) ||
            asText(obj['RazaoSocial']) ||
            asText(obj['descricao']) ||
            asText(obj['Descricao']);
          if (nestedText) return nestedText;
        }
      }
      return '';
    };

    const horarioIso = pickText('horario', 'dataHoraEntrada', 'entradaEm', 'dataEntrada');
    const saidaIso = pickText('dataHoraSaida', 'saidaEm', 'dataSaida') || null;
    const statusLabel = pickText('status', 'statusDescricao', 'Situacao', 'situacao');
    const status = this.mapStatusHubParaMonitoramento(statusLabel, !!saidaIso);
    const sortIso = saidaIso || horarioIso;
    const horarioSortMs = sortIso ? Date.parse(sortIso) : 0;

    // Backend envia Guid em `id` — não converter para number (NaN quebrava o track do @for).
    const id =
      pickText('id', 'entradaSaidaId', 'movimentacaoId') ||
      `${pickText('veiculo', 'placa') || 'item'}-${horarioIso || index}`;

    return {
      id,
      horario: this.formatarHorario(horarioIso),
      horarioSortMs: Number.isNaN(horarioSortMs) ? 0 : horarioSortMs,
      placa: pickText('veiculo', 'placa', 'placaVeiculo') || '—',
      motorista: pickText('motorista', 'nomeMotorista', 'motoristaNome') || '—',
      transportadora:
        pickText('transportadora', 'nomeTransportadora', 'razaoSocial', 'nomeFantasia') || '—',
      status,
      statusLabel:
        statusLabel || (status === 'saida' ? 'Saída' : status === 'aberto' ? 'Aberto' : 'Entrada'),
      dataHoraEntrada: horarioIso,
      dataHoraSaida: saidaIso
    };
  }

  private mapStatusHubParaMonitoramento(
    statusLabel: string,
    temSaida: boolean
  ): StatusMonitoramento {
    const parsed = parseEntradaSaidaStatus(statusLabel);
    if (parsed === EntradaSaidaStatus.Saida || parsed === EntradaSaidaStatus.Cancelado) {
      return 'saida';
    }
    if (parsed === EntradaSaidaStatus.Agendado || parsed === EntradaSaidaStatus.Suspenso) {
      return 'aberto';
    }
    if (parsed === EntradaSaidaStatus.Entrada) {
      return 'entrada';
    }

    const normalized = statusLabel
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();

    if (temSaida || normalized.includes('saida')) return 'saida';
    if (normalized.includes('agend') || normalized.includes('aberto') || normalized.includes('patio')) {
      return 'aberto';
    }
    if (normalized.includes('entrada')) return 'entrada';
    return temSaida ? 'saida' : 'entrada';
  }
}
