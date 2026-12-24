import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';

export type GtsGridActionVariant = 'default' | 'accent' | 'danger' | 'primary';

/** Ação de linha da grade padrão. Funções recebem a linha atual. */
export interface GtsGridAction<T> {
  id: string;
  icon: string;
  label: string | ((row: T) => string);
  variant?: GtsGridActionVariant;
  /** Quando retorna true a ação não aparece. */
  hidden?: (row: T) => boolean;
  disabled?: (row: T) => boolean;
  /**
   * `text`: botão com rótulo (padrão da listagem de Movimentos: "Saída" / "Recibo");
   * `icon` (padrão): botão quadrado só com ícone.
   */
  display?: 'icon' | 'text';
  /** Dica (tooltip) do botão; padrão = rótulo. */
  title?: string | ((row: T) => string);
  /** Vai para o menu ⋮ ao lado dos botões, em vez de virar botão. */
  overflow?: boolean;
  run: (row: T) => void;
}

export interface GtsGridActionsParams<T> {
  actions: GtsGridAction<T>[];
  /** Rótulo acessível do grupo (ex.: `row => 'motorista ' + row.id`). */
  rowLabel?: (row: T) => string;
  /**
   * `auto` (padrão): até 3 ações visíveis viram botões; acima disso, menu ⋮
   * (ações `display: 'text'` continuam como botão ao lado do ⋮).
   */
  mode?: 'auto' | 'inline' | 'menu';
}

/**
 * Célula "Ações" padrão das grades: botões (ícone ou texto) seguidos do menu ⋮ (mat-menu em overlay,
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
      <div class="gts-act-btns" role="group" [attr.aria-label]="'Ações ' + groupLabel">
        @for (a of inline; track a.id) {
          <button
            type="button"
            class="gts-act-btn"
            [class.gts-act-btn--text]="a.display === 'text'"
            [class.gts-act-btn--primary]="a.variant === 'primary'"
            [class.gts-act-btn--accent]="a.variant === 'accent'"
            [class.gts-act-btn--danger]="a.variant === 'danger'"
            [disabled]="isDisabled(a)"
            [attr.title]="titleOf(a)"
            [attr.aria-label]="labelOf(a)"
            (click)="a.run(row)"
          >
            @if (a.display === 'text') {
              {{ labelOf(a) }}
            } @else {
              <span class="material-symbols-outlined" aria-hidden="true">{{ a.icon }}</span>
            }
          </button>
        }
        @if (menu.length) {
          <button
            type="button"
            class="gts-act-btn gts-act-btn--more"
            title="Mais ações"
            [attr.aria-label]="'Ações ' + groupLabel"
            [matMenuTriggerFor]="rowMenu"
          >
            <span class="material-symbols-outlined" aria-hidden="true">more_vert</span>
          </button>
          <mat-menu #rowMenu="matMenu" xPosition="before" yPosition="below">
            @for (a of menu; track a.id) {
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
        }
      </div>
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

      /* Botão com rótulo (Movimentos: "Saída" primário, "Recibo" secundário). */
      .gts-act-btn--text {
        width: auto;
        min-width: 40px;
        height: 28px;
        padding: 0 10px;
        border-radius: 6px;
        border-color: transparent;
        background: color-mix(in srgb, var(--text, #fff) 8%, transparent);
        font: inherit;
        font-size: 12px;
        font-weight: 600;
        white-space: nowrap;
      }

      .gts-act-btn--primary {
        background: var(--dark-primary, var(--primary, #3d8bff));
        border-color: transparent;
        color: #fff;
      }

      .gts-act-btn--primary:hover:not(:disabled) {
        background: var(--dark-primary-hover, #5a9dff);
        border-color: transparent;
      }

      .gts-act-btn--more {
        width: 28px;
        height: 28px;
        border-color: transparent;
        background: transparent;
      }
    `,
  ],
})
export class GtsGridActionsRenderer<T = unknown> implements ICellRendererAngularComp {
  private readonly cdr = inject(ChangeDetectorRef);

  row: T | null = null;
  visible: GtsGridAction<T>[] = [];
  /** Ações exibidas como botões. */
  inline: GtsGridAction<T>[] = [];
  /** Ações dentro do menu ⋮. */
  menu: GtsGridAction<T>[] = [];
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
    const iconCount = this.visible.filter((a) => !a.overflow && a.display !== 'text').length;
    this.useMenu = mode === 'menu' || (mode === 'auto' && iconCount > 3);
    if (mode === 'menu') {
      this.inline = [];
    } else if (this.useMenu) {
      this.inline = this.visible.filter((a) => a.display === 'text' && !a.overflow);
    } else {
      this.inline = this.visible.filter((a) => !a.overflow);
    }
    this.menu = this.visible.filter((a) => !this.inline.includes(a));
    this.groupLabel = row && params.rowLabel ? params.rowLabel(row) : 'da linha';
    this.cdr.markForCheck();
    return true;
  }

  labelOf(a: GtsGridAction<T>): string {
    return typeof a.label === 'function' ? a.label(this.row as T) : a.label;
  }

  titleOf(a: GtsGridAction<T>): string {
    if (!a.title) return this.labelOf(a);
    return typeof a.title === 'function' ? a.title(this.row as T) : a.title;
  }

  isDisabled(a: GtsGridAction<T>): boolean {
    return !!this.row && !!a.disabled?.(this.row);
  }
}

/** Largura estimada de um botão de texto (rótulo estático; rótulo dinâmico conta 8 caracteres). */
function textButtonWidth<T>(a: GtsGridAction<T>): number {
  const chars = typeof a.label === 'string' ? a.label.length : 8;
  return Math.max(40, 20 + chars * 7);
}

/** Coluna "Ações" padrão (fixa à direita, sem ordenação). */
export function gtsActionsColumn<T>(
  params: GtsGridActionsParams<T>,
  overrides: Partial<ColDef<T>> = {},
): ColDef<T> {
  const mode = params.mode ?? 'auto';
  const texts = mode === 'menu' ? [] : params.actions.filter((a) => a.display === 'text' && !a.overflow);
  const icons = params.actions.filter((a) => !a.overflow && a.display !== 'text');
  const iconsInline = mode === 'menu' || (mode === 'auto' && icons.length > 3) ? [] : icons;
  const hasMenu = params.actions.length > texts.length + iconsInline.length;
  // Mínimo de 84px para o cabeçalho "Ações" não quebrar quando só há o ⋮.
  const width = Math.max(
    84,
    24 +
    texts.reduce((acc, a) => acc + textButtonWidth(a) + 6, 0) +
    iconsInline.length * 38 +
      (hasMenu ? 34 : 0),
  );
  return {
    colId: 'acoes',
    headerName: 'Ações',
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
