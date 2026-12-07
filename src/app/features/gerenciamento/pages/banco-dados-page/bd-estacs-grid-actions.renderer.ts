import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ICellRendererParams } from 'ag-grid-community';
import type { BancoDadosConexaoEstacionamento } from '../../models/banco-dados-conexao.models';

/** Contexto da grade do modal Estacionamentos (getters leem signals da página). */
export interface BdEstacsGridContext {
  salvandoVinculo: () => boolean;
  excluindoTudoId: () => number | null;
  editar: (e: BancoDadosConexaoEstacionamento) => void;
  excluirTudo: (e: BancoDadosConexaoEstacionamento) => void;
}

/** Célula "Ações" do modal Estacionamentos: Editar vínculo + Excluir tudo. */
@Component({
  selector: 'app-bd-estacs-grid-actions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (row) {
      <button
        type="button"
        class="bd-cell-btn bd-cell-btn--primary"
        [disabled]="ocupado()"
        [attr.aria-label]="'Editar vínculo de ' + (row.descricao || row.codExportacao)"
        (click)="ctx.editar(row)"
      >
        Editar
      </button>
      <button
        type="button"
        class="bd-cell-btn bd-cell-btn--danger"
        [disabled]="ocupado()"
        [attr.aria-label]="'Excluir tudo do estacionamento ' + (row.descricao || row.estacionamentoId)"
        (click)="ctx.excluirTudo(row)"
      >
        {{ ctx.excluindoTudoId() === row.estacionamentoId ? 'Excluindo...' : 'Excluir tudo' }}
      </button>
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
        height: 100%;
      }

      .bd-cell-btn {
        height: 30px;
        padding: 0 10px;
        border-radius: var(--btn-radius, 6px);
        font: inherit;
        font-size: 0.75rem;
        font-weight: 600;
        white-space: nowrap;
        cursor: pointer;
      }

      .bd-cell-btn--primary {
        background: var(--btn-primary-bg, var(--primary, #2563eb));
        color: var(--btn-primary-text, #fff);
        border: 1px solid var(--btn-primary-border, #1d4ed8);
      }

      .bd-cell-btn--danger {
        background: var(--danger, #dc3545);
        color: #fff;
        border: 1px solid color-mix(in srgb, var(--danger, #dc3545) 80%, #000);
      }

      .bd-cell-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .bd-cell-btn:focus-visible {
        outline: 2px solid var(--primary, #5b7cff);
        outline-offset: 2px;
      }
    `,
  ],
})
export class BdEstacsGridActionsRenderer implements ICellRendererAngularComp {
  private readonly cdr = inject(ChangeDetectorRef);
  row: BancoDadosConexaoEstacionamento | null = null;
  ctx!: BdEstacsGridContext;

  agInit(params: ICellRendererParams<BancoDadosConexaoEstacionamento>): void {
    this.refresh(params);
  }

  refresh(params: ICellRendererParams<BancoDadosConexaoEstacionamento>): boolean {
    this.row = params.data ?? null;
    this.ctx = params.context as BdEstacsGridContext;
    this.cdr.markForCheck();
    return true;
  }

  ocupado(): boolean {
    return this.ctx.salvandoVinculo() || this.ctx.excluindoTudoId() != null;
  }
}
