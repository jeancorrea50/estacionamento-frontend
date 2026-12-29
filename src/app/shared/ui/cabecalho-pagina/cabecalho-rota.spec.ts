import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RouterOutlet, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { injectCabecalhoRota } from './cabecalho-rota';

@Component({
  imports: [RouterOutlet],
  template: `<b>{{ cab()?.titulo ?? 'sem título' }}</b><router-outlet />`,
})
class LayoutComponent {
  readonly cab = injectCabecalhoRota();
}

@Component({ template: '' })
class TelaComponent {}

describe('injectCabecalhoRota', () => {
  it('mostra o título da rota aberta e some quando a tela tem título próprio', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'g',
            component: LayoutComponent,
            children: [
              {
                path: 'auditoria',
                component: TelaComponent,
                data: { cabecalho: { titulo: 'Auditoria', descricao: '', icone: 'history' } },
              },
              { path: 'erros', component: TelaComponent },
            ],
          },
        ]),
      ],
    });
    const h = await RouterTestingHarness.create('/g/auditoria');
    h.detectChanges();
    expect(h.routeNativeElement?.querySelector('b')?.textContent).toBe('Auditoria');

    await h.navigateByUrl('/g/erros');
    h.detectChanges();
    expect(h.routeNativeElement?.querySelector('b')?.textContent).toBe('sem título');
  });
});
