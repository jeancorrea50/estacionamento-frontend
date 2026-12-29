import { TestBed } from '@angular/core/testing';
import type { ICellRendererParams } from 'ag-grid-community';
import { vi } from 'vitest';
import {
  GTS_GRID_LOCALE_PT,
  GTS_GRID_SERVER_COL_DEF,
  gtsAcoesResponsivas,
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
  function render(actions: GtsGridAction<Row>[], mode?: GtsGridActionsParams<Row>['mode']) {
    const fixture = TestBed.createComponent(GtsGridActionsRenderer<Row>);
    const params = {
      data: { id: 9, ativo: true },
      actions,
      mode,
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

  it('até 3 ações viram botões; ações ocultas não aparecem', () => {
    const editar = acao('Editar');
    const fixture = render([editar, acao('Excluir', { hidden: () => true }), acao('Ver')]);
    const botoes: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('button.gts-act-btn'),
    );
    expect(botoes.map((b) => b.getAttribute('aria-label'))).toEqual(['Editar', 'Ver']);
    botoes[0].click();
    expect(editar.run).toHaveBeenCalledWith({ id: 9, ativo: true });
  });

  it('respeita disabled por linha', () => {
    const fixture = render([acao('Excluir', { disabled: (r) => r.id === 9 })]);
    const btn: HTMLButtonElement = fixture.nativeElement.querySelector('button.gts-act-btn');
    expect(btn.disabled).toBe(true);
  });

  it('mais de 3 ações viram menu ⋮', () => {
    const fixture = render([acao('a'), acao('b'), acao('c'), acao('d')]);
    expect(fixture.componentInstance.useMenu).toBe(true);
    const btns = fixture.nativeElement.querySelectorAll('button.gts-act-btn');
    expect(btns.length).toBe(1);
    expect(btns[0].getAttribute('aria-label')).toBe('Ações do item 9');
  });

  it('botões de texto aparecem antes do menu ⋮ com as ações de overflow (padrão Movimentos)', () => {
    const fixture = render([
      acao('Saída', { display: 'text', variant: 'primary' }),
      acao('Recibo', { display: 'text' }),
      acao('Suspender', { overflow: true }),
    ]);
    const btns: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('button.gts-act-btn'),
    );
    expect(btns.map((b) => b.textContent?.trim())).toEqual(['Saída', 'Recibo', 'more_vert']);
    expect(btns[0].classList).toContain('gts-act-btn--primary');
    expect(fixture.componentInstance.menu.map((a) => a.id)).toEqual(['Suspender']);
  });

  it('usa o title da ação como dica quando informado', () => {
    const fixture = render([acao('Recibo', { display: 'text', title: (r) => 'Recibo do ' + r.id })]);
    const btn: HTMLButtonElement = fixture.nativeElement.querySelector('button.gts-act-btn');
    expect(btn.getAttribute('title')).toBe('Recibo do 9');
  });

  it('largura da coluna de ações comporta botões de texto e o ⋮', () => {
    const col = gtsActionsColumn<Row>({
      actions: [
        acao('Saída', { display: 'text' }),
        acao('Recibo', { display: 'text' }),
        acao('x', { overflow: true }),
      ],
    });
    expect(col.width).toBeGreaterThanOrEqual(170);
  });

  describe('no celular', () => {
    let estreita = true;
    const original = window.matchMedia;
    beforeEach(() => {
      estreita = true;
      window.matchMedia = (() => ({ matches: estreita })) as unknown as typeof window.matchMedia;
    });
    afterEach(() => (window.matchMedia = original));

    const acoes = () => [
      acao('Saída', { display: 'text', variant: 'primary' }),
      acao('Recibo', { display: 'text' }),
      acao('Suspender', { display: 'text', variant: 'warning' }),
    ];

    it('a coluna encolhe: ação principal como botão e as outras no ⋮, sem perder nenhuma', () => {
      const col = gtsActionsColumn<Row>({ actions: acoes() });
      expect(col.width).toBeLessThanOrEqual(130);

      const fixture = TestBed.createComponent(GtsGridActionsRenderer<Row>);
      fixture.componentInstance.agInit({
        data: { id: 9, ativo: true },
        ...col.cellRendererParams,
      });
      fixture.detectChanges();
      expect(fixture.componentInstance.inline.map((a) => a.id)).toEqual(['Saída']);
      expect(fixture.componentInstance.menu.map((a) => a.id)).toEqual(['Recibo', 'Suspender']);
    });

    it('largura fixada pela tela não vale no celular', () => {
      const fixa = { width: 236, minWidth: 236, maxWidth: 276 };
      const col = gtsActionsColumn<Row>({ actions: acoes() }, fixa);
      expect([col.minWidth, col.maxWidth]).toEqual([col.width, col.width]);
      expect(col.width).toBeLessThanOrEqual(130);

      estreita = false;
      expect(gtsActionsColumn<Row>({ actions: acoes() }, fixa)).toMatchObject(fixa);
    });

    it('ao girar para tela larga remonta a coluna inteira, uma vez só', () => {
      let defs = [{ field: 'id' }, gtsActionsColumn<Row>({ actions: acoes() })];
      const api = {
        getColumnDefs: () => defs,
        setGridOption: vi.fn((_: string, novas: typeof defs) => (defs = novas)),
      };
      const evento = { api } as unknown as Parameters<typeof gtsAcoesResponsivas>[0];

      gtsAcoesResponsivas(evento);
      expect(api.setGridOption).not.toHaveBeenCalled();

      estreita = false;
      gtsAcoesResponsivas(evento);
      gtsAcoesResponsivas(evento);
      expect(api.setGridOption).toHaveBeenCalledTimes(1);
      expect((defs[1] as { width: number }).width).toBeGreaterThan(200);
      expect(defs[0]).toEqual({ field: 'id' });
    });
  });
});
