import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';

export type GtsGridActionVariant = 'default' | 'accent' | 'danger';

/** Ação de linha da grade padrão. Funções recebem a linha atual. */
export interface GtsGridAction<T> {
  id: string;
  icon: string;
  label: string | ((row: T) => string);
  variant?: GtsGridActionVariant;
  /** Quando retorna true a ação não aparece. */
  hidden?: (row: T) => boolean;
  disabled?: (row: T) => boolean;
  run: (row: T) => void;
}

export interface GtsGridActionsParams<T> {
  actions: GtsGridAction<T>[];
  /** Rótulo acessível do grupo (ex.: `row => 'motorista ' + row.id`). */
  rowLabel?: (row: T) => string;
  /**
   * `auto` (padrão): até 3 ações visíveis viram botões; acima disso, menu ⋮.
   */
  mode?: 'auto' | 'inline' | 'menu';
}

/**
 * Célula "Ações" padrão das grades: botões de ícone (até 3) ou menu ⋮ (mat-menu em overlay,
 * não é cortado pelo viewport da grade). Os callbacks leem o estado da página, então
 * `api.refreshCells({ force: true })` reflete "disabled"/rótulos atualizados.
 */
@Component({
  selector: 'app-gts-grid-actions',
  standalone: true,
  imports: [MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (row) {
      @if (useMenu) {
        <button
          type="button"
          class="gts-act-btn"
          [attr.aria-label]="'Ações ' + groupLabel"
          [matMenuTriggerFor]="rowMenu"
        >
          <span class="material-symbols-outlined" aria-hidden="true">more_vert</span>
        </button>
        <mat-menu #rowMenu="matMenu" xPosition="before" yPosition="below">
          @for (a of visible; track a.id) {
            <button
              mat-menu-item
              [class.gts-menu-danger]="a.variant === 'danger'"
              [disabled]="isDisabled(a)"
              (click)="a.run(row)"
            >
              <span class="material-symbols-outlined gts-menu-ico" aria-hidden="true">{{
                a.icon
              }}</span
              >{{ labelOf(a) }}
            </button>
          }
        </mat-menu>
      } @else {
        <div class="gts-act-btns" role="group" [attr.aria-label]="'Ações ' + groupLabel">
          @for (a of visible; track a.id) {
            <button
              type="button"
              class="gts-act-btn"
              [class.gts-act-btn--accent]="a.variant === 'accent'"
              [class.gts-act-btn--danger]="a.variant === 'danger'"
              [disabled]="isDisabled(a)"
              [attr.title]="labelOf(a)"
              [attr.aria-label]="labelOf(a)"
              (click)="a.run(row)"
            >
              <span class="material-symbols-outlined" aria-hidden="true">{{ a.icon }}</span>
            </button>
          }
        </div>
      }
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        height: 100%;
        width: 100%;
      }

      .gts-act-btns {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .gts-act-btn {
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        padding: 0;
        border-radius: 8px;
        border: 1px solid var(--border-subtle, transparent);
        background: color-mix(in srgb, var(--surface-2, transparent) 80%, transparent);
        color: var(--text, inherit);
        cursor: pointer;
        transition:
          background 0.15s ease,
          border-color 0.15s ease;
      }

      .gts-act-btn .material-symbols-outlined {
        font-size: 18px;
      }

      .gts-act-btn:hover:not(:disabled) {
        background: var(--table-row-hover, rgba(127, 127, 127, 0.1));
        border-color: color-mix(in srgb, var(--primary, #5b7cff) 25%, var(--border-subtle, transparent));
      }

      .gts-act-btn:focus-visible {
        outline: 2px solid var(--primary, #5b7cff);
        outline-offset: 1px;
      }

      .gts-act-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .gts-act-btn--accent {
        color: color-mix(in srgb, var(--primary, #5b7cff) 92%, var(--text, #fff));
        border-color: color-mix(in srgb, var(--primary, #5b7cff) 35%, var(--border-subtle, transparent));
      }

      .gts-act-btn--danger {
        color: color-mix(in srgb, var(--danger, #f87171) 95%, var(--text, #fff));
        border-color: color-mix(in srgb, var(--danger, #ef4444) 35%, transparent);
      }

      .gts-act-btn--danger:hover:not(:disabled) {
        background: color-mix(in srgb, var(--danger, #ef4444) 12%, transparent);
      }
    `,
  ],
})
export class GtsGridActionsRenderer<T = unknown> implements ICellRendererAngularComp {
  private readonly cdr = inject(ChangeDetectorRef);

  row: T | null = null;
  visible: GtsGridAction<T>[] = [];
  useMenu = false;
  groupLabel = '';

  agInit(params: ICellRendererParams<T> & GtsGridActionsParams<T>): void {
    this.refresh(params);
  }

  refresh(params: ICellRendererParams<T> & GtsGridActionsParams<T>): boolean {
    this.row = params.data ?? null;
    const row = this.row;
    this.visible = row ? (params.actions ?? []).filter((a) => !a.hidden?.(row)) : [];
    const mode = params.mode ?? 'auto';
    this.useMenu = mode === 'menu' || (mode === 'auto' && this.visible.length > 3);
    this.groupLabel = row && params.rowLabel ? params.rowLabel(row) : 'da linha';
    this.cdr.markForCheck();
    return true;
  }

  labelOf(a: GtsGridAction<T>): string {
    return typeof a.label === 'function' ? a.label(this.row as T) : a.label;
  }

  isDisabled(a: GtsGridAction<T>): boolean {
    return !!this.row && !!a.disabled?.(this.row);
  }
}

/** Coluna "Ações" padrão (fixa à direita, sem ordenação). */
export function gtsActionsColumn<T>(
  params: GtsGridActionsParams<T>,
  overrides: Partial<ColDef<T>> = {},
): ColDef<T> {
  const visibleMax = params.mode === 'menu' ? 1 : Math.min(params.actions.length, 3);
  const width = params.mode === 'menu' || params.actions.length > 3 ? 72 : 24 + visibleMax * 38;
  return {
    colId: 'acoes',
    headerName: 'Ações',
    headerClass: 'gts-grid__th-right',
    sortable: false,
    resizable: false,
    width,
    minWidth: width,
    maxWidth: width + 40,
    pinned: 'right',
    cellRenderer: GtsGridActionsRenderer,
    cellRendererParams: params,
    ...overrides,
  };
}
