import { Routes } from '@angular/router';
import { GerenciamentoLayoutComponent } from './gerenciamento-layout/gerenciamento-layout.component';
import { adminRoleGuard } from '../../core/guards/admin-role.guard';

export const GERENCIAMENTO_ROUTES: Routes = [
  /**
   * Fora do adminRoleGuard: o perfil Estacionamento tem este item no menu de login.
   * Novo/Editar continuam em `/app/cadastro/estacionamento/...`.
   */
  {
    path: 'estacionamento',
    loadComponent: () =>
      import('../cadastro/estacionamento-layout.component').then(
        (m) => m.EstacionamentoLayoutComponent
      ),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('../cadastro/pages/estacionamento-list/estacionamento-list.component').then(
            (m) => m.EstacionamentoListComponent
          ),
      },
    ],
  },
  {
    path: '',
    component: GerenciamentoLayoutComponent,
    canActivate: [adminRoleGuard],
    canActivateChild: [adminRoleGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'menu',
      },
      { path: 'permissoes', redirectTo: '/app/administracao/permissao', pathMatch: 'full' },
      { path: 'admin', redirectTo: 'menu', pathMatch: 'full' },
      {
        path: 'menu',
        data: {
          cabecalho: {
            titulo: 'Menu',
            descricao: 'Ordem, visibilidade e permissões dos itens do menu.',
            icone: 'menu',
          },
        },
        loadComponent: () =>
          import('./pages/menu-admin-page/menu-admin-page.component').then(
            (m) => m.MenuAdminPageComponent
          ),
      },
      {
        path: 'perfil',
        redirectTo: '/app/administracao/permissao',
        pathMatch: 'full',
      },
      {
        path: 'bancoDados',
        data: {
          cabecalho: {
            titulo: 'Banco de dados',
            descricao: 'Servidores, conexões, migrations e backups.',
            icone: 'database',
          },
        },
        loadComponent: () =>
          import('./pages/banco-dados-page/banco-dados-page.component').then(
            (m) => m.BancoDadosPageComponent
          ),
      },
      {
        path: 'auditoria',
        data: {
          cabecalho: {
            titulo: 'Auditoria',
            descricao: 'Quem alterou o quê e quando.',
            icone: 'history',
          },
        },
        loadComponent: () =>
          import('./pages/auditoria-page/auditoria-page.component').then(
            (m) => m.AuditoriaPageComponent
          ),
      },
      {
        path: 'erros',
        loadComponent: () =>
          import('./pages/erros-page/erros-page.component').then(
            (m) => m.ErrosPageComponent
          ),
      },
      {
        path: 'banco-dados',
        redirectTo: 'bancoDados',
        pathMatch: 'full',
      },
      {
        path: 'horario',
        loadComponent: () =>
          import('../configuracoes/pages/horario-page/horario-page.component').then(
            (m) => m.HorarioPageComponent
          ),
      },
      {
        path: 'custos',
        loadComponent: () =>
          import('./pages/custos-gerenciais-page/custos-gerenciais-page.component').then(
            (m) => m.CustosGerenciaisPageComponent
          ),
      },
    ],
  },
];
