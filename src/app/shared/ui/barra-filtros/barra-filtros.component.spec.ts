import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { BARRA_FILTROS } from './index';

@Component({
  standalone: true,
  imports: [...BARRA_FILTROS],
  template: `
    <app-barra-filtros (aplicar)="aplicar()">
      <input barraBusca aria-label="Busca" />
      <app-filtro rotulo="Período" icone="event" valor="01/12/2026" [fixo]="true" />
      <app-filtro rotulo="Status" icone="flag" [valor]="status()" (limpar)="status.set('')" />
      <app-filtro rotulo="Tipo" icone="category" [valor]="tipo()" (limpar)="tipo.set('')" />
      <app-barra-acao rotulo="Exportar" icone="download" (acionar)="exportar()" />
    </app-barra-filtros>
  `,
})
class TelaComponent {
  readonly status = signal('');
  readonly tipo = signal('');
  readonly aplicar = vi.fn();
  readonly exportar = vi.fn();
}

describe('BarraFiltrosComponent', () => {
  function criar(status = '', tipo = '') {
    const f = TestBed.createComponent(TelaComponent);
    const c = f.componentInstance;
    c.status.set(status);
    c.tipo.set(tipo);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const clicar = (seletor: string) => {
      el.querySelector<HTMLButtonElement>(seletor)!.click();
      f.detectChanges();
    };
    const etiquetas = () =>
      [...el.querySelectorAll('.barra-filtros__etiqueta')].map((e) => e.textContent!.replace(/\s*close\s*$/, '').trim());
    const aberto = () => !!el.querySelector('.barra-filtros__painel--aberto');
    return { f, c, el, clicar, etiquetas, aberto };
  }

  const FILTROS = '[aria-haspopup="dialog"]';

  it('mostra etiqueta só do que está filtrado; o fixo não conta nem pode ser removido', () => {
    const { el, etiquetas } = criar('Ativo');
    expect(etiquetas()).toEqual(['Período: 01/12/2026', 'Status: Ativo']);
    expect(el.querySelector('.barra-filtros__contador')!.textContent).toBe('1');
    expect(el.querySelectorAll('[title="Remover filtro"]').length).toBe(1);
    expect(el.querySelector('.barra-filtros__limpar')).toBeNull();
  });

  it('remover a etiqueta limpa aquele filtro e consulta de novo', () => {
    const { c, clicar, etiquetas } = criar('Ativo', 'Carreta');
    clicar('[aria-label="Remover filtro Status: Ativo"]');
    expect([c.status(), c.tipo()]).toEqual(['', 'Carreta']);
    expect(c.aplicar).toHaveBeenCalledOnce();
    expect(etiquetas()).toEqual(['Período: 01/12/2026', 'Tipo: Carreta']);
  });

  it('"Limpar tudo" limpa todos menos o fixo, com uma consulta só', () => {
    const { c, clicar, etiquetas } = criar('Ativo', 'Carreta');
    clicar('.barra-filtros__limpar');
    expect(etiquetas()).toEqual(['Período: 01/12/2026']);
    expect(c.aplicar).toHaveBeenCalledOnce();
  });

  it('com o painel aberto as etiquetas esperam; "Aplicar" consulta e fecha', () => {
    const { f, c, clicar, etiquetas, aberto } = criar();
    clicar(FILTROS);
    c.status.set('Ativo');
    f.detectChanges();
    expect([aberto(), etiquetas()]).toEqual([true, ['Período: 01/12/2026']]);
    clicar('.barra-filtros__botao--principal');
    expect([aberto(), etiquetas()]).toEqual([false, ['Período: 01/12/2026', 'Status: Ativo']]);
    expect(c.aplicar).toHaveBeenCalledOnce();
  });

  it('fechar com Esc só consulta se algo mudou', () => {
    const { f, c, clicar, aberto } = criar();
    const esc = () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      f.detectChanges();
    };
    clicar(FILTROS);
    esc();
    expect(aberto()).toBe(false);
    expect(c.aplicar).not.toHaveBeenCalled();
    clicar(FILTROS);
    c.tipo.set('Truck');
    f.detectChanges();
    esc();
    expect(c.aplicar).toHaveBeenCalledOnce();
  });

  it('a ação secundária aparece como ícone com rótulo e aciona a tela', () => {
    const { c, clicar } = criar();
    clicar('.barra-filtros__botao--acao[aria-label="Exportar"]');
    expect(c.exportar).toHaveBeenCalledOnce();
  });
});
