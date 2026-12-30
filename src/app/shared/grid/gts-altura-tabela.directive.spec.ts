import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GtsAlturaTabelaDirective } from './gts-altura-tabela.directive';
import { By } from '@angular/platform-browser';

@Component({
  standalone: true,
  imports: [GtsAlturaTabelaDirective],
  template: `<main>
    <div gtsAlturaTabela style="padding-bottom: 20px">
      <section style="padding-bottom: 8px"><div class="gts-grid--fill"></div><footer></footer></section>
    </div>
  </main>`,
})
class TelaComponent {}

describe('GtsAlturaTabelaDirective', () => {
  function montar(visivel: boolean, fimRodape = 0) {
    const fixture = TestBed.createComponent(TelaComponent);
    fixture.detectChanges();
    const no = fixture.debugElement.query(By.directive(GtsAlturaTabelaDirective));
    const el = no.nativeElement as HTMLElement;
    const tabela = el.querySelector('.gts-grid--fill') as HTMLElement;
    Object.defineProperty(tabela, 'offsetHeight', { value: visivel ? 200 : 0 });
    tabela.getBoundingClientRect = () => ({ top: 150, bottom: 350 }) as DOMRect;
    (el.querySelector('footer') as HTMLElement).getBoundingClientRect = () =>
      ({ bottom: fimRodape }) as DOMRect;
    (el.parentElement as HTMLElement).scrollTop = 50;
    no.injector.get(GtsAlturaTabelaDirective).medir();
    return el.style.getPropertyValue('--gts-topo');
  }

  it('soma o que há acima da tabela (com a tela rolada) e os espaços abaixo', () => {
    expect(montar(true)).toBe('228px');
  });

  it('conta a paginação abaixo da tabela, mas não um bloco grande de conteúdo', () => {
    expect(montar(true, 390)).toBe('268px');
    expect(montar(true, 700)).toBe('228px');
  });

  it('sem tabela visível deixa o valor padrão do CSS', () => {
    expect(montar(false)).toBe('');
  });
});
