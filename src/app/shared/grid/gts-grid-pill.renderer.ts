import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';

export type GtsPillTone = 'success' | 'danger' | 'warning' | 'info' | 'neutral';

export interface GtsPill {
  label: string;
  tone: GtsPillTone;
  /** Ícone Material Symbols no lugar do ponto (opcional). */
  icon?: string;
}

export interface GtsGridPillParams<T> {
  /** Converte a linha em pill (null = célula vazia "—"). */
  pill: (row: T) => GtsPill | null;
}

/** Pill de status padrão nas grades (mesmo visual do `est-pill` do cadastro). */
@Component({
  selector: 'app-gts-grid-pill',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (pill) {
      <span class="gts-pill" [attr.data-tone]="pill.tone">
        @if (pill.icon) {
          <span class="material-symbols-outlined gts-pill__ico" aria-hidden="true">{{ pill.icon }}</span>
        } @else {
          <span class="gts-pill__dot" aria-hidden="true"></span>
        }
        {{ pill.label }}
      </span>
    } @else {
      <span class="gts-pill__empty">—</span>
    }
  `,
  // Estilos globais em gts-grid.css (.gts-pill): também usados por renderers que devolvem HTML em string.
  styles: [
    `
      :host {
        display: flex;
        align-items: center;
        height: 100%;
      }
    `,
  ],
})
export class GtsGridPillRenderer<T = unknown> implements ICellRendererAngularComp {
  private readonly cdr = inject(ChangeDetectorRef);
  pill: GtsPill | null = null;

  agInit(params: ICellRendererParams<T> & GtsGridPillParams<T>): void {
    this.refresh(params);
  }

  refresh(params: ICellRendererParams<T> & GtsGridPillParams<T>): boolean {
    this.pill = params.data ? params.pill(params.data) : null;
    this.cdr.markForCheck();
    return true;
  }
}

/** Pill Ativo/Inativo padrão. */
export function gtsAtivoPill(ativo: boolean | null | undefined): GtsPill {
  return ativo ? { label: 'Ativo', tone: 'success' } : { label: 'Inativo', tone: 'danger' };
}

/** Coluna de status em pill. */
export function gtsPillColumn<T>(
  headerName: string,
  pill: (row: T) => GtsPill | null,
  overrides: Partial<ColDef<T>> = {},
): ColDef<T> {
  return {
    headerName,
    width: 130,
    minWidth: 110,
    cellRenderer: GtsGridPillRenderer,
    cellRendererParams: { pill } satisfies GtsGridPillParams<T>,
    valueGetter: (p) => (p.data ? (pill(p.data)?.label ?? '') : ''),
    ...overrides,
  };
}
