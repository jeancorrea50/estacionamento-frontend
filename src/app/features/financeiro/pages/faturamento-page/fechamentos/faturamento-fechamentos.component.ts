import { SelectionModel } from '@angular/cdk/collections';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { ActivatedRoute } from '@angular/router';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, GridApi, GridReadyEvent, IRowNode, SelectionChangedEvent } from 'ag-grid-community';
import { finalize } from 'rxjs/operators';

import type { ApiError } from '../../../../../core/api/models';
import { AuthService } from '../../../../../core/services/auth.service';
import {
  GTS_GRID_SERVER_COL_DEF,
  gtsActionsColumn,
  gtsDash,
  gtsPillColumn,
  gtsServerPagedGridOptions,
  injectGtsGridTheme,
  type GtsPill
} from '../../../../../shared/grid';
import { FaturaService } from '../../../services/fatura.service';
import type {
  FechamentoDetalheResumo,
  FechamentoFiltroRapidoId,
  FechamentoListaItem,
  FechamentoModalidade,
  FechamentoResumo,
  FechamentoSituacao,
  FechamentoValidacaoAlerta
} from './faturamento-fechamentos.types';
import { CampoBuscaComponent } from '../../../../../shared/ui/campo-busca/campo-busca.component';

@Component({
  selector: 'app-faturamento-fechamentos',
  standalone: true,
  imports: [CampoBuscaComponent, 
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatDividerModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    MatSnackBarModule,
    AgGridAngular
  ],
  templateUrl: './faturamento-fechamentos.component.html',
  styleUrls: ['./faturamento-fechamentos.component.scss']
})
export class FaturamentoFechamentosComponent implements OnInit {
  private readonly api = inject(FaturaService);
  private readonly auth = inject(AuthService);
  private readonly snack = inject(MatSnackBar);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly items = signal<FechamentoListaItem[]>([]);
  readonly resumo = signal<FechamentoResumo>({
    fechamentosDisponiveis: 0,
    prontosParaFaturar: 0,
    valorEstimadoTotal: 0,
    comDivergencia: 0
  });
  readonly loading = signal(false);
  readonly totalCountApi = signal(0);
  /** ID da linha em geração (transportadoraId) — evita cliques duplicados. */
  readonly gerandoFaturaId = signal<number | null>(null);

  private readonly filtrosRapidosValidos = new Set<FechamentoFiltroRapidoId>([
    'todos',
    'prontos',
    'andamento',
    'divergencia',
    'faturados',
    'cancelados'
  ]);

  readonly modalidades: FechamentoModalidade[] = [
    'Diária',
    'Semanal',
    'Quinzenal',
    'Mensal',
    'Por data personalizada'
  ];

  readonly situacoesFiltro: FechamentoSituacao[] = [
    'Em andamento',
    'Pronto para faturar',
    'Faturado',
    'Com divergência',
    'Cancelado'
  ];

  readonly filtroRapidoOpcoes: { id: FechamentoFiltroRapidoId; label: string }[] = [
    { id: 'todos', label: 'Todos' },
    { id: 'prontos', label: 'Prontos' },
    { id: 'andamento', label: 'Em andamento' },
    { id: 'divergencia', label: 'Com divergência' },
    { id: 'faturados', label: 'Faturados' },
    { id: 'cancelados', label: 'Cancelados' }
  ];

  /* ── Filtros ──────────────────────────────────────────────────────── */
  readonly transportadoraFiltro = signal<string>('all');
  readonly estacionamentoFiltro = signal<string>('all');
  readonly modalidadeFiltro = signal<string>('all');
  readonly situacaoFiltro = signal<string>('all');
  readonly filtroRapido = signal<FechamentoFiltroRapidoId | null>(null);
  readonly searchText = signal<string>('');

  readonly panelFiltrosAberto = signal(false);

  /* ── Paginação ────────────────────────────────────────────────────── */
  readonly paginaAtual = signal(0);
  readonly itensPorPagina = 20;

  readonly selection = new SelectionModel<FechamentoListaItem>(true, []);
  /** Incrementado a cada mudança da seleção (o SelectionModel não é reativo). */
  private readonly selecaoVersao = signal(0);

  /* ── Grade padrão (shared/grid) — página montada no cliente, rodapé próprio ── */
  private gridApi: GridApi<FechamentoListaItem> | null = null;
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_SERVER_COL_DEF;
  readonly gridOptions = gtsServerPagedGridOptions<FechamentoListaItem>(
    { emptyMessage: 'Nenhum fechamento encontrado com os filtros atuais.' },
    {
      getRowId: (p) => p.data.id,
      rowSelection: { mode: 'multiRow', checkboxes: true, headerCheckbox: true, enableClickSelection: false }
    }
  );
  readonly columnDefs: ColDef<FechamentoListaItem>[] = [
    {
      headerName: 'Transportadora',
      field: 'transportadora',
      flex: 1.6,
      minWidth: 180,
      cellClass: 'gts-grid__key',
      tooltipField: 'transportadora',
      valueFormatter: (p) => gtsDash(p.value)
    },
    gtsPillColumn<FechamentoListaItem>('Situação', (r) => this.situacaoPill(r.situacao), { minWidth: 160 }),
    {
      headerName: 'Estacionamento',
      field: 'estacionamento',
      flex: 1.4,
      minWidth: 160,
      tooltipField: 'estacionamento',
      valueFormatter: (p) => gtsDash(p.value)
    },
    { headerName: 'Modalidade', field: 'modalidade', minWidth: 120, valueFormatter: (p) => gtsDash(p.value) },
    {
      headerName: 'Período apurado',
      field: 'periodoApurado',
      flex: 1,
      minWidth: 170,
      tooltipField: 'periodoApurado',
      valueFormatter: (p) => gtsDash(p.value)
    },
    {
      headerName: 'Movimentações',
      field: 'movimentacoes',
      minWidth: 120,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right'
    },
    {
      headerName: 'Valor estimado',
      field: 'valorEstimado',
      minWidth: 140,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      cellClassRules: { 'fat-val--ok': (p) => (p.value ?? 0) > 0 },
      valueFormatter: (p) => this.formatCurrency(p.value ?? 0)
    },
    {
      headerName: 'Divergências',
      field: 'divergencias',
      minWidth: 115,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      cellClassRules: { 'fat-val--danger': (p) => (p.value ?? 0) > 0 }
    },
    gtsActionsColumn<FechamentoListaItem>({
      rowLabel: (r) => 'do fechamento ' + r.id,
      actions: [
        {
          id: 'gerar',
          icon: 'receipt_long',
          label: 'Gerar fatura',
          display: 'text',
          variant: 'primary',
          disabled: (r) => this.bloquearGeracao(r.situacao) || this.gerandoFaturaId() !== null,
          run: (r) => this.gerarFatura(r)
        },
        {
          id: 'previsualizar',
          icon: 'visibility',
          label: 'Prévia',
          display: 'text',
          run: (r) => this.acaoMock('previsualizar', r)
        },
        { id: 'recalcular', icon: 'calculate', label: 'Recalcular', overflow: true, run: (r) => this.acaoMock('recalcular', r) },
        {
          id: 'movimentacoes',
          icon: 'list_alt',
          label: 'Ver movimentações',
          overflow: true,
          run: (r) => this.acaoMock('movimentacoes', r)
        },
        {
          id: 'divergencias',
          icon: 'difference',
          label: 'Ver divergências',
          overflow: true,
          run: (r) => this.acaoMock('divergencias', r)
        },
        {
          id: 'cancelar',
          icon: 'block',
          label: 'Cancelar',
          variant: 'danger',
          overflow: true,
          run: (r) => this.acaoMock('cancelar', r)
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

  readonly contagemPorSituacao = computed(() => {
    const m = new Map<FechamentoSituacao, number>();
    for (const s of this.situacoesFiltro) m.set(s, 0);
    for (const r of this.items()) {
      m.set(r.situacao, (m.get(r.situacao) ?? 0) + 1);
    }
    return m;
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

  /** KPIs do Resumo retornado por `GET /fechamentos`. */
  readonly kpisGlobais = computed(() => {
    const r = this.resumo();
    return {
      disponiveis: r.fechamentosDisponiveis,
      prontos: r.prontosParaFaturar,
      valorEstimado: r.valorEstimadoTotal,
      divergencias: r.comDivergencia
    };
  });

  readonly filtrosAtivosCount = computed(() => {
    let c = 0;
    if (this.transportadoraFiltro() !== 'all') c++;
    if (this.estacionamentoFiltro() !== 'all') c++;
    if (this.modalidadeFiltro() !== 'all') c++;
    if (this.situacaoFiltro() !== 'all') c++;
    return c;
  });

  readonly resumoSelecionado = computed(() => {
    this.selecaoVersao();
    const sel = this.selection.selected;
    if (sel.length !== 1) return null;
    return sel[0];
  });

  readonly detalheResumo = computed(() => {
    const row = this.resumoSelecionado();
    if (!row) return null;
    return {
      movimentacoes: row.movimentacoes,
      divergencias: row.divergencias,
      valorEstimado: row.valorEstimado
    } satisfies FechamentoDetalheResumo;
  });

  /**
   * Alertas derivados só dos dados de `GET /fechamentos` (lista + resumo).
   * Sem textos inventados — o contrato atual não envia validações detalhadas.
   */
  readonly validacoes = computed((): FechamentoValidacaoAlerta[] => {
    const rows = this.items();
    const resumo = this.resumo();
    const alerts: FechamentoValidacaoAlerta[] = [];

    const comDivergencia = rows.filter((r) => r.divergencias > 0 || r.situacao === 'Com divergência');
    const totalDivergencias = comDivergencia.reduce((acc, r) => acc + Math.max(0, r.divergencias), 0);
    const qtdDivergencia =
      resumo.comDivergencia > 0 ? resumo.comDivergencia : comDivergencia.length;
    if (qtdDivergencia > 0) {
      alerts.push({
        id: 'divergencias',
        texto:
          totalDivergencias > 0
            ? `${qtdDivergencia} fechamento(s) com ${totalDivergencias} divergência(s)`
            : `${qtdDivergencia} fechamento(s) com divergência`,
        severidade: 'critico'
      });
    }

    const valorZerado = rows.filter(
      (r) => r.valorEstimado <= 0 && r.situacao !== 'Cancelado' && r.situacao !== 'Faturado'
    );
    if (valorZerado.length > 0) {
      alerts.push({
        id: 'valor-zerado',
        texto:
          valorZerado.length === 1
            ? '1 item com valor estimado zerado'
            : `${valorZerado.length} itens com valor estimado zerado`,
        severidade: 'atencao'
      });
    }

    const semMovimentos = rows.filter(
      (r) =>
        r.movimentacoes <= 0 &&
        r.situacao !== 'Cancelado' &&
        r.situacao !== 'Faturado'
    );
    if (semMovimentos.length > 0) {
      alerts.push({
        id: 'sem-movimentos',
        texto:
          semMovimentos.length === 1
            ? '1 fechamento sem movimentações no período'
            : `${semMovimentos.length} fechamentos sem movimentações no período`,
        severidade: 'atencao'
      });
    }

    return alerts;
  });

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as Element;
    if (!target.closest('.rec-filter-bar')) {
      this.panelFiltrosAberto.set(false);
    }
  }

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const filtro = params.get('filtro');
      if (filtro && this.filtrosRapidosValidos.has(filtro as FechamentoFiltroRapidoId)) {
        this.filtroRapido.set(filtro as FechamentoFiltroRapidoId);
      }
    });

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

    // "Gerar fatura" fica desabilitado enquanto uma geração está em andamento.
    effect(() => {
      this.gerandoFaturaId();
      untracked(() => this.gridApi?.refreshCells({ columns: ['acoes'], force: true }));
    });
  }

  ngOnInit(): void {
    this.carregarLista();
  }

  carregarLista(): void {
    if (this.loading()) return;
    this.loading.set(true);
    const q = this.searchText().trim();

    this.api
      .listarFechamentos({
        numeroPagina: 1,
        tamanhoPagina: 200,
        descricao: q || undefined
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
            fechamentosDisponiveis: 0,
            prontosParaFaturar: 0,
            valorEstimadoTotal: 0,
            comDivergencia: 0
          });
          this.totalCountApi.set(0);
          this.snack.open(this.mensagemErro(err, 'Falha ao carregar fechamentos.'), 'Fechar', {
            duration: 5500
          });
        }
      });
  }

  togglePanelFiltros(event: MouseEvent): void {
    event.stopPropagation();
    this.panelFiltrosAberto.update((v) => !v);
  }

  isFiltroRapidoAtivo(id: FechamentoFiltroRapidoId): boolean {
    const cur = this.filtroRapido();
    if (id === 'todos') return cur === null || cur === 'todos';
    return cur === id;
  }

  alternarFiltroRapido(id: FechamentoFiltroRapidoId): void {
    if (id === 'todos') {
      this.filtroRapido.set(null);
      return;
    }
    this.filtroRapido.update((cur) => (cur === id ? null : id));
  }

  chipBadge(id: FechamentoFiltroRapidoId): number {
    const c = this.contagemPorSituacao();
    switch (id) {
      case 'todos':
        return this.items().length;
      case 'prontos':
        return c.get('Pronto para faturar') ?? 0;
      case 'andamento':
        return c.get('Em andamento') ?? 0;
      case 'divergencia':
        return c.get('Com divergência') ?? 0;
      case 'faturados':
        return c.get('Faturado') ?? 0;
      case 'cancelados':
        return c.get('Cancelado') ?? 0;
      default:
        return 0;
    }
  }

  limparFiltros(): void {
    this.transportadoraFiltro.set('all');
    this.estacionamentoFiltro.set('all');
    this.modalidadeFiltro.set('all');
    this.situacaoFiltro.set('all');
    this.searchText.set('');
    this.carregarLista();
  }

  irParaPagina(p: number): void {
    this.paginaAtual.set(Math.max(0, Math.min(p, this.totalPaginas() - 1)));
  }

  formatCurrency(v: number): string {
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  situacaoPill(s: FechamentoSituacao): GtsPill | null {
    if (!s) return null;
    const tones: Record<FechamentoSituacao, GtsPill['tone']> = {
      'Pronto para faturar': 'success',
      'Em andamento': 'info',
      Faturado: 'neutral',
      'Com divergência': 'warning',
      Cancelado: 'neutral'
    };
    return { label: s, tone: tones[s] ?? 'neutral' };
  }

  situacaoChipClass(s: FechamentoSituacao): string {
    const map: Record<FechamentoSituacao, string> = {
      'Pronto para faturar': 'visao-chip visao-chip--pago',
      'Em andamento': 'visao-chip visao-chip--aberto',
      Faturado: 'visao-chip visao-chip--aguardando',
      'Com divergência': 'visao-chip visao-chip--parcial',
      Cancelado: 'visao-chip visao-chip--cancelada'
    };
    return map[s] ?? 'visao-chip';
  }

  bloquearGeracao(s: FechamentoSituacao): boolean {
    return s === 'Com divergência' || s === 'Cancelado' || s === 'Faturado';
  }

  /**
   * POST `/api/financeiro/Fatura` com `transportadoraId` + `estacionamentoId`.
   * `estacionamentoId` vem da linha ou da claim JWT `EmpresaId`.
   */
  gerarFatura(row: FechamentoListaItem): void {
    if (this.bloquearGeracao(row.situacao)) return;
    if (this.gerandoFaturaId() !== null) return;
    if (!Number.isFinite(row.transportadoraId) || row.transportadoraId <= 0) {
      this.snack.open('Transportadora inválida para gerar fatura.', 'Fechar', { duration: 4500 });
      return;
    }

    const estacionamentoId =
      row.estacionamentoId && row.estacionamentoId > 0
        ? row.estacionamentoId
        : this.auth.resolveEstacionamentoId();

    if (!estacionamentoId || estacionamentoId <= 0) {
      this.snack.open(
        'Estacionamento não identificado na sessão (EmpresaId). Faça login novamente ou selecione o vínculo.',
        'Fechar',
        { duration: 5500 }
      );
      return;
    }

    this.gerandoFaturaId.set(row.transportadoraId);
    this.api
      .gravar({ transportadoraId: row.transportadoraId, estacionamentoId })
      .pipe(finalize(() => this.gerandoFaturaId.set(null)))
      .subscribe({
        next: (fatura) => {
          const numero = fatura?.numero?.trim();
          this.snack.open(
            numero ? `Fatura ${numero} gerada com sucesso.` : 'Fatura gerada com sucesso.',
            'Fechar',
            { duration: 3500 }
          );
          this.carregarLista();
        },
        error: (err) => {
          this.snack.open(this.mensagemErro(err, 'Falha ao gerar fatura.'), 'Fechar', {
            duration: 5500
          });
        }
      });
  }

  onGridReady(e: GridReadyEvent<FechamentoListaItem>): void {
    this.gridApi = e.api;
    this.sincronizarSelecaoGrade();
  }

  /** Reaplica na página exibida a seleção do SelectionModel (que vale para todas as páginas). */
  sincronizarSelecaoGrade(): void {
    const api = this.gridApi;
    if (!api) return;
    const marcar: IRowNode<FechamentoListaItem>[] = [];
    const desmarcar: IRowNode<FechamentoListaItem>[] = [];
    api.forEachNode((n) => (n.data && this.selection.isSelected(n.data) ? marcar : desmarcar).push(n));
    api.setNodesSelected({ nodes: marcar, newValue: true, source: 'api' });
    api.setNodesSelected({ nodes: desmarcar, newValue: false, source: 'api' });
  }

  onGridSelectionChanged(e: SelectionChangedEvent<FechamentoListaItem>): void {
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

  acaoMock(acao: string, row?: FechamentoListaItem): void {
    if ((acao === 'gerar' || acao === 'gerar-enviar') && row) {
      this.gerarFatura(row);
      return;
    }
    void acao;
    void row;
  }

  private aplicarFiltros(): FechamentoListaItem[] {
    let rows = [...this.items()];
    const tr = this.transportadoraFiltro();
    const es = this.estacionamentoFiltro();
    const md = this.modalidadeFiltro();
    const st = this.situacaoFiltro();
    const rap = this.filtroRapido();
    const s = this.searchText().trim().toLowerCase();

    if (tr !== 'all') rows = rows.filter((r) => r.transportadora === tr);
    if (es !== 'all') rows = rows.filter((r) => r.estacionamento === es);
    if (md !== 'all') rows = rows.filter((r) => r.modalidade === md);
    if (st !== 'all') rows = rows.filter((r) => r.situacao === st);

    if (rap === 'prontos') rows = rows.filter((r) => r.situacao === 'Pronto para faturar');
    else if (rap === 'andamento') rows = rows.filter((r) => r.situacao === 'Em andamento');
    else if (rap === 'divergencia') rows = rows.filter((r) => r.situacao === 'Com divergência');
    else if (rap === 'faturados') rows = rows.filter((r) => r.situacao === 'Faturado');
    else if (rap === 'cancelados') rows = rows.filter((r) => r.situacao === 'Cancelado');

    if (s) {
      rows = rows.filter(
        (r) =>
          r.id.toLowerCase().includes(s) ||
          r.transportadora.toLowerCase().includes(s) ||
          r.estacionamento.toLowerCase().includes(s)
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
