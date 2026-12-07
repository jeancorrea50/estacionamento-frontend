import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import type { ICellRendererAngularComp } from 'ag-grid-angular';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';

export type GtsPillTone = 'success' | 'danger' | 'warning' | 'info' | 'neutral';

export interface GtsPill {
  label: string;
  tone: GtsPillTone;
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
        <span class="gts-pill__dot" aria-hidden="true"></span>{{ pill.label }}
      </span>
    } @else {
      <span class="gts-pill__empty">—</span>
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        align-items: center;
        height: 100%;
      }

      .gts-pill {
        --tone: var(--muted, #94a3b8);
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 10px;
        border-radius: 999px;
        font-size: 0.6875rem;
        font-weight: 600;
        letter-spacing: 0.02em;
        line-height: 1.4;
        white-space: nowrap;
        color: color-mix(in srgb, var(--tone) 92%, var(--text, #fff));
        background: color-mix(in srgb, var(--tone) 12%, transparent);
        border: 1px solid color-mix(in srgb, var(--tone) 34%, transparent);
      }

      .gts-pill[data-tone='success'] {
        --tone: var(--est-success, #22c55e);
      }
      .gts-pill[data-tone='danger'] {
        --tone: var(--danger, #ef4444);
      }
      .gts-pill[data-tone='warning'] {
        --tone: var(--warning, #f59e0b);
      }
      .gts-pill[data-tone='info'] {
        --tone: var(--primary, #5b7cff);
      }

      .gts-pill__dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        flex-shrink: 0;
        background: var(--tone);
      }

      .gts-pill__empty {
        opacity: 0.6;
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
