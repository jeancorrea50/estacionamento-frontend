import { computed, inject, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AllCommunityModule,
  ModuleRegistry,
  colorSchemeDark,
  colorSchemeLight,
  themeQuartz,
  type ColDef,
  type GridOptions,
  type Theme,
} from 'ag-grid-community';
import { ThemeService, type ThemeMode } from '../../core/services/theme.service';

/**
 * Padrão de grades (AG Grid) do GtSistemas.
 * Toda tabela de dados usa `<ag-grid-angular class="gts-grid">` com:
 *  - `[theme]="gridTheme()"` de {@link injectGtsGridTheme};
 *  - `[defaultColDef]` de {@link GTS_GRID_DEFAULT_COL_DEF};
 *  - `[gridOptions]` montado por {@link gtsGridOptions} (ou {@link gtsServerPagedGridOptions}
 *    quando a paginação é feita pela API e o rodapé da tela continua controlando a página).
 */
ModuleRegistry.registerModules([AllCommunityModule]);

/** Textos do AG Grid em pt-BR (paginação, overlays e filtros). */
export const GTS_GRID_LOCALE_PT: Readonly<Record<string, string>> = {
  page: 'Página',
  of: 'de',
  to: 'a',
  more: 'mais',
  pageLastRowUnknown: '?',
  firstPage: 'Primeira página',
  previousPage: 'Página anterior',
  nextPage: 'Próxima página',
  lastPage: 'Última página',
  pageSizeSelectorLabel: 'Linhas por página:',
  ariaPageSizeSelectorLabel: 'Linhas por página',
  loadingOoo: 'Carregando...',
  noRowsToShow: 'Nenhum registro encontrado.',
  filterOoo: 'Filtrar...',
  searchOoo: 'Buscar...',
  selectAll: 'Selecionar todos',
  blanks: '(Vazio)',
  equals: 'Igual a',
  notEqual: 'Diferente de',
  contains: 'Contém',
  notContains: 'Não contém',
  startsWith: 'Começa com',
  endsWith: 'Termina com',
  lessThan: 'Menor que',
  greaterThan: 'Maior que',
  inRange: 'Entre',
  andCondition: 'E',
  orCondition: 'OU',
  applyFilter: 'Aplicar',
  resetFilter: 'Limpar',
  clearFilter: 'Limpar',
  cancelFilter: 'Cancelar',
};

export interface GtsGridThemeParams {
  fontSize?: number;
  borderRadius?: number;
  wrapperBorderRadius?: number;
  spacing?: number;
}

const DEFAULT_THEME_PARAMS: Required<GtsGridThemeParams> = {
  fontSize: 13,
  borderRadius: 6,
  wrapperBorderRadius: 10,
  spacing: 6,
};

/** Resolve se o tema efetivo é claro (modo `auto` segue o sistema operacional). */
export function gtsGridIsLight(mode: ThemeMode): boolean {
  if (mode === 'light') return true;
  if (mode !== 'auto') return false;
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-color-scheme: light)').matches
  );
}

/** Tema JS do AG Grid (evita o CSS de 300kb+ que estoura o budget de deploy). */
export function gtsGridTheme(mode: ThemeMode, params: GtsGridThemeParams = {}): Theme {
  const p = { ...DEFAULT_THEME_PARAMS, ...params };
  return themeQuartz.withPart(gtsGridIsLight(mode) ? colorSchemeLight : colorSchemeDark).withParams({
    fontFamily: 'inherit',
    fontSize: p.fontSize,
    headerFontSize: 12,
    headerFontWeight: 700,
    borderRadius: p.borderRadius,
    wrapperBorderRadius: p.wrapperBorderRadius,
    spacing: p.spacing,
  });
}

/**
 * Signal com o tema da grade acompanhando o claro/escuro do sistema.
 * Chamar em contexto de injeção (inicializador de campo do componente).
 */
export function injectGtsGridTheme(params: GtsGridThemeParams = {}): Signal<Theme> {
  const tema = inject(ThemeService);
  const cfg = toSignal(tema.theme$, { initialValue: tema.getCurrentTheme() });
  return computed(() => gtsGridTheme(cfg().mode, params));
}

export const GTS_GRID_DEFAULT_COL_DEF: ColDef = {
  sortable: true,
  filter: false,
  resizable: true,
  suppressMovable: true,
  minWidth: 80,
  // Cabeçalho longo quebra linha em vez de ficar cortado ("CAPACIDADE VE…").
  wrapHeaderText: true,
  autoHeaderHeight: true,
};

/** Colunas de grades paginadas pela API: sem ordenação local (só ordenaria a página atual). */
export const GTS_GRID_SERVER_COL_DEF: ColDef = {
  ...GTS_GRID_DEFAULT_COL_DEF,
  sortable: false,
};

export interface GtsGridOptionsConfig {
  /** Texto exibido quando não há linhas. */
  emptyMessage?: string;
  pageSize?: number;
}

/** Opções padrão com paginação no cliente (lista carregada inteira). */
export function gtsGridOptions<T>(
  config: GtsGridOptionsConfig = {},
  overrides: GridOptions<T> = {},
): GridOptions<T> {
  return {
    animateRows: false,
    suppressCellFocus: true,
    headerHeight: 40,
    rowHeight: 46,
    pagination: true,
    paginationPageSize: config.pageSize ?? 10,
    paginationPageSizeSelector: [10, 20, 50, 100],
    tooltipShowDelay: 300,
    enableCellTextSelection: true,
    // Colunas cabem na largura da grade (respeitando minWidth); sem isso status/ações ficavam sob a coluna fixa.
    autoSizeStrategy: { type: 'fitGridWidth' },
    onGridSizeChanged: (e) => {
      if (e.clientWidth > 0) e.api.sizeColumnsToFit();
    },
    localeText: {
      ...GTS_GRID_LOCALE_PT,
      ...(config.emptyMessage ? { noRowsToShow: config.emptyMessage } : {}),
    },
    ...overrides,
  };
}

/**
 * Opções para listas paginadas pela API (usar com `GTS_GRID_SERVER_COL_DEF`): a grade só exibe a página atual
 * (altura automática) e o rodapé/paginador existente da tela continua no controle.
 * A ordenação fica desligada para não sugerir que ordena o conjunto inteiro.
 */
export function gtsServerPagedGridOptions<T>(
  config: GtsGridOptionsConfig = {},
  overrides: GridOptions<T> = {},
): GridOptions<T> {
  return gtsGridOptions<T>(config, {
    pagination: false,
    domLayout: 'autoHeight',
    ...overrides,
  });
}

/** Escapa texto para renderers que devolvem HTML em string. */
export function gtsEscapeHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Formatter padrão para valores vazios. */
export function gtsDash(v: unknown): string {
  const s = v == null ? '' : String(v).trim();
  return s || '—';
}
