import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';

export type GtsGridActionVariant = 'default' | 'accent' | 'danger' | 'primary' | 'warning' | 'success';

/** Ação de linha da grade padrão. Funções recebem a linha atual. */
export interface GtsGridAction<T> {
  id: string;
  icon: string;
  label: string | ((row: T) => string);
  /** Cor do item no menu (só `danger`, `warning` e `success` mudam a cor). */
  variant?: GtsGridActionVariant | ((row: T) => GtsGridActionVariant);
  /** Quando retorna true a ação não aparece. */
  hidden?: (row: T) => boolean;
  disabled?: (row: T) => boolean;
  /** Dica (tooltip) do item, quando o rótulo não basta. */
  title?: string | ((row: T) => string);
  run: (row: T) => void;
}

export interface GtsGridActionsParams<T> {
  actions: GtsGridAction<T>[];
  /** Rótulo acessível do menu (ex.: `row => 'motorista ' + row.id`). */
  rowLabel?: (row: T) => string;
}

/**
 * Célula "Ações" padrão das grades: todas as ações da linha dentro do menu ⋮ (mat-menu em overlay,
 * não é cortado pelo viewport da grade). Os callbacks leem o estado da página, então
 * `api.refreshCells({ force: true })` reflete "disabled"/rótulos atualizados.
 */
@Component({
  selector: 'app-gts-grid-actions',
  standalone: true,
  imports: [MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (row && visible.length) {
      <button
        type="button"
        class="gts-act-btn"
        title="Ações"
        [attr.aria-label]="'Ações ' + groupLabel"
        [matMenuTriggerFor]="rowMenu"
      >
        <span class="material-symbols-outlined" aria-hidden="true">more_vert</span>
      </button>
      <mat-menu #rowMenu="matMenu" xPosition="before" yPosition="below">
        @for (a of visible; track a.id) {
          <button
            mat-menu-item
            [class.gts-menu-danger]="variantOf(a) === 'danger'"
            [class.gts-menu-warning]="variantOf(a) === 'warning'"
            [class.gts-menu-success]="variantOf(a) === 'success'"
            [disabled]="isDisabled(a)"
            [attr.title]="titleOf(a)"
            (click)="a.run(row)"
          >
            <span class="material-symbols-outlined gts-menu-ico" aria-hidden="true">{{
              a.icon
            }}</span
            >{{ labelOf(a) }}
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
        width: 100%;
      }

      .gts-act-btn {
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 34px;
        padding: 0;
        border: 0;
        border-radius: 8px;
        background: transparent;
        color: var(--text, inherit);
        cursor: pointer;
        transition: background 0.15s ease;
      }

      .gts-act-btn .material-symbols-outlined {
        font-size: 20px;
      }

      .gts-act-btn:hover,
      .gts-act-btn[aria-expanded='true'] {
        background: color-mix(in srgb, var(--text, #888) 12%, transparent);
      }

      .gts-act-btn:focus-visible {
        outline: 2px solid var(--primary, #5b7cff);
        outline-offset: 1px;
      }

      /* A regra global de toque (celular) esticava o botão até a altura da linha. */
      @media (max-width: 768px) {
        .gts-act-btn {
          min-width: 40px;
          min-height: 34px;
        }
      }
    `,
  ],
})
export class GtsGridActionsRenderer<T = unknown> implements ICellRendererAngularComp {
  private readonly cdr = inject(ChangeDetectorRef);

  row: T | null = null;
  visible: GtsGridAction<T>[] = [];
  groupLabel = '';

  agInit(params: ICellRendererParams<T> & GtsGridActionsParams<T>): void {
    this.refresh(params);
  }

  refresh(params: ICellRendererParams<T> & GtsGridActionsParams<T>): boolean {
    const row = params.data ?? null;
    this.row = row;
    this.visible = row ? (params.actions ?? []).filter((a) => !a.hidden?.(row)) : [];
    this.groupLabel = row && params.rowLabel ? params.rowLabel(row) : 'da linha';
    this.cdr.markForCheck();
    return true;
  }

  labelOf(a: GtsGridAction<T>): string {
    return typeof a.label === 'function' ? a.label(this.row as T) : a.label;
  }

  variantOf(a: GtsGridAction<T>): GtsGridActionVariant {
    return (typeof a.variant === 'function' ? a.variant(this.row as T) : a.variant) ?? 'default';
  }

  titleOf(a: GtsGridAction<T>): string | null {
    return (typeof a.title === 'function' ? a.title(this.row as T) : a.title) ?? null;
  }

  isDisabled(a: GtsGridAction<T>): boolean {
    return !!this.row && !!a.disabled?.(this.row);
  }
}

/** Cabe o título "AÇÕES" e o ⋮ centralizado; o resto da largura fica para os dados. */
const LARGURA_ACOES = 88;

/** Coluna "Ações" padrão (fixa à direita, estreita, sem ordenação). */
export function gtsActionsColumn<T>(
  params: GtsGridActionsParams<T>,
  overrides: Partial<ColDef<T>> = {},
): ColDef<T> {
  return {
    colId: 'acoes',
    headerName: 'Ações',
    sortable: false,
    resizable: false,
    pinned: 'right',
    cellRenderer: GtsGridActionsRenderer,
    cellRendererParams: params,
    ...overrides,
    width: LARGURA_ACOES,
    minWidth: LARGURA_ACOES,
    maxWidth: LARGURA_ACOES,
  };
}
