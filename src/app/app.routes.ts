import { Routes } from '@angular/router';
import { LOGIN_ROUTES } from './features/login/login.routes';
import { CONFIGURACOES_ROUTES } from './features/configuracoes/configuracoes.routes';
import { GERENCIAMENTO_ROUTES } from './features/gerenciamento/gerenciamento.routes';
import { DASHBOARD_ROUTES } from './features/dashboard/dashboard.routes';
import { MOVIMENTOS_ROUTES } from './features/movimentos/movimentos.routes';
import { PATIO_ROUTES } from './features/patio/patio.routes';
import {
	PATIO_ENTRADA_SAIDA_PATH,
} from './features/patio/patio-rotas';
import { RELATORIOS_ROUTES } from './features/relatorios/relatorios.routes';
import { FINANCEIRO_APP_ROUTES } from './features/financeiro/financeiro.routes';
import {
	FATURAMENTO_CONFIG_PATH,
	FATURAMENTO_TABS,
	PAGAMENTOS_PATH,
} from './features/financeiro/faturamento-rotas';
import { CADASTRO_ROUTES } from './features/cadastro/cadastro.routes';
import { CadastroLayoutComponent } from './features/cadastro/cadastro-layout.component';
import {
	AGENDAMENTO_ROUTES,
	AGENDAR_ROUTES,
} from './features/agendamento/agendamento.routes';

import {
	BACKLOG_LABEL,
	BACKLOG_PATH,
	BACKLOG_RELATORIO_LABEL,
	BACKLOG_RELATORIO_PATH,
} from './features/backlog/backlog-rotas';
import { ADMINISTRACAO_ROUTES } from './features/administracao/administracao.routes';
import { REDE_CREDENCIADA_ROUTES } from './features/rede-credenciada/rede-credenciada.routes';
import { SUPORTE_PATH } from './features/suporte/suporte-rotas';
import { backlogOuSuporteGuard, suporteGuard } from './features/suporte/suporte.guards';
import { authGuard } from './core/guards/auth.guard';
import { redirectAuthenticatedToAppGuard } from './core/guards/redirect-authenticated.guard';
import { routeAccessGuard } from './core/guards/route-access.guard';
import { patioObrigatorioGuard } from './core/guards/patio-obrigatorio.guard';
import { MainLayoutComponent } from './core/layout/main-layout.component';

export const routes: Routes = [
	// Convite público multi-step (API /public/convite-transportadora)
	{
		path: 'convite/transportadora/:token',
		loadComponent: () =>
			import('./features/convite/pages/convite-transportadora-page/convite-transportadora-page.component').then(
				(m) => m.ConviteTransportadoraPageComponent
			),
	},
	// Alias legado do onboarding público
	{
		path: 'cadastro-transportadora/:token',
		loadComponent: () =>
			import('./features/convite/pages/convite-transportadora-page/convite-transportadora-page.component').then(
				(m) => m.ConviteTransportadoraPageComponent
			),
	},
	// Link da troca de e-mail (Meu perfil): público e fora do redirect de logados,
	// porque quem abre o link costuma estar logado no mesmo navegador.
	{
		path: 'auth/confirmar-troca-email',
		loadComponent: () =>
			import('./features/login/pages/confirmar-troca-email-page/confirmar-troca-email-page.component').then(
				(m) => m.ConfirmarTrocaEmailPageComponent
			),
	},

	// 1. ROTA RAIZ: se autenticado → /app/dashboard; senão → login
	{
		path: '',
		canActivate: [redirectAuthenticatedToAppGuard],
		children: LOGIN_ROUTES,
	},

	// Central de Suporte: onde o cliente abre e acompanha chamados, separada do sistema
	{
		path: SUPORTE_PATH,
		canActivate: [suporteGuard],
		loadChildren: () => import('./features/suporte/suporte.routes').then((m) => m.SUPORTE_ROUTES),
	},

	// LAYOUT PRINCIPAL (Dashboard, Entrada e Saída, Relatórios, Financeiro, Configurações)
	// Layout Component renderiza sidebar + router-outlet
	{
		path: 'app',
		component: MainLayoutComponent,
		canActivate: [authGuard],
		canActivateChild: [routeAccessGuard, patioObrigatorioGuard],
		children: [
			// Início vazio (padrão pós-login — sem abrir menu)
			{
				path: 'inicio',
				loadComponent: () =>
					import('./features/home/home-blank-page.component').then((m) => m.HomeBlankPageComponent),
			},
			// DASHBOARD
			{
				path: 'dashboard',
				children: DASHBOARD_ROUTES
			},
			// Legado: aliases antigos → módulo Pátio
			{
				path: 'movimento',
				redirectTo: `patio/${PATIO_ENTRADA_SAIDA_PATH}`,
				pathMatch: 'full',
			},
			{
				path: 'entrada-saida',
				redirectTo: `patio/${PATIO_ENTRADA_SAIDA_PATH}`,
				pathMatch: 'full',
			},
			{
				path: 'relatorio',
				redirectTo: 'relatorios',
				pathMatch: 'full',
			},
			// 3. PÁTIO (`/app/patio/movimentacoes` e `/app/patio/entrada-saida`)
			{
				path: 'patio',
				children: PATIO_ROUTES,
			},
			// Legado: `/app/movimentos/*` → `/app/patio/*`
			{
				path: 'movimentos',
				children: MOVIMENTOS_ROUTES,
			},
			// 4. RELATÓRIOS
			{
				path: 'relatorios',
				children: RELATORIOS_ROUTES
			},
			// 5. FINANCEIRO (`/app/financeiro/faturamento/{aba}` e `/app/financeiro/pagamentos`)
			{
				path: 'financeiro',
				children: FINANCEIRO_APP_ROUTES
			},
			/** Legado: `/app/agendamento/*` → canônicos (`/app/patio/agendamentos` ou `/app/agendar`). */
			{
				path: 'agendamento',
				children: AGENDAMENTO_ROUTES,
			},
			// Agendar (menu próprio; claims `agendar.*`)
			{
				path: 'agendar',
				children: AGENDAR_ROUTES,
			},
			// 5b2. REDE CREDENCIADA (mapa de estacionamentos)
			{
				path: 'rede-credenciada',
				children: REDE_CREDENCIADA_ROUTES,
			},
			// 5c. ADMINISTRAÇÃO
			{
				path: 'administracao',
				children: ADMINISTRACAO_ROUTES,
			},
			// Legado: /app/faturamento → /app/financeiro/faturamento
			{
				path: 'faturamento',
				pathMatch: 'full',
				redirectTo: 'financeiro/faturamento',
			},
			...FATURAMENTO_TABS.map((t) => ({
				path: `faturamento/${t.path}`,
				pathMatch: 'full' as const,
				redirectTo: `financeiro/faturamento/${t.path}`,
			})),
			{
				path: 'faturamento/recebimentos',
				pathMatch: 'full',
				redirectTo: `financeiro/${PAGAMENTOS_PATH}`,
			},
			{
				path: 'faturamento/config-cobranca',
				pathMatch: 'full',
				redirectTo: `financeiro/faturamento/${FATURAMENTO_CONFIG_PATH}`,
			},
			{
				path: 'faturamento/configuracao-cobranca',
				pathMatch: 'full',
				redirectTo: `financeiro/faturamento/${FATURAMENTO_CONFIG_PATH}`,
			},
			{
				path: `faturamento/${FATURAMENTO_CONFIG_PATH}`,
				pathMatch: 'full',
				redirectTo: `financeiro/faturamento/${FATURAMENTO_CONFIG_PATH}`,
			},
			{
				path: 'financeiro/faturamento/recebimentos',
				pathMatch: 'full',
				redirectTo: `financeiro/${PAGAMENTOS_PATH}`,
			},
			{
				path: 'financeiro/recebimentos',
				pathMatch: 'full',
				redirectTo: `financeiro/${PAGAMENTOS_PATH}`,
			},
			{
				path: 'financeiro/pagamentos',
				pathMatch: 'full',
				redirectTo: `financeiro/${PAGAMENTOS_PATH}`,
			},
			// 6. CONFIGURAÇÕES
			{
				path: 'configuracoes',
				children: CONFIGURACOES_ROUTES
			},
			// Legado / bookmark: /app/usuarios → Administração
			{
				path: 'usuarios',
				redirectTo: 'administracao/usuario',
				pathMatch: 'full',
			},
			// 7. GERENCIAMENTO
			{
				path: 'gerenciamento',
				children: GERENCIAMENTO_ROUTES
			},
			// 8. CADASTRO
			{
				path: 'cadastro',
				component: CadastroLayoutComponent,
				children: CADASTRO_ROUTES
			},
			// Meu perfil: dados do próprio usuário (fora do menu; aberto pelo menu do usuário, sem pátio)
			{
				path: 'perfil',
				loadComponent: () =>
					import('./features/perfil/meu-perfil-page.component').then((m) => m.MeuPerfilPageComponent),
				title: 'Meu perfil',
			},
			// Backlog: gestão dos chamados; quem não tem o menu é levado para a Central de Suporte
			{
				path: BACKLOG_PATH,
				canActivate: [backlogOuSuporteGuard],
				loadComponent: () =>
					import('./features/backlog/pages/backlog-page/backlog-page.component').then(
						(m) => m.BacklogPageComponent
					),
				title: BACKLOG_LABEL,
			},
			{
				path: BACKLOG_RELATORIO_PATH,
				loadComponent: () =>
					import('./features/backlog/pages/backlog-relatorio-page/backlog-relatorio-page.component').then(
						(m) => m.BacklogRelatorioPageComponent
					),
				title: BACKLOG_RELATORIO_LABEL,
			},
			// Redirecionar /app para tela inicial vazia
			{
				path: '',
				redirectTo: 'inicio',
				pathMatch: 'full'
			}
		]
	},

	// future routes can be added here
];
