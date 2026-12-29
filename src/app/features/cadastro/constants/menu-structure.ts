/**
 * Árvore FIXA da sidebar (fonte única de estrutura).
 * O login só filtra o que o usuário pode ver — não redefine hierarquia/ordem.
 */
import {
  BACKLOG_LABEL,
  BACKLOG_RELATORIO_LABEL,
  BACKLOG_RELATORIO_ROUTE,
  BACKLOG_ROUTE,
} from '../../backlog/backlog-rotas';
import {
  FATURAMENTO_ACORDOS_LABEL,
  FATURAMENTO_ACORDOS_ROUTE,
  FATURAMENTO_CONFIG_LABEL,
  FATURAMENTO_CONFIG_ROUTE,
  FATURAMENTO_RELATORIO_LABEL,
  FATURAMENTO_RELATORIO_ROUTE,
  FATURAMENTO_ROUTE,
  FINANCEIRO_ROUTE,
  PAGAMENTOS_RELATORIO_LABEL,
  PAGAMENTOS_RELATORIO_ROUTE,
  PAGAMENTOS_ROUTE,
} from '../../financeiro/faturamento-rotas';
import {
  CADASTRO_MOTORISTAS_ROUTE,
  CADASTRO_RESPONSAVEIS_FATURAMENTO_LABEL,
  CADASTRO_RESPONSAVEIS_FATURAMENTO_ROUTE,
  CADASTRO_ROUTE,
  CADASTRO_TRANSPORTADORAS_CONVITES_LABEL,
  CADASTRO_TRANSPORTADORAS_CONVITES_ROUTE,
  CADASTRO_TRANSPORTADORAS_RELATORIO_LABEL,
  CADASTRO_TRANSPORTADORAS_RELATORIO_ROUTE,
  CADASTRO_TRANSPORTADORAS_ROUTE,
  CADASTRO_VEICULOS_ROUTE,
} from '../cadastro-rotas';
import {
  PATIO_ENTRADA_SAIDA_ROUTE,
  PATIO_MOVIMENTACOES_RELATORIO_LABEL,
  PATIO_MOVIMENTACOES_RELATORIO_ROUTE,
  PATIO_MOVIMENTACOES_ROUTE,
  PATIO_ROUTE,
} from '../../patio/patio-rotas';
import {
  AGENDAMENTO_LABEL,
  AGENDAMENTO_PAINEL_LABEL,
  AGENDAMENTO_PAINEL_ROUTE,
  AGENDAMENTO_ROUTE,
  AGENDAR_LABEL,
  AGENDAR_ROUTE,
  DESTINACAO_LABEL,
  DESTINACAO_ROUTE,
  JANELAS_LABEL,
  JANELAS_ROUTE,
} from '../../agendamento/agendamento-rotas';

import {
  ADMINISTRACAO_ROUTE,
  ADMINISTRACAO_USUARIO_ROUTE,
  ADMINISTRACAO_PERMISSAO_ROUTE,
} from '../../administracao/administracao-rotas';
import { ECOSSISTEMA_LABEL, ECOSSISTEMA_ROUTE } from '../../ecossistema/ecossistema-rotas';
import { QUALIDADE_LABEL, QUALIDADE_ROUTE } from '../../qualidade/qualidade-rotas';
import {
  REDE_CREDENCIADA_LABEL,
  REDE_CREDENCIADA_ROUTE,
} from '../../rede-credenciada/rede-credenciada-rotas';

export interface MenuSubItem {
  id: string;
  label: string;
  route: string;
  children?: MenuSubItem[];
}

export interface MenuNode {
  id: string;
  label: string;
  route: string;
  icon: string;
  children?: MenuSubItem[];
}

/** Estrutura completa e fixa do menu lateral. */
export const MENU_STRUCTURE: MenuNode[] = [
  {
    id: 'menu-patio',
    label: 'Pátio',
    route: PATIO_ROUTE,
    icon: 'local_parking',
    children: [
      {
        id: 'sub-movimentacoes',
        label: 'Movimentações',
        route: PATIO_MOVIMENTACOES_ROUTE,
        children: [
          {
            id: 'sub-movimentacoes-relatorio',
            label: PATIO_MOVIMENTACOES_RELATORIO_LABEL,
            route: PATIO_MOVIMENTACOES_RELATORIO_ROUTE,
          },
        ],
      },
      { id: 'sub-entrada-saida', label: 'Entrada e Saída', route: PATIO_ENTRADA_SAIDA_ROUTE },
      {
        id: 'sub-agendamentos',
        label: AGENDAMENTO_LABEL,
        route: AGENDAMENTO_ROUTE,
        children: [
          {
            id: 'sub-agendamentos-painel',
            label: AGENDAMENTO_PAINEL_LABEL,
            route: AGENDAMENTO_PAINEL_ROUTE,
          },
          { id: 'sub-agendamentos-janelas', label: JANELAS_LABEL, route: JANELAS_ROUTE },
          {
            id: 'sub-agendamentos-destinacao',
            label: DESTINACAO_LABEL,
            route: DESTINACAO_ROUTE,
          },
        ],
      },
    ],
  },
  {
    id: 'menu-agendar',
    label: AGENDAR_LABEL,
    route: AGENDAR_ROUTE,
    icon: 'event_available',
  },
  {
    id: 'menu-rede-credenciada',
    label: REDE_CREDENCIADA_LABEL,
    route: REDE_CREDENCIADA_ROUTE,
    icon: 'map',
  },
  {
    id: 'menu-financeiro',
    label: 'Financeiro',
    route: FINANCEIRO_ROUTE,
    icon: 'payments',
    children: [
      {
        id: 'sub-faturamento',
        label: 'Faturamento',
        route: FATURAMENTO_ROUTE,
        children: [
          {
            id: 'sub-faturamento-cobranca',
            label: FATURAMENTO_CONFIG_LABEL,
            route: FATURAMENTO_CONFIG_ROUTE,
          },
          {
            id: 'sub-faturamento-acordos',
            label: FATURAMENTO_ACORDOS_LABEL,
            route: FATURAMENTO_ACORDOS_ROUTE,
          },
          {
            id: 'sub-faturamento-relatorio',
            label: FATURAMENTO_RELATORIO_LABEL,
            route: FATURAMENTO_RELATORIO_ROUTE,
          },
        ],
      },
      {
        id: 'sub-pagamentos',
        label: 'Pagamento',
        route: PAGAMENTOS_ROUTE,
        children: [
          {
            id: 'sub-pagamentos-relatorio',
            label: PAGAMENTOS_RELATORIO_LABEL,
            route: PAGAMENTOS_RELATORIO_ROUTE,
          },
        ],
      },
    ],
  },
  {
    id: 'menu-cadastro',
    label: 'Cadastro',
    route: CADASTRO_ROUTE,
    icon: 'local_shipping',
    children: [
      { id: 'sub-veiculos', label: 'Veículo', route: CADASTRO_VEICULOS_ROUTE },
      { id: 'sub-motoristas', label: 'Motorista', route: CADASTRO_MOTORISTAS_ROUTE },
      {
        id: 'sub-transportadoras',
        label: 'Transportadora',
        route: CADASTRO_TRANSPORTADORAS_ROUTE,
        children: [
          {
            id: 'sub-transportadoras-convites',
            label: CADASTRO_TRANSPORTADORAS_CONVITES_LABEL,
            route: CADASTRO_TRANSPORTADORAS_CONVITES_ROUTE,
          },
          {
            id: 'sub-transportadoras-relatorio',
            label: CADASTRO_TRANSPORTADORAS_RELATORIO_LABEL,
            route: CADASTRO_TRANSPORTADORAS_RELATORIO_ROUTE,
          },
        ],
      },
      {
        id: 'sub-responsaveis-faturamento',
        label: CADASTRO_RESPONSAVEIS_FATURAMENTO_LABEL,
        route: CADASTRO_RESPONSAVEIS_FATURAMENTO_ROUTE,
      },
    ],
  },
  {
    id: 'menu-administracao',
    label: 'Administração',
    route: ADMINISTRACAO_ROUTE,
    icon: 'manage_accounts',
    children: [
      { id: 'sub-usuario', label: 'Usuário', route: ADMINISTRACAO_USUARIO_ROUTE },
      { id: 'sub-permissao', label: 'Permissão', route: ADMINISTRACAO_PERMISSAO_ROUTE },
      { id: 'sub-ecossistema', label: ECOSSISTEMA_LABEL, route: ECOSSISTEMA_ROUTE },
      { id: 'sub-qualidade', label: QUALIDADE_LABEL, route: QUALIDADE_ROUTE },
      { id: 'sub-backlog', label: BACKLOG_LABEL, route: BACKLOG_ROUTE },
      { id: 'sub-backlog-relatorio', label: BACKLOG_RELATORIO_LABEL, route: BACKLOG_RELATORIO_ROUTE },
    ],
  },
  {
    id: 'menu-gerenciamento',
    label: 'Gerenciamento',
    route: '/app/gerenciamento',
    icon: 'admin_panel_settings',
    children: [
      { id: 'sub-menu', label: 'Menu', route: '/app/gerenciamento/menu' },
      { id: 'sub-banco-dados', label: 'Banco de dados', route: '/app/gerenciamento/bancoDados' },
      { id: 'sub-auditoria', label: 'Auditoria', route: '/app/gerenciamento/auditoria' },
      { id: 'sub-erros', label: 'Monitor de erros', route: '/app/gerenciamento/erros' },
      { id: 'sub-estacionamento', label: 'Estacionamento', route: '/app/gerenciamento/estacionamento' },
      { id: 'sub-horario', label: 'Horário', route: '/app/gerenciamento/horario' },
      { id: 'sub-custos', label: 'Custos gerenciais', route: '/app/gerenciamento/custos' },
    ],
  },
  {
    id: 'menu-configuracoes',
    label: 'Configurações',
    route: '/app/configuracoes',
    icon: 'settings',
    children: [
      { id: 'sub-parametros', label: 'Parâmetros', route: '/app/configuracoes/parametros' },
      { id: 'sub-cameras', label: 'Câmeras', route: '/app/configuracoes/cameras' },
    ],
  },
];

function collectSubMenuIds(subs: MenuSubItem[], ids: string[]): void {
  for (const sub of subs) {
    ids.push(sub.id);
    if (sub.children?.length) {
      collectSubMenuIds(sub.children, ids);
    }
  }
}

/** Todos os nós (menu ou submenu) que podem ter permissões vinculadas. */
export function getAllMenuNodeIds(): string[] {
  const ids: string[] = [];
  for (const node of MENU_STRUCTURE) {
    if (node.children?.length) {
      collectSubMenuIds(node.children, ids);
    } else {
      ids.push(node.id);
    }
  }
  return ids;
}
