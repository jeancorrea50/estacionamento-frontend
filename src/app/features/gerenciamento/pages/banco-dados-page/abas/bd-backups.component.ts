import { DatePipe, formatDate } from '@angular/common';
import { Component, LOCALE_ID, computed, effect, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, GridApi, ICellRendererParams } from 'ag-grid-community';
import { Subject, catchError, finalize, of, switchMap, tap } from 'rxjs';

import { ToastService } from '../../../../../core/api/services/toast.service';
import {
  GTS_GRID_DEFAULT_COL_DEF,
  gtsActionsColumn,
  gtsDash,
  gtsEscapeHtml,
  gtsGridOptions,
  injectGtsGridTheme,
} from '../../../../../shared/grid';
import type {
  BackupArquivo,
  PainelBackups,
  RestauracaoRealizada,
} from '../../../models/banco-dados-conexao.models';
import { BancoDadosConexaoService } from '../../../services/banco-dados-conexao.service';
import { formatarBytes, sugerirBancoDestino } from '../../../services/banco-dados-painel.util';

/** Comando do script que traz o GtCentral de produção para a pasta de backup do dev. */
const COMANDO_COPIA = 'PROD_SSH=root@IP_DA_PRODUCAO bash scripts/vps/copiar-gtcentral-prod-para-dev.sh';

/**
 * Aba "Backups e restauração": backup sob demanda e restauração de .bak do servidor central.
 * A restauração só existe fora da produção — o backend recusa mesmo que a tela seja burlada.
 */
@Component({
  selector: 'app-bd-backups',
  standalone: true,
  imports: [DatePipe, FormsModule, AgGridAngular],
  templateUrl: './bd-backups.component.html',
  styleUrls: ['./bd-abas.scss', './bd-backups.component.scss'],
})
export class BdBackupsComponent {
  private readonly api = inject(BancoDadosConexaoService);
  private readonly toast = inject(ToastService);
  private readonly locale = inject(LOCALE_ID);

  /** Restaurou o GtCentral: a página recarrega conexões (perfis foram repontados). */
  readonly restaurado = output<RestauracaoRealizada>();

  readonly carregando = signal(true);
  readonly erroCarga = signal<string | null>(null);
  readonly painel = signal<PainelBackups | null>(null);

  readonly bancoBackup = signal('');
  readonly fazendoBackup = signal(false);

  readonly arquivoRestaurar = signal<BackupArquivo | null>(null);
  readonly bancoDestino = signal('');
  readonly confirmacao = signal('');
  readonly restaurando = signal(false);
  readonly resultado = signal<RestauracaoRealizada | null>(null);
  readonly erroRestauracao = signal<string | null>(null);

  readonly comandoCopia = COMANDO_COPIA;
  readonly formatarBytes = formatarBytes;

  private readonly recarregar$ = new Subject<void>();

  /* ---------- Grade padrão (shared/grid) ---------- */
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_DEFAULT_COL_DEF;
  private gridApi?: GridApi<BackupArquivo>;

  readonly columnDefs: ColDef<BackupArquivo>[] = [
    {
      headerName: 'Arquivo',
      field: 'arquivo',
      flex: 1.6,
      minWidth: 220,
      wrapText: true,
      autoHeight: true,
      cellClass: ['gts-grid__mono', 'gts-grid__key'],
      tooltipField: 'arquivo',
    },
    {
      headerName: 'Banco de origem',
      colId: 'origem',
      flex: 1.2,
      minWidth: 170,
      autoHeight: true,
      cellClass: 'bd-cell-2l',
      valueGetter: (p) => (p.data ? (p.data.erro ? 'ilegível' : gtsDash(p.data.bancoOrigem)) : ''),
      tooltipValueGetter: (p) => p.data?.erro || p.data?.servidorOrigem || null,
      cellRenderer: (p: ICellRendererParams<BackupArquivo>) => {
        const a = p.data;
        if (!a) return '';
        if (a.erro) return '<span class="gts-pill" data-tone="danger"><span class="gts-pill__dot"></span>ilegível</span>';
        const servidor = a.servidorOrigem
          ? `<span class="gts-grid__muted">${gtsEscapeHtml(a.servidorOrigem)}</span>`
          : '';
        return `<span>${gtsEscapeHtml(gtsDash(a.bancoOrigem))}</span>${servidor}`;
      },
    },
    {
      headerName: 'Data do backup',
      colId: 'data',
      width: 150,
      minWidth: 140,
      valueGetter: (p) => p.data?.dataBackup || p.data?.dataArquivo || null,
      valueFormatter: (p) =>
        p.value ? formatDate(p.value as string, 'dd/MM/yyyy HH:mm', this.locale) : '—',
    },
    {
      headerName: 'Tamanho',
      field: 'tamanhoBytes',
      width: 120,
      minWidth: 110,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueFormatter: (p) => this.formatarBytes(p.value as number),
    },
    gtsActionsColumn<BackupArquivo>({
      rowLabel: (a) => 'do arquivo ' + a.arquivo,
      actions: [
        {
          id: 'restaurar',
          icon: 'settings_backup_restore',
          label: 'Restaurar',
          display: 'text',
          variant: 'primary',
          // Regra existente: restauração só aparece quando o backend a habilita (fora da produção).
          hidden: () => !this.painel()?.restauracaoHabilitada,
          disabled: (a) => !!a.erro || this.restaurando() || this.fazendoBackup(),
          run: (a) => this.abrirRestauracao(a),
        },
      ],
    }),
  ];

  readonly gridOptions = gtsGridOptions<BackupArquivo>(
    { emptyMessage: 'Nenhum .bak na pasta de backup.' },
    {
      getRowId: (p) => p.data.arquivo,
      rowClassRules: { 'bd-linha-ativa': (p) => this.arquivoRestaurar()?.arquivo === p.data?.arquivo },
      onGridReady: (e) => {
        this.gridApi = e.api;
      },
    },
  );

  /** Destaque da linha em restauração (rowClassRules é reavaliado no refresh). */
  protected readonly destacarLinha = effect(() => {
    this.arquivoRestaurar();
    const api = this.gridApi;
    if (api && !api.isDestroyed()) api.refreshCells({ force: true });
  });

  readonly destinoEhCentral = computed(
    () =>
      !!this.painel()?.bancoCentral &&
      this.bancoDestino().trim().toLowerCase() === this.painel()!.bancoCentral.toLowerCase()
  );

  readonly destinoExiste = computed(() =>
    (this.painel()?.bancosDisponiveis ?? []).some(
      (b) => b.toLowerCase() === this.bancoDestino().trim().toLowerCase()
    )
  );

  readonly podeConfirmar = computed(
    () =>
      !this.restaurando() &&
      !!this.arquivoRestaurar() &&
      /^[A-Za-z0-9_-]{1,128}$/.test(this.bancoDestino().trim()) &&
      this.confirmacao().trim() === this.bancoDestino().trim()
  );

  readonly totalBytes = computed(() =>
    (this.painel()?.arquivos ?? []).reduce((t, a) => t + (Number(a.tamanhoBytes) || 0), 0)
  );

  constructor() {
    this.recarregar$
      .pipe(
        tap(() => {
          this.carregando.set(true);
          this.erroCarga.set(null);
        }),
        switchMap(() =>
          this.api.painelBackups().pipe(
            catchError((err: { message?: string }) => {
              this.erroCarga.set(err?.message || 'Não foi possível listar os backups.');
              return of(null);
            })
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((p) => {
        this.carregando.set(false);
        if (!p) return;
        this.painel.set(p);
        if (!this.bancoBackup() && p.bancosDisponiveis.length) {
          this.bancoBackup.set(
            p.bancosDisponiveis.find((b) => b.toLowerCase() === p.bancoCentral.toLowerCase()) ?? p.bancosDisponiveis[0]
          );
        }
      });
    this.recarregar$.next();
  }

  recarregar(): void {
    this.recarregar$.next();
  }

  fazerBackup(): void {
    const banco = this.bancoBackup().trim();
    if (!banco || this.fazendoBackup() || this.restaurando()) return;
    this.fazendoBackup.set(true);
    this.api
      .realizarBackup(banco)
      .pipe(finalize(() => this.fazendoBackup.set(false)))
      .subscribe({
        next: (r) => {
          this.toast.success(`Backup de ${r?.banco ?? banco} gravado (${r?.arquivo ?? ''}).`);
          this.recarregar();
        },
        error: (err: { message?: string }) => this.toast.error(err?.message || 'Falha no backup.'),
      });
  }

  abrirRestauracao(a: BackupArquivo): void {
    if (!this.painel()?.restauracaoHabilitada || this.restaurando()) return;
    this.arquivoRestaurar.set(a);
    this.bancoDestino.set(sugerirBancoDestino(a.arquivo, a.bancoOrigem));
    this.confirmacao.set('');
    this.resultado.set(null);
    this.erroRestauracao.set(null);
  }

  cancelarRestauracao(): void {
    if (this.restaurando()) return;
    this.arquivoRestaurar.set(null);
    this.confirmacao.set('');
  }

  restaurar(): void {
    const arquivo = this.arquivoRestaurar();
    if (!arquivo || !this.podeConfirmar()) return;
    const destino = this.bancoDestino().trim();

    this.restaurando.set(true);
    this.erroRestauracao.set(null);
    this.api
      .restaurar({ arquivo: arquivo.arquivo, bancoDestino: destino, confirmacao: this.confirmacao().trim() })
      .pipe(finalize(() => this.restaurando.set(false)))
      .subscribe({
        next: (r) => {
          this.resultado.set(r);
          this.arquivoRestaurar.set(null);
          this.confirmacao.set('');
          this.toast.success(`Banco ${r?.banco ?? destino} restaurado.`);
          this.restaurado.emit(r);
          this.recarregar();
        },
        error: (err: { message?: string }) => {
          const msg = err?.message || 'Falha na restauração.';
          this.erroRestauracao.set(msg);
          this.toast.error(msg);
        },
      });
  }

  copiarComando(): void {
    navigator.clipboard?.writeText(this.comandoCopia).then(
      () => this.toast.success('Comando copiado.'),
      () => this.toast.warning('Não foi possível copiar; selecione o texto.')
    );
  }

  duracao(ms: number): string {
    if (!ms) return '—';
    return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
  }
}
