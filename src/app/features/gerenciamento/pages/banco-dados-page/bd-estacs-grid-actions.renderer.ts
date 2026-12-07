import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ICellRendererParams } from 'ag-grid-community';
import type { BancoDadosConexaoEstacionamento } from '../../models/banco-dados-conexao.models';

/** Situação do estacionamento no banco do tenant (coluna "No tenant"). */
export type TenantEstado = 'carregando' | 'ok' | 'ausente' | 'inacessivel' | 'erro';

export interface TenantStatusVm {
  estado: TenantEstado;
  mensagem: string;
}

export const TENANT_ESTADO_LABEL: Record<TenantEstado, string> = {
  carregando: 'Verificando...',
  ok: 'OK',
  ausente: 'Ausente',
  inacessivel: 'Banco inacessível',
  erro: 'Erro',
};

/** Contexto da grade do modal Estacionamentos (getters leem signals da página). */
export interface BdEstacsGridContext {
  salvandoVinculo: () => boolean;
  excluindoTudoId: () => number | null;
  sincronizandoTenantId: () => number | null;
  tenantStatus: (estacionamentoId: number) => TenantStatusVm | undefined;
  editar: (e: BancoDadosConexaoEstacionamento) => void;
  excluirTudo: (e: BancoDadosConexaoEstacionamento) => void;
  sincronizar: (e: BancoDadosConexaoEstacionamento) => void;
}

/** Célula "Ações" do modal Estacionamentos: Sincronizar (se ausente no tenant) + Editar + Excluir tudo. */
@Component({
  selector: 'app-bd-estacs-grid-actions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (row) {
      @if (ctx.tenantStatus(row.estacionamentoId)?.estado === 'ausente') {
        <button
          type="button"
          class="bd-cell-btn bd-cell-btn--secondary"
          [disabled]="ocupado()"
          [attr.aria-label]="'Sincronizar no tenant o estacionamento ' + (row.descricao || row.estacionamentoId)"
          (click)="ctx.sincronizar(row)"
        >
          {{ ctx.sincronizandoTenantId() === row.estacionamentoId ? 'Sincronizando...' : 'Sincronizar' }}
        </button>
      }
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

      .bd-cell-btn--secondary {
        background: var(--btn-secondary-bg, #e2e8f0);
        color: var(--btn-secondary-text, #334155);
        border: 1px solid var(--btn-secondary-border, #cbd5e1);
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
    return (
      this.ctx.salvandoVinculo() ||
      this.ctx.excluindoTudoId() != null ||
      this.ctx.sincronizandoTenantId() != null
    );
  }
}

/** Célula "No tenant": badge OK / Ausente / Banco inacessível com a mensagem do backend no tooltip. */
@Component({
  selector: 'app-bd-estacs-tenant-status',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (row) {
      @let st = ctx.tenantStatus(row.estacionamentoId);
      @if (st) {
        <span class="bd-tenant-badge" [attr.data-estado]="st.estado" [attr.title]="st.mensagem || null">
          {{ label[st.estado] }}
        </span>
      } @else {
        <span class="bd-tenant-badge" data-estado="carregando">—</span>
      }
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        align-items: center;
        height: 100%;
      }

      .bd-tenant-badge {
        display: inline-block;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 0.75rem;
        font-weight: 600;
        line-height: 1.4;
        white-space: nowrap;
        cursor: default;
        background: rgba(148, 163, 184, 0.15);
        color: inherit;
      }

      .bd-tenant-badge[data-estado='ok'] {
        background: rgba(34, 197, 94, 0.15);
        color: #16a34a;
      }

      .bd-tenant-badge[data-estado='ausente'] {
        background: rgba(234, 179, 8, 0.18);
        color: #ca8a04;
      }

      .bd-tenant-badge[data-estado='inacessivel'],
      .bd-tenant-badge[data-estado='erro'] {
        background: rgba(239, 68, 68, 0.15);
        color: #dc2626;
      }
    `,
  ],
})
export class BdEstacsTenantStatusRenderer implements ICellRendererAngularComp {
  private readonly cdr = inject(ChangeDetectorRef);
  readonly label = TENANT_ESTADO_LABEL;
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
}
