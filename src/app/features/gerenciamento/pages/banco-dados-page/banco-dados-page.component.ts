import { CommonModule, formatDate } from '@angular/common';
import {
  Component,
  HostListener,
  LOCALE_ID,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { AgGridAngular } from 'ag-grid-angular';
import {
  type ColDef,
  type GridApi,
  type GridOptions,
  type GridSizeChangedEvent,
  type ICellRendererParams,
  type ValueGetterParams,
} from 'ag-grid-community';
import {
  GTS_GRID_DEFAULT_COL_DEF,
  gtsAcoesResponsivas,
  gtsActionsColumn,
  gtsDash,
  gtsEscapeHtml,
  gtsGridOptions,
  gtsPillColumn,
  injectGtsGridTheme,
  type GtsPill,
} from '../../../../shared/grid';
import { Observable, Subscription, forkJoin, merge, of } from 'rxjs';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  take,
} from 'rxjs/operators';
import type { ApiError } from '../../../../core/api/models';
import { ToastService } from '../../../../core/api/services/toast.service';
import {
  CadastroConfirmDialogComponent,
  type CadastroConfirmDialogData,
} from '../../../cadastro/components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';
import { EstacionamentoService } from '../../../cadastro/services/estacionamento.service';
import {
  AMBIENTE_LABEL,
  ISOLATION_LABEL,
  NOME_BANCO_MAX_LENGTH,
  STATUS_MIGRATION_LABEL,
  STATUS_TRANSFERENCIA_LABEL,
  TIPO_BANCO_LABEL,
  type AmbienteBancoDados,
  type BancoDadosConexao,
  type BancoDadosConexaoEstacionamento,
  type BancoDadosConexaoFormPayload,
  type BancoDadosConexaoMigration,
  type BancoDadosConexaoOpcoes,
  type EstacionamentoSelect,
  type EstacionamentoTenantStatus,
  type ExcluirTudoEstacionamentoResult,
  type IsolationModeEstacionamento,
  type TipoBancoDados,
  type TransferenciaBancoDados,
} from '../../models/banco-dados-conexao.models';
import { BancoDadosConexaoService } from '../../services/banco-dados-conexao.service';
import type { AbaBancoDados, RestauracaoRealizada } from '../../models/banco-dados-conexao.models';
import { BdAtividadeComponent } from './abas/bd-atividade.component';
import { BdBackupsComponent } from './abas/bd-backups.component';
import { BdMigracoesComponent } from './abas/bd-migracoes.component';
import { BdVisaoGeralComponent } from './abas/bd-visao-geral.component';
import { CampoBuscaComponent } from '../../../../shared/ui/campo-busca/campo-busca.component';

/** Situação do estacionamento no banco do tenant (coluna "No tenant"). */
export type TenantEstado = 'carregando' | 'ok' | 'ausente' | 'inacessivel' | 'erro';

export interface TenantStatusVm {
  estado: TenantEstado;
  mensagem: string;
}

const TENANT_PILL: Record<TenantEstado, GtsPill> = {
  carregando: { label: 'Verificando...', tone: 'neutral' },
  ok: { label: 'OK', tone: 'success' },
  ausente: { label: 'Ausente', tone: 'warning' },
  inacessivel: { label: 'Banco inacessível', tone: 'danger' },
  erro: { label: 'Erro', tone: 'danger' },
};

function tenantPill(st: TenantStatusVm | undefined): GtsPill | null {
  return st ? TENANT_PILL[st.estado] : null;
}

function simNaoPill(ativo: boolean | null | undefined): GtsPill {
  return ativo ? { label: 'Sim', tone: 'success' } : { label: 'Não', tone: 'danger' };
}

const ABAS: ReadonlyArray<{ id: AbaBancoDados; rotulo: string }> = [
  { id: 'visao', rotulo: 'Visão geral' },
  { id: 'conexoes', rotulo: 'Conexões' },
  { id: 'migracoes', rotulo: 'Migrations' },
  { id: 'backups', rotulo: 'Backups e restauração' },
  { id: 'atividade', rotulo: 'Atividade' },
];

@Component({
  selector: 'app-banco-dados-page',
  standalone: true,
  imports: [CampoBuscaComponent, 
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    AgGridAngular,
    BdVisaoGeralComponent,
    BdMigracoesComponent,
    BdBackupsComponent,
    BdAtividadeComponent,
  ],
  templateUrl: './banco-dados-page.component.html',
  styleUrls: ['./banco-dados-page.component.scss'],
})
export class BancoDadosPageComponent implements OnInit, OnDestroy {
  private readonly api = inject(BancoDadosConexaoService);
  private readonly estacionamentoApi = inject(EstacionamentoService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly locale = inject(LOCALE_ID);
  private readonly fb = inject(FormBuilder);
  private formWatchSub?: Subscription;
  private sugerirSub?: Subscription;
  private nomeBancoManual = false;

  readonly loading = signal(true);
  readonly erro = signal<string | null>(null);
  readonly salvando = signal(false);
  readonly testando = signal(false);
  readonly salvandoVinculo = signal(false);
  readonly transferindo = signal(false);
  readonly excluindoId = signal<number | null>(null);
  readonly limpandoId = signal<number | null>(null);
  readonly migrandoId = signal<number | null>(null);
  readonly migrandoTodos = signal(false);
  readonly lista = signal<BancoDadosConexao[]>([]);
  readonly opcoes = signal<BancoDadosConexaoOpcoes | null>(null);
  readonly catalogoEstacionamentos = signal<EstacionamentoSelect[]>([]);

  /* ---------- Grades padrão (shared/grid) ---------- */
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_DEFAULT_COL_DEF;

  /** Filtro rápido (campo de busca acima da grade). */
  readonly filtroRapido = signal('');

  readonly conexoesColumnDefs: ColDef<BancoDadosConexao>[] = [
    {
      headerName: 'Nome',
      field: 'nome',
      flex: 1.3,
      minWidth: 140,
      wrapText: true,
      autoHeight: true,
      cellClass: 'gts-grid__key',
      valueFormatter: (p) => gtsDash(p.value),
    },
    {
      headerName: 'Ambiente',
      colId: 'ambiente',
      flex: 0.9,
      minWidth: 120,
      valueGetter: (p: ValueGetterParams<BancoDadosConexao>) =>
        p.data ? this.ambienteLabel[p.data.ambiente] || String(p.data.ambiente) : '',
    },
    {
      headerName: 'Host / Database',
      colId: 'servidor',
      flex: 1.7,
      minWidth: 170,
      wrapText: true,
      autoHeight: true,
      valueGetter: (p: ValueGetterParams<BancoDadosConexao>) =>
        p.data ? `${this.hostPorta(p.data)} ${p.data.nomeBanco ?? ''}`.trim() : '',
      tooltipValueGetter: (p) =>
        p.data ? `${this.hostPorta(p.data)} · ${p.data.nomeBanco ?? ''}` : null,
      cellRenderer: (p: ICellRendererParams<BancoDadosConexao>) =>
        p.data
          ? `<span>${gtsEscapeHtml(gtsDash(this.hostPorta(p.data)))}</span>` +
            `<span class="gts-grid__mono gts-grid__muted">${gtsEscapeHtml(gtsDash(p.data.nomeBanco))}</span>`
          : '',
      cellClass: 'bd-grid__servidor',
    },
    {
      headerName: 'Tipo',
      colId: 'tipo',
      flex: 0.8,
      minWidth: 100,
      valueGetter: (p: ValueGetterParams<BancoDadosConexao>) =>
        p.data ? this.tipoLabel[p.data.tipoBanco] || String(p.data.tipoBanco) : '',
    },
    {
      headerName: 'Estac.',
      headerTooltip: 'Estacionamentos vinculados',
      colId: 'estacionamentos',
      width: 84,
      minWidth: 80,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueGetter: (p: ValueGetterParams<BancoDadosConexao>) =>
        p.data?.quantidadeEstacionamentos ?? p.data?.estacionamentos?.length ?? 0,
    },
    {
      headerName: 'Migr.',
      headerTooltip: 'Migrations registradas',
      colId: 'migrations',
      width: 84,
      minWidth: 80,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueGetter: (p: ValueGetterParams<BancoDadosConexao>) => p.data?.migration?.length ?? 0,
    },
    gtsPillColumn<BancoDadosConexao>('Ativo', (r) => simNaoPill(r.ativo), {
      colId: 'ativo',
      width: 96,
      minWidth: 90,
    }),
    {
      headerName: 'Criado por',
      colId: 'criadoPor',
      flex: 0.9,
      minWidth: 110,
      wrapText: true,
      autoHeight: true,
      cellClass: 'gts-grid__muted',
      valueGetter: (p: ValueGetterParams<BancoDadosConexao>) =>
        this.labelAutor(p.data?.criadoPorNome, p.data?.criadoPorUsuarioId),
    },
    {
      headerName: 'Alterado por',
      colId: 'alteradoPor',
      flex: 0.9,
      minWidth: 110,
      wrapText: true,
      autoHeight: true,
      cellClass: 'gts-grid__muted',
      valueGetter: (p: ValueGetterParams<BancoDadosConexao>) =>
        this.labelAutor(p.data?.alteradoPorNome, p.data?.alteradoPorUsuarioId),
    },
    gtsActionsColumn<BancoDadosConexao>(
      {
        rowLabel: (r) => 'da conexão ' + r.nome,
        actions: [
          {
            id: 'editar',
            icon: 'edit',
            label: 'Editar',
            display: 'text',
            variant: 'primary',
            run: (r) => this.openEditar(r),
          },
          {
            id: 'estacionamentos',
            icon: 'local_parking',
            label: 'Estacionamentos',
            display: 'text',
            run: (r) => this.openEstacionamentos(r),
          },
          {
            id: 'migrations',
            icon: 'history',
            label: 'Migrations',
            overflow: true,
            run: (r) => this.openMigrations(r),
          },
          {
            id: 'migrar',
            icon: 'upgrade',
            label: (r) =>
              this.migrandoId() === r.id
                ? 'Migrando...'
                : r.tipoBanco === 1
                  ? 'Migrar'
                  : 'Migrar (somente SQL Server)',
            overflow: true,
            disabled: (r) => r.tipoBanco !== 1 || this.migrandoId() === r.id,
            run: (r) => this.migrarConexao(r),
          },
          {
            id: 'transferir',
            icon: 'swap_horiz',
            label: (r) => (r.tipoBanco === 1 ? 'Transferir' : 'Transferir (somente SQL Server)'),
            overflow: true,
            disabled: (r) => r.tipoBanco !== 1,
            run: (r) => this.openTransferir(r),
          },
          {
            id: 'limpar',
            icon: 'cleaning_services',
            label: (r) => (this.limpandoId() === r.id ? 'Limpando...' : 'Limpar dados'),
            variant: 'danger',
            overflow: true,
            // Regra existente: limpeza só para SQL Server.
            hidden: (r) => r.tipoBanco !== 1,
            disabled: (r) => this.limpandoId() === r.id,
            run: (r) => this.limparDados(r),
          },
          {
            id: 'excluir',
            icon: 'delete_forever',
            label: (r) => (this.excluindoId() === r.id ? 'Excluindo...' : 'Excluir'),
            variant: 'danger',
            overflow: true,
            // Regra existente: exclusão só em Desenvolvimento/Homologação.
            hidden: (r) => !this.podeExcluirBanco(r),
            disabled: (r) => this.excluindoId() === r.id,
            run: (r) => this.excluirBanco(r),
          },
        ],
      },
      { getQuickFilterText: () => '' },
    ),
  ];

  readonly conexoesGridOptions: GridOptions<BancoDadosConexao> = gtsGridOptions<BancoDadosConexao>(
    { emptyMessage: 'Nenhuma conexão para exibir.' },
    {
      getRowId: (p) => String(p.data.id),
      onGridSizeChanged: (e) => this.onConexoesGridSizeChanged(e),
    },
  );

  /* ---------- Situação do estacionamento no banco do tenant ---------- */
  /** estacionamentoId → situação no tenant (consultada ao abrir o modal). */
  readonly tenantStatus = signal<Record<number, TenantStatusVm>>({});
  readonly sincronizandoTenantId = signal<number | null>(null);
  private tenantStatusSub?: Subscription;
  private estacsGridApi?: GridApi<BancoDadosConexaoEstacionamento>;

  /** A pill "No tenant" é calculada no refresh da célula: reflete a consulta assíncrona. */
  protected readonly refreshTenantCells = effect(() => {
    this.tenantStatus();
    const api = this.estacsGridApi;
    if (api && !api.isDestroyed()) api.refreshCells({ columns: ['tenant'], force: true });
  });

  /** Ações do modal Estacionamentos ficam bloqueadas durante qualquer operação em andamento. */
  private estacsOcupado(): boolean {
    return (
      this.salvandoVinculo() || this.excluindoTudoId() != null || this.sincronizandoTenantId() != null
    );
  }

  readonly estacsColumnDefs: ColDef<BancoDadosConexaoEstacionamento>[] = [
    {
      headerName: 'Id',
      field: 'estacionamentoId',
      width: 80,
      minWidth: 72,
      cellClass: ['gts-grid__num', 'gts-grid__key'],
      headerClass: 'gts-grid__th-right',
    },
    {
      headerName: 'Descrição',
      colId: 'descricao',
      flex: 1.4,
      minWidth: 140,
      wrapText: true,
      autoHeight: true,
      valueGetter: (p: ValueGetterParams<BancoDadosConexaoEstacionamento>) =>
        gtsDash(p.data?.descricao || p.data?.codExportacao),
    },
    {
      headerName: 'Fantasia',
      colId: 'fantasia',
      flex: 1,
      minWidth: 110,
      wrapText: true,
      autoHeight: true,
      valueGetter: (p: ValueGetterParams<BancoDadosConexaoEstacionamento>) => gtsDash(p.data?.fantasia),
    },
    {
      headerName: 'Cidade',
      colId: 'cidade',
      flex: 1,
      minWidth: 110,
      wrapText: true,
      autoHeight: true,
      valueGetter: (p: ValueGetterParams<BancoDadosConexaoEstacionamento>) =>
        p.data ? `${p.data.cidade || '—'}${p.data.estado ? '/' + p.data.estado : ''}` : '',
    },
    {
      headerName: 'Isolamento',
      colId: 'isolamento',
      width: 120,
      minWidth: 110,
      valueGetter: (p: ValueGetterParams<BancoDadosConexaoEstacionamento>) =>
        p.data ? this.isolationLabel[p.data.isolationMode] || String(p.data.isolationMode) : '',
    },
    gtsPillColumn<BancoDadosConexaoEstacionamento>('Ativo', (r) => simNaoPill(r.ativo), {
      colId: 'ativo',
      width: 96,
      minWidth: 90,
    }),
    gtsPillColumn<BancoDadosConexaoEstacionamento>(
      'No tenant',
      (r) => tenantPill(this.tenantStatus()[r.estacionamentoId]),
      {
        colId: 'tenant',
        headerTooltip: 'Estacionamento existe no banco do tenant?',
        width: 160,
        minWidth: 140,
        tooltipValueGetter: (p) =>
          p.data ? this.tenantStatus()[p.data.estacionamentoId]?.mensagem || null : null,
      },
    ),
    gtsActionsColumn<BancoDadosConexaoEstacionamento>({
      rowLabel: (r) => 'do estacionamento ' + (r.descricao || r.estacionamentoId),
      mode: 'inline',
      actions: [
        {
          id: 'editar',
          icon: 'edit',
          label: 'Editar',
          display: 'text',
          variant: 'primary',
          disabled: () => this.estacsOcupado(),
          run: (r) => this.openEditarVinculo(r),
        },
        {
          id: 'sincronizar',
          icon: 'sync',
          label: (r) =>
            this.sincronizandoTenantId() === r.estacionamentoId
              ? 'Sincronizando...'
              : 'Sincronizar no tenant',
          variant: 'accent',
          // Só faz sentido quando o estacionamento está ausente no banco do tenant.
          disabled: (r) =>
            this.estacsOcupado() || this.tenantStatus()[r.estacionamentoId]?.estado !== 'ausente',
          run: (r) => this.sincronizarTenant(r),
        },
        {
          id: 'excluirTudo',
          icon: 'delete_forever',
          label: (r) =>
            this.excluindoTudoId() === r.estacionamentoId ? 'Excluindo...' : 'Excluir tudo',
          display: 'text',
          variant: 'danger',
          disabled: () => this.estacsOcupado(),
          run: (r) => this.abrirExcluirTudo(r),
        },
      ],
    }),
  ];

  readonly estacsGridOptions: GridOptions<BancoDadosConexaoEstacionamento> =
    gtsGridOptions<BancoDadosConexaoEstacionamento>(
      { emptyMessage: 'Nenhum estacionamento vinculado.' },
      {
        pagination: false,
        domLayout: 'autoHeight',
        suppressColumnVirtualisation: true,
        getRowId: (p) => p.data.codExportacao,
        onGridReady: (e) => {
          this.estacsGridApi = e.api;
        },
      },
    );

  /** Migrations do perfil (modal "Migrations"): lista curta, ordenada por atualização. */
  readonly migrationsColumnDefs: ColDef<BancoDadosConexaoMigration>[] = [
    {
      headerName: 'Migration',
      field: 'migrationName',
      flex: 1.6,
      minWidth: 200,
      wrapText: true,
      autoHeight: true,
      cellClass: ['gts-grid__mono', 'gts-grid__key'],
      tooltipField: 'migrationName',
    },
    {
      headerName: 'Ambiente',
      colId: 'ambiente',
      width: 130,
      minWidth: 120,
      valueGetter: (p) =>
        p.data ? this.ambienteLabel[p.data.ambiente] || String(p.data.ambiente) : '',
    },
    gtsPillColumn<BancoDadosConexaoMigration>('Status', (m) => this.migrationPill(m), {
      colId: 'status',
      width: 140,
      minWidth: 120,
    }),
    {
      headerName: 'Criação',
      field: 'dataCriacao',
      width: 140,
      minWidth: 130,
      valueFormatter: (p) => this.dataHora(p.value as string | null | undefined),
    },
    {
      headerName: 'Última atualização',
      field: 'dataUltimaAtualizacao',
      width: 150,
      minWidth: 140,
      valueFormatter: (p) => this.dataHora(p.value as string | null | undefined),
    },
    {
      headerName: 'Aplicação',
      field: 'dataAplicacao',
      width: 140,
      minWidth: 130,
      valueFormatter: (p) => this.dataHora(p.value as string | null | undefined),
    },
    {
      headerName: 'Detalhe falha',
      field: 'detalheFalhaJson',
      flex: 1.2,
      minWidth: 180,
      cellClass: ['gts-grid__mono', 'gts-grid__muted'],
      valueFormatter: (p) => gtsDash(p.value),
      tooltipValueGetter: (p) => p.data?.detalheFalhaJson || null,
    },
  ];

  readonly migrationsGridOptions: GridOptions<BancoDadosConexaoMigration> =
    gtsGridOptions<BancoDadosConexaoMigration>(
      { emptyMessage: 'Nenhuma migration registrada para este perfil.' },
      { getRowId: (p) => String(p.data.id) },
    );

  private migrationPill(m: BancoDadosConexaoMigration): GtsPill {
    const label = m.statusDescricao || this.statusMigrationLabelOf(m.status);
    if (m.status === 3) return { label, tone: 'success' };
    if (m.status === 4) return { label, tone: 'danger' };
    if (m.status === 1 || m.status === 2) return { label, tone: 'warning' };
    return { label, tone: 'neutral' };
  }

  private dataHora(v: string | null | undefined): string {
    return v ? formatDate(v, 'dd/MM/yyyy HH:mm', this.locale) : '—';
  }

  /** Esconde colunas secundárias quando a própria grade fica estreita (evita rolagem horizontal). */
  onConexoesGridSizeChanged(e: GridSizeChangedEvent<BancoDadosConexao>): void {
    gtsAcoesResponsivas(e);
    const w = e.clientWidth;
    const ocultas = new Set<string>([
      ...(w >= 980 ? [] : ['criadoPor', 'alteradoPor']),
      ...(w >= 760 ? [] : ['tipo', 'migrations']),
    ]);
    // applyOrder mantém a ordem das colunas da definição: mostrar/ocultar uma coluna
    // não pode jogá-la para o fim da grade.
    e.api.applyColumnState({
      state: this.conexoesColumnDefs.map((c) => {
        const colId = c.colId ?? String(c.field);
        return { colId, hide: ocultas.has(colId) };
      }),
      applyOrder: true,
    });
  }

  private hostPorta(c: BancoDadosConexao): string {
    return `${c.host ?? ''}${c.porta ? ':' + c.porta : ''}`;
  }

  readonly modalConexaoOpen = signal(false);
  readonly modoNovo = signal(false);
  readonly selecionadoId = signal<number | null>(null);

  readonly modalEstacsOpen = signal(false);
  readonly conexaoEstacs = signal<BancoDadosConexao | null>(null);
  readonly formVinculoOpen = signal(false);
  readonly editandoVinculoCod = signal<string | null>(null);

  /** "Excluir tudo" por estacionamento (confirmação digitada dentro do modal Estacionamentos). */
  readonly excluirTudoAlvo = signal<BancoDadosConexaoEstacionamento | null>(null);
  readonly excluirTudoTexto = signal('');
  readonly excluindoTudoId = signal<number | null>(null);
  readonly excluirTudoErro = signal<string | null>(null);
  readonly ultimoExcluirTudo = signal<ExcluirTudoEstacionamentoResult | null>(null);

  /** Texto que o usuário precisa digitar: Descrição (ou o Id, se a descrição for vazia). */
  readonly excluirTudoEsperado = computed(() => {
    const alvo = this.excluirTudoAlvo();
    return alvo ? this.textoConfirmacaoExcluirTudo(alvo) : '';
  });

  readonly podeConfirmarExcluirTudo = computed(() => {
    const esperado = this.excluirTudoEsperado();
    return (
      !!esperado &&
      this.excluindoTudoId() == null &&
      this.excluirTudoTexto().trim() === esperado
    );
  });

  readonly modalTransferOpen = signal(false);
  readonly conexaoTransfer = signal<BancoDadosConexao | null>(null);
  readonly ultimaTransferencia = signal<TransferenciaBancoDados | null>(null);

  readonly modalMigrationsOpen = signal(false);
  readonly conexaoMigrations = signal<BancoDadosConexao | null>(null);

  readonly tituloForm = computed(() =>
    this.modoNovo() ? 'Nova conexão' : 'Editar conexão'
  );

  readonly tituloEstacs = computed(() => {
    const nome = this.conexaoEstacs()?.nome?.trim();
    return nome ? `Estacionamentos · ${nome}` : 'Estacionamentos vinculados';
  });

  readonly tituloTransfer = computed(() => {
    const nome = this.conexaoTransfer()?.nome?.trim();
    return nome ? `Transferir banco · ${nome}` : 'Transferir banco de dados';
  });

  readonly tituloMigrations = computed(() => {
    const nome = this.conexaoMigrations()?.nome?.trim();
    return nome ? `Migrations · ${nome}` : 'Migrations do banco';
  });

  readonly migrationsDaConexao = computed(() => {
    const list = this.conexaoMigrations()?.migration ?? [];
    return [...list].sort((a, b) =>
      String(b.dataUltimaAtualizacao || b.dataCriacao).localeCompare(
        String(a.dataUltimaAtualizacao || a.dataCriacao)
      )
    );
  });

  readonly estacionamentosDaConexao = computed(() => {
    const c = this.conexaoTransfer();
    return c?.estacionamentos ?? [];
  });

  readonly bancosDoHost = computed(() => {
    const host = String(this.form.controls.host.value ?? '').trim();
    const bancos = this.opcoes()?.bancos ?? [];
    if (!host) return bancos;
    return bancos.filter((b) => b.host === host);
  });

  /** Catálogo para vincular: todos, com indicação se já está em outro perfil. */
  readonly estacionamentosParaVincular = computed(() => {
    const conexaoId = this.conexaoEstacs()?.id;
    const editCod = this.editandoVinculoCod();
    return (this.catalogoEstacionamentos() ?? []).filter((e) => {
      if (editCod) return e.codExportacao === editCod;
      if (!conexaoId) return true;
      return e.bancoDadosConexaoId !== conexaoId;
    });
  });

  readonly form = this.fb.nonNullable.group({
    id: [0],
    nome: ['', [Validators.required, Validators.maxLength(120)]],
    descricao: [''],
    tipoBanco: [1 as TipoBancoDados, Validators.required],
    ambiente: [1 as AmbienteBancoDados, Validators.required],
    host: ['', [Validators.required, Validators.maxLength(255)]],
    porta: [1433, [Validators.required, Validators.min(1)]],
    nomeBanco: ['', [Validators.required, Validators.maxLength(128)]],
    usuario: ['', [Validators.required, Validators.maxLength(128)]],
    senha: [''],
    trustServerCertificate: [true],
    encrypt: [false],
    parametrosExtras: [''],
    ativo: [true],
  });

  readonly formVinculo = this.fb.nonNullable.group({
    codExportacao: ['', Validators.required],
    estacionamentoId: [0],
    isolationMode: [2 as IsolationModeEstacionamento, Validators.required],
    ativo: [true],
  });

  readonly formTransfer = this.fb.nonNullable.group({
    hostFuturo: ['', [Validators.required, Validators.maxLength(255)]],
    portaFuturo: [1433, [Validators.required, Validators.min(1)]],
    usuarioFuturo: ['', [Validators.required, Validators.maxLength(128)]],
    senhaFuturo: ['', Validators.required],
    trustServerCertificate: [true],
    encrypt: [false],
    sobrescreverDestinoSeExistir: [false],
  });

  readonly tipoLabel = TIPO_BANCO_LABEL;
  readonly ambienteLabel = AMBIENTE_LABEL;
  readonly isolationLabel = ISOLATION_LABEL;
  readonly statusTransferLabel = STATUS_TRANSFERENCIA_LABEL;
  readonly statusMigrationLabel = STATUS_MIGRATION_LABEL;
  readonly sugerindoNome = signal(false);
  /** idle | validado | erro */
  readonly nomeBancoStatus = signal<'idle' | 'validado' | 'erro'>('idle');
  readonly nomeBancoStatusMsg = signal('');
  readonly nomeBancoPreview = signal('');
  readonly nomeBancoMaxHint = computed(() => {
    const tipo = Number(this.form.controls.tipoBanco.value) || 1;
    return NOME_BANCO_MAX_LENGTH[tipo] ?? 128;
  });

  /* ---------- abas (a aba fica na URL: ?aba=migracoes) ---------- */
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly abas = ABAS;
  readonly aba = signal<AbaBancoDados>('visao');

  selecionarAba(aba: AbaBancoDados): void {
    if (this.aba() === aba) return;
    this.aba.set(aba);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { aba },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Setas esquerda/direita entre as abas (padrão WAI-ARIA tabs). */
  onTeclaAba(event: KeyboardEvent): void {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const i = ABAS.findIndex((a) => a.id === this.aba());
    const prox = (i + (event.key === 'ArrowRight' ? 1 : ABAS.length - 1)) % ABAS.length;
    this.selecionarAba(ABAS[prox].id);
    event.preventDefault();
    (document.getElementById(`bd-aba-${ABAS[prox].id}`) as HTMLElement | null)?.focus();
  }

  onRestaurado(r: RestauracaoRealizada): void {
    // GtCentral restaurado: perfis repontados, lista de conexões mudou.
    if (r?.bancoCentral) this.carregar();
  }

  ngOnInit(): void {
    const inicial = this.route.snapshot.queryParamMap.get('aba') as AbaBancoDados | null;
    if (inicial && ABAS.some((a) => a.id === inicial)) this.aba.set(inicial);
    this.carregar();
    this.watchNomeBancoSugestao();
  }

  ngOnDestroy(): void {
    this.tenantStatusSub?.unsubscribe();
    this.formWatchSub?.unsubscribe();
    this.sugerirSub?.unsubscribe();
  }

  private watchNomeBancoSugestao(): void {
    const auto$ = merge(
      this.form.controls.nome.valueChanges,
      this.form.controls.ambiente.valueChanges,
      this.form.controls.tipoBanco.valueChanges
    ).pipe(
      debounceTime(350),
      map(() => ({
        nome: String(this.form.controls.nome.value ?? '').trim(),
        ambiente: Number(this.form.controls.ambiente.value) || 1,
        tipo: Number(this.form.controls.tipoBanco.value) || 1,
        novo: this.modoNovo(),
        manual: this.nomeBancoManual,
      })),
      distinctUntilChanged(
        (a, b) =>
          a.nome === b.nome &&
          a.ambiente === b.ambiente &&
          a.tipo === b.tipo &&
          a.novo === b.novo &&
          a.manual === b.manual
      )
    );

    this.formWatchSub = auto$.subscribe((ctx) => {
      if (!this.modalConexaoOpen()) return;
      if (!ctx.novo || ctx.manual) return;
      if (!ctx.nome) return;
      this.solicitarSugestaoNome();
    });
  }

  onNomeBancoInput(): void {
    this.nomeBancoManual = true;
  }

  gerarNomeBanco(): void {
    this.nomeBancoManual = false;
    this.solicitarSugestaoNome(true);
  }

  private solicitarSugestaoNome(forcar = false): void {
    const nome = String(this.form.controls.nome.value ?? '').trim();
    if (!nome) {
      this.nomeBancoStatus.set('idle');
      this.nomeBancoStatusMsg.set('');
      if (forcar) this.toast.error('Informe o Nome para gerar o database.');
      return;
    }

    this.sugerirSub?.unsubscribe();
    this.sugerindoNome.set(true);
    this.nomeBancoStatus.set('idle');
    this.nomeBancoStatusMsg.set('Validando nome do banco...');
    this.sugerirSub = this.api
      .sugerirNome({
        descricao: nome,
        ambiente: Number(this.form.controls.ambiente.value) || 1,
        tipoBanco: Number(this.form.controls.tipoBanco.value) || 1,
        ignorarId: this.modoNovo() ? null : this.selecionadoId(),
      })
      .pipe(finalize(() => this.sugerindoNome.set(false)))
      .subscribe({
        next: (r) => {
          const sugerido = String(r?.nomeBanco ?? '').trim().toLowerCase();
          if (!sugerido) {
            this.nomeBancoStatus.set('erro');
            this.nomeBancoStatusMsg.set('Não foi possível gerar um nome de banco válido.');
            return;
          }
          this.form.controls.nomeBanco.setValue(sugerido, { emitEvent: false });
          this.nomeBancoPreview.set(sugerido);
          this.applyNomeBancoValidators(Number(this.form.controls.tipoBanco.value) || 1, true);
          this.nomeBancoStatus.set('validado');
          this.nomeBancoStatusMsg.set(`Nome do banco validado: ${sugerido}`);
        },
        error: (err: ApiError) => {
          this.nomeBancoStatus.set('erro');
          this.nomeBancoStatusMsg.set(
            err?.status === 404
              ? 'Endpoint sugerir-nome não encontrado. Reinicie a API com a versão atualizada.'
              : err?.message ?? 'Não foi possível validar o nome do banco.'
          );
        },
      });
  }

  carregar(): void {
    this.loading.set(true);
    this.erro.set(null);
    this.api.listar().subscribe({
      next: (lista) => {
        this.lista.set(lista ?? []);
        this.loading.set(false);
        const id = this.conexaoEstacs()?.id;
        if (id) {
          const atual = (lista ?? []).find((x) => x.id === id) ?? null;
          this.conexaoEstacs.set(atual);
          if (this.modalEstacsOpen()) this.consultarTenantStatus(atual?.estacionamentos ?? []);
        }
      },
      error: (err: ApiError) => {
        this.loading.set(false);
        this.erro.set(err?.message ?? 'Não foi possível carregar as conexões.');
      },
    });

    this.api.listarOpcoes().subscribe({
      next: (op) => {
        this.opcoes.set(op);
        this.catalogoEstacionamentos.set(op?.estacionamentos ?? []);
      },
      error: () => {
        /* opcional */
      },
    });

    this.api.listarEstacionamentos().subscribe({
      next: (itens) => this.catalogoEstacionamentos.set(itens ?? []),
      error: () => {
        /* fallback: usa opcoes.estacionamentos */
      },
    });
  }

  openNovo(): void {
    this.modoNovo.set(true);
    this.selecionadoId.set(null);
    this.nomeBancoManual = false;
    this.nomeBancoStatus.set('idle');
    this.nomeBancoStatusMsg.set('');
    this.nomeBancoPreview.set('');
    this.form.reset({
      id: 0,
      nome: '',
      descricao: '',
      tipoBanco: 1,
      ambiente: 1,
      host: '',
      porta: 1433,
      nomeBanco: '',
      usuario: '',
      senha: '',
      trustServerCertificate: true,
      encrypt: false,
      parametrosExtras: '',
      ativo: true,
    });
    this.form.controls.senha.setValidators([Validators.required]);
    this.form.controls.senha.updateValueAndValidity();
    this.applyNomeBancoValidators(1, true);
    this.modalConexaoOpen.set(true);
  }

  openEditar(item: BancoDadosConexao): void {
    this.modoNovo.set(false);
    this.selecionadoId.set(item.id);
    this.nomeBancoManual = true;
    const nomeAtual = (item.nomeBanco ?? '').trim();
    this.nomeBancoPreview.set(nomeAtual);
    this.nomeBancoStatus.set(nomeAtual ? 'validado' : 'idle');
    this.nomeBancoStatusMsg.set(nomeAtual ? `Nome do banco: ${nomeAtual}` : '');
    this.form.controls.senha.clearValidators();
    this.form.controls.senha.updateValueAndValidity();
    this.form.patchValue({
      id: item.id,
      nome: item.nome ?? '',
      descricao: item.descricao ?? '',
      tipoBanco: (item.tipoBanco ?? 1) as TipoBancoDados,
      ambiente: (item.ambiente ?? 1) as AmbienteBancoDados,
      host: item.host ?? '',
      porta: item.porta > 0 ? item.porta : 1433,
      nomeBanco: nomeAtual,
      usuario: item.usuario ?? '',
      senha: '',
      trustServerCertificate: item.trustServerCertificate ?? true,
      encrypt: item.encrypt ?? false,
      parametrosExtras: item.parametrosExtras ?? '',
      ativo: item.ativo ?? true,
    });
    this.applyNomeBancoValidators(item.tipoBanco ?? 1, false);
    this.modalConexaoOpen.set(true);
  }

  private applyNomeBancoValidators(tipo: number, exigirPadrao: boolean): void {
    const max = NOME_BANCO_MAX_LENGTH[tipo] ?? 128;
    const validators = [Validators.required, Validators.maxLength(max)];
    if (exigirPadrao) {
      validators.push(Validators.pattern(/^[a-z0-9]+(?:_[a-z0-9]+)*_(dev|hot|prod)_\d{2,}$/));
    }
    this.form.controls.nomeBanco.setValidators(validators);
    this.form.controls.nomeBanco.updateValueAndValidity({ emitEvent: false });
  }

  closeModalConexao(): void {
    if (this.salvando() || this.testando()) return;
    this.modalConexaoOpen.set(false);
  }

  openEstacionamentos(item: BancoDadosConexao): void {
    this.conexaoEstacs.set(item);
    this.formVinculoOpen.set(false);
    this.editandoVinculoCod.set(null);
    this.resetExcluirTudo();
    this.ultimoExcluirTudo.set(null);
    this.modalEstacsOpen.set(true);
    this.consultarTenantStatus(item.estacionamentos ?? []);
  }

  closeModalEstacs(): void {
    if (
      this.salvandoVinculo() ||
      this.excluindoTudoId() != null ||
      this.sincronizandoTenantId() != null
    ) {
      return;
    }
    this.tenantStatusSub?.unsubscribe();
    this.tenantStatus.set({});
    this.modalEstacsOpen.set(false);
    this.formVinculoOpen.set(false);
    this.editandoVinculoCod.set(null);
    this.conexaoEstacs.set(null);
    this.resetExcluirTudo();
    this.ultimoExcluirTudo.set(null);
  }

  /* ---------- Tenant: status e sincronização ---------- */

  private toTenantVm(s: EstacionamentoTenantStatus): TenantStatusVm {
    const estado = !s.bancoAcessivel ? 'inacessivel' : s.existeNoTenant ? 'ok' : 'ausente';
    return { estado, mensagem: s.mensagem };
  }

  /**
   * Consulta, em paralelo, a situação de cada estacionamento no banco do tenant.
   * Erro em uma linha não derruba as demais (vira estado "erro" com a mensagem).
   */
  consultarTenantStatus(estacs: BancoDadosConexaoEstacionamento[]): void {
    this.tenantStatusSub?.unsubscribe();
    const ids = [...new Set(estacs.map((e) => Number(e.estacionamentoId)).filter((id) => id > 0))];
    if (!ids.length) {
      this.tenantStatus.set({});
      return;
    }
    const carregando: Record<number, TenantStatusVm> = {};
    for (const id of ids) carregando[id] = { estado: 'carregando', mensagem: '' };
    this.tenantStatus.set(carregando);

    this.tenantStatusSub = forkJoin(
      ids.map((id) =>
        this.api.obterTenantStatus(id).pipe(
          map((s) => [id, this.toTenantVm(s)] as const),
          catchError((err: ApiError) =>
            of([
              id,
              {
                estado: 'erro',
                mensagem: err?.message ?? 'Não foi possível consultar o tenant.',
              } as TenantStatusVm,
            ] as const)
          )
        )
      )
    ).subscribe((pares) => this.tenantStatus.set(Object.fromEntries(pares)));
  }

  private atualizarTenantStatusDe(id: number): void {
    this.tenantStatus.update((m) => ({ ...m, [id]: { estado: 'carregando', mensagem: '' } }));
    this.api.obterTenantStatus(id).subscribe({
      next: (s) => this.tenantStatus.update((m) => ({ ...m, [id]: this.toTenantVm(s) })),
      error: (err: ApiError) =>
        this.tenantStatus.update((m) => ({
          ...m,
          [id]: { estado: 'erro', mensagem: err?.message ?? 'Não foi possível consultar o tenant.' },
        })),
    });
  }

  sincronizarTenant(e: BancoDadosConexaoEstacionamento): void {
    const id = Number(e.estacionamentoId);
    if (!(id > 0) || this.sincronizandoTenantId() != null || this.excluindoTudoId() != null) return;

    this.sincronizandoTenantId.set(id);
    this.api
      .sincronizarTenant(id)
      .pipe(finalize(() => this.sincronizandoTenantId.set(null)))
      .subscribe({
        next: (r) => {
          this.toast.success(
            r.mensagem ||
              (r.criado
                ? 'Estacionamento criado no banco do tenant.'
                : 'Estacionamento já existia no banco do tenant.')
          );
          this.atualizarTenantStatusDe(id);
        },
        error: (err: ApiError) => {
          this.toast.error(err?.message ?? 'Não foi possível sincronizar o estacionamento no tenant.');
          this.atualizarTenantStatusDe(id);
        },
      });
  }

  /* ---------- Excluir tudo (estacionamento) ---------- */

  textoConfirmacaoExcluirTudo(e: BancoDadosConexaoEstacionamento): string {
    return String(e.descricao ?? '').trim() || String(e.estacionamentoId ?? '');
  }

  abrirExcluirTudo(e: BancoDadosConexaoEstacionamento): void {
    if (this.excluindoTudoId() != null) return;
    this.cancelarVinculo();
    this.excluirTudoAlvo.set(e);
    this.excluirTudoTexto.set('');
    this.excluirTudoErro.set(null);
    this.ultimoExcluirTudo.set(null);
    // Leva o foco ao campo de confirmação assim que o painel é renderizado.
    setTimeout(() =>
      (document.getElementById('bd-excluir-tudo-input') as HTMLInputElement | null)?.focus()
    );
  }

  onExcluirTudoTextoInput(valor: string): void {
    this.excluirTudoTexto.set(valor ?? '');
    this.excluirTudoErro.set(null);
  }

  cancelarExcluirTudo(): void {
    if (this.excluindoTudoId() != null) return;
    this.resetExcluirTudo();
  }

  private resetExcluirTudo(): void {
    this.excluirTudoAlvo.set(null);
    this.excluirTudoTexto.set('');
    this.excluirTudoErro.set(null);
  }

  confirmarExcluirTudo(): void {
    const alvo = this.excluirTudoAlvo();
    // Bloqueia duplo clique / Enter repetido enquanto a chamada está em andamento.
    if (!alvo || !this.podeConfirmarExcluirTudo()) return;
    const id = Number(alvo.estacionamentoId);
    if (!Number.isFinite(id) || id <= 0) {
      this.excluirTudoErro.set('Estacionamento sem Id; não é possível excluir.');
      return;
    }

    this.excluindoTudoId.set(id);
    this.excluirTudoErro.set(null);
    this.api
      .excluirTudoEstacionamento(id, this.excluirTudoTexto().trim())
      .pipe(finalize(() => this.excluindoTudoId.set(null)))
      .subscribe({
        next: (r) => {
          this.resetExcluirTudo();
          this.ultimoExcluirTudo.set(r);
          const nome = r.descricao || alvo.descricao || `#${id}`;
          const avisos = r.avisos.length ? ` · ${r.avisos.length} aviso(s)` : '';
          this.toast.success(
            `Estacionamento "${nome}" excluído: ${this.totalLinhasRemovidas(r)} linha(s) ` +
              `e ${r.usuariosRemovidos} usuário(s) removidos${avisos}.`
          );
          this.carregar();
        },
        error: (err: ApiError) => {
          const msg = err?.message ?? 'Não foi possível excluir o estacionamento.';
          this.excluirTudoErro.set(msg);
          this.toast.error(msg);
        },
      });
  }

  totalLinhasRemovidas(r: ExcluirTudoEstacionamentoResult | null): number {
    if (!r) return 0;
    return Object.values(r.linhasRemovidas ?? {}).reduce((acc, n) => acc + (Number(n) || 0), 0);
  }

  openVincular(): void {
    this.resetExcluirTudo();
    this.editandoVinculoCod.set(null);
    this.formVinculo.reset({
      codExportacao: '',
      estacionamentoId: 0,
      isolationMode: 2,
      ativo: true,
    });
    this.formVinculo.controls.codExportacao.enable();
    this.formVinculoOpen.set(true);
  }

  openEditarVinculo(e: BancoDadosConexaoEstacionamento): void {
    this.resetExcluirTudo();
    this.editandoVinculoCod.set(e.codExportacao);
    this.formVinculo.reset({
      codExportacao: e.codExportacao,
      estacionamentoId: e.estacionamentoId ?? 0,
      isolationMode: (e.isolationMode ?? 2) as IsolationModeEstacionamento,
      ativo: e.ativo ?? true,
    });
    this.formVinculo.controls.codExportacao.disable();
    this.formVinculoOpen.set(true);
  }

  cancelarVinculo(): void {
    this.formVinculoOpen.set(false);
    this.editandoVinculoCod.set(null);
    this.formVinculo.controls.codExportacao.enable();
  }

  onEstacionamentoSelect(cod: string): void {
    const item = this.catalogoEstacionamentos().find((x) => x.codExportacao === cod);
    this.formVinculo.patchValue({
      codExportacao: cod,
      estacionamentoId: item?.estacionamentoId ?? 0,
    });
  }

  onHostChange(host: string): void {
    this.form.controls.host.setValue(host);
  }

  onTipoChange(tipo: number): void {
    this.form.controls.tipoBanco.setValue(tipo as TipoBancoDados);
    const portaPadrao = tipo === 2 ? 1521 : tipo === 3 ? 5432 : tipo === 4 ? 3306 : 1433;
    this.form.controls.porta.setValue(portaPadrao);
    this.applyNomeBancoValidators(tipo, this.modoNovo());
    if (this.modoNovo() && !this.nomeBancoManual) {
      this.solicitarSugestaoNome();
    }
  }

  private buildPayload(): BancoDadosConexaoFormPayload & { id?: number } {
    const v = this.form.getRawValue();
    const payload: BancoDadosConexaoFormPayload & { id?: number } = {
      nome: v.nome.trim(),
      descricao: v.descricao?.trim() || null,
      tipoBanco: v.tipoBanco,
      ambiente: v.ambiente,
      host: v.host.trim(),
      porta: Number(v.porta) || 1433,
      nomeBanco: v.nomeBanco.trim().toLowerCase(),
      usuario: v.usuario.trim(),
      trustServerCertificate: !!v.trustServerCertificate,
      encrypt: !!v.encrypt,
      parametrosExtras: v.parametrosExtras?.trim() || null,
      ativo: !!v.ativo,
    };
    if (v.senha?.trim()) payload.senha = v.senha.trim();
    if (!this.modoNovo() && v.id > 0) payload.id = v.id;
    return payload;
  }

  testar(): void {
    if (this.form.invalid && this.modoNovo()) {
      this.form.markAllAsTouched();
      this.toast.error('Preencha os campos obrigatórios antes de testar.');
      return;
    }
    if (this.modoNovo() && !this.form.controls.senha.value?.trim()) {
      this.toast.error('Informe a senha para testar a conexão.');
      return;
    }

    this.testando.set(true);
    this.api
      .testar(this.buildPayload())
      .pipe(finalize(() => this.testando.set(false)))
      .subscribe({
        next: (r) => {
          if (r?.valido) {
            this.toast.success(r.mensagem || 'Conexão válida.');
          } else {
            this.toast.error(
              [r?.mensagem, r?.detalheErro].filter(Boolean).join(' ') || 'Conexão inválida.'
            );
          }
        },
        error: (err: ApiError) => {
          this.toast.error(err?.message ?? 'Falha ao testar a conexão.');
        },
      });
  }

  salvar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('Preencha os campos obrigatórios.');
      return;
    }
    if (this.modoNovo() && !this.form.controls.senha.value?.trim()) {
      this.toast.error('Senha é obrigatória para nova conexão.');
      return;
    }

    const payload = this.buildPayload();
    this.salvando.set(true);

    const req$ =
      this.modoNovo() || !payload.id
        ? this.api.gravar(payload)
        : this.api.alterar({ ...payload, id: payload.id! });

    req$.pipe(finalize(() => this.salvando.set(false))).subscribe({
      next: (res) => {
        const msg = String(res.mensagem ?? '').trim();
        this.toast.success(
          msg ||
            (res.migracaoEnfileirada
              ? 'Conexão criada e migrations enfileiradas. Acompanhe pela notificação.'
              : 'Conexão salva com sucesso.')
        );
        this.modalConexaoOpen.set(false);
        this.carregar();
      },
      error: (err: ApiError) => {
        this.toast.error(err?.message ?? 'Não foi possível salvar a conexão.');
      },
    });
  }

  salvarVinculo(): void {
    const conexao = this.conexaoEstacs();
    if (!conexao?.id) return;

    if (this.formVinculo.invalid) {
      this.formVinculo.markAllAsTouched();
      this.toast.error('Selecione o estacionamento.');
      return;
    }

    const v = this.formVinculo.getRawValue();
    const cod = String(v.codExportacao ?? '').trim();
    if (!cod) {
      this.toast.error('CodExportacao é obrigatório.');
      return;
    }

    const jaVinculado = (conexao.estacionamentos ?? []).some(
      (e) => e.codExportacao === cod && this.editandoVinculoCod() !== cod
    );
    if (jaVinculado) {
      this.toast.error('Este estacionamento já está vinculado a esta conexão.');
      return;
    }

    const isolationMode = (Number(v.isolationMode) === 1 ? 1 : 2) as IsolationModeEstacionamento;

    this.salvandoVinculo.set(true);
    this.estacionamentoApi
      .atualizarConexao({
        codExportacao: cod,
        estacionamentoId: v.estacionamentoId > 0 ? v.estacionamentoId : null,
        isolationMode,
        bancoDadosConexaoId: conexao.id,
        ativo: !!v.ativo,
      })
      .pipe(finalize(() => this.salvandoVinculo.set(false)))
      .subscribe({
        next: () => {
          this.toast.success(
            this.editandoVinculoCod() ? 'Vínculo atualizado.' : 'Estacionamento vinculado.'
          );
          this.cancelarVinculo();
          this.carregar();
        },
        error: (err: ApiError) => {
          this.toast.error(err?.message ?? 'Não foi possível salvar o vínculo.');
        },
      });
  }

  labelConexaoAtual(e: EstacionamentoSelect): string {
    const base = e.label || e.descricao || e.codExportacao;
    if (!e.bancoDadosConexaoId) return base;
    const nome = this.lista().find((c) => c.id === e.bancoDadosConexaoId)?.nome;
    return nome ? `${base} (hoje: ${nome})` : `${base} (já vinculado)`;
  }

  openMigrations(item: BancoDadosConexao): void {
    this.conexaoMigrations.set(item);
    this.modalMigrationsOpen.set(true);
    // Recarrega o perfil para garantir histórico atualizado do backend.
    this.api.obterPorId(item.id).subscribe({
      next: (atual) => this.conexaoMigrations.set(atual),
      error: () => {
        /* mantém snapshot da lista */
      },
    });
  }

  closeModalMigrations(): void {
    this.modalMigrationsOpen.set(false);
    this.conexaoMigrations.set(null);
  }

  statusMigrationLabelOf(status: number): string {
    return this.statusMigrationLabel[status] ?? String(status);
  }

  openTransferir(item: BancoDadosConexao): void {
    if (item.tipoBanco !== 1) {
      this.toast.error('Transferência disponível apenas para SQL Server.');
      return;
    }

    this.conexaoTransfer.set(item);
    this.ultimaTransferencia.set(null);
    this.formTransfer.reset({
      hostFuturo: '',
      portaFuturo: item.porta > 0 ? item.porta : 1433,
      usuarioFuturo: item.usuario ?? '',
      senhaFuturo: '',
      trustServerCertificate: item.trustServerCertificate ?? true,
      encrypt: item.encrypt ?? false,
      sobrescreverDestinoSeExistir: false,
    });
    this.modalTransferOpen.set(true);
  }

  closeModalTransfer(): void {
    if (this.transferindo()) return;
    this.modalTransferOpen.set(false);
    this.conexaoTransfer.set(null);
    this.ultimaTransferencia.set(null);
  }

  enfileirarTransferencia(): void {
    const conexao = this.conexaoTransfer();
    if (!conexao?.id) return;

    if (this.formTransfer.invalid) {
      this.formTransfer.markAllAsTouched();
      this.toast.error('Informe host, usuário e senha do destino.');
      return;
    }

    const v = this.formTransfer.getRawValue();
    const host = v.hostFuturo.trim();
    const porta = Number(v.portaFuturo) || 1433;
    if (host.toLowerCase() === (conexao.host ?? '').toLowerCase() && porta === conexao.porta) {
      this.toast.error('Informe um host diferente do atual.');
      return;
    }

    this.confirmar({
      titulo: 'Transferir banco',
      mensagem: `Transferir "${conexao.nomeBanco}" de ${conexao.host} para ${host}:${porta}?`,
      confirmLabel: 'Transferir',
      confirmColor: 'primary',
    }).subscribe(() => {
      this.transferindo.set(true);
      this.api
        .transferir({
          bancoDadosConexaoId: conexao.id,
          hostFuturo: host,
          portaFuturo: porta,
          nomeBancoFuturo: conexao.nomeBanco ?? null,
          usuarioFuturo: v.usuarioFuturo.trim(),
          senhaFuturo: v.senhaFuturo,
          trustServerCertificate: !!v.trustServerCertificate,
          encrypt: !!v.encrypt,
          sobrescreverDestinoSeExistir: !!v.sobrescreverDestinoSeExistir,
        })
        .pipe(finalize(() => this.transferindo.set(false)))
        .subscribe({
          next: (r) => {
            this.toast.success(r?.mensagem || 'Transferência iniciada. Acompanhe pelo sino.');
            if (r?.data) this.ultimaTransferencia.set(r.data);
          },
          error: (err: ApiError) => {
            this.toast.error(err?.message ?? 'Não foi possível transferir.');
          },
        });
    });
  }

  statusLabel(status: number): string {
    return this.statusTransferLabel[status] ?? String(status);
  }

  /** Exclusão física só para Desenvolvimento (1) ou Homologação (2). */
  podeExcluirBanco(item: BancoDadosConexao): boolean {
    return item.ambiente === 1 || item.ambiente === 2;
  }

  /** Esc fecha o modal aberto (respeitando operações em andamento). O mat-menu trata o próprio Esc. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.dialog.openDialogs.length) return; // MatDialog trata o próprio Esc.
    if (this.modalConexaoOpen()) this.closeModalConexao();
    else if (this.modalTransferOpen()) this.closeModalTransfer();
    else if (this.modalMigrationsOpen()) this.closeModalMigrations();
    else if (this.modalEstacsOpen()) {
      if (this.excluirTudoAlvo()) this.cancelarExcluirTudo();
      else if (this.formVinculoOpen()) {
        if (!this.salvandoVinculo()) this.cancelarVinculo();
      } else this.closeModalEstacs();
    }
  }

  labelAutor(nome?: string | null, usuarioId?: number | null): string {
    const n = String(nome ?? '').trim();
    if (n) return n;
    if (usuarioId != null && usuarioId > 0) return `#${usuarioId}`;
    return '—';
  }

  limparDados(item: BancoDadosConexao): void {
    if (item.tipoBanco !== 1) {
      this.toast.error('Limpar dados disponível apenas para SQL Server.');
      return;
    }

    this.confirmar({
      titulo: 'Limpar dados operacionais',
      mensagem:
        `Limpar dados operacionais do banco "${item.nomeBanco}" (${item.host})?\n\n` +
        `MANTÉM:\n` +
        `• Cadastro de estacionamento (tenant)\n` +
        `• Configurações do sistema\n` +
        `• Fotos armazenadas\n` +
        `• CodExportacao e vínculos no GtCentral\n` +
        `• Usuários/login do GtCentral\n\n` +
        `REMOVE / ZERA:\n` +
        `• Movimentações, agendamentos e histórico operacional\n` +
        `• Faturamento, cobranças e lançamentos financeiros\n` +
        `• Demais dados transacionais do banco do tenant\n\n` +
        `Esta ação é irreversível no banco de destino.`,
      confirmLabel: 'Limpar dados',
      confirmColor: 'warn',
    }).subscribe(() => {
      this.limpandoId.set(item.id);
      this.api
        .limpar(item.id)
        .pipe(finalize(() => this.limpandoId.set(null)))
        .subscribe({
          next: (r) => {
            if (r?.sucesso === false) {
              this.toast.error(r.mensagem || 'Falha ao limpar dados.');
              return;
            }
            this.toast.success(
              r?.mensagem || 'Limpeza enfileirada ou concluída. Acompanhe pelo sino, se aplicável.'
            );
            this.carregar();
          },
          error: (err: ApiError) => {
            this.toast.error(err?.message ?? 'Não foi possível limpar os dados.');
          },
        });
    });
  }

  migrarConexao(item: BancoDadosConexao): void {
    if (!item?.id || item.tipoBanco !== 1) {
      this.toast.error('Migrations disponíveis apenas para SQL Server.');
      return;
    }

    this.migrandoId.set(item.id);
    this.api
      .migrar(item.id)
      .pipe(finalize(() => this.migrandoId.set(null)))
      .subscribe({
        next: (r) => {
          if (r?.sucesso === false) {
            this.toast.error(r.mensagem || 'Falha ao aplicar migrations.');
            return;
          }
          this.toast.success(r?.mensagem || 'Migrations aplicadas.');
          this.carregar();
          // Modal de histórico aberto para esta conexão: recarrega o histórico atualizado.
          if (this.modalMigrationsOpen() && this.conexaoMigrations()?.id === item.id) {
            this.api.obterPorId(item.id).subscribe({
              next: (atual) => this.conexaoMigrations.set(atual),
              error: () => {
                /* mantém snapshot */
              },
            });
          }
        },
        error: (err: ApiError) => {
          this.toast.error(err?.message ?? 'Não foi possível aplicar migrations.');
        },
      });
  }

  migrarTodos(): void {
    this.confirmar({
      titulo: 'Aplicar migrations',
      mensagem:
        'Aplicar migrations pendentes do Gts em todos os perfis ativos (SQL Server)?\n\n' +
        'Pode levar alguns minutos conforme a quantidade de bancos.',
      confirmLabel: 'Aplicar migrations',
      confirmColor: 'primary',
    }).subscribe(() => {
      this.migrandoTodos.set(true);
      this.api
        .migrarTodos()
        .pipe(finalize(() => this.migrandoTodos.set(false)))
        .subscribe({
          next: (r) => {
            if (r?.sucesso === false) {
              this.toast.error(r.mensagem || 'Falha ao migrar perfis.');
              return;
            }
            this.toast.success(r?.mensagem || 'Migrations aplicadas nos perfis.');
            this.carregar();
          },
          error: (err: ApiError) => {
            this.toast.error(err?.message ?? 'Não foi possível migrar todos os perfis.');
          },
        });
    });
  }

  excluirBanco(item: BancoDadosConexao): void {
    if (!this.podeExcluirBanco(item)) {
      this.toast.error('Exclusão permitida apenas para Desenvolvimento ou Homologação.');
      return;
    }

    const ambiente = this.ambienteLabel[item.ambiente] || String(item.ambiente);
    const qtd = item.quantidadeEstacionamentos ?? item.estacionamentos?.length ?? 0;
    const avisoTenants =
      qtd > 0
        ? `\n\nAtenção: ${qtd} estacionamento(s) vinculado(s) serão desvinculados e desativados no GtCentral.`
        : '';

    this.confirmar({
      titulo: 'Excluir banco',
      mensagem:
        `Excluir permanentemente o banco "${item.nomeBanco}" em ${item.host} (${ambiente})?\n\n` +
        `Isso executa DROP DATABASE no servidor, remove o perfil BancoDadosConexao do GtCentral ` +
        `e limpa vínculos (tenants, catálogo central, transferências e migrations).${avisoTenants}\n\n` +
        `Esta ação não pode ser desfeita.`,
      confirmLabel: 'Excluir',
      confirmColor: 'warn',
    }).subscribe(() => {
      this.excluindoId.set(item.id);
      this.api
        .excluir(item.id)
        .pipe(finalize(() => this.excluindoId.set(null)))
        .subscribe({
          next: (r) => {
            this.toast.success(r?.mensagem || 'Exclusão enfileirada. Acompanhe pelo sino.');
            this.carregar();
          },
          error: (err: ApiError) => {
            this.toast.error(err?.message ?? 'Não foi possível enfileirar a exclusão.');
          },
        });
    });
  }

  /** Confirmação padrão do projeto (Material dialog + feedback via Toast). */
  private confirmar(data: CadastroConfirmDialogData): Observable<true> {
    return this.dialog
      .open(CadastroConfirmDialogComponent, {
        width: '420px',
        maxWidth: '96vw',
        autoFocus: 'dialog',
        panelClass: 'cad-confirm-dialog-panel',
        data,
      })
      .afterClosed()
      .pipe(
        take(1),
        filter((ok): ok is true => ok === true)
      );
  }
}
