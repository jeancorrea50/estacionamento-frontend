import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router, TitleStrategy, provideRouter } from '@angular/router';
import { AppTitleStrategy, rotuloDoMenuPorUrl } from './app-title.strategy';

@Component({ template: '' })
class VazioComponent {}

describe('AppTitleStrategy', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'app/cadastro/transportadoras/convites',
            component: VazioComponent,
            title: 'Convites de Transportadora',
          },
          { path: 'app/cadastro/motoristas', component: VazioComponent },
          { path: 'app/gerenciamento/bancoDados', component: VazioComponent },
          { path: 'sem-menu', component: VazioComponent },
        ]),
        { provide: TitleStrategy, useClass: AppTitleStrategy },
      ],
    });
  });

  it('usa o rótulo do menu como fallback quando a rota não tem title', () => {
    expect(rotuloDoMenuPorUrl('/app/gerenciamento/bancoDados?aba=conexoes')).toBe('Banco de dados');
    expect(rotuloDoMenuPorUrl('/rota/inexistente')).toBeNull();
  });

  it('não deixa o título de uma tela preso nas seguintes', async () => {
    const router = TestBed.inject(Router);
    const title = TestBed.inject(Title);

    await router.navigateByUrl('/app/cadastro/transportadoras/convites');
    expect(title.getTitle()).toBe('Convites de Transportadora · GTSistemas');

    await router.navigateByUrl('/app/cadastro/motoristas');
    expect(title.getTitle()).toBe('Motoristas · GTSistemas');

    await router.navigateByUrl('/app/gerenciamento/bancoDados');
    expect(title.getTitle()).toBe('Banco de dados · GTSistemas');

    await router.navigateByUrl('/sem-menu');
    expect(title.getTitle()).toBe('GTSistemas');
  });
});
