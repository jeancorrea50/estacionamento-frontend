import { CommonModule, CurrencyPipe, formatDate } from '@angular/common';
import { Component, LOCALE_ID, OnInit, inject, signal } from '@angular/core';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef } from 'ag-grid-community';
import { FormsModule } from '@angular/forms';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { finalize } from 'rxjs/operators';

import { AuthService } from '../../../../core/services/auth.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import {
  PeriodoDataPickerComponent,
  type PeriodoDataSelecionado,
} from '../../../../shared/ui/periodo-data-picker/periodo-data-picker.component';
import {
  GTS_GRID_DEFAULT_COL_DEF,
  gtsDash,
  gtsGridOptions,
  gtsPillColumn,
  injectGtsGridTheme,
  type GtsPillTone,
} from '../../../../shared/grid';
import { PAGAMENTOS_RELATORIO_ROUTE } from '../../faturamento-rotas';
import { FaturaService } from '../../services/fatura.service';
import { PagamentoRelatorioService } from '../../services/pagamento-relatorio.service';
import type {
  PagamentoRelatorioFiltro,
  PagamentoRelatorioItem,
  PagamentoRelatorioResumo,
} from './pagamento-relatorio.types';
import {
  PAGAMENTO_RELATORIO_FORMA_OPCOES,
  PAGAMENTO_RELATORIO_STATUS_OPCOES,
} from './pagamento-relatorio.types';
import { BARRA_FILTROS } from '../../../../shared/ui/barra-filtros';

@Component({
  selector: 'app-pagamento-relatorio',
  standalone: true,
  imports: [
    BARRA_FILTROS,
    CommonModule,
    FormsModule,
    MatSnackBarModule,
    CurrencyPipe,
    PeriodoDataPickerComponent,
    AgGridAngular,
  ],
  templateUrl: './pagamento-relatorio.component.html',
  styleUrls: ['./pagamento-relatorio.component.scss'],
})
export class PagamentoRelatorioComponent implements OnInit {
  private readonly api = inject(PagamentoRelatorioService);
  private readonly faturaApi = inject(FaturaService);
  private readonly auth = inject(AuthService);
  private readonly sessionAccess = inject(SessionAccessService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly locale = inject(LOCALE_ID);
  private readonly currencyPipe = new CurrencyPipe(this.locale);

  /* ---------- Grade padrão (shared/grid) — resultado inteiro, paginação no cliente ---------- */
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_DEFAULT_COL_DEF;
  readonly gridOptions = gtsGridOptions<PagamentoRelatorioItem>(
    { emptyMessage: 'Nenhum pagamento encontrado com os filtros informados.', pageSize: 20 },
    { getRowId: (p) => String(p.data.id) },
  );
  readonly columnDefs: ColDef<PagamentoRelatorioItem>[] = [
    {
      headerName: 'Número',
      field: 'numero',
      width: 130,
      minWidth: 110,
      cellClass: 'gts-grid__key',
      valueFormatter: (p) => gtsDash(p.value),
    },
    {
      headerName: 'Transportadora',
      field: 'transportadoraNome',
      flex: 2,
      minWidth: 200,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'transportadoraNome',
    },
    // Largura para o maior rótulo ("Aguardando envio") não ser cortado.
    gtsPillColumn<PagamentoRelatorioItem>(
      'Status',
      (r) =>
        r.statusDescricao ? { label: r.statusDescricao, tone: statusFaturaTone(r.status) } : null,
      { width: 185, minWidth: 175 },
    ),
    {
      headerName: 'Forma',
      field: 'formaPagamentoDescricao',
      width: 130,
      minWidth: 110,
      valueFormatter: (p) => gtsDash(p.value),
    },
    this.moedaCol('Total', 'valorTotal'),
    this.moedaCol('Recebido', 'valorRecebido'),
    this.moedaCol('Saldo', 'saldoRestante'),
    {
      headerName: 'Pagamento',
      field: 'dataPagamento',
      width: 130,
      minWidth: 120,
      valueFormatter: (p) => (p.value ? formatDate(String(p.value), 'dd/MM/yyyy', this.locale) : '—'),
    },
  ];

  readonly statusOpcoes = PAGAMENTO_RELATORIO_STATUS_OPCOES;
  readonly formaOpcoes = PAGAMENTO_RELATORIO_FORMA_OPCOES;

  readonly loading = signal(false);
  readonly exportando = signal(false);
  readonly jaBuscou = signal(false);
  readonly itens = signal<PagamentoRelatorioItem[]>([]);
  readonly resumo = signal<PagamentoRelatorioResumo>({
    quantidade: 0,
    valorTotal: 0,
    valorRecebido: 0,
    saldoRestante: 0,
    qtdPago: 0,
    qtdParcial: 0,
    qtdEmAberto: 0,
    qtdVencido: 0,
  });
  readonly truncado = signal(false);
  readonly limiteAplicado = signal(0);

  transportadoras: Array<{ id: number; label: string }> = [];

  dataInicial = '';
  dataFinal = '';
  transportadoraId: number | null = null;
  status: number | null = null;
  formaPagamento: number | null = null;
  numero = '';
  descricao = '';

  /**
   * Acesso só pelo `menus` do login (SessionAccessService).
   * A rota `/app/financeiro/pagamento/relatorio` precisa vir no payload.
   */
  get canVisualizar(): boolean {
    return (
      this.sessionAccess.canAccessRoute(this.router.url) ||
      this.sessionAccess.canAccessRoute(PAGAMENTOS_RELATORIO_ROUTE)
    );
  }

  ngOnInit(): void {
    this.definirPeriodoMesAtual();
    if (this.canVisualizar) {
      this.carregarTransportadoras();
    }
  }

  onPeriodo(periodo: PeriodoDataSelecionado): void {
    this.dataInicial = periodo.ativo ? periodo.dataInicial : '';
    this.dataFinal = periodo.ativo ? periodo.dataFinal : '';
  }

  limparFiltros(): void {
    this.definirPeriodoMesAtual();
    this.transportadoraId = null;
    this.status = null;
    this.formaPagamento = null;
    this.numero = '';
    this.descricao = '';
  }

  buscar(): void {
    if (!this.canVisualizar) return;
    if (this.auth.needsEstacionamentoSelection()) {
      this.snack.open('Selecione o estacionamento da sessão antes de consultar.', 'Fechar', {
        duration: 4000,
      });
      return;
    }

    this.loading.set(true);
    this.api
      .buscar(this.montarFiltro())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.itens.set(res.itens);
          this.resumo.set(res.resumo);
          this.truncado.set(res.truncado);
          this.limiteAplicado.set(res.limiteAplicado);
          this.jaBuscou.set(true);
        },
        error: (err: { message?: string } | unknown) => {
          const msg =
            err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
              ? err.message
              : 'Não foi possível carregar o relatório.';
          this.snack.open(msg, 'Fechar', { duration: 5000 });
        },
      });
  }

  imprimirPdf(): void {
    this.exportar('pdf');
  }

  exportarExcel(): void {
    this.exportar('excel');
  }

  private exportar(tipo: 'pdf' | 'excel'): void {
    if (!this.canVisualizar) return;
    if (this.auth.needsEstacionamentoSelection()) {
      this.snack.open('Selecione o estacionamento da sessão antes de exportar.', 'Fechar', {
        duration: 4000,
      });
      return;
    }

    this.exportando.set(true);
    const filtro = this.montarFiltro();
    const req$ = tipo === 'pdf' ? this.api.baixarPdf(filtro) : this.api.baixarExcel(filtro);
    const mime =
      tipo === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const ext = tipo === 'pdf' ? 'pdf' : 'xlsx';

    req$.pipe(finalize(() => this.exportando.set(false))).subscribe({
      next: (blob) => this.downloadBlob(blob, `relatorio-pagamentos.${ext}`, mime),
      error: () =>
        this.snack.open(`Falha ao gerar ${tipo.toUpperCase()}.`, 'Fechar', { duration: 5000 }),
    });
  }

  private montarFiltro(): PagamentoRelatorioFiltro {
    return {
      dataInicial: this.dataInicial || null,
      dataFinal: this.dataFinal || null,
      transportadoraId: this.transportadoraId,
      status: this.status,
      formaPagamento: this.formaPagamento,
      numero: this.numero.trim() || null,
      descricao: this.descricao.trim() || null,
    };
  }

  private carregarTransportadoras(): void {
    this.faturaApi.buscarTransportadoras({ numeroPagina: 1, tamanhoPagina: 200 }).subscribe({
      next: (lista) => {
        this.transportadoras = lista ?? [];
      },
      error: () => {
        this.transportadoras = [];
      },
    });
  }

  private definirPeriodoMesAtual(): void {
    const agora = new Date();
    const ini = new Date(agora.getFullYear(), agora.getMonth(), 1);
    const fim = new Date(agora.getFullYear(), agora.getMonth() + 1, 0);
    this.dataInicial = this.toInputDate(ini);
    this.dataFinal = this.toInputDate(fim);
  }

  private toInputDate(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private downloadBlob(blob: Blob, fileName: string, mimeType: string): void {
    const file = blob.type ? blob : new Blob([blob], { type: mimeType });
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  private moedaCol(
    headerName: string,
    field: 'valorTotal' | 'valorRecebido' | 'saldoRestante',
  ): ColDef<PagamentoRelatorioItem> {
    return {
      headerName,
      field,
      width: 130,
      minWidth: 115,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueFormatter: (p) => gtsDash(this.currencyPipe.transform(p.value, 'BRL')),
    };
  }
}

/** Tom da pill pelo código de status da fatura (1 Aguardando envio … 6 Cancelada). */
function statusFaturaTone(status: number): GtsPillTone {
  switch (status) {
    case 2:
      return 'info';
    case 3:
      return 'warning';
    case 4:
      return 'success';
    case 5:
      return 'danger';
    default:
      return 'neutral';
  }
}
