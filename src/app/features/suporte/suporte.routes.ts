import { Routes } from '@angular/router';

import { SUPORTE_LABEL } from './suporte-rotas';
import { sairDoFormularioGuard } from './suporte.guards';

export const SUPORTE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./layout/suporte-layout.component').then((m) => m.SuporteLayoutComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: SUPORTE_LABEL,
        loadComponent: () =>
          import('./pages/inicio/suporte-inicio-page.component').then(
            (m) => m.SuporteInicioPageComponent,
          ),
      },
      {
        path: 'novo',
        title: 'Abrir chamado',
        canDeactivate: [sairDoFormularioGuard],
        loadComponent: () =>
          import('./pages/novo/novo-chamado-page.component').then(
            (m) => m.NovoChamadoPageComponent,
          ),
      },
      {
        path: 'chamados',
        title: 'Meus chamados',
        loadComponent: () =>
          import('./pages/meus/meus-chamados-page.component').then(
            (m) => m.MeusChamadosPageComponent,
          ),
      },
      {
        path: 'chamados/:id',
        title: 'Acompanhar chamado',
        loadComponent: () =>
          import('./pages/acompanhar/acompanhar-chamado-page.component').then(
            (m) => m.AcompanharChamadoPageComponent,
          ),
      },
      { path: '**', redirectTo: '' },
    ],
  },
];
