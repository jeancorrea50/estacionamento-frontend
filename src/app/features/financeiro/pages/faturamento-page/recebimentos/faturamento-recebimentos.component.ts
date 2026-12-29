import { SelectionModel } from '@angular/cdk/collections';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, GridApi, GridReadyEvent, IRowNode, SelectionChangedEvent } from 'ag-grid-community';
import { finalize } from 'rxjs/operators';

import type { ApiError } from '../../../../../core/api/models';
import { AuthService } from '../../../../../core/services/auth.service';
import { ThemeService } from '../../../../../core/services/theme.service';
import {
  GTS_GRID_SERVER_COL_DEF,
  gtsActionsColumn,
  gtsDash,
  gtsPillColumn,
  gtsServerPagedGridOptions,
  injectGtsGridTheme,
  type GtsPill
} from '../../../../../shared/grid';
import { CabecalhoPaginaComponent } from '../../../../../shared/ui/cabecalho-pagina/cabecalho-pagina.component';
import { ModalidadeRecebimento } from '../../../models/fatura.models';
import { toApiDateTime, toBrDate } from '../../../mappers/fatura.mapper';
import { FaturaService } from '../../../services/fatura.service';
import { PagamentoService } from '../../../services/pagamento.service';
import { FaturaConfirmDialogComponent } from '../faturas/dialogs/fatura-confirm-dialog.component';
import { FaturamentoDataPickerPanelDirective } from '../shared/faturamento-data-picker-panel.directive';
import { FaturamentoRecebimentosPartialDialogComponent } from './faturamento-recebimentos-partial-dialog.component';
import type {
  RecebimentoComprovanteEstado,
  RecebimentoFiltroRapidoId,
  RecebimentoListaItem,
  RecebimentoPagamentoDialogData,
  RecebimentoPagamentoDialogResult,
  RecebimentoPagamentoStatus,
  RecebimentoPeriodoGranularidade,
  RecebimentoResumo
} from './faturamento-recebimentos.types';
import { CampoBuscaComponent } from '../../../../../shared/ui/campo-busca/campo-busca.component';

interface PeriodoGranularidadeOpcao {
  id: RecebimentoPeriodoGranularidade;
  label: string;
}

interface RecCalendarioCelula {
  iso: string;
  day: number;
  inMonth: boolean;
  date: Date;
}

@Component({
  selector: 'app-faturamento-recebimentos',
  standalone: true,
  imports: [CampoBuscaComponent, 
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatDialogModule,
    MatDividerModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    MatSnackBarModule,
    AgGridAngular,
    CabecalhoPaginaComponent,
    FaturamentoDataPickerPanelDirective
  ],
  templateUrl: './faturamento-recebimentos.component.html',
  styleUrls: ['./faturamento-recebimentos.component.scss']
})
export class FaturamentoRecebimentosComponent implements OnInit {
  private readonly dialog = inject(MatDialog);
  private readonly themeService = inject(ThemeService);
  private readonly api = inject(PagamentoService);
  private readonly faturas = inject(FaturaService);
  private readonly auth = inject(AuthService);
  private readonly snack = inject(MatSnackBar);

  readonly items = signal<RecebimentoListaItem[]>([]);
  readonly resumo = signal<RecebimentoResumo>({
    totalRecebidoPeriodo: 0,
    pagamentosParciais: 0,
    quantidadePagamentosParciais: 0,
    valorPendente: 0,
    quantidadePendentes: 0,
    pagamentosDoDia: 0
  });
  readonly loading = signal(false);
  readonly totalCountApi = signal(0);

  private readonly themeConfig = toSignal(this.themeService.theme$, {
    initialValue: this.themeService.getCurrentTheme()
  });

  readonly isDarkTheme = computed(() => {
    const mode = this.themeConfig().mode;
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  readonly periodoGranularidadeOpcoes: PeriodoGranularidadeOpcao[] = [
    { id: 'dia', label: 'Dia' },
    { id: 'mes', label: 'Mês' },
    { id: 'ano', label: 'Ano' }
  ];

  readonly statusPagamentoOpcoes: RecebimentoPagamentoStatus[] = [
    'Pago',
    'Parcial',
    'Em aberto',
    'Vencido',
    'Cancelada'
  ];

  readonly formasPagamento = ['PIX', 'Boleto', 'Transferência', 'Cartão', 'Dinheiro'] as const;

  readonly periodoGranularidade = signal<RecebimentoPeriodoGranularidade>('dia');
  readonly periodoDataInicio = signal<Date>(this.criarDataHoje());
  readonly periodoDataFim = signal<Date>(this.criarDataHoje());
  readonly calendarioAno = signal(new Date().getFullYear());
  readonly calendarioMes = signal(new Date().getMonth());
  readonly panelDataAberto = signal(false);
  private readonly arrastandoPeriodo = signal(false);
  private readonly arrasteAnchor = signal<Date | null>(null);

  readonly diasSemanaLabels = ['Do.', '2ª', '3ª', '4ª', '5ª', '6ª', 'Sa.'] as const;
  readonly mesesLabels = [
    'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
  ] as const;

  readonly calendarioTituloMes = computed(() => {
    const d = new Date(this.calendarioAno(), this.calendarioMes(), 1);
    const titulo = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return titulo.charAt(0).toUpperCase() + titulo.slice(1);
  });

  readonly calendarioGrade = computed(() => this.montarGradeCalendario());

  readonly calendarioAnosOpcoes = computed(() => {
    const centro = this.calendarioAno();
    return Array.from({ length: 12 }, (_, i) => centro - 5 + i);
  });

  readonly transportadoraFiltro = signal<string>('all');
  readonly estacionamentoFiltro = signal<string>('all');
  readonly statusFiltro = signal<string>('all');
  readonly formaFiltro = signal<string>('all');
  readonly filtroRapido = signal<RecebimentoFiltroRapidoId | null>(null);
  readonly searchText = signal<string>('');

  readonly paginaAtual = signal(0);
  readonly itensPorPagina = 20;

  readonly selection = new SelectionModel<RecebimentoListaItem>(true, []);
  /** Incrementado a cada mudança da seleção (o SelectionModel não é reativo). */
  private readonly selecaoVersao = signal(0);

  /* ── Grade padrão (shared/grid) — página montada no cliente, rodapé próprio ── */
  private gridApi: GridApi<RecebimentoListaItem> | null = null;
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_SERVER_COL_DEF;
  readonly gridOptions = gtsServerPagedGridOptions<RecebimentoListaItem>(
    { emptyMessage: 'Nenhum recebimento encontrado com os filtros atuais.' },
    {
      getRowId: (p) => String(p.data.faturaId),
      rowSelection: { mode: 'multiRow', checkboxes: true, headerCheckbox: true, enableClickSelection: false }
    }
  );
  readonly columnDefs: ColDef<RecebimentoListaItem>[] = [
    {
      headerName: 'Fatura',
      field: 'id',
      minWidth: 120,
      cellClass: ['gts-grid__key', 'gts-grid__mono'],
      valueFormatter: (p) => gtsDash(p.value)
    },
    gtsPillColumn<RecebimentoListaItem>('Status', (r) => this.statusPill(r.status), { minWidth: 120 }),
    { headerName: 'Tipo', field: 'tipoFatura', minWidth: 110, valueFormatter: (p) => gtsDash(p.value) },
    {
      headerName: 'Transportadora',
      field: 'transportadora',
      flex: 1.6,
      minWidth: 180,
      tooltipField: 'transportadora',
      valueFormatter: (p) => gtsDash(p.value)
    },
    {
      headerName: 'Valor da fatura',
      field: 'valorFatura',
      minWidth: 130,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueFormatter: (p) => this.formatCurrency(p.value ?? 0)
    },
    {
      headerName: 'Valor recebido',
      field: 'valorRecebido',
      minWidth: 130,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      cellClassRules: {
        'fat-val--ok': (p) => !!p.data && p.data.valorRecebido >= p.data.valorFatura,
        'fat-val--warning': (p) => !!p.data && p.data.valorRecebido > 0 && p.data.valorRecebido < p.data.valorFatura,
        'fat-val--danger': (p) => !!p.data && p.data.valorRecebido === 0
      },
      valueFormatter: (p) => this.formatCurrency(p.value ?? 0)
    },
    {
      headerName: 'Saldo restante',
      field: 'saldoRestante',
      minWidth: 130,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      cellClassRules: {
        'fat-val--ok': (p) => !!p.data && p.data.saldoRestante === 0,
        'fat-val--warning': (p) => !!p.data && p.data.saldoRestante > 0 && p.data.status === 'Parcial',
        'fat-val--danger': (p) => !!p.data && p.data.saldoRestante > 0 && p.data.status !== 'Parcial'
      },
      valueFormatter: (p) => this.formatCurrency(p.value ?? 0)
    },
    {
      headerName: 'Data do pagamento',
      field: 'dataPagamento',
      minWidth: 130,
      valueFormatter: (p) => gtsDash(toBrDate(p.value))
    },
    { headerName: 'Forma', field: 'formaPagamento', minWidth: 110, valueFormatter: (p) => gtsDash(p.value) },
    gtsActionsColumn<RecebimentoListaItem>({
      rowLabel: (r) => 'da fatura ' + r.id,
      actions: [
        {
          id: 'registrar',
          icon: 'payments',
          label: 'Registrar',
          display: 'text',
          variant: 'primary',
          disabled: (r) => this.bloquearPagamentoPrincipal(r),
          run: (r) => this.registrarPagamento(r)
        },
        {
          id: 'parcial',
          icon: 'pie_chart',
          label: 'Parcial',
          display: 'text',
          disabled: (r) => this.bloquearPagamentoPrincipal(r),
          run: (r) => this.abrirPagamentoParcial(r)
        },
        { id: 'editar', icon: 'edit', label: 'Editar pagamento', overflow: true, run: (r) => this.editarPagamento(r) },
        {
          id: 'estornar',
          icon: 'undo',
          label: 'Estornar pagamento',
          variant: 'danger',
          overflow: true,
          run: (r) => this.estornarPagamento(r)
        },
        {
          id: 'excluir',
          icon: 'delete',
          label: 'Excluir cobrança',
          variant: 'danger',
          overflow: true,
          hidden: () => !this.auth.isAdmin(),
          run: (r) => this.excluirCobranca(r)
        }
      ]
    })
  ];

  readonly transportadorasOpcoes = computed(() => {
    const u = new Set(this.items().map((r) => r.transportadora));
    return [...u].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  });

  readonly estacionamentosOpcoes = computed(() => {
    const u = new Set(this.items().map((r) => r.estacionamento));
    return [...u].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  });

  readonly contagensChips = computed(() => {
    const rows = this.items();
    const comArquivo = (r: RecebimentoListaItem) =>
      r.comprovante === 'Anexado' || r.comprovante === 'Aguardando conferência';
    return {
      todos: rows.length,
      pagos: rows.filter((r) => r.status === 'Pago').length,
      parciais: rows.filter((r) => r.status === 'Parcial').length,
      pendentes: rows.filter((r) => r.status === 'Em aberto').length,
      vencidos: rows.filter((r) => r.status === 'Vencido').length,
      comComprovante: rows.filter(comArquivo).length,
      semComprovante: rows.filter((r) => r.comprovante === 'Sem comprovante').length
    };
  });

  readonly linhasFiltradas = computed(() => this.aplicarFiltros());

  readonly linhasPaginadas = computed(() => {
    const rows = this.linhasFiltradas();
    const start = this.paginaAtual() * this.itensPorPagina;
    return rows.slice(start, start + this.itensPorPagina);
  });

  readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.linhasFiltradas().length / this.itensPorPagina))
  );

  readonly paginasVisiveis = computed(() => {
    const total = this.totalPaginas();
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const atual = this.paginaAtual() + 1;
    const s = new Set<number>([1, total]);
    for (let i = Math.max(1, atual - 2); i <= Math.min(total, atual + 2); i++) s.add(i);
    return [...s].sort((a, b) => a - b);
  });

  readonly paginaInfo = computed(() => {
    const total = this.linhasFiltradas().length;
    if (total === 0) return '0 a 0';
    const start = this.paginaAtual() * this.itensPorPagina + 1;
    const end = Math.min(start + this.itensPorPagina - 1, total);
    return `${start} a ${end}`;
  });

  readonly resumoLinha = computed(() => {
    this.selecaoVersao();
    const s = this.selection.selected;
    if (s.length === 0) return null;
    return s[0];
  });

  readonly variosSelecionados = computed(() => {
    this.selecaoVersao();
    return this.selection.selected.length > 1;
  });

  readonly filtrosAtivosCount = computed(() => {
    let c = 0;
    if (this.transportadoraFiltro() !== 'all') c++;
    if (this.estacionamentoFiltro() !== 'all') c++;
    if (this.statusFiltro() !== 'all') c++;
    if (this.formaFiltro() !== 'all') c++;
    return c;
  });

  readonly totalRecebidoFormatado = computed(() =>
    this.formatCurrency(this.resumo().totalRecebidoPeriodo)
  );
  readonly pagamentosParciaisFormatado = computed(() =>
    this.formatCurrency(this.resumo().pagamentosParciais)
  );
  readonly quantidadePagamentosParciais = computed(
    () => this.resumo().quantidadePagamentosParciais
  );
  readonly valorPendenteFormatado = computed(() => this.formatCurrency(this.resumo().valorPendente));
  readonly quantidadePendentes = computed(() => this.resumo().quantidadePendentes);
  readonly pagamentosDoDiaFormatado = computed(() =>
    this.formatCurrency(this.resumo().pagamentosDoDia)
  );

  readonly panelFiltrosAberto = signal(false);

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as Element;
    if (!target.closest('.rec-filter-bar')) {
      this.panelFiltrosAberto.set(false);
    }
    if (!target.closest('.rec-data-picker')) {
      this.panelDataAberto.set(false);
    }
  }

  @HostListener('document:mouseup')
  onDocumentMouseUp(): void {
    const estavaArrastando = this.arrastandoPeriodo();
    this.arrastandoPeriodo.set(false);
    this.arrasteAnchor.set(null);
    if (estavaArrastando) this.carregarLista();
  }

  togglePanelFiltros(event: MouseEvent): void {
    event.stopPropagation();
    this.panelFiltrosAberto.update((v) => !v);
  }

  constructor() {
    effect(() => {
      const vis = this.linhasFiltradas();
      for (const r of [...this.selection.selected]) {
        if (!vis.includes(r)) this.selection.deselect(r);
      }
      untracked(() => {
        this.paginaAtual.set(0);
        this.selecaoVersao.update((v) => v + 1);
      });
    });
  }

  ngOnInit(): void {
    this.carregarLista();
  }

  carregarLista(): void {
    if (this.loading()) return;
    this.loading.set(true);
    const q = this.searchText().trim();
    const looksLikeNumero = /^[A-Za-z0-9._\-\/]+$/.test(q) && /\d/.test(q) && !/\s/.test(q);

    this.api
      .listar({
        numeroPagina: 1,
        tamanhoPagina: 200,
        dataInicial: this.toIsoDate(this.periodoDataInicio()),
        dataFinal: this.toIsoDate(this.periodoDataFim()),
        numero: looksLikeNumero ? q : undefined,
        descricao: q && !looksLikeNumero ? q : undefined
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (page) => {
          this.selection.clear();
          this.selecaoVersao.update((v) => v + 1);
          this.items.set(page.items);
          this.resumo.set(page.resumo);
          this.totalCountApi.set(page.totalCount);
          this.paginaAtual.set(0);
        },
        error: (err) => {
          this.items.set([]);
          this.resumo.set({
            totalRecebidoPeriodo: 0,
            pagamentosParciais: 0,
            quantidadePagamentosParciais: 0,
            valorPendente: 0,
            quantidadePendentes: 0,
            pagamentosDoDia: 0
          });
          this.totalCountApi.set(0);
          this.snack.open(this.mensagemErro(err, 'Falha ao carregar pagamentos.'), 'Fechar', {
            duration: 5500
          });
        }
      });
  }

  togglePanelData(event: MouseEvent): void {
    event.stopPropagation();
    this.panelDataAberto.update((v) => {
      const abrindo = !v;
      if (abrindo) {
        const ref = this.periodoDataInicio();
        this.calendarioAno.set(ref.getFullYear());
        this.calendarioMes.set(ref.getMonth());
      }
      return abrindo;
    });
  }

  setPeriodoGranularidade(id: RecebimentoPeriodoGranularidade): void {
    this.periodoGranularidade.set(id);
    const ini = this.periodoDataInicio();
    this.calendarioAno.set(ini.getFullYear());
    if (id === 'mes') {
      this.calendarioMes.set(ini.getMonth());
    } else if (id === 'dia') {
      this.calendarioMes.set(ini.getMonth());
    }
  }

  mesCalendarioAnterior(): void {
    const m = this.calendarioMes();
    const a = this.calendarioAno();
    if (m === 0) {
      this.calendarioMes.set(11);
      this.calendarioAno.set(a - 1);
    } else {
      this.calendarioMes.set(m - 1);
    }
  }

  mesCalendarioProximo(): void {
    const m = this.calendarioMes();
    const a = this.calendarioAno();
    if (m === 11) {
      this.calendarioMes.set(0);
      this.calendarioAno.set(a + 1);
    } else {
      this.calendarioMes.set(m + 1);
    }
  }

  anoCalendarioAnterior(): void {
    this.calendarioAno.update((a) => a - 1);
  }

  anoCalendarioProximo(): void {
    this.calendarioAno.update((a) => a + 1);
  }

  onDiaCalendarioPointerDown(cell: RecCalendarioCelula, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.navegarParaMesDoDia(cell);
    this.arrastandoPeriodo.set(true);
    this.arrasteAnchor.set(cell.date);
    this.definirIntervaloDias(cell.date, cell.date);
  }

  onDiaCalendarioPointerEnter(cell: RecCalendarioCelula): void {
    if (!this.arrastandoPeriodo()) return;
    const anchor = this.arrasteAnchor();
    if (!anchor) return;
    this.navegarParaMesDoDia(cell);
    this.definirIntervaloDias(anchor, cell.date);
  }

  selecionarMesCalendario(mesIndex: number): void {
    this.calendarioMes.set(mesIndex);
    this.periodoGranularidade.set('dia');
  }

  selecionarAnoCalendario(ano: number): void {
    this.calendarioAno.set(ano);
    this.periodoGranularidade.set('mes');
  }

  diaCalendarioModificadores(cell: RecCalendarioCelula): Record<string, boolean> {
    const iso = cell.iso;
    const ini = this.toIsoDate(this.periodoDataInicio());
    const fim = this.toIsoDate(this.periodoDataFim());
    const noIntervalo = iso >= ini && iso <= fim;
    const unico = ini === fim;
    return {
      'rec-cal__dia--fora': !cell.inMonth,
      'rec-cal__dia--selecionado': unico && iso === ini,
      'rec-cal__dia--range': !unico && noIntervalo,
      'rec-cal__dia--range-start': !unico && iso === ini,
      'rec-cal__dia--range-end': !unico && iso === fim
    };
  }

  mesCalendarioModificadores(mesIndex: number): Record<string, boolean> {
    const ini = this.periodoDataInicio();
    const ativo =
      this.periodoGranularidade() === 'mes' &&
      ini.getFullYear() === this.calendarioAno() &&
      ini.getMonth() === mesIndex;
    return { 'rec-cal__mes--ativo': ativo };
  }

  anoCalendarioModificadores(ano: number): Record<string, boolean> {
    const ini = this.periodoDataInicio();
    const ativo = this.periodoGranularidade() === 'ano' && ini.getFullYear() === ano;
    return { 'rec-cal__ano--ativo': ativo };
  }

  isFiltroRapidoAtivo(id: RecebimentoFiltroRapidoId): boolean {
    const cur = this.filtroRapido();
    if (id === 'todos') return cur === null || cur === 'todos';
    return cur === id;
  }

  alternarFiltroRapido(id: RecebimentoFiltroRapidoId): void {
    if (id === 'todos') {
      this.filtroRapido.set(null);
      return;
    }
    this.filtroRapido.update((cur) => (cur === id ? null : id));
  }

  limparFiltros(): void {
    this.transportadoraFiltro.set('all');
    this.estacionamentoFiltro.set('all');
    this.statusFiltro.set('all');
    this.formaFiltro.set('all');
    this.searchText.set('');
    this.carregarLista();
  }

  irParaPagina(p: number): void {
    this.paginaAtual.set(Math.max(0, Math.min(p, this.totalPaginas() - 1)));
  }

  formatCurrency(v: number): string {
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  textoCelula(v: string | null): string {
    return v && String(v).trim() ? v : '—';
  }

  statusPill(status: RecebimentoPagamentoStatus): GtsPill | null {
    if (!status) return null;
    const tones: Record<RecebimentoPagamentoStatus, GtsPill['tone']> = {
      Pago: 'success',
      Parcial: 'warning',
      'Em aberto': 'info',
      Vencido: 'danger',
      Cancelada: 'neutral'
    };
    return { label: status, tone: tones[status] ?? 'neutral' };
  }

  comprovanteChipClass(c: RecebimentoComprovanteEstado): string {
    if (c === 'Anexado') return 'visao-chip visao-chip--pago';
    if (c === 'Aguardando conferência') return 'visao-chip visao-chip--parcial';
    if (c === 'Sem comprovante') return 'visao-chip visao-chip--aguardando';
    return 'visao-chip visao-chip--cancelada';
  }

  bloquearPagamentoPrincipal(row: RecebimentoListaItem): boolean {
    return row.status === 'Pago' || row.status === 'Cancelada';
  }

  onGridReady(e: GridReadyEvent<RecebimentoListaItem>): void {
    this.gridApi = e.api;
    this.sincronizarSelecaoGrade();
  }

  /** Reaplica na página exibida a seleção do SelectionModel (que vale para todas as páginas). */
  sincronizarSelecaoGrade(): void {
    const api = this.gridApi;
    if (!api) return;
    const marcar: IRowNode<RecebimentoListaItem>[] = [];
    const desmarcar: IRowNode<RecebimentoListaItem>[] = [];
    api.forEachNode((n) => (n.data && this.selection.isSelected(n.data) ? marcar : desmarcar).push(n));
    api.setNodesSelected({ nodes: marcar, newValue: true, source: 'api' });
    api.setNodesSelected({ nodes: desmarcar, newValue: false, source: 'api' });
  }

  onGridSelectionChanged(e: SelectionChangedEvent<RecebimentoListaItem>): void {
    if (e.source === 'api' || e.source === 'rowDataChanged' || e.source === 'gridInitializing') return;
    if (e.source === 'uiSelectAll') {
      // Mesmo comportamento do checkbox mestre anterior: marca/desmarca todas as linhas filtradas.
      if (e.api.getSelectedRows().length > 0) {
        for (const r of this.linhasFiltradas()) this.selection.select(r);
      } else {
        this.selection.clear();
      }
    } else {
      e.api.forEachNode((n) => {
        if (!n.data) return;
        if (n.isSelected()) this.selection.select(n.data);
        else this.selection.deselect(n.data);
      });
    }
    this.selecaoVersao.update((v) => v + 1);
  }

  registrarPagamento(row?: RecebimentoListaItem): void {
    const alvo = row ?? this.resumoLinha();
    if (!alvo) {
      this.snack.open('Selecione uma fatura na lista para registrar o pagamento.', 'Fechar', {
        duration: 4500
      });
      return;
    }
    if (this.bloquearPagamentoPrincipal(alvo)) {
      this.snack.open('Esta fatura não aceita novo pagamento.', 'Fechar', { duration: 4500 });
      return;
    }
    this.abrirDialogPagamento(alvo, 'create', alvo.saldoRestante > 0 ? alvo.saldoRestante : alvo.valorFatura);
  }

  abrirPagamentoParcial(row?: RecebimentoListaItem): void {
    const alvo = row ?? this.resumoLinha();
    if (!alvo) {
      this.snack.open('Selecione uma fatura na lista para pagamento parcial.', 'Fechar', {
        duration: 4500
      });
      return;
    }
    if (this.bloquearPagamentoPrincipal(alvo)) {
      this.snack.open('Esta fatura não aceita novo pagamento.', 'Fechar', { duration: 4500 });
      return;
    }
    const sugerido =
      alvo.saldoRestante > 0 ? Math.min(alvo.saldoRestante, Math.max(0.01, alvo.saldoRestante / 2)) : 0;
    this.abrirDialogPagamento(alvo, 'create', sugerido || undefined);
  }

  editarPagamento(row: RecebimentoListaItem): void {
    if (row.valorRecebido <= 0 && !row.dataPagamento) {
      this.snack.open('Não há pagamento registrado para editar.', 'Fechar', { duration: 4500 });
      return;
    }
    this.abrirDialogPagamento(row, 'edit', row.valorRecebido > 0 ? row.valorRecebido : undefined);
  }

  estornarPagamento(row: RecebimentoListaItem): void {
    if (row.valorRecebido <= 0 && row.status !== 'Pago' && row.status !== 'Parcial') {
      this.snack.open('Não há pagamento para estornar nesta fatura.', 'Fechar', { duration: 4500 });
      return;
    }
    const pagamentoId = row.faturaId;
    const ref = this.dialog.open(FaturaConfirmDialogComponent, {
      width: '420px',
      panelClass: 'cfg-form-dialog-panel',
      data: {
        titulo: 'Estornar pagamento',
        mensagem: `Deseja estornar o pagamento da fatura ${row.id}? O status voltará a depender do backend.`,
        confirmLabel: 'Estornar'
      }
    });
    ref.afterClosed().subscribe((ok) => {
      if (!ok) return;
      this.loading.set(true);
      this.api
        .excluir(pagamentoId, row.rowVersion)
        .subscribe({
          next: () => {
            // Libera antes de recarregar: carregarLista() ignora a chamada com loading ligado.
            this.loading.set(false);
            this.snack.open('Pagamento estornado com sucesso.', 'Fechar', { duration: 3500 });
            this.carregarLista();
          },
          error: (err) => {
            this.loading.set(false);
            this.snack.open(this.mensagemErro(err, 'Falha ao estornar pagamento.'), 'Fechar', {
              duration: 5500
            });
            this.recarregarSeConflito(err);
          }
        });
    });
  }

  /** Apaga a fatura sem pagamento; a API devolve o movimento para "não faturado". */
  excluirCobranca(row: RecebimentoListaItem): void {
    if (row.valorRecebido > 0 || row.dataPagamento) {
      this.snack.open('Estorne o pagamento antes de excluir a cobrança.', 'Fechar', { duration: 4500 });
      return;
    }
    const ref = this.dialog.open(FaturaConfirmDialogComponent, {
      width: '420px',
      panelClass: 'cfg-form-dialog-panel',
      data: {
        titulo: 'Excluir cobrança',
        mensagem:
          `Excluir a cobrança ${row.id}? Não dá para desfazer. A entrada e a saída continuam em Movimentações ` +
          'e podem ser cobradas de novo; para tirar tudo, exclua o movimento por lá.',
        confirmLabel: 'Excluir'
      }
    });
    ref.afterClosed().subscribe((ok) => {
      if (!ok) return;
      this.loading.set(true);
      this.faturas.excluir(row.faturaId, row.rowVersion).subscribe({
        next: () => {
          this.loading.set(false);
          this.snack.open('Cobrança excluída.', 'Fechar', { duration: 3500 });
          this.carregarLista();
        },
        error: (err) => {
          this.loading.set(false);
          this.snack.open(this.mensagemErro(err, 'Falha ao excluir a cobrança.'), 'Fechar', { duration: 5500 });
          this.recarregarSeConflito(err);
        }
      });
    });
  }

  private abrirDialogPagamento(
    row: RecebimentoListaItem,
    mode: 'create' | 'edit',
    valorInicial?: number
  ): void {
    const data: RecebimentoPagamentoDialogData = {
      mode,
      faturaId: row.faturaId,
      faturaNumero: row.id,
      valorTotal: row.valorFatura,
      valorJaRecebido: row.valorRecebido,
      saldoRestante: row.saldoRestante,
      valorRecebidoInicial: valorInicial,
      dataPagamentoInicial: row.dataPagamento,
      formaInicial: this.formaCodigoFromLabel(row.formaPagamento),
      pagamentoId: row.faturaId
    };

    const ref = this.dialog.open(FaturamentoRecebimentosPartialDialogComponent, {
      width: '760px',
      maxWidth: '96vw',
      panelClass: 'cfg-form-dialog-panel',
      autoFocus: 'dialog',
      data
    });

    ref.afterClosed().subscribe((result: RecebimentoPagamentoDialogResult | undefined) => {
      if (!result) return;
      this.persistirPagamento(result, row.rowVersion);
    });
  }

  /** `rowVersion`: versão da fatura vista na lista; se mudou desde então, a API devolve 409. */
  private persistirPagamento(result: RecebimentoPagamentoDialogResult, rowVersion?: string | null): void {
    const dataPagamento = toApiDateTime(result.dataPagamento) || `${result.dataPagamento}T00:00:00`;
    this.loading.set(true);

    const req$ =
      result.mode === 'edit'
        ? this.api.alterar({
            id: result.pagamentoId,
            valorRecebido: result.valorRecebido,
            dataPagamento,
            modalidadeRecebimento: result.modalidadeRecebimento,
            observacao: result.observacao,
            rowVersion: rowVersion ?? null
          })
        : this.api.gravar({
            faturaId: result.faturaId,
            valorRecebido: result.valorRecebido,
            dataPagamento,
            modalidadeRecebimento: result.modalidadeRecebimento,
            observacao: result.observacao,
            rowVersion: rowVersion ?? null
          });

    req$.subscribe({
      next: () => {
        this.loading.set(false);
        this.snack.open(
          result.mode === 'edit' ? 'Pagamento atualizado.' : 'Pagamento registrado com sucesso.',
          'Fechar',
          { duration: 3500 }
        );
        this.carregarLista();
      },
      error: (err) => {
        this.loading.set(false);
        this.snack.open(
          this.mensagemErro(err, result.mode === 'edit' ? 'Falha ao editar pagamento.' : 'Falha ao registrar pagamento.'),
          'Fechar',
          { duration: 5500 }
        );
        this.recarregarSeConflito(err);
      }
    });
  }

  /** 409 = outro usuário alterou a fatura: recarrega a lista para trazer valores e versão atuais. */
  private recarregarSeConflito(err: unknown): void {
    const status =
      err instanceof HttpErrorResponse
        ? err.status
        : err && typeof err === 'object' && 'status' in err
          ? (err as ApiError).status
          : undefined;
    if (status === 409) this.carregarLista();
  }

  private formaCodigoFromLabel(label: string | null | undefined): ModalidadeRecebimento | null {
    switch ((label || '').trim()) {
      case 'PIX':
      case 'Pix':
        return ModalidadeRecebimento.Pix;
      case 'Boleto':
        return ModalidadeRecebimento.Boleto;
      case 'Transferência':
      case 'Transferencia':
        return ModalidadeRecebimento.Transferencia;
      case 'Cartão':
      case 'Cartao':
        return ModalidadeRecebimento.Cartao;
      case 'Dinheiro':
        return ModalidadeRecebimento.Dinheiro;
      default:
        return null;
    }
  }

  private criarDataHoje(): Date {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  private toIsoDate(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private montarGradeCalendario(): RecCalendarioCelula[] {
    const ano = this.calendarioAno();
    const mes = this.calendarioMes();
    const primeiro = new Date(ano, mes, 1);
    const grade: RecCalendarioCelula[] = [];
    const inicioGrade = new Date(primeiro);
    inicioGrade.setDate(primeiro.getDate() - primeiro.getDay());

    for (let i = 0; i < 42; i++) {
      const date = new Date(inicioGrade);
      date.setDate(inicioGrade.getDate() + i);
      grade.push({
        iso: this.toIsoDate(date),
        day: date.getDate(),
        inMonth: date.getMonth() === mes,
        date
      });
    }

    return grade;
  }

  private navegarParaMesDoDia(cell: RecCalendarioCelula): void {
    if (!cell.inMonth) {
      this.calendarioAno.set(cell.date.getFullYear());
      this.calendarioMes.set(cell.date.getMonth());
    }
  }

  private definirIntervaloDias(inicio: Date, fim: Date): void {
    const a = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
    const b = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate());
    if (this.toIsoDate(a) <= this.toIsoDate(b)) {
      this.periodoDataInicio.set(a);
      this.periodoDataFim.set(b);
    } else {
      this.periodoDataInicio.set(b);
      this.periodoDataFim.set(a);
    }
  }

  private aplicarFiltros(): RecebimentoListaItem[] {
    let rows = [...this.items()];
    const tr = this.transportadoraFiltro();
    const es = this.estacionamentoFiltro();
    const st = this.statusFiltro();
    const fo = this.formaFiltro();
    const q = this.filtroRapido();
    const s = this.searchText().trim().toLowerCase();

    if (tr !== 'all') rows = rows.filter((r) => r.transportadora === tr);
    if (es !== 'all') rows = rows.filter((r) => r.estacionamento === es);
    if (st !== 'all') rows = rows.filter((r) => r.status === st);
    if (fo !== 'all') rows = rows.filter((r) => r.formaPagamento === fo);

    if (q === 'pagos') rows = rows.filter((r) => r.status === 'Pago');
    else if (q === 'parciais') rows = rows.filter((r) => r.status === 'Parcial');
    else if (q === 'pendentes') rows = rows.filter((r) => r.status === 'Em aberto');
    else if (q === 'vencidos') rows = rows.filter((r) => r.status === 'Vencido');
    else if (q === 'comComprovante') {
      rows = rows.filter((r) => r.comprovante === 'Anexado' || r.comprovante === 'Aguardando conferência');
    } else if (q === 'semComprovante') rows = rows.filter((r) => r.comprovante === 'Sem comprovante');

    if (s) {
      rows = rows.filter(
        (r) => r.id.toLowerCase().includes(s) || r.transportadora.toLowerCase().includes(s)
      );
    }

    return rows;
  }

  private mensagemErro(err: unknown, fallback: string): string {
    if (err && typeof err === 'object' && 'message' in err) {
      const msg = (err as ApiError).message;
      if (typeof msg === 'string' && msg.trim()) return msg;
    }
    if (err instanceof HttpErrorResponse) {
      return err.message || fallback;
    }
    return fallback;
  }
}
