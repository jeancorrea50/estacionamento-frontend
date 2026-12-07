import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ICellRendererParams } from 'ag-grid-community';
import type { BancoDadosConexao } from '../../models/banco-dados-conexao.models';

/**
 * Contexto da grade de conexões (via `[context]` do AG Grid).
 * Os getters leem signals da página, então o menu reflete "Migrando..."/"Limpando..." em tempo real.
 */
export interface BdConexoesGridContext {
  migrandoId: () => number | null;
  limpandoId: () => number | null;
  excluindoId: () => number | null;
  podeExcluirBanco: (item: BancoDadosConexao) => boolean;
  editar: (item: BancoDadosConexao) => void;
  estacionamentos: (item: BancoDadosConexao) => void;
  migrations: (item: BancoDadosConexao) => void;
  migrar: (item: BancoDadosConexao) => void;
  transferir: (item: BancoDadosConexao) => void;
  limpar: (item: BancoDadosConexao) => void;
  excluir: (item: BancoDadosConexao) => void;
}

/**
 * Célula "Ações" (⋮) da grade de conexões. O mat-menu abre em overlay no `body`,
 * então não é cortado pelo viewport da grade (mesmo padrão do agendar-page).
 */
@Component({
  selector: 'app-bd-conexoes-grid-actions',
  standalone: true,
  imports: [MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (row) {
      <button
        type="button"
        class="bd-grid-icon-btn"
        [attr.aria-label]="'Ações da conexão ' + row.nome"
        [matMenuTriggerFor]="rowMenu"
      >
        <span class="material-symbols-outlined" aria-hidden="true">more_vert</span>
      </button>
      <mat-menu #rowMenu="matMenu" xPosition="before" yPosition="below">
        <button mat-menu-item (click)="ctx.editar(row)">
          <span class="material-symbols-outlined bd-menu-ico" aria-hidden="true">edit</span>Editar
        </button>
        <button mat-menu-item (click)="ctx.estacionamentos(row)">
          <span class="material-symbols-outlined bd-menu-ico" aria-hidden="true">local_parking</span
          >Estacionamentos
        </button>
        <button mat-menu-item (click)="ctx.migrations(row)">
          <span class="material-symbols-outlined bd-menu-ico" aria-hidden="true">history</span
          >Migrations
        </button>
        <button
          mat-menu-item
          [disabled]="!sqlServer || ctx.migrandoId() === row.id"
          [attr.title]="!sqlServer ? 'Somente SQL Server' : null"
          (click)="ctx.migrar(row)"
        >
          <span class="material-symbols-outlined bd-menu-ico" aria-hidden="true">upgrade</span
          >{{ ctx.migrandoId() === row.id ? 'Migrando...' : 'Migrar' }}
        </button>
        <button
          mat-menu-item
          [disabled]="!sqlServer"
          [attr.title]="!sqlServer ? 'Somente SQL Server' : null"
          (click)="ctx.transferir(row)"
        >
          <span class="material-symbols-outlined bd-menu-ico" aria-hidden="true">swap_horiz</span
          >Transferir
        </button>
        @if (sqlServer) {
          <button
            mat-menu-item
            class="bd-menu-danger"
            [disabled]="ctx.limpandoId() === row.id"
            (click)="ctx.limpar(row)"
          >
            <span class="material-symbols-outlined bd-menu-ico" aria-hidden="true"
              >cleaning_services</span
            >{{ ctx.limpandoId() === row.id ? 'Limpando...' : 'Limpar dados' }}
          </button>
        }
        @if (ctx.podeExcluirBanco(row)) {
          <button
            mat-menu-item
            class="bd-menu-danger"
            [disabled]="ctx.excluindoId() === row.id"
            (click)="ctx.excluir(row)"
          >
            <span class="material-symbols-outlined bd-menu-ico" aria-hidden="true"
              >delete_forever</span
            >{{ ctx.excluindoId() === row.id ? 'Excluindo...' : 'Excluir' }}
          </button>
        }
      </mat-menu>
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        align-items: center;
        justify-content: center;
        height: 100%;
      }

      .bd-grid-icon-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        padding: 0;
        border: 1px solid transparent;
        border-radius: 8px;
        background: transparent;
        color: inherit;
        cursor: pointer;
      }

      .bd-grid-icon-btn:hover {
        background: color-mix(in srgb, currentColor 10%, transparent);
      }

      .bd-grid-icon-btn:focus-visible {
        outline: 2px solid var(--primary, #5b7cff);
        outline-offset: 1px;
      }

      .bd-grid-icon-btn .material-symbols-outlined {
        font-size: 20px;
      }
    `,
  ],
})
export class BdConexoesGridActionsRenderer implements ICellRendererAngularComp {
  private readonly cdr = inject(ChangeDetectorRef);
  row: BancoDadosConexao | null = null;
  ctx!: BdConexoesGridContext;
  sqlServer = false;

  agInit(params: ICellRendererParams<BancoDadosConexao>): void {
    this.refresh(params);
  }

  refresh(params: ICellRendererParams<BancoDadosConexao>): boolean {
    this.row = params.data ?? null;
    this.sqlServer = this.row?.tipoBanco === 1;
    this.ctx = params.context as BdConexoesGridContext;
    this.cdr.markForCheck();
    return true;
  }
}
