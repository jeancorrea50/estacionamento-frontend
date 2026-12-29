import { Routes } from '@angular/router';
import { ConfiguracoesLayoutComponent } from './configuracoes-layout/configuracoes-layout.component';

export const CONFIGURACOES_ROUTES: Routes = [
  {
    path: '',
    component: ConfiguracoesLayoutComponent,
    children: [
      { path: '', redirectTo: 'parametros', pathMatch: 'full' },
      {
        path: 'parametros',
        loadComponent: () =>
          import('./pages/parametros-page/parametros-page.component').then(
            (m) => m.ParametrosPageComponent
          ),
      },
      {
        path: 'cameras',
        data: {
          cabecalho: {
            titulo: 'Câmeras',
            descricao: 'Câmeras e computadores que leem as placas do pátio.',
            icone: 'videocam',
          },
        },
        loadComponent: () =>
          import('./pages/cameras-page/cameras-page.component').then((m) => m.CamerasPageComponent),
      },
      {
        path: 'horario',
        redirectTo: '/app/gerenciamento/horario',
        pathMatch: 'full',
      },
      {
        path: 'usuarios',
        redirectTo: '/app/administracao/usuario',
        pathMatch: 'full',
      },
      {
        path: 'perfis',
        redirectTo: '/app/administracao/permissao',
        pathMatch: 'full',
      },
    ],
  },
];
