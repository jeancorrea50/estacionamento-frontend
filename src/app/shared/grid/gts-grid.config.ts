import { computed, inject, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AllCommunityModule,
  ModuleRegistry,
  colorSchemeDark,
  colorSchemeLight,
  themeQuartz,
  type AutoSizeStrategy,
  type ColDef,
  type GridApi,
  type GridOptions,
  type IRowNode,
  type PostSortRowsParams,
  type Theme,
} from 'ag-grid-community';
import { gtsAcoesResponsivas } from './gts-grid-actions.renderer';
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

/**
 * Cores do tema escuro (tokens `--dark-*` de `shared/styles/dark-theme.css`, ver DESIGN.md › Tables).
 * - Cabeçalho em faixa própria (mais escura que o corpo), texto branco em negrito e divisória forte: separa header de body.
 * - Linhas zebradas (uma com cor, outra sem) para facilitar a leitura.
 */
const GTS_GRID_DARK_COLORS = {
  backgroundColor: 'var(--dark-card, #292934)',
  chromeBackgroundColor: 'var(--dark-card, #292934)',
  headerBackgroundColor: '#1f1f29',
  headerTextColor: '#ffffff',
  headerCellHoverBackgroundColor: '#2a2a36',
  foregroundColor: 'var(--dark-text, #f1f1f5)',
  borderColor: 'var(--dark-border, #363642)',
  rowBorder: { color: 'rgba(148, 163, 184, 0.14)', width: 1, style: 'solid' as const },
  headerRowBorder: { color: 'rgba(148, 163, 184, 0.55)', width: 2, style: 'solid' as const },
  columnBorder: false,
  headerColumnBorder: { color: 'rgba(148, 163, 184, 0.22)', width: 1, style: 'solid' as const },
  oddRowBackgroundColor: '#31313e',
  rowHoverColor: '#3b3b4b',
  selectedRowBackgroundColor: 'color-mix(in srgb, #3b82f6 18%, transparent)',
  accentColor: 'var(--dark-primary, #3d8bff)',
  inputBackgroundColor: 'var(--dark-input, #23232d)',
  menuBackgroundColor: 'var(--dark-card-elevated, #2c2c37)',
};

const GTS_GRID_LIGHT_COLORS = {
  backgroundColor: '#ffffff',
  chromeBackgroundColor: '#ffffff',
  headerBackgroundColor: '#e6ebf3',
  headerTextColor: '#0f172a',
  headerCellHoverBackgroundColor: '#dbe2ee',
  foregroundColor: '#1f2937',
  borderColor: '#d5dce6',
  rowBorder: { color: '#e5e9f0', width: 1, style: 'solid' as const },
  headerRowBorder: { color: '#94a3b8', width: 2, style: 'solid' as const },
  columnBorder: false,
  headerColumnBorder: { color: '#cbd5e1', width: 1, style: 'solid' as const },
  oddRowBackgroundColor: '#edf1f7',
  rowHoverColor: '#e6eefb',
  selectedRowBackgroundColor: '#dbeafe',
  accentColor: '#2563eb',
};

/** Tema JS do AG Grid (evita o CSS de 300kb+ que estoura o budget de deploy). */
export function gtsGridTheme(mode: ThemeMode, params: GtsGridThemeParams = {}): Theme {
  const p = { ...DEFAULT_THEME_PARAMS, ...params };
  const light = gtsGridIsLight(mode);
  return themeQuartz.withPart(light ? colorSchemeLight : colorSchemeDark).withParams({
    fontFamily: 'inherit',
    fontSize: p.fontSize,
    headerFontSize: 13,
    headerFontWeight: 700,
    borderRadius: p.borderRadius,
    wrapperBorderRadius: p.wrapperBorderRadius,
    spacing: p.spacing,
    // Tonalidade padrão das listagens (referência: Movimentos de entrada e saída).
    ...(light ? GTS_GRID_LIGHT_COLORS : GTS_GRID_DARK_COLORS),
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
  // Cabeçalho em uma linha: texto maior que a coluna termina em "…" (tooltip mostra o nome completo).
  wrapHeaderText: false,
  autoHeaderHeight: false,
  headerTooltipValueGetter: (p) => p.colDef?.headerName || null,
};

/**
 * Colunas de grades paginadas pela API. Padrão do sistema: toda coluna ordena ao clicar no cabeçalho;
 * aqui a ordenação vale para a página exibida (telas com ordenação na API repassam `onSortChanged`).
 */
export const GTS_GRID_SERVER_COL_DEF: ColDef = {
  ...GTS_GRID_DEFAULT_COL_DEF,
  sortable: true,
};

/**
 * Zebra por registro para grades com linhas full width de detalhe: a linha de detalhe herda a cor do registro
 * dono (a zebra nativa do AG Grid alterna por linha visível e faria o detalhe parecer outro registro).
 * Uso: `...gtsZebraPorRegistro(isDetail)` nas opções + classe `gts-grid--zebra-registro` no `<ag-grid-angular>`.
 */
export function gtsZebraPorRegistro<T>(
  isDetail: (row: T) => boolean,
): Pick<GridOptions<T>, 'rowClassRules' | 'onModelUpdated'> {
  return {
    rowClassRules: {
      'gts-row-alt': (p) => {
        const idx = p.node.rowIndex;
        if (idx == null) return false;
        let registros = 0;
        let alt = false;
        for (let i = 0; i <= idx; i++) {
          const n = p.api.getDisplayedRowAtIndex(i);
          if (!n?.data || isDetail(n.data)) continue;
          alt = registros % 2 === 1;
          registros++;
        }
        return alt;
      },
    },
    // Ordenação/novos dados mudam o índice dos registros: reaplica as classes.
    onModelUpdated: (e) => e.api.redrawRows(),
  };
}

/**
 * `postSortRows` que mantém linhas full width de detalhe (ex.: "Suspenso desde…", pendências) logo abaixo
 * do registro dono depois de ordenar. `parentKeyOf` devolve a chave do dono para linhas de detalhe e `null` para registros.
 */
export function gtsPostSortKeepDetails<T>(
  keyOf: (row: T) => string,
  parentKeyOf: (row: T) => string | null,
): (params: PostSortRowsParams<T>) => void {
  return ({ nodes }) => {
    const detalhes = new Map<string, IRowNode<T>[]>();
    const registros: IRowNode<T>[] = [];
    for (const n of nodes) {
      const pai = n.data ? parentKeyOf(n.data) : null;
      if (pai == null) {
        registros.push(n);
      } else {
        const lista = detalhes.get(pai) ?? [];
        lista.push(n);
        detalhes.set(pai, lista);
      }
    }
    const ordenado: IRowNode<T>[] = [];
    for (const r of registros) {
      ordenado.push(r);
      if (r.data) ordenado.push(...(detalhes.get(keyOf(r.data)) ?? []));
    }
    nodes.splice(0, nodes.length, ...ordenado);
  };
}

/** Teto de largura por coluna: só texto muito longo termina em "…" (tooltip/detalhe mostram o resto). */
const GTS_GRID_LARGURA_MAX = 480;

/**
 * Dimensionamento padrão: cada coluna fica do tamanho do conteúdo (número da fatura, status, valores e
 * documentos aparecem inteiros) e a sobra é distribuída. Se não couber, a grade rola na horizontal em vez de cortar.
 * Reaplicado quando mudam dados, página, colunas ou largura; colunas redimensionadas pelo usuário são mantidas.
 */
export const GTS_GRID_AUTO_SIZE: AutoSizeStrategy = {
  type: 'fitCellContents',
  defaultMaxWidth: GTS_GRID_LARGURA_MAX,
  scaleUpToFitGridWidth: true,
  continuous: true,
};

/** O AG Grid só mede células renderizadas: mantém todas as colunas e a página inteira no DOM. */
export const GTS_GRID_RENDER_PARA_MEDIR = {
  suppressColumnVirtualisation: true,
  rowBuffer: 100,
} as const;

/**
 * Colunas com `flex` ignoram a medição do conteúdo e voltavam a cortar texto em telas menores.
 * Remove o `flex` a cada (re)definição de colunas; a sobra continua distribuída pela estratégia acima.
 */
export function gtsMedirColunasFlex(e: { api: GridApi }): void {
  const colunas = e.api.getColumnState().filter((c) => c.flex != null);
  if (colunas.length === 0) return;
  e.api.applyColumnState({ state: colunas.map((c) => ({ colId: c.colId, flex: null })) });
}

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
    autoSizeStrategy: GTS_GRID_AUTO_SIZE,
    ...GTS_GRID_RENDER_PARA_MEDIR,
    onGridColumnsChanged: gtsMedirColunasFlex,
    onGridSizeChanged: gtsAcoesResponsivas,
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
