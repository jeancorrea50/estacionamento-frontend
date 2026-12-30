import { DestroyRef, Directive, ElementRef, NgZone, afterNextRender, inject } from '@angular/core';

/** Tabelas que vão até o fim da tela (mesmos seletores das regras de altura em gts-grid.css). */
const TABELAS =
  '.trn-list-table-card:not(.ag-list-card), .cvl-table-card, .usuarios-data-card, .historico-card, .rel-results-card, .cfg-data-card, .gts-grid--fill';

/** Rodapé que segue a tabela (paginação, totais). Bloco maior que isso é conteúdo e fica para a rolagem. */
const RODAPE_MAX_PX = 120;

/**
 * Informa ao CSS (`--gts-topo`) quanto a tela ocupa acima e abaixo da tabela principal, para ela
 * usar toda a altura livre. Medido porque muda por tela (indicadores), largura e etiquetas de filtro.
 */
@Directive({ selector: '[gtsAlturaTabela]', standalone: true })
export class GtsAlturaTabelaDirective {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const zone = inject(NgZone);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      zone.runOutsideAngular(() => {
        const ro = new ResizeObserver(() => this.medir());
        ro.observe(this.el);
        destroyRef.onDestroy(() => ro.disconnect());
      });
    });
  }

  /** Só depende da posição da tabela, não da altura dela: ajustar a altura não provoca nova medida. */
  medir(): void {
    const tabela = Array.from(this.el.querySelectorAll<HTMLElement>(TABELAS)).find(
      (t) => t.offsetHeight > 0,
    );
    if (!tabela) {
      this.el.style.removeProperty('--gts-topo');
      return;
    }
    const rolado = this.el.parentElement?.scrollTop ?? 0;
    let topo = tabela.getBoundingClientRect().top + rolado;
    for (let no = tabela; no !== this.el && no.parentElement; no = no.parentElement) {
      const estilo = getComputedStyle(no.parentElement);
      topo += (parseFloat(estilo.paddingBottom) || 0) + (parseFloat(estilo.borderBottomWidth) || 0);
      topo += alturaRodape(no);
    }
    this.el.style.setProperty('--gts-topo', `${Math.ceil(topo)}px`);
  }
}

function alturaRodape(no: HTMLElement): number {
  const ultimo = no.parentElement?.lastElementChild;
  if (!ultimo || ultimo === no) return 0;
  const altura = ultimo.getBoundingClientRect().bottom - no.getBoundingClientRect().bottom;
  return altura > 0 && altura <= RODAPE_MAX_PX ? altura : 0;
}
