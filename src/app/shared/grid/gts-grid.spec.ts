import { TestBed } from '@angular/core/testing';
import type { ICellRendererParams } from 'ag-grid-community';
import { vi } from 'vitest';
import {
  GTS_GRID_LOCALE_PT,
  GTS_GRID_SERVER_COL_DEF,
  gtsActionsColumn,
  gtsAtivoPill,
  gtsDash,
  gtsEscapeHtml,
  gtsGridIsLight,
  gtsGridOptions,
  gtsPillColumn,
  gtsServerPagedGridOptions,
  GtsGridActionsRenderer,
  type GtsGridAction,
  type GtsGridActionsParams,
} from './index';

interface Row {
  id: number;
  ativo: boolean;
}

describe('shared/grid config', () => {
  it('opções de cliente paginam e usam textos pt-BR com mensagem de vazio própria', () => {
    const opts = gtsGridOptions<Row>({ emptyMessage: 'Nada aqui.', pageSize: 20 });
    expect(opts.pagination).toBe(true);
    expect(opts.paginationPageSize).toBe(20);
    expect(opts.localeText?.['noRowsToShow']).toBe('Nada aqui.');
    expect(opts.localeText?.['page']).toBe(GTS_GRID_LOCALE_PT['page']);
  });

  it('opções paginadas pela API não paginam na grade e usam altura automática', () => {
    const opts = gtsServerPagedGridOptions<Row>({}, { rowHeight: 50 });
    expect(opts.pagination).toBe(false);
    expect(opts.domLayout).toBe('autoHeight');
    expect(opts.rowHeight).toBe(50);
    expect(GTS_GRID_SERVER_COL_DEF.sortable).toBe(true);
  });

  it('colunas acompanham o conteúdo em vez de cortar status, número e valores', () => {
    for (const opts of [gtsGridOptions<Row>(), gtsServerPagedGridOptions<Row>()]) {
      expect(opts.autoSizeStrategy).toMatchObject({
        type: 'fitCellContents',
        scaleUpToFitGridWidth: true,
        continuous: true,
      });
      expect(opts.suppressColumnVirtualisation).toBe(true);
    }
  });

  it('tema claro só no modo light (dark padrão)', () => {
    expect(gtsGridIsLight('light')).toBe(true);
    expect(gtsGridIsLight('dark')).toBe(false);
  });

  it('escapa HTML e troca vazio por travessão', () => {
    expect(gtsEscapeHtml('<a href="x">\'&')).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
    expect(gtsDash('  ')).toBe('—');
    expect(gtsDash(null)).toBe('—');
    expect(gtsDash('ok')).toBe('ok');
  });

  it('coluna de pill expõe o rótulo como valor (ordenação/filtro rápido)', () => {
    const col = gtsPillColumn<Row>('Status', (r) => gtsAtivoPill(r.ativo));
    const getter = col.valueGetter as (p: { data?: Row }) => string;
    expect(getter({ data: { id: 1, ativo: true } })).toBe('Ativo');
    expect(getter({ data: { id: 2, ativo: false } })).toBe('Inativo');
  });

  it('coluna de ações fica fixa à direita e sem ordenação', () => {
    const col = gtsActionsColumn<Row>({ actions: [] });
    expect(col.pinned).toBe('right');
    expect(col.sortable).toBe(false);
    expect(col.cellRenderer).toBe(GtsGridActionsRenderer);
  });
});

describe('GtsGridActionsRenderer', () => {
  function render(actions: GtsGridAction<Row>[]) {
    const fixture = TestBed.createComponent(GtsGridActionsRenderer<Row>);
    const params = {
      data: { id: 9, ativo: true },
      actions,
      rowLabel: (r: Row) => 'do item ' + r.id,
    } as unknown as ICellRendererParams<Row> & GtsGridActionsParams<Row>;
    fixture.componentInstance.agInit(params);
    fixture.detectChanges();
    return fixture;
  }

  const acao = (id: string, extra: Partial<GtsGridAction<Row>> = {}): GtsGridAction<Row> => ({
    id,
    icon: 'edit',
    label: id,
    run: vi.fn(),
    ...extra,
  });

  const abrir = (fixture: ReturnType<typeof render>): HTMLButtonElement[] => {
    fixture.nativeElement.querySelector('button.gts-act-btn').click();
    fixture.detectChanges();
    return Array.from(document.querySelectorAll<HTMLButtonElement>('button[mat-menu-item]'));
  };

  it('mostra só o ⋮ na linha, mesmo com uma ação', () => {
    for (const acoes of [[acao('Editar')], [acao('Saída', { variant: 'primary' }), acao('Recibo')]]) {
      const btns = render(acoes).nativeElement.querySelectorAll('button');
      expect(btns.length).toBe(1);
      expect(btns[0].getAttribute('aria-label')).toBe('Ações do item 9');
    }
  });

  it('o menu traz todas as ações visíveis e executa a escolhida com a linha', () => {
    const editar = acao('Editar');
    const itens = abrir(render([editar, acao('Excluir', { hidden: () => true }), acao('Ver')]));
    expect(itens.map((b) => b.textContent?.trim())).toEqual(['editEditar', 'editVer']);
    itens[0].click();
    expect(editar.run).toHaveBeenCalledWith({ id: 9, ativo: true });
  });

  it('respeita disabled e title por linha', () => {
    const [item] = abrir(
      render([acao('Excluir', { disabled: (r) => r.id === 9, title: (r) => 'Excluir o ' + r.id })]),
    );
    expect(item.disabled).toBe(true);
    expect(item.getAttribute('title')).toBe('Excluir o 9');
  });

  it('sem ação visível não mostra o ⋮', () => {
    const fixture = render([acao('Excluir', { hidden: () => true })]);
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('a coluna é estreita mesmo se a tela pedir outra largura', () => {
    const col = gtsActionsColumn<Row>({ actions: [acao('Editar')] }, { width: 236, maxWidth: 276 });
    expect([col.width, col.minWidth, col.maxWidth]).toEqual([88, 88, 88]);
  });
});
