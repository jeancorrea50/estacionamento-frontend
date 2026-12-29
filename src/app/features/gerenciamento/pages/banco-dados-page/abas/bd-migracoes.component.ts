import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';
import { NgApexchartsModule } from 'ng-apexcharts';
import type { ApexChart, ApexNonAxisChartSeries } from 'ng-apexcharts';
import { Subject, catchError, finalize, of, switchMap, tap } from 'rxjs';

import { ToastService } from '../../../../../core/api/services/toast.service';
import {
  GTS_GRID_DEFAULT_COL_DEF,
  gtsActionsColumn,
  gtsDash,
  gtsEscapeHtml,
  gtsGridOptions,
  gtsPillColumn,
  gtsPostSortKeepDetails,
  gtsZebraPorRegistro,
  injectGtsGridTheme,
  type GtsPillTone,
} from '../../../../../shared/grid';
import {
  AMBIENTE_LABEL,
  STATUS_MIGRATION_LABEL,
  type AmbienteBancoDados,
  type BancoDadosConexao,
  type MigracoesBanco,
  type PainelMigracoes,
} from '../../../models/banco-dados-conexao.models';
import { BancoDadosConexaoService } from '../../../services/banco-dados-conexao.service';
import {
  descreverMigration,
  historicoMigracoes,
  percentual,
  resumirMigracoes,
  situacaoMigracao,
  type SituacaoMigracao,
} from '../../../services/banco-dados-painel.util';
import { BD_CORES, criarTemaGraficos } from './bd-grafico-tema';
import { CampoBuscaComponent } from '../../../../../shared/ui/campo-busca/campo-busca.component';

const SITUACAO_LABEL: Record<SituacaoMigracao, string> = {
  'em-dia': 'Em dia',
  pendente: 'Pendente',
  erro: 'Com erro',
  inativo: 'Inativo',
};

const SITUACAO_BADGE: Record<SituacaoMigracao, string> = {
  'em-dia': 'ok',
  pendente: 'atencao',
  erro: 'critico',
  inativo: 'neutro',
};

const SITUACAO_TOM: Record<SituacaoMigracao, GtsPillTone> = {
  'em-dia': 'success',
  pendente: 'warning',
  erro: 'danger',
  inativo: 'neutral',
};

/** Linha da grade: o banco ou, logo abaixo dele, o detalhe (full width) com as migrations pendentes. */
export interface MigLinha {
  perfil: MigracoesBanco;
  detalhe: boolean;
}

/** Aba "Migrations": situação de cada banco, aplicação e histórico. */
@Component({
  selector: 'app-bd-migracoes',
  standalone: true,
  imports: [CampoBuscaComponent, DatePipe, FormsModule, NgApexchartsModule, AgGridAngular],
  templateUrl: './bd-migracoes.component.html',
  styleUrls: ['./bd-abas.scss', './bd-migracoes.component.scss'],
})
export class BdMigracoesComponent {
  private readonly api = inject(BancoDadosConexaoService);
  private readonly toast = inject(ToastService);
  readonly tema = criarTemaGraficos();

  readonly conexoes = input<BancoDadosConexao[]>([]);
  /** Avisa a página para recarregar a lista de conexões (histórico vem dela). */
  readonly alterado = output<void>();

  readonly carregando = signal(true);
  readonly erro = signal<string | null>(null);
  readonly painel = signal<PainelMigracoes | null>(null);
  readonly migrandoId = signal<number | null>(null);
  readonly migrandoTodos = signal(false);
  readonly expandidoId = signal<number | null>(null);

  readonly filtroAmbiente = signal<AmbienteBancoDados | 0>(0);
  readonly filtroTexto = signal('');
  readonly somenteProblemas = signal(false);

  private readonly recarregar$ = new Subject<void>();

  readonly ambienteLabel = AMBIENTE_LABEL;
  readonly statusLabel = STATUS_MIGRATION_LABEL;
  readonly situacaoLabel = SITUACAO_LABEL;
  readonly descrever = descreverMigration;

  readonly resumo = computed(() => resumirMigracoes(this.painel()));
  readonly total = computed(() => this.painel()?.totalMigrationsGts ?? 0);

  readonly perfis = computed(() => {
    const texto = this.filtroTexto().trim().toLowerCase();
    const amb = this.filtroAmbiente();
    return (this.painel()?.perfis ?? []).filter((p) => {
      if (amb && p.ambiente !== amb) return false;
      if (this.somenteProblemas() && situacaoMigracao(p) === 'em-dia') return false;
      if (!texto) return true;
      return [p.nome, p.host, p.nomeBanco].some((v) => String(v ?? '').toLowerCase().includes(texto));
    });
  });

  readonly historico = computed(() => historicoMigracoes(this.conexoes(), 40));

  /* ---------- Grade padrão (shared/grid) ---------- */
  readonly gridTheme = injectGtsGridTheme();
  /** Ordena pelo cabeçalho; a linha de pendentes continua abaixo do banco (gtsPostSortKeepDetails). */
  readonly defaultColDef: ColDef = GTS_GRID_DEFAULT_COL_DEF;

  /** Bancos filtrados + linha de pendentes do banco expandido. */
  readonly linhas = computed<MigLinha[]>(() => {
    const aberto = this.expandidoId();
    return this.perfis().flatMap((perfil) =>
      aberto !== null && (perfil.bancoDadosConexaoId ?? -1) === aberto && perfil.pendentes.length
        ? [
            { perfil, detalhe: false },
            { perfil, detalhe: true },
          ]
        : [{ perfil, detalhe: false }],
    );
  });

  readonly columnDefs: ColDef<MigLinha>[] = [
    {
      headerName: 'Conexão',
      colId: 'conexao',
      flex: 1.6,
      minWidth: 220,
      autoHeight: true,
      cellClass: 'bd-cell-2l',
      valueGetter: (p) => p.data?.perfil.nome ?? '',
      tooltipValueGetter: (p) =>
        p.data ? `${p.data.perfil.host} / ${p.data.perfil.nomeBanco}` : null,
      cellRenderer: (p: ICellRendererParams<MigLinha>) => {
        const m = p.data?.perfil;
        if (!m) return '';
        return (
          `<span class="gts-grid__strong">${gtsEscapeHtml(gtsDash(m.nome))}</span>` +
          `<span class="gts-grid__mono gts-grid__muted">${gtsEscapeHtml(m.host)} / ${gtsEscapeHtml(m.nomeBanco)}</span>`
        );
      },
    },
    {
      headerName: 'Ambiente',
      colId: 'ambiente',
      width: 140,
      minWidth: 120,
      valueGetter: (p) => {
        const amb = p.data?.perfil.ambiente;
        return amb ? this.ambienteLabel[amb] : '—';
      },
    },
    gtsPillColumn<MigLinha>(
      'Situação',
      (l) => {
        const s = situacaoMigracao(l.perfil);
        return { label: SITUACAO_LABEL[s], tone: SITUACAO_TOM[s] };
      },
      { colId: 'situacao', width: 130, minWidth: 120 },
    ),
    {
      headerName: 'Aplicadas',
      colId: 'aplicadas',
      flex: 1,
      minWidth: 170,
      valueGetter: (p) =>
        p.data
          ? p.data.perfil.erro || `${p.data.perfil.aplicadas}/${p.data.perfil.aplicadas + p.data.perfil.pendentes.length}`
          : '',
      tooltipValueGetter: (p) => p.data?.perfil.erro || null,
      cellRenderer: (p: ICellRendererParams<MigLinha>) => {
        const m = p.data?.perfil;
        if (!m) return '';
        if (m.erro) return `<span class="bd-mig-erro">${gtsEscapeHtml(m.erro)}</span>`;
        const pct = this.progresso(m);
        const atencao = m.pendentes.length ? ' bd-barra__fill--atencao' : '';
        return (
          `<span class="bd-mig-progresso" aria-label="${pct}% aplicadas">` +
          `<span class="bd-barra"><span class="bd-barra__fill${atencao}" style="width: ${pct}%"></span></span>` +
          `<span class="gts-grid__muted">${m.aplicadas}/${m.aplicadas + m.pendentes.length}</span></span>`
        );
      },
    },
    {
      headerName: 'Última migration',
      colId: 'ultima',
      flex: 1.4,
      minWidth: 200,
      autoHeight: true,
      cellClass: 'bd-cell-2l',
      valueGetter: (p) => (p.data?.perfil.ultimaAplicada ? this.descrever(p.data.perfil.ultimaAplicada).nome : '—'),
      tooltipValueGetter: (p) => p.data?.perfil.ultimaAplicada || null,
      cellRenderer: (p: ICellRendererParams<MigLinha>) => {
        const ultima = p.data?.perfil.ultimaAplicada;
        if (!ultima) return '<span class="gts-grid__muted">—</span>';
        const d = this.descrever(ultima);
        const data = d.data ? `<span class="gts-grid__muted">${gtsEscapeHtml(d.data)}</span>` : '';
        return `<span>${gtsEscapeHtml(gtsDash(d.nome))}</span>${data}`;
      },
    },
    gtsActionsColumn<MigLinha>(
      {
        rowLabel: (l) => 'do banco ' + l.perfil.nome,
        mode: 'inline',
        actions: [
          {
            id: 'migrar',
            icon: 'upgrade',
            label: (l) =>
              this.migrandoId() !== null && this.migrandoId() === l.perfil.bancoDadosConexaoId
                ? 'Migrando...'
                : 'Migrar',
            display: 'text',
            variant: 'primary',
            disabled: (l) => !l.perfil.ativo || this.migrandoId() !== null || this.migrandoTodos(),
            run: (l) => this.migrar(l.perfil),
          },
          {
            id: 'pendentes',
            icon: 'list',
            label: (l) => (this.estaExpandido(l.perfil) ? 'Ocultar' : 'Pendentes'),
            display: 'text',
            disabled: (l) => !l.perfil.pendentes.length,
            run: (l) => this.alternar(l.perfil),
          },
        ],
      },
      { width: 200, minWidth: 200, maxWidth: 220 },
    ),
  ];

  readonly gridOptions = gtsGridOptions<MigLinha>(
    { emptyMessage: 'Nenhum banco neste filtro.' },
    {
      pagination: false,
      domLayout: 'autoHeight',
      getRowId: (p) =>
        `${p.data.perfil.bancoDadosConexaoId ?? p.data.perfil.nome}${p.data.detalhe ? ':pendentes' : ''}`,
      isFullWidthRow: (p) => !!p.rowNode.data?.detalhe,
      ...gtsZebraPorRegistro<MigLinha>((r) => r.detalhe),
      postSortRows: gtsPostSortKeepDetails<MigLinha>(
        (r) => String(r.perfil.bancoDadosConexaoId ?? r.perfil.nome),
        (r) => (r.detalhe ? String(r.perfil.bancoDadosConexaoId ?? r.perfil.nome) : null),
      ),
      getRowHeight: (p) =>
        p.data?.detalhe ? 16 + Math.max(1, p.data.perfil.pendentes.length) * 24 : undefined,
      fullWidthCellRenderer: (p: ICellRendererParams<MigLinha>) => {
        const itens = (p.data?.perfil.pendentes ?? [])
          .map((m) => {
            const d = this.descrever(m);
            const data = d.data ? ` <span class="gts-grid__muted">${gtsEscapeHtml(d.data)}</span>` : '';
            return `<li><span class="gts-grid__mono">${gtsEscapeHtml(d.nome)}</span>${data}</li>`;
          })
          .join('');
        return `<div class="gts-grid__detail-row bd-mig-detalhe"><ul class="bd-mig-pendentes">${itens}</ul></div>`;
      },
    },
  );

  /* ---------- gráfico ---------- */
  readonly chartDonut = computed<ApexChart>(() => ({
    type: 'donut',
    height: 230,
    fontFamily: 'inherit',
    foreColor: this.tema.eixo(),
    background: 'transparent',
  }));

  readonly donutSeries = computed<ApexNonAxisChartSeries>(() => {
    const r = this.resumo();
    return [r.emDia, r.pendentes, r.erro, r.inativos];
  });

  readonly donutLabels = ['Em dia', 'Pendentes', 'Com erro', 'Inativos'];
  readonly donutCores = [BD_CORES.ok, BD_CORES.atencao, BD_CORES.critico, BD_CORES.livre];
  readonly legenda = computed(() => ({ position: 'bottom' as const, labels: { colors: this.tema.eixo() } }));

  constructor() {
    this.recarregar$
      .pipe(
        tap(() => {
          this.carregando.set(true);
          this.erro.set(null);
        }),
        switchMap(() =>
          this.api.painelMigracoes().pipe(
            catchError((err: { message?: string }) => {
              this.erro.set(err?.message || 'Não foi possível ler as migrations.');
              return of(null);
            })
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((p) => {
        this.carregando.set(false);
        if (p) this.painel.set(p);
      });
    this.recarregar$.next();
  }

  recarregar(): void {
    this.recarregar$.next();
  }

  situacao(item: MigracoesBanco): SituacaoMigracao {
    return situacaoMigracao(item);
  }


  badge(item: MigracoesBanco): string {
    return `bd-badge bd-badge--${SITUACAO_BADGE[situacaoMigracao(item)]}`;
  }

  progresso(item: MigracoesBanco): number {
    return percentual(item.aplicadas, item.aplicadas + item.pendentes.length);
  }

  estaExpandido(item: MigracoesBanco): boolean {
    return this.expandidoId() !== null && this.expandidoId() === (item.bancoDadosConexaoId ?? -1);
  }

  alternar(item: MigracoesBanco): void {
    const id = item.bancoDadosConexaoId ?? -1;
    this.expandidoId.update((atual) => (atual === id ? null : id));
  }

  migrar(item: MigracoesBanco): void {
    const id = item.bancoDadosConexaoId;
    if (!id || this.migrandoId() !== null || this.migrandoTodos()) return;
    this.migrandoId.set(id);
    this.api
      .migrar(id)
      .pipe(finalize(() => this.migrandoId.set(null)))
      .subscribe({
        next: (r) => {
          if (r.sucesso) this.toast.success(r.mensagem || `Migrations aplicadas em ${item.nome}.`);
          else this.toast.error(r.mensagem || `Falha ao migrar ${item.nome}.`);
          this.recarregar();
          this.alterado.emit();
        },
        error: (err: { message?: string }) => this.toast.error(err?.message || `Falha ao migrar ${item.nome}.`),
      });
  }

  migrarTodos(): void {
    if (this.migrandoTodos() || this.migrandoId() !== null) return;
    const amb = this.filtroAmbiente() || null;
    this.migrandoTodos.set(true);
    this.api
      .migrarTodos(amb)
      .pipe(finalize(() => this.migrandoTodos.set(false)))
      .subscribe({
        next: (r) => {
          const d = (r.data ?? {}) as { sucesso?: number; falha?: number; total?: number };
          const resumo = d.total != null ? ` ${d.sucesso ?? 0}/${d.total} com sucesso, ${d.falha ?? 0} falha(s).` : '';
          if (r.sucesso && !d.falha) this.toast.success(`Migrations aplicadas.${resumo}`);
          else this.toast.warning(`Lote terminou com falhas.${resumo}`);
          this.recarregar();
          this.alterado.emit();
        },
        error: (err: { message?: string }) => this.toast.error(err?.message || 'Falha ao aplicar as migrations.'),
      });
  }

  onAmbiente(valor: string): void {
    this.filtroAmbiente.set((Number(valor) || 0) as AmbienteBancoDados | 0);
  }
}
