import { Component, DestroyRef, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { Router, RouterLink } from '@angular/router';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, GridApi, ICellRendererParams } from 'ag-grid-community';
import { forkJoin, of } from 'rxjs';
import { catchError, finalize, map, switchMap } from 'rxjs/operators';
import { ApiError } from '../../../../core/api/models';
import { ToastService } from '../../../../core/api/services/toast.service';
import { PermissionCacheService } from '../../../../core/services/permission-cache.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import {
  GTS_GRID_SERVER_COL_DEF,
  gtsActionsColumn,
  gtsDash,
  gtsEscapeHtml,
  gtsPillColumn,
  gtsServerPagedGridOptions,
  injectGtsGridTheme,
} from '../../../../shared/grid';
import {
  CadastroConfirmDialogComponent,
  CadastroConfirmDialogData,
} from '../../../cadastro/components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';
import { AGENDAMENTO_PAINEL_ROUTE, JANELAS_ROUTE } from '../../agendamento-rotas';
import {
  JanelaDuplicarDialogComponent,
  JanelaDuplicarDialogData,
  JanelaDuplicarDialogResult,
} from '../../components/janela-duplicar-dialog/janela-duplicar-dialog.component';
import {
  JanelaFormDialogData,
  JanelaFormDialogResult,
} from '../../components/janela-form-dialog/janela-form.state';
import { JanelaFormWizardDialogComponent } from '../../components/janela-form-wizard-dialog/janela-form-wizard-dialog.component';
import {
  JanelaAgendamentoListItem,
  MODALIDADE_JANELA_CRUD_OPCOES,
  ModalidadeJanela,
  modalidadeJanelaLabel,
} from '../../models/janela-agendamento.models';
import { JanelaAgendamentoService } from '../../services/janela-agendamento.service';
import { JanelaDisponibilidadeRealtimeService } from '../../services/janela-disponibilidade-realtime.service';
import { formatIsoDateBr } from '../agendamentos-page/agendamento-dashboard.util';
import { enriquecerJanelaListItem } from './janela-lista-resumo.util';
import { FormsModule } from '@angular/forms';
import { BARRA_FILTROS } from '../../../../shared/ui/barra-filtros';

type FiltroAtivo = 'todas' | 'ativas' | 'inativas';

const TAMANHO_PAGINA = 20;

/** Célula "ícone + texto" com classes globais de `gts-grid.css` (renderer em string não recebe o scss da página). */
function iconeTexto(icone: string, texto: string): string {
  return `<span class="gts-grid__icon-text"><span class="material-symbols-outlined" aria-hidden="true">${icone}</span>${gtsEscapeHtml(texto)}</span>`;
}

/**
 * Janelas de agendamento (`/app/patio/agendamentos/janelas`) — claims `janelas.*`.
 * Lista por modalidade (Estacionamento | Limpeza); CRUD e duplicação via dialogs.
 */
@Component({
  selector: 'app-janelas-page',
  standalone: true,
  imports: [BARRA_FILTROS,
    FormsModule, MatDialogModule, RouterLink, AgGridAngular],
  templateUrl: './janelas-page.component.html',
  styleUrls: ['./janelas-page.component.scss'],
})
export class JanelasPageComponent implements OnInit {
  private readonly api = inject(JanelaAgendamentoService);
  private readonly realtime = inject(JanelaDisponibilidadeRealtimeService);
  private readonly permissions = inject(PermissionCacheService);
  private readonly sessionAccess = inject(SessionAccessService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly agendamentosRoute = AGENDAMENTO_PAINEL_ROUTE;
  readonly modalidadeOpcoes = MODALIDADE_JANELA_CRUD_OPCOES;
  readonly modalidadeLabel = modalidadeJanelaLabel;

  readonly modalidade = signal<ModalidadeJanela>(1);
  readonly filtroAtivo = signal<FiltroAtivo>('todas');
  readonly items = signal<JanelaAgendamentoListItem[]>([]);
  readonly totalCount = signal(0);
  readonly numeroPagina = signal(1);
  readonly loading = signal(false);
  readonly abrindoId = signal<number | null>(null);
  readonly erro = signal<string | null>(null);

  readonly outraModalidade = computed<ModalidadeJanela>(() => (this.modalidade() === 1 ? 2 : 1));
  readonly totalPaginas = computed(() => Math.max(1, Math.ceil(this.totalCount() / TAMANHO_PAGINA)));
  readonly intervalo = computed(() => {
    const total = this.totalCount();
    if (!total) return { de: 0, ate: 0 };
    const de = (this.numeroPagina() - 1) * TAMANHO_PAGINA + 1;
    return { de, ate: Math.min(total, de + this.items().length - 1) };
  });

  /* ---------- Grade padrão (shared/grid) — paginação pela API (rodapé da tela) ---------- */
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_SERVER_COL_DEF;
  private gridApi?: GridApi<JanelaAgendamentoListItem>;
  readonly gridOptions = gtsServerPagedGridOptions<JanelaAgendamentoListItem>(
    {},
    {
      getRowId: (p) => String(p.data.id),
      rowClassRules: { 'is-inativo': (p) => !!p.data && !p.data.ativo },
      onGridReady: (e) => (this.gridApi = e.api),
    },
  );
  /** Vazio por modalidade (mesmo texto do estado vazio anterior). */
  readonly semJanelasTemplate = computed(
    () =>
      `<span>${gtsEscapeHtml(`Nenhuma janela de ${modalidadeJanelaLabel(this.modalidade())} cadastrada.`)}</span>`,
  );

  readonly columnDefs: ColDef<JanelaAgendamentoListItem>[] = [
    {
      headerName: 'Nome',
      field: 'nome',
      flex: 2,
      minWidth: 200,
      autoHeight: true,
      cellRenderer: (p: ICellRendererParams<JanelaAgendamentoListItem>) => {
        const r = p.data;
        if (!r) return '';
        const desc = r.descricao?.trim()
          ? `<span class="jan-grid-desc gts-grid__muted">${gtsEscapeHtml(r.descricao)}</span>`
          : '';
        return `<span class="jan-grid-nome"><span class="gts-grid__strong">${gtsEscapeHtml(gtsDash(r.nome))}</span>${desc}</span>`;
      },
      tooltipValueGetter: (p) =>
        p.data?.descricao?.trim() ? `${p.data.nome} — ${p.data.descricao}` : null,
    },
    {
      headerName: 'Vigência',
      colId: 'vigencia',
      flex: 1,
      minWidth: 170,
      // Ordena pela data ISO de início; exibe o rótulo formatado.
      valueGetter: (p) => p.data?.dataVigenciaInicio ?? '',
      valueFormatter: (p) => (p.data ? this.vigenciaLabel(p.data) : '—'),
    },
    {
      headerName: 'Recorrência',
      field: 'recorrenciaLabel',
      flex: 1,
      minWidth: 150,
      cellRenderer: (p: ICellRendererParams<JanelaAgendamentoListItem, string>) =>
        iconeTexto('event_repeat', gtsDash(p.value)),
      tooltipValueGetter: (p) => gtsDash(p.value),
    },
    {
      headerName: 'Horários',
      field: 'horarioResumo',
      flex: 1,
      minWidth: 140,
      cellRenderer: (p: ICellRendererParams<JanelaAgendamentoListItem, string>) =>
        iconeTexto('schedule', gtsDash(p.value)),
      tooltipValueGetter: (p) => gtsDash(p.value),
    },
    {
      headerName: 'Vagas/horário',
      field: 'vagasPorSlot',
      width: 130,
      minWidth: 120,
      cellRenderer: (p: ICellRendererParams<JanelaAgendamentoListItem, number>) =>
        iconeTexto('directions_car', p.value == null ? '—' : `${p.value} vagas`),
    },
    {
      headerName: 'Total janelas',
      field: 'totalDisponibilizacoes',
      width: 120,
      minWidth: 110,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueFormatter: (p) => gtsDash(p.value),
      tooltipValueGetter: (p) =>
        p.data
          ? `Total janelas: ${p.data.totalDisponibilizacoes} (${p.data.qtdFaixas} faixas × ${p.data.vagasPorSlot} vagas)`
          : null,
    },
    gtsPillColumn<JanelaAgendamentoListItem>('Situação', (r) =>
      r.ativo ? { label: 'Ativa', tone: 'success' } : { label: 'Inativa', tone: 'neutral' },
    ),
    gtsActionsColumn<JanelaAgendamentoListItem>({
      rowLabel: (r) => 'janela ' + r.nome,
      actions: [
        {
          id: 'editar',
          icon: 'edit',
          label: 'Editar',
          variant: 'primary',
          hidden: () => !this.podeAlterar,
          disabled: (r) => this.abrindoId() === r.id,
          run: (r) => this.editar(r),
        },
        {
          id: 'duplicar',
          icon: 'content_copy',
          label: 'Duplicar',
          hidden: () => !this.podeCriar,
          run: (r) => this.duplicar(r),
        },
        {
          id: 'excluir',
          icon: 'delete',
          label: 'Excluir',
          variant: 'danger',
          hidden: () => !this.podeExcluir,
          run: (r) => this.excluir(r),
        },
      ],
    }),
  ];

  private versaoVista = this.realtime.versao();

  constructor() {
    // "Editar" fica desabilitado enquanto o detalhe da janela carrega.
    effect(() => {
      this.abrindoId();
      untracked(() => this.gridApi?.refreshCells({ columns: ['acoes'], force: true }));
    });
    // CRUD nesta aba (notifyLocal) ou evento do hub → recarrega a lista.
    effect(() => {
      const versao = this.realtime.versao();
      untracked(() => {
        if (versao === this.versaoVista) return;
        this.versaoVista = versao;
        if (this.canVisualizar) this.carregar();
      });
    });
  }

  get canVisualizar(): boolean {
    return (
      this.sessionAccess.canAccessRoute(this.router.url) ||
      this.sessionAccess.canAccessRoute(JANELAS_ROUTE) ||
      this.permissions.allows('janelas', 'visualizar')
    );
  }

  get podeCriar(): boolean {
    return this.canVisualizar && this.permissions.allows('janelas', 'gravar');
  }

  get podeAlterar(): boolean {
    return this.canVisualizar && this.permissions.allows('janelas', 'alterar');
  }

  get podeExcluir(): boolean {
    return this.canVisualizar && this.permissions.allows('janelas', 'excluir');
  }

  ngOnInit(): void {
    // Hub opcional: se indisponível, a lista segue funcionando (só sem push remoto).
    void this.realtime.connect();
    this.destroyRef.onDestroy(() => void this.realtime.disconnect());
    if (this.canVisualizar) this.carregar();
  }

  selecionarModalidade(m: ModalidadeJanela): void {
    if (this.modalidade() === m) return;
    this.modalidade.set(m);
    this.numeroPagina.set(1);
    this.carregar();
  }

  onFiltroAtivo(valor: string): void {
    this.filtroAtivo.set(valor === 'ativas' || valor === 'inativas' ? valor : 'todas');
    this.numeroPagina.set(1);
    this.carregar();
  }

  irParaPagina(pagina: number): void {
    const alvo = Math.min(Math.max(1, pagina), this.totalPaginas());
    if (alvo === this.numeroPagina()) return;
    this.numeroPagina.set(alvo);
    this.carregar();
  }

  carregar(): void {
    const ativo = this.filtroAtivo();
    this.loading.set(true);
    this.erro.set(null);
    this.api
      .buscar({
        modalidade: this.modalidade(),
        ativo: ativo === 'todas' ? null : ativo === 'ativas',
        numeroPagina: this.numeroPagina(),
        tamanhoPagina: TAMANHO_PAGINA,
      })
      .pipe(
        switchMap((p) => {
          this.totalCount.set(p.totalCount);
          if (!p.items.length) return of([] as JanelaAgendamentoListItem[]);
          // Lista não traz faixas/periodicidades — completa com GET {id} da página atual.
          return forkJoin(
            p.items.map((item) =>
              this.api.obterPorId(item.id).pipe(
                map((detalhe) => enriquecerJanelaListItem(item, detalhe)),
                catchError(() => of(item))
              )
            )
          );
        }),
        finalize(() => this.loading.set(false))
      )
      .subscribe({
        next: (items) => this.items.set(items),
        error: (err: ApiError) => {
          this.items.set([]);
          this.totalCount.set(0);
          this.erro.set(err?.message || 'Não foi possível carregar as janelas.');
        },
      });
  }

  novaJanela(): void {
    if (!this.podeCriar) {
      this.toast.error('Sem permissão para criar janela (janelas.gravar).');
      return;
    }
    this.abrirFormWizard({ mode: 'create', modalidade: this.modalidade() });
  }

  editar(item: JanelaAgendamentoListItem): void {
    if (!this.podeAlterar) {
      this.toast.error('Sem permissão para alterar janela (janelas.alterar).');
      return;
    }
    this.abrindoId.set(item.id);
    this.api
      .obterPorId(item.id)
      .pipe(finalize(() => this.abrindoId.set(null)))
      .subscribe({
        next: (janela) =>
          this.abrirFormWizard({ mode: 'edit', modalidade: janela.modalidade, janela }),
        error: (err: ApiError) => {
          if (!err?.toastShown) this.toast.error(err?.message || 'Não foi possível abrir a janela.');
        },
      });
  }

  /** Duplicar a partir da linha (origem fixa) ou "da outra modalidade" (origem a escolher). */
  duplicar(origem?: JanelaAgendamentoListItem): void {
    if (!this.podeCriar) {
      this.toast.error('Sem permissão para duplicar janela (janelas.gravar).');
      return;
    }
    const data: JanelaDuplicarDialogData = { origem, modalidadeAtual: this.modalidade() };
    this.dialog
      .open<JanelaDuplicarDialogComponent, JanelaDuplicarDialogData, JanelaDuplicarDialogResult>(
        JanelaDuplicarDialogComponent,
        { width: '560px', maxWidth: '96vw', autoFocus: false, panelClass: 'cfg-form-dialog-panel', data }
      )
      .afterClosed()
      .subscribe((res) => {
        // A lista recarrega via `realtime.versao` (notifyLocal no service); só ajusta a aba se mudou.
        if (res?.saved) this.focarModalidade(res.janela.modalidade);
      });
  }

  excluir(item: JanelaAgendamentoListItem): void {
    if (!this.podeExcluir) {
      this.toast.error('Sem permissão para excluir janela (janelas.excluir).');
      return;
    }
    this.dialog
      .open(CadastroConfirmDialogComponent, {
        width: '420px',
        maxWidth: '96vw',
        autoFocus: 'dialog',
        panelClass: 'cad-confirm-dialog-panel',
        data: {
          titulo: 'Excluir janela',
          mensagem: `Excluir a janela "${item.nome}"? Esta ação não pode ser desfeita.`,
          confirmLabel: 'Excluir',
          confirmColor: 'warn',
        } satisfies CadastroConfirmDialogData,
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) return;
        this.api.excluir(item.id).subscribe({
          next: () => this.toast.success('Janela excluída.'),
          error: (err: ApiError) => {
            if (!err?.toastShown) this.toast.error(err?.message || 'Não foi possível excluir a janela.');
          },
        });
      });
  }

  vigenciaLabel(item: JanelaAgendamentoListItem): string {
    const ini = formatIsoDateBr(item.dataVigenciaInicio);
    return item.dataVigenciaFim ? `${ini} a ${formatIsoDateBr(item.dataVigenciaFim)}` : `${ini} (sem fim)`;
  }

  private abrirFormWizard(data: JanelaFormDialogData): void {
    this.dialog
      .open<JanelaFormWizardDialogComponent, JanelaFormDialogData, JanelaFormDialogResult>(
        JanelaFormWizardDialogComponent,
        {
          width: '1120px',
          maxWidth: '98vw',
          autoFocus: false,
          panelClass: 'cfg-form-dialog-panel',
          data,
        }
      )
      .afterClosed()
      .subscribe((res) => {
        if (res?.saved) this.focarModalidade(res.janela.modalidade);
      });
  }

  /**
   * Se a janela salva é de outra modalidade, segue para a aba dela. O refresh por `realtime.versao`
   * já disparou (notifyLocal ocorre antes do fechamento do dialog) com a modalidade antiga,
   * então recarrega aqui explicitamente.
   */
  private focarModalidade(m: ModalidadeJanela): void {
    if (this.modalidade() === m) return;
    this.modalidade.set(m);
    this.numeroPagina.set(1);
    this.carregar();
  }
}
