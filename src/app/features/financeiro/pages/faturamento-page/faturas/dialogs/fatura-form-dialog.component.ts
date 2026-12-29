import { Component, LOCALE_ID, inject } from '@angular/core';
import { DecimalPipe, formatDate, formatNumber } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, GridOptions } from 'ag-grid-community';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';

import type {
  FaturaItemLista,
  FaturaListaItem,
  FaturaLookupOption,
  FaturaStatusLabel,
  ModalidadeRecebimentoLabel
} from '../faturamento-faturas.types';
import { formatPlacaDisplay } from '../../../../../cadastro/utils/placa-br';
import {
  GTS_GRID_DEFAULT_COL_DEF,
  gtsDash,
  gtsGridOptions,
  injectGtsGridTheme
} from '../../../../../../shared/grid';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { gtsPlacaRenderer } from '../../../../../../shared/grid/gts-grid-placa.renderer';

/** Até este total de movimentos a grade do diálogo mostra tudo sem paginação. */
const ITENS_SEM_PAGINACAO = 10;

export type FaturaFormMode = 'create' | 'view';

export interface FaturaFormDialogData {
  mode: FaturaFormMode;
  item?: FaturaListaItem;
  transportadoras: FaturaLookupOption[];
  estacionamentos: FaturaLookupOption[];
  /** Quando informado, o estacionamento fica fixo (sessão) e não pode ser alterado. */
  estacionamentoFixoId?: number | null;
}

export interface FaturaFormDialogResult {
  mode: FaturaFormMode;
  /** Payload POST (create). */
  create?: { transportadoraId: number; estacionamentoId: number | null };
}

@Component({
  selector: 'app-fatura-form-dialog',
  standalone: true,
  imports: [
    MatDatepickerModule,
    AgGridAngular,
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule
  ],
  templateUrl: './fatura-form-dialog.component.html',
  styleUrl: './fatura-form-dialog.component.scss'
})
export class FaturaFormDialogComponent {
  readonly ref = inject(MatDialogRef<FaturaFormDialogComponent, FaturaFormDialogResult | undefined>);
  readonly data = inject<FaturaFormDialogData>(MAT_DIALOG_DATA);
  private readonly snack = inject(MatSnackBar);

  readonly formatPlaca = formatPlacaDisplay;

  readonly isCreate = this.data.mode === 'create';
  readonly isView = this.data.mode === 'view';
  readonly readOnly = this.isView;

  readonly statusOpcoes: FaturaStatusLabel[] = [
    'Aguardando envio',
    'Em aberto',
    'Parcial',
    'Pago',
    'Vencido',
    'Cancelada'
  ];

  readonly modalidadeOpcoes: ModalidadeRecebimentoLabel[] = [
    'Pix',
    'Boleto',
    'Transferência',
    'Cartão',
    'Dinheiro'
  ];

  transportadoraId: number | null = this.data.item?.transportadoraId ?? null;
  estacionamentoId: number | null =
    this.data.estacionamentoFixoId && this.data.estacionamentoFixoId > 0
      ? this.data.estacionamentoFixoId
      : (this.data.item?.estacionamentoId ?? null);
  readonly estacionamentoFixo =
    !!this.data.estacionamentoFixoId && this.data.estacionamentoFixoId > 0;
  numero = this.data.item?.numero ?? '';
  status: FaturaStatusLabel = this.data.item?.status ?? 'Aguardando envio';
  modalidadeRecebimento: ModalidadeRecebimentoLabel | '' =
    this.data.item?.modalidadeRecebimento && this.data.item.modalidadeRecebimento !== '—'
      ? this.data.item.modalidadeRecebimento
      : '';
  valorTotal = this.data.item?.valorTotal ?? 0;
  valorRecebido = this.data.item?.valorRecebido ?? 0;
  valorDesconto = this.data.item?.valorDesconto ?? 0;
  valorAcrescimo = this.data.item?.valorAcrescimo ?? 0;
  valorJuros = this.data.item?.valorJuros ?? 0;
  valorMulta = this.data.item?.valorMulta ?? 0;
  dataEmissao = this.data.item?.dataEmissao ?? '';
  vencimento = this.data.item?.vencimento ?? '';
  dataPagamento = this.data.item?.dataPagamento ?? '';
  periodoInicio = this.data.item?.periodoInicio ?? '';
  periodoFim = this.data.item?.periodoFim ?? '';
  emailEnvio = this.data.item?.emailEnvio ?? '';
  observacao = this.data.item?.observacao ?? '';
  readonly itens: FaturaItemLista[] = this.data.item?.itens ?? [];
  readonly valorTotalExcedente = Number(this.data.item?.valorTotalExcedente) || 0;

  /* Listas fixas (o diálogo de visualização não altera os itens): referência estável para a grade. */
  readonly itensNormais: FaturaItemLista[] = this.itens.filter((i) => !i.ehExcedente);
  readonly itensExcedentes: FaturaItemLista[] = this.itens.filter((i) => i.ehExcedente);

  /* ---------- Grades de movimentos (shared/grid) — somente leitura ---------- */
  private readonly locale = inject(LOCALE_ID);
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_DEFAULT_COL_DEF;
  readonly gridOptionsNormais = this.movimentosGridOptions(this.itensNormais.length);
  readonly gridOptionsExcedentes = this.movimentosGridOptions(this.itensExcedentes.length);
  readonly colunasNormais: ColDef<FaturaItemLista>[] = [
    ...this.colunasMovimento(),
    this.valorCol('Total', 'valorTotal')
  ];
  readonly colunasExcedentes: ColDef<FaturaItemLista>[] = [
    ...this.colunasMovimento(),
    this.valorCol('Excedente', 'valorExcedente'),
    this.valorCol('Total', 'valorTotal')
  ];

  get titulo(): string {
    if (this.isCreate) return 'Nova fatura';
    return `Fatura ${this.numero || this.data.item?.id || ''}`.trim();
  }

  fechar(): void {
    this.ref.close(undefined);
  }

  salvar(): void {
    if (!this.isCreate) return;

    if (!this.transportadoraId || this.transportadoraId <= 0) {
      this.snack.open('Selecione a transportadora.', 'Fechar', { duration: 3500 });
      return;
    }

    this.ref.close({
      mode: 'create',
      create: {
        transportadoraId: this.transportadoraId,
        estacionamentoId:
          this.estacionamentoId && this.estacionamentoId > 0 ? this.estacionamentoId : null
      }
    });
  }

  private movimentosGridOptions(total: number): GridOptions<FaturaItemLista> {
    return gtsGridOptions<FaturaItemLista>(
      { emptyMessage: 'Nenhum movimento.', pageSize: ITENS_SEM_PAGINACAO },
      {
        getRowId: (p) => String(p.data.id),
        domLayout: 'autoHeight',
        pagination: total > ITENS_SEM_PAGINACAO,
        paginationPageSizeSelector: false,
        rowHeight: 38
      }
    );
  }

  private colunasMovimento(): ColDef<FaturaItemLista>[] {
    const dataHora = (v: unknown): string =>
      v ? formatDate(String(v), 'dd/MM/yyyy HH:mm', this.locale) : '—';
    return [
      {
        headerName: 'Placa',
        cellRenderer: gtsPlacaRenderer,
        field: 'placa',
        width: 130,
        minWidth: 124,
        cellClass: 'gts-grid__key',
        valueFormatter: (p) => gtsDash(p.value ? this.formatPlaca(p.value) : '')
      },
      {
        headerName: 'Entrada',
        field: 'dataHoraEntrada',
        flex: 1,
        minWidth: 130,
        valueFormatter: (p) => dataHora(p.value)
      },
      {
        headerName: 'Saída',
        field: 'dataHoraSaida',
        flex: 1,
        minWidth: 130,
        valueFormatter: (p) => dataHora(p.value)
      }
    ];
  }

  private valorCol(
    headerName: string,
    field: 'valorTotal' | 'valorExcedente'
  ): ColDef<FaturaItemLista> {
    return {
      headerName,
      field,
      flex: 1,
      minWidth: 110,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueFormatter: (p) => (p.value == null ? '—' : formatNumber(p.value, this.locale, '1.2-2'))
    };
  }
}
