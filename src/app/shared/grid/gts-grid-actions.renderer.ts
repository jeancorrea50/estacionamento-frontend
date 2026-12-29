import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ColDef, GridApi, ICellRendererParams } from 'ag-grid-community';

export type GtsGridActionVariant = 'default' | 'accent' | 'danger' | 'primary' | 'warning' | 'success';

/** Ação de linha da grade padrão. Funções recebem a linha atual. */
export interface GtsGridAction<T> {
  id: string;
  icon: string;
  label: string | ((row: T) => string);
  variant?: GtsGridActionVariant | ((row: T) => GtsGridActionVariant);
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
  /** Celular: só a ação principal curta fica como botão; o resto vai para o ⋮. Preenchido por {@link gtsActionsColumn}. */
  compacto?: boolean;
}

/** Rótulo máximo de um botão de texto que ainda cabe ao lado do ⋮ no celular ("Saída", "Editar"). */
const ROTULO_CURTO = 8;

/** Ação que continua visível no celular; as demais vão para o menu ⋮. */
function ehPrincipalCurta<T>(a: GtsGridAction<T>): boolean {
  return (
    a.display === 'text' &&
    !a.overflow &&
    a.variant === 'primary' &&
    typeof a.label === 'string' &&
    a.label.length <= ROTULO_CURTO
  );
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
            [class.gts-act-btn--primary]="variantOf(a) === 'primary'"
            [class.gts-act-btn--accent]="variantOf(a) === 'accent'"
            [class.gts-act-btn--danger]="variantOf(a) === 'danger'"
            [class.gts-act-btn--warning]="variantOf(a) === 'warning'"
            [class.gts-act-btn--success]="variantOf(a) === 'success'"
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
                [class.gts-menu-danger]="variantOf(a) === 'danger'"
                [class.gts-menu-warning]="variantOf(a) === 'warning'"
                [class.gts-menu-success]="variantOf(a) === 'success'"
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

      .gts-act-btn--warning,
      .gts-act-btn--warning:hover:not(:disabled) {
        background: #b45309;
        border-color: transparent;
        color: #fff;
      }

      .gts-act-btn--success,
      .gts-act-btn--success:hover:not(:disabled) {
        background: #15803d;
        border-color: transparent;
        color: #fff;
      }

      .gts-act-btn--warning:hover:not(:disabled),
      .gts-act-btn--success:hover:not(:disabled) {
        filter: brightness(1.15);
      }

      .gts-act-btn--more {
        width: 28px;
        height: 28px;
        border-color: transparent;
        background: transparent;
      }

      /* A regra global de toque (celular) esticava os botões até a altura da linha. */
      @media (max-width: 768px) {
        .gts-act-btn {
          min-width: 36px;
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
    if (params.compacto && this.visible.length > 1) {
      this.useMenu = true;
      this.inline = this.visible.filter(ehPrincipalCurta).slice(0, 1);
      this.menu = this.visible.filter((a) => !this.inline.includes(a));
      this.groupLabel = row && params.rowLabel ? params.rowLabel(row) : 'da linha';
      this.cdr.markForCheck();
      return true;
    }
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

  variantOf(a: GtsGridAction<T>): GtsGridActionVariant {
    return (typeof a.variant === 'function' ? a.variant(this.row as T) : a.variant) ?? 'default';
  }

  titleOf(a: GtsGridAction<T>): string {
    if (!a.title) return this.labelOf(a);
    return typeof a.title === 'function' ? a.title(this.row as T) : a.title;
  }

  isDisabled(a: GtsGridAction<T>): boolean {
    return !!this.row && !!a.disabled?.(this.row);
  }
}

/** Largura estimada de um botão de texto (rótulo estático; rótulo dinâmico conta 9 caracteres). */
function textButtonWidth<T>(a: GtsGridAction<T>): number {
  const chars = typeof a.label === 'string' ? a.label.length : 9;
  return Math.max(40, 20 + chars * 7);
}

/** Largura da coluna com todos os botões à vista (tablet e PC). */
function larguraCompleta<T>(params: GtsGridActionsParams<T>): number {
  const mode = params.mode ?? 'auto';
  const texts = mode === 'menu' ? [] : params.actions.filter((a) => a.display === 'text' && !a.overflow);
  const icons = params.actions.filter((a) => !a.overflow && a.display !== 'text');
  const iconsInline = mode === 'menu' || (mode === 'auto' && icons.length > 3) ? [] : icons;
  const hasMenu = params.actions.length > texts.length + iconsInline.length;
  // Mínimo de 84px para o cabeçalho "Ações" não quebrar quando só há o ⋮.
  return Math.max(
    84,
    24 +
      texts.reduce((acc, a) => acc + textButtonWidth(a) + 6, 0) +
      iconsInline.length * 38 +
      (hasMenu ? 34 : 0),
  );
}

/** Largura no celular: ação principal (se couber) + ⋮. */
function larguraCompacta<T>(params: GtsGridActionsParams<T>): number {
  // Uma ação só não vira menu: mantém o tamanho do próprio botão.
  if (params.actions.length <= 1) return larguraCompleta(params);
  const principal = params.actions.find(ehPrincipalCurta);
  return Math.max(76, 16 + (principal ? textButtonWidth(principal) + 6 : 0) + 38);
}

/** Celular em pé: não há largura para todos os botões ao lado dos dados. */
export function gtsTelaCompacta(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 640px)').matches;
}

/** Coluna "Ações" padrão (fixa à direita, sem ordenação). No celular fica compacta para os dados aparecerem. */
export function gtsActionsColumn<T>(
  params: GtsGridActionsParams<T>,
  overrides: Partial<ColDef<T>> = {},
): ColDef<T> {
  const compacto = gtsTelaCompacta();
  const width = compacto ? larguraCompacta(params) : larguraCompleta(params);
  return {
    colId: 'acoes',
    headerName: 'Ações',
    sortable: false,
    resizable: false,
    width,
    minWidth: width,
    maxWidth: width + (compacto ? 0 : 40),
    pinned: 'right',
    cellRenderer: GtsGridActionsRenderer,
    cellRendererParams: { ...params, compacto },
    context: { gtsAcoes: { compacto, montar: () => gtsActionsColumn(params, overrides) } },
    ...overrides,
    // Larguras fixadas pela tela valem para os botões abertos; no celular quem manda é a compacta.
    ...(compacto ? { width, minWidth: width, maxWidth: width } : {}),
  };
}

/** Celular girado ou janela redimensionada: remonta a coluna "Ações" no tamanho certo. */
export function gtsAcoesResponsivas(e: { api: GridApi }): void {
  const compacto = gtsTelaCompacta();
  let mudou = false;
  const defs = (e.api.getColumnDefs() ?? []).map((def) => {
    const acoes = (def as ColDef).context?.gtsAcoes;
    if (!acoes || acoes.compacto === compacto) return def;
    mudou = true;
    return acoes.montar() as ColDef;
  });
  if (mudou) e.api.setGridOption('columnDefs', defs);
}
