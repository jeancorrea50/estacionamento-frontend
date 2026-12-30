import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef } from 'ag-grid-community';
import { of } from 'rxjs';
import { catchError, finalize } from 'rxjs/operators';

import type { ApiError } from '../../../../../core/api/models';
import {
  GTS_GRID_SERVER_COL_DEF,
  gtsActionsColumn,
  gtsAtivoPill,
  gtsDash,
  gtsPillColumn,
  gtsServerPagedGridOptions,
  injectGtsGridTheme,
} from '../../../../../shared/grid';
import {
  mapListaItemToPostInput,
  modalidadeBadgeLabel
} from '../../../mappers/configuracao-cobranca.mapper';
import { StatusConfiguracaoCobranca } from '../../../models/configuracao-cobranca.models';
import { ConfiguracaoCobrancaService } from '../../../services/configuracao-cobranca.service';
import { FaturaService } from '../../../services/fatura.service';
import type {
  ConfigCobrancaEnvioFiltroId,
  ConfigCobrancaListaItem,
  ConfigCobrancaLookupOption,
  ConfigCobrancaModalidade,
  ConfigCobrancaStatus
} from './faturamento-config-cobranca.types';
import { ConfigCobrancaConfirmDialogComponent } from './dialogs/config-cobranca-confirm-dialog.component';
import {
  ConfigCobrancaFormDialogComponent,
  type ConfigCobrancaFormDialogResult
} from './dialogs/config-cobranca-form-dialog.component';
import { ConfigCobrancaViewRuleDialogComponent } from './dialogs/config-cobranca-view-rule-dialog.component';
import { BARRA_FILTROS } from '../../../../../shared/ui/barra-filtros';

@Component({
  selector: 'app-faturamento-config-cobranca',
  standalone: true,
  imports: [BARRA_FILTROS,
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatDialogModule,
    MatSnackBarModule,
    AgGridAngular
  ],
  templateUrl: './faturamento-config-cobranca.component.html',
  styleUrls: ['./faturamento-config-cobranca.component.scss']
})
export class FaturamentoConfigCobrancaComponent implements OnInit {
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly api = inject(ConfiguracaoCobrancaService);
  private readonly faturaApi = inject(FaturaService);

  readonly items = signal<ConfigCobrancaListaItem[]>([]);
  readonly loading = signal(false);
  readonly jaBuscou = signal(false);
  private readonly transportadorasLookup = signal<ConfigCobrancaLookupOption[]>([]);

  readonly pageSizeOpcoes = [10, 25, 50, 100] as const;

  readonly transportadoraFiltro = signal<number | 'all'>('all');
  readonly modalidadeFiltro = signal<string>('all');
  readonly statusFiltro = signal<string>('all');
  readonly envioFiltro = signal<ConfigCobrancaEnvioFiltroId>('all');
  readonly searchText = signal<string>('');
  readonly campoBusca = signal<'geral' | 'transportadora' | 'email'>('geral');

  readonly paginaAtual = signal(0);
  readonly itensPorPagina = signal(25);

  readonly listaTransportadorasForm = computed(() => this.transportadorasLookup());

  readonly linhasFiltradas = computed(() => this.aplicarFiltros());

  readonly linhasPaginadas = computed(() => {
    const rows = this.linhasFiltradas();
    const start = this.paginaAtual() * this.itensPorPagina();
    return rows.slice(start, start + this.itensPorPagina());
  });

  readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.linhasFiltradas().length / this.itensPorPagina()))
  );

  /* ---------- Grade padrão (shared/grid) — página atual; o rodapé da tela controla a paginação ---------- */
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_SERVER_COL_DEF;
  readonly gridOptions = gtsServerPagedGridOptions<ConfigCobrancaListaItem>(
    { emptyMessage: 'Nenhuma configuração encontrada.' },
    { getRowId: (p) => String(p.data.id) }
  );
  readonly columnDefs: ColDef<ConfigCobrancaListaItem>[] = [
    {
      headerName: 'Transportadora',
      field: 'transportadora',
      flex: 2,
      minWidth: 180,
      cellClass: 'gts-grid__key',
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'transportadora'
    },
    gtsPillColumn<ConfigCobrancaListaItem>(
      'Modalidade',
      (r) => (r.modalidade ? { label: this.modalidadeLabel(r.modalidade), tone: 'info' } : null),
      { width: 135, minWidth: 120 }
    ),
    {
      headerName: 'Fechamento',
      colId: 'fechamento',
      flex: 1,
      minWidth: 140,
      valueGetter: (p) => (p.data ? this.fechamentoTexto(p.data) : ''),
      tooltipValueGetter: (p) => (p.data ? this.fechamentoTexto(p.data) : null)
    },
    {
      headerName: 'Prazo de vencimento',
      field: 'prazoVencimento',
      flex: 1,
      minWidth: 140,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'prazoVencimento'
    },
    gtsPillColumn<ConfigCobrancaListaItem>(
      'Envio automático',
      (r) =>
        r.envioAutomatico ? { label: 'Sim', tone: 'info' } : { label: 'Não', tone: 'neutral' },
      { width: 120, minWidth: 110 }
    ),
    {
      headerName: 'E-mails financeiros',
      field: 'emailFinanceiro',
      flex: 1.5,
      minWidth: 180,
      valueFormatter: (p) => this.textoEmail(p.value),
      tooltipValueGetter: (p) => p.data?.emailFinanceiro || null
    },
    gtsPillColumn<ConfigCobrancaListaItem>('Status', (r) => gtsAtivoPill(r.status === 'Ativa'), {
      width: 110,
      minWidth: 100
    }),
    gtsActionsColumn<ConfigCobrancaListaItem>({
      rowLabel: (r) => 'da configuração ' + r.id,
      actions: [
        {
          id: 'editar',
          icon: 'edit',
          label: 'Editar',
          variant: 'primary',
          run: (r) => this.editarLinha(r)
        },
        {
          id: 'visualizar',
          icon: 'visibility',
          label: 'Visualizar',
          run: (r) => this.visualizarRegra(r)
        },
        {
          id: 'excluir',
          icon: 'delete',
          label: 'Excluir',
          variant: 'danger',
          run: (r) => this.removerLinha(r)
        }
      ]
    })
  ];

  readonly camposBusca = [
    { id: 'geral', label: 'Todos os campos' },
    { id: 'transportadora', label: 'Transportadora' },
    { id: 'email', label: 'E-mail financeiro' },
  ];

  get searchPlaceholder(): string {
    switch (this.campoBusca()) {
      case 'transportadora':
        return 'Pesquisar por transportadora...';
      case 'email':
        return 'Pesquisar por e-mail financeiro...';
      default:
        return 'Pesquisar por transportadora ou e-mail financeiro...';
    }
  }

  get intervaloLista(): { de: number; ate: number } {
    const total = this.linhasFiltradas().length;
    if (total === 0) return { de: 0, ate: 0 };
    const de = this.paginaAtual() * this.itensPorPagina() + 1;
    const ate = Math.min(de + this.itensPorPagina() - 1, total);
    return { de, ate };
  }

  constructor() {
    effect(() => {
      this.linhasFiltradas();
      untracked(() => this.paginaAtual.set(0));
    });
  }

  ngOnInit(): void {
    this.carregarLookups();
    this.buscar();
  }

  carregarLista(): void {
    this.jaBuscou.set(true);
    this.loading.set(true);
    const tr = this.transportadoraFiltro();
    const st = this.statusFiltro();
    const q = this.searchText().trim();
    const transportadoraId = tr !== 'all' && Number(tr) > 0 ? Number(tr) : undefined;
    const status =
      st === 'Ativa'
        ? StatusConfiguracaoCobranca.Ativa
        : st === 'Inativa'
          ? StatusConfiguracaoCobranca.Inativa
          : undefined;

    this.api
      .listar({
        numeroPagina: 1,
        tamanhoPagina: 200,
        descricao: q || undefined,
        transportadoraId,
        status
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (page) => {
          this.items.set(page.items);
          if (page.totalCount > page.items.length) {
            this.snack.open(
              `Exibindo ${page.items.length} de ${page.totalCount} registros. Refine a busca para ver os demais.`,
              'Fechar',
              { duration: 5000 }
            );
          }
        },
        error: (err) => {
          this.items.set([]);
          this.snack.open(this.mensagemErro(err, 'Falha ao carregar configurações de cobrança.'), 'Fechar', {
            duration: 5500
          });
        }
      });
  }

  private carregarLookups(): void {
    this.faturaApi
      .buscarTransportadoras()
      .pipe(catchError(() => of([])))
      .subscribe((transportadoras) => {
        this.transportadorasLookup.set(
          transportadoras.map((t) => ({
            id: t.id,
            label: t.label.split(' — ')[0] || t.label,
            cnpj: t.cnpj
          }))
        );
      });
  }

  onTamanhoPaginaChange(size: number | string): void {
    const n = Number(size);
    if (!Number.isFinite(n) || n <= 0) return;
    this.itensPorPagina.set(n);
    this.paginaAtual.set(0);
  }

  buscar(): void {
    if (this.loading()) return;
    this.paginaAtual.set(0);
    this.carregarLista();
  }

  irParaPagina(p: number): void {
    this.paginaAtual.set(Math.max(0, Math.min(p, this.totalPaginas() - 1)));
  }

  textoEmail(v: string | null): string {
    return v && v.trim() ? v : '—';
  }

  modalidadeLabel(m: ConfigCobrancaModalidade): string {
    return modalidadeBadgeLabel(m);
  }

  fechamentoTexto(row: ConfigCobrancaListaItem): string {
    const t = row.fechamento?.trim();
    if (!t || t === '—' || t.toUpperCase() === 'NULL') return '—';
    return t;
  }

  abrirNovaConfiguracao(): void {
    this.abrirFormularioDialog('create');
  }

  editarLinha(row: ConfigCobrancaListaItem): void {
    this.obterDetalhe(row.id, (full) => this.abrirFormularioDialog('edit', full));
  }

  visualizarRegra(row: ConfigCobrancaListaItem): void {
    this.obterDetalhe(row.id, (full) => {
      const ref = this.dialog.open(ConfigCobrancaViewRuleDialogComponent, {
        width: '480px',
        maxWidth: '96vw',
        panelClass: 'cfg-form-dialog-panel',
        data: { row: full }
      });
      ref.afterClosed().subscribe((v) => {
        if (v === 'edit') this.abrirFormularioDialog('edit', full);
      });
    });
  }

  removerLinha(row: ConfigCobrancaListaItem): void {
    const r = row;
    const ref = this.dialog.open(ConfigCobrancaConfirmDialogComponent, {
      width: '420px',
      maxWidth: '96vw',
      panelClass: 'cfg-form-dialog-panel',
      data: {
        titulo: 'Remover configuração?',
        mensagem: 'Essa ação removerá a configuração de cobrança selecionada.'
      }
    });
    ref.afterClosed().subscribe((ok) => {
      if (!ok) return;
      this.api.excluir(r.id).subscribe({
        next: () => {
          this.snack.open('Configuração removida.', 'Fechar', { duration: 3500 });
          this.carregarLista();
        },
        error: (err) =>
          this.snack.open(this.mensagemErro(err, 'Falha ao remover configuração.'), 'Fechar', { duration: 5500 })
      });
    });
  }

  private abrirFormularioDialog(mode: 'create' | 'edit' | 'duplicate', item?: ConfigCobrancaListaItem): void {
    const ref = this.dialog.open(ConfigCobrancaFormDialogComponent, {
      width: '920px',
      maxWidth: '96vw',
      panelClass: 'cfg-form-dialog-panel',
      data: {
        mode,
        item,
        transportadoras: this.listaTransportadorasForm(),
        statusOpcoes: ['Ativa', 'Inativa'] as ConfigCobrancaStatus[]
      }
    });
    ref.afterClosed().subscribe((res: ConfigCobrancaFormDialogResult | undefined) => {
      if (!res?.record) return;
      const payload = mapListaItemToPostInput(res.record);
      const req$ =
        mode === 'edit' && item
          ? this.api.alterar({ ...payload, id: item.id })
          : this.api.gravar({ ...payload, id: 0 });

      req$.subscribe({
        next: () => {
          this.snack.open(
            mode === 'edit'
              ? 'Configuração atualizada com sucesso.'
              : mode === 'duplicate'
                ? 'Configuração duplicada com sucesso.'
                : 'Configuração criada com sucesso.',
            'Fechar',
            { duration: 3500 }
          );
          this.carregarLista();
        },
        error: (err) =>
          this.snack.open(this.mensagemErro(err, 'Falha ao salvar configuração.'), 'Fechar', { duration: 5500 })
      });
    });
  }

  private obterDetalhe(id: number, onOk: (row: ConfigCobrancaListaItem) => void): void {
    this.api.obterListaItemPorId(id).subscribe({
      next: (full) => {
        if (!full) {
          this.snack.open('Configuração não encontrada.', 'Fechar', { duration: 4000 });
          return;
        }
        onOk(full);
      },
      error: (err) =>
        this.snack.open(this.mensagemErro(err, 'Falha ao carregar detalhe.'), 'Fechar', { duration: 5500 })
    });
  }

  private mensagemErro(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as ApiError | string | Record<string, unknown> | null;
      if (body && typeof body === 'object') {
        const notes =
          (body as { notifications?: unknown }).notifications ??
          (body as { Notifications?: unknown }).Notifications;
        if (Array.isArray(notes) && notes.length) {
          return notes.filter((n): n is string => typeof n === 'string').join(' ') || fallback;
        }
        const msg =
          (body as { message?: string }).message ?? (body as { Message?: string }).Message;
        if (typeof msg === 'string' && msg.trim()) return msg.trim();
      }
      if (typeof body === 'string' && body.trim()) return body.trim();
    }
    return fallback;
  }

  private aplicarFiltros(): ConfigCobrancaListaItem[] {
    let rows = [...this.items()];
    const tr = this.transportadoraFiltro();
    const mo = this.modalidadeFiltro();
    const st = this.statusFiltro();
    const env = this.envioFiltro();

    if (tr !== 'all') {
      rows = rows.filter((r) => r.transportadoraId === tr);
    }
    if (mo !== 'all') rows = rows.filter((r) => r.modalidade === mo);
    if (st !== 'all') rows = rows.filter((r) => r.status === st);
    if (env === 'ativo') rows = rows.filter((r) => r.envioAutomatico);
    if (env === 'inativo') rows = rows.filter((r) => !r.envioAutomatico);

    return rows;
  }
}
