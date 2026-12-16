import { ChangeDetectorRef, Component, NgZone, OnDestroy, inject, effect } from '@angular/core';
import { Subject, forkJoin, of } from 'rxjs';
import { catchError, map, takeUntil } from 'rxjs/operators';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { abrirConfirmacaoCadastro } from '../../components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';
import { EstacionamentoService } from '../../services/estacionamento.service';
import {
  EstacionamentoSearchField,
  EstacionamentoToolbarService,
} from '../../services/estacionamento-toolbar.service';
import { EstacionamentoListItemDTO } from '../../models/estacionamento.dto';
import { formatCnpj } from '../../directives/cnpj-format.directive';
import { formatCpf } from '../../directives/cpf-format.directive';
import { ApiError } from '../../../../core/api/models';
import { ToastService } from '../../../../core/api/services/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { PermissionCacheService } from '../../../../core/services/permission-cache.service';
import { EstSummaryMetricComponent } from '../../components/est-summary-metric/est-summary-metric.component';
import { EstacionamentoViewDialogComponent } from '../../components/estacionamento-view-dialog/estacionamento-view-dialog.component';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, GridApi, GridReadyEvent, SortChangedEvent } from 'ag-grid-community';
import {
  GTS_GRID_SERVER_COL_DEF,
  gtsActionsColumn,
  gtsAtivoPill,
  gtsDash,
  gtsPillColumn,
  gtsServerPagedGridOptions,
  injectGtsGridTheme,
} from '../../../../shared/grid';

/** Colunas ordenáveis (mapeadas para `Propriedade` na API). */
type EstacionamentoListaSortCol =
  | 'id'
  | 'descricao'
  | 'nomeRazaoSocial'
  | 'cnpj'
  | 'capacidadeVeiculo'
  | 'tamanhoTerreno'
  | 'ativo';

@Component({
  selector: 'app-estacionamento-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    EstSummaryMetricComponent,
    AgGridAngular,
  ],
  templateUrl: './estacionamento-list.component.html',
  styleUrls: ['./estacionamento-list.component.scss'],
})
export class EstacionamentoListComponent implements OnDestroy {
  private EstacionamentoService = inject(EstacionamentoService);
  /** Exposto para o template: `trigger() === 0` = ainda não houve clique em Buscar. */
  readonly toolbar = inject(EstacionamentoToolbarService);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);
  private toast = inject(ToastService);
  private auth = inject(AuthService);
  private permissionCache = inject(PermissionCacheService);
  private dialog = inject(MatDialog);
  private router = inject(Router);
  private readonly cancelarHidratar$ = new Subject<void>();
  get canAlterar(): boolean {
    return this.auth.isAdmin() || this.permissionCache.allows('estacionamento', 'alterar');
  }

  get canExcluir(): boolean {
    return this.auth.isAdmin() || this.permissionCache.allows('estacionamento', 'excluir');
  }

  itens: EstacionamentoListItemDTO[] = [];
  /** Só vira true durante GET Buscar; antes do primeiro clique em "Buscar" não há requisição. */
  loading = false;
  erro: string | null = null;
  /** Durante DELETE /api/Estacionamento/{id} */
  excluindoId: number | null = null;
  numeroPagina = 1;
  totalCount = 0;
  tamanhoPagina = 10;
  readonly opcoesTamanhoPagina: number[] = [10, 25, 50];

  /** Ordenação no backend (`Propriedade` + `Sort`). */
  sortCol: EstacionamentoListaSortCol | null = null;
  sortDir: 'Asc' | 'Desc' = 'Asc';

  /* ---------- Grade padrão (shared/grid) — paginação e ordenação pela API ---------- */
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_SERVER_COL_DEF;
  readonly gridOptions = gtsServerPagedGridOptions<EstacionamentoListItemDTO>({
    emptyMessage: 'Nenhum estacionamento encontrado.',
  }, {
    getRowId: (p) => this.trackEstacionamento(p.data),
    suppressMultiSort: true,
  });
  readonly columnDefs: ColDef<EstacionamentoListItemDTO>[] = [
    this.colOrdenavelApi({ headerName: 'Id', colId: 'id', field: 'id', width: 90, minWidth: 80, cellClass: 'gts-grid__num', headerClass: 'gts-grid__th-right' }),
    this.colOrdenavelApi({ headerName: 'Nome fantasia', colId: 'descricao', field: 'descricao', flex: 1.5, minWidth: 180, valueFormatter: (p) => gtsDash(p.value), tooltipField: 'descricao' }),
    this.colOrdenavelApi({
      headerName: 'Nome / Razão social',
      colId: 'nomeRazaoSocial',
      field: 'nomeRazaoSocial',
      flex: 2,
      minWidth: 200,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'nomeRazaoSocial',
    }),
    this.colOrdenavelApi({
      headerName: 'CNPJ',
      colId: 'cnpj',
      width: 180,
      cellClass: 'gts-grid__mono',
      valueGetter: (p) => (p.data ? gtsDash(this.formatCnpjItem(p.data)) : ''),
    }),
    this.colOrdenavelApi({
      headerName: 'Capacidade Veic.',
      colId: 'capacidadeVeiculo',
      width: 160,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueGetter: (p) => (p.data ? (p.data.capacidadeVeiculo ?? '—') : ''),
    }),
    this.colOrdenavelApi({
      headerName: 'Tamanho M²',
      colId: 'tamanhoTerreno',
      width: 140,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueGetter: (p) => (p.data ? (p.data.tamanhoTerreno?.trim() ? p.data.tamanhoTerreno : '—') : ''),
    }),
    gtsPillColumn<EstacionamentoListItemDTO>('Status', (r) => gtsAtivoPill(r.ativo), this.colOrdenavelApi({ colId: 'ativo' })),
    gtsActionsColumn<EstacionamentoListItemDTO>({
      rowLabel: (r) => 'para ' + r.descricao,
      actions: [
        {
          id: 'ver',
          icon: 'visibility',
          label: 'Visualizar',
          display: 'text',
          variant: 'primary',
          run: (r) => this.visualizarEstacionamento(r),
        },
        {
          id: 'editar',
          icon: 'edit',
          label: 'Editar',
          display: 'text',
          hidden: () => !this.canAlterar,
          run: (r) => this.editarEstacionamento(r),
        },
        {
          id: 'excluir',
          icon: 'delete',
          label: (r) => (this.excluindoId === r.id ? 'Excluindo…' : 'Excluir'),
          variant: 'danger',
          overflow: true,
          hidden: () => !this.canExcluir,
          disabled: (r) => this.excluindoId === r.id,
          run: (r) => this.excluir(r),
        },
      ],
    }),
  ];
  private gridApi: GridApi<EstacionamentoListItemDTO> | null = null;

  constructor() {
    effect(() => {
      this.toolbar.trigger();
      this.buscar();
    });
  }

  get totalPaginas(): number {
    if (this.tamanhoPagina <= 0) return 0;
    return Math.max(1, Math.ceil(this.totalCount / this.tamanhoPagina));
  }

  /** Intervalo exibido no rodapé (“Mostrando X a Y de Z registros”). */
  get intervaloExibicao(): { de: number; ate: number } {
    if (this.totalCount <= 0) {
      return { de: 0, ate: 0 };
    }
    const de = (this.numeroPagina - 1) * this.tamanhoPagina + 1;
    const ate = Math.min(this.numeroPagina * this.tamanhoPagina, this.totalCount);
    return { de, ate };
  }

  /** Contadores derivados da página atual (totais globais só vêm como `totalCount`). */
  get countAtivosPagina(): number {
    return this.itens.filter((i) => i.ativo).length;
  }

  get countInativosPagina(): number {
    return this.itens.filter((i) => !i.ativo).length;
  }

  /** Esclarece que ativos/inativos refletem a página quando há várias páginas. */
  get resumoPaginaHint(): string | null {
    return this.totalPaginas > 1 ? 'Nesta página' : null;
  }

  carregar(): void {
    const field = this.toolbar.searchField();
    const term = this.normalizeSearchTerm(this.toolbar.searchTerm(), field);
    const filterPropriedade = this.resolveSearchProperty(field);
    const sortPropriedade = this.sortCol ? this.mapSortColToPropriedade(this.sortCol) : undefined;
    const propriedade = sortPropriedade ?? filterPropriedade;
    const sort = sortPropriedade ? this.sortDir : undefined;
    this.loading = true;
    this.erro = null;
    this.EstacionamentoService.buscar({
      NumeroPagina: this.numeroPagina,
      TamanhoPagina: this.tamanhoPagina,
      ...(term ? { Termo: term } : {}),
      ...(propriedade ? { Propriedade: propriedade } : {}),
      ...(sort ? { Sort: sort } : {}),
    }).subscribe({
      next: (paged) => {
        this.ngZone.run(() => {
          this.itens = paged.items;
          this.totalCount = paged.totalCount;
          this.numeroPagina = paged.numeroPagina;
          this.tamanhoPagina = paged.tamanhoPagina;
          this.loading = false;
          this.hidratarCapacidadeTamanho(paged.items);
          this.cdr.markForCheck();
        });
      },
      error: (err: unknown) => {
        this.ngZone.run(() => {
          const msg =
            err &&
            typeof err === 'object' &&
            'message' in err &&
            typeof (err as ApiError).message === 'string'
              ? (err as ApiError).message
              : 'Erro ao carregar a lista.';
          this.erro = msg;
          this.loading = false;
          this.cdr.markForCheck();
        });
      },
    });
  }

  /**
   * Coluna ordenável pela API: o cabeçalho do AG Grid só alterna Asc/Desc (sem "nenhum") e
   * o comparator neutro mantém a ordem devolvida pelo backend (não reordena só a página atual).
   */
  private colOrdenavelApi(
    col: ColDef<EstacionamentoListItemDTO> & { colId: EstacionamentoListaSortCol }
  ): ColDef<EstacionamentoListItemDTO> {
    return { ...col, sortable: true, sortingOrder: ['asc', 'desc'], comparator: () => 0 };
  }

  onGridReady(event: GridReadyEvent<EstacionamentoListItemDTO>): void {
    this.gridApi = event.api;
    // A grade é recriada a cada carga: reaplica o indicador da ordenação atual.
    if (this.sortCol) {
      event.api.applyColumnState({
        state: [{ colId: this.sortCol, sort: this.sortDir === 'Asc' ? 'asc' : 'desc' }],
        defaultState: { sort: null },
      });
    }
  }

  /** Clique no cabeçalho: alterna Asc/Desc na mesma coluna e recarrega pela API. */
  onSortChanged(event: SortChangedEvent<EstacionamentoListItemDTO>): void {
    if (event.source !== 'uiColumnSorted') return;
    const ativa = event.api.getColumnState().find((c) => c.sort === 'asc' || c.sort === 'desc');
    this.sortCol = (ativa?.colId as EstacionamentoListaSortCol | undefined) ?? null;
    this.sortDir = ativa?.sort === 'desc' ? 'Desc' : 'Asc';
    this.numeroPagina = 1;
    if (this.toolbar.trigger() > 0) {
      this.carregar();
    }
  }

  /** Reflete "Excluindo…"/desabilitado na coluna de ações. */
  private atualizarAcoesGrid(): void {
    const api = this.gridApi;
    if (api && !api.isDestroyed()) {
      api.refreshCells({ force: true, columns: ['acoes'] });
    }
  }

  editarEstacionamento(item: EstacionamentoListItemDTO): void {
    void this.router.navigate(['/app/cadastro/estacionamento/editar', item.id], {
      queryParams: this.queryEditar(item),
    });
  }

  private mapSortColToPropriedade(col: EstacionamentoListaSortCol): string {
    switch (col) {
      case 'id':
        return 'Id';
      case 'descricao':
        return 'Descricao';
      case 'nomeRazaoSocial':
        return 'NomeRazaoSocial';
      case 'cnpj':
        return 'Documento';
      case 'capacidadeVeiculo':
        return 'CapacidadeVeiculo';
      case 'tamanhoTerreno':
        return 'TamanhoTerreno';
      case 'ativo':
        return 'Ativo';
      default:
        return 'Id';
    }
  }

  private resolveSearchProperty(field: EstacionamentoSearchField): string | undefined {
    switch (field) {
      case 'cnpj':
        return 'Documento';
      case 'nomeRazaoSocial':
        return 'NomeRazaoSocial';
      case 'descricao':
        return 'Descricao';
      case 'email':
        return 'Email';
      case 'id':
        return 'Id';
      default:
        return undefined;
    }
  }

  private normalizeSearchTerm(raw: string, field: EstacionamentoSearchField): string {
    const base = (raw ?? '').trim();
    if (!base) return '';
    if (field === 'cnpj') return base.replace(/\D/g, '');
    if (field === 'id') return base.replace(/\D/g, '');
    return base;
  }

  ngOnDestroy(): void {
    this.cancelarHidratar$.next();
    this.cancelarHidratar$.complete();
  }

  /**
   * O GET da listagem não projeta capacidade/tamanho (dados do tenant).
   * O mesmo GET por id usado na edição traz esses campos.
   */
  private hidratarCapacidadeTamanho(itens: EstacionamentoListItemDTO[]): void {
    this.cancelarHidratar$.next();
    const alvos = itens.filter(
      (item) =>
        item.id > 0 &&
        (item.capacidadeVeiculo == null || !String(item.tamanhoTerreno ?? '').trim())
    );
    if (alvos.length === 0) return;

    forkJoin(
      alvos.map((item) =>
        this.EstacionamentoService.obterPorId(item.id, item.codExportacao).pipe(
          map((dto) => ({ id: item.id, cod: item.codExportacao ?? '', dto })),
          catchError(() => of({ id: item.id, cod: item.codExportacao ?? '', dto: null }))
        )
      )
    )
      .pipe(takeUntil(this.cancelarHidratar$))
      .subscribe((results) => {
        this.ngZone.run(() => {
          const byKey = new Map(
            results
              .filter((row) => row.dto != null)
              .map((row) => [`${row.id}:${row.cod}`, row.dto!] as const)
          );
          this.itens = this.itens.map((item) => {
            const dto = byKey.get(`${item.id}:${item.codExportacao ?? ''}`);
            if (!dto) return item;
            const tamanho = dto.tamanho != null ? String(dto.tamanho).trim() : '';
            return {
              ...item,
              capacidadeVeiculo: dto.capacidadeVeiculos ?? item.capacidadeVeiculo ?? null,
              tamanhoTerreno: tamanho || item.tamanhoTerreno || ''
            };
          });
          this.cdr.markForCheck();
        });
      });
  }

  buscar(): void {
    this.numeroPagina = 1;
    this.carregar();
  }

  onTamanhoPaginaChange(size: number | string): void {
    const n = Number(size);
    if (!Number.isFinite(n) || n <= 0) return;
    this.tamanhoPagina = n;
    this.numeroPagina = 1;
    if (this.toolbar.trigger() > 0) {
      this.carregar();
    }
  }

  irParaPagina(pagina: number): void {
    const p = Math.max(1, Math.min(pagina, this.totalPaginas));
    if (p === this.numeroPagina) return;
    this.numeroPagina = p;
    this.carregar();
  }

  /** Exibe CNPJ formatado. */
  formatCnpjItem(item: EstacionamentoListItemDTO): string {
    const cnpj = String(item.cnpj ?? '').replace(/\D/g, '');
    if (cnpj.length === 14) return formatCnpj(cnpj);
    if (cnpj.length === 11) return formatCpf(cnpj);
    return item.cnpj ?? '';
  }

  trackEstacionamento(item: EstacionamentoListItemDTO): string {
    return `${item.id}:${item.codExportacao ?? ''}`;
  }

  queryEditar(item: EstacionamentoListItemDTO): { codExportacao?: string } {
    const cod = String(item.codExportacao ?? '').trim();
    return cod ? { codExportacao: cod } : {};
  }

  visualizarEstacionamento(item: EstacionamentoListItemDTO): void {
    if (!item?.id) return;
    const ref = this.dialog.open(EstacionamentoViewDialogComponent, {
      width: '480px',
      maxWidth: '96vw',
      panelClass: 'trn-view-dialog-panel',
      data: { item }
    });
    ref.afterClosed().subscribe((result) => {
      if (result === 'edit') {
        void this.router.navigate(['/app/cadastro/estacionamento/editar', item.id], {
          queryParams: this.queryEditar(item)
        });
      }
    });
  }

  private shouldRetryDeleteWithPessoaId(err: unknown): boolean {
    const api = err as ApiError | null;
    const msg = String(api?.message ?? '').toLowerCase();
    return /pessoa/.test(msg) && /(nao|não)\s*localiz/.test(msg);
  }

  excluir(item: EstacionamentoListItemDTO): void {
    const label = item.descricao?.trim() || `Id ${item.id}`;
    abrirConfirmacaoCadastro(this.dialog, {
      titulo: "Excluir estacionamento",
      mensagem: `Excluir o estacionamento "${label}"? Esta ação não pode ser desfeita.`,
      confirmLabel: "Excluir",
    }).subscribe((ok) => {
      if (ok) this.excluirConfirmado(item);
    });
  }

  private excluirConfirmado(item: EstacionamentoListItemDTO): void {
    this.excluindoId = item.id;
    this.atualizarAcoesGrid();
    this.EstacionamentoService.excluir(item.id).subscribe({
      next: () => {
        this.ngZone.run(() => {
          this.excluindoId = null;
          this.atualizarAcoesGrid();
          this.toast.success('Estacionamento excluído.');
          this.carregar();
          this.cdr.markForCheck();
        });
      },
      error: (err: unknown) => {
        const pessoaId = Number(item.pessoaId ?? 0) || 0;
        const podeTentarPessoaId = pessoaId > 0 && pessoaId !== item.id && this.shouldRetryDeleteWithPessoaId(err);
        if (!podeTentarPessoaId) {
          this.ngZone.run(() => {
            const msg =
              err &&
              typeof err === 'object' &&
              'message' in err &&
              typeof (err as ApiError).message === 'string'
                ? (err as ApiError).message
                : 'Não foi possível excluir o estacionamento.';
            this.toast.error(msg);
            this.excluindoId = null;
            this.atualizarAcoesGrid();
            this.cdr.markForCheck();
          });
          return;
        }
        this.EstacionamentoService.excluir(pessoaId).subscribe({
          next: () => {
            this.ngZone.run(() => {
              this.excluindoId = null;
              this.atualizarAcoesGrid();
              this.toast.success('Estacionamento excluído.');
              this.carregar();
              this.cdr.markForCheck();
            });
          },
          error: (errPessoa: unknown) => {
            this.ngZone.run(() => {
              const msg =
                errPessoa &&
                typeof errPessoa === 'object' &&
                'message' in errPessoa &&
                typeof (errPessoa as ApiError).message === 'string'
                  ? (errPessoa as ApiError).message
                  : 'Não foi possível excluir o estacionamento.';
              this.toast.error(msg);
              this.excluindoId = null;
              this.atualizarAcoesGrid();
              this.cdr.markForCheck();
            });
          },
        });
      },
    });
  }
}
