import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CabecalhoPaginaComponent } from './cabecalho-pagina.component';

@Component({
  standalone: true,
  imports: [CabecalhoPaginaComponent],
  template: `
    <app-cabecalho-pagina titulo="Permissões" descricao="Perfis de acesso." icone="badge">
      <button type="button" class="btn btn-primary">Novo perfil</button>
    </app-cabecalho-pagina>
  `,
})
class TelaComponent {}

describe('CabecalhoPaginaComponent', () => {
  it('mostra um único h1, a descrição e a ação principal da tela', () => {
    const f = TestBed.createComponent(TelaComponent);
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    const titulos = el.querySelectorAll('h1');
    expect(titulos.length).toBe(1);
    expect(titulos[0].textContent).toBe('Permissões');
    expect(el.querySelector('.cab__descricao')?.textContent).toBe('Perfis de acesso.');
    expect(el.querySelector('.cab__acoes button')?.textContent).toBe('Novo perfil');
  });
});
