import { MENU_STRUCTURE, type MenuSubItem } from '../../cadastro/constants/menu-structure';
import {
  CADASTRO_ESTACIONAMENTOS_ROUTE,
  CADASTRO_MOTORISTAS_ROUTE,
  CADASTRO_ROUTE,
  CADASTRO_TRANSPORTADORAS_RELATORIO_ROUTE,
  CADASTRO_TRANSPORTADORAS_ROUTE,
  CADASTRO_VEICULOS_ROUTE,
} from '../../cadastro/cadastro-rotas';
import { normalizeLegacyAppRoute } from '../../../core/utils/app-route-normalizer';
import {
  FATURAMENTO_ACORDOS_ROUTE,
  FATURAMENTO_CONFIG_ROUTE,
  FATURAMENTO_RELATORIO_ROUTE,
  FATURAMENTO_ROUTE,
  FATURAMENTO_TABS,
  FINANCEIRO_ROUTE,
  PAGAMENTOS_RELATORIO_ROUTE,
  PAGAMENTOS_ROUTE,
} from '../../financeiro/faturamento-rotas';
import {
  PATIO_ENTRADA_SAIDA_ROUTE,
  PATIO_MOVIMENTACOES_RELATORIO_ROUTE,
  PATIO_MOVIMENTACOES_ROUTE,
  PATIO_ROUTE,
} from '../../patio/patio-rotas';
import { REDE_CREDENCIADA_ROUTE } from '../../rede-credenciada/rede-credenciada-rotas';

function norm(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Sinônimos comuns entre API (descricao) e rotas reais do front.
 * Evita que `rota: null` vire `/app` e todos os itens caiam no dashboard.
 */
const ALIAS_NOME_PARA_ROTA: Record<string, string> = {
  dashbord: '/app/dashboard',
  dashboard: '/app/dashboard',
  patio: PATIO_ROUTE,
  movimentacoes: PATIO_MOVIMENTACOES_ROUTE,
  movimentos: PATIO_MOVIMENTACOES_ROUTE,
  'entrada e saida': PATIO_ENTRADA_SAIDA_ROUTE,
  entradaesaida: PATIO_ENTRADA_SAIDA_ROUTE,
  'entrada e saída': PATIO_ENTRADA_SAIDA_ROUTE,
  /** API costuma mandar singular; rota de portaria */
  movimento: PATIO_ENTRADA_SAIDA_ROUTE,
  /**
   * "Relatório" sozinho é ambíguo (pátio/cadastro/faturamento/pagamento).
   * Sem rota do pai, NÃO mapear para `/app/relatorios` — use `resolveRelatorioUnderParent`.
   */
  financeiro: FINANCEIRO_ROUTE,
  faturamento: FATURAMENTO_ROUTE,
  pagamentos: PAGAMENTOS_ROUTE,
  pagamento: PAGAMENTOS_ROUTE,
  /** Abas de Faturamento (API pode mandar apenas a descrição do submenu). */
  'visao geral': `${FATURAMENTO_ROUTE}/visao-geral`,
  fechamentos: `${FATURAMENTO_ROUTE}/fechamentos`,
  recebimentos: PAGAMENTOS_ROUTE,
  inadimplencia: `${FATURAMENTO_ROUTE}/inadimplencia`,
  faturas: `${FATURAMENTO_ROUTE}/faturas`,
  /** Submenu Relatório de faturamento (sidebar, abaixo de Cobrança) — não confundir com `/app/relatorios`. */
  'relatorio de faturamento': FATURAMENTO_RELATORIO_ROUTE,
  'relatorio faturamento': FATURAMENTO_RELATORIO_ROUTE,
  'relatorio de pagamentos': PAGAMENTOS_RELATORIO_ROUTE,
  'relatorio pagamentos': PAGAMENTOS_RELATORIO_ROUTE,
  'relatorio de pagamento': PAGAMENTOS_RELATORIO_ROUTE,
  'relatorio pagamento': PAGAMENTOS_RELATORIO_ROUTE,
  'relatorio de transportadoras': CADASTRO_TRANSPORTADORAS_RELATORIO_ROUTE,
  'relatorio transportadoras': CADASTRO_TRANSPORTADORAS_RELATORIO_ROUTE,
  'relatorio de movimentacoes': PATIO_MOVIMENTACOES_RELATORIO_ROUTE,
  'relatorio movimentacoes': PATIO_MOVIMENTACOES_RELATORIO_ROUTE,
  cobranca: FATURAMENTO_CONFIG_ROUTE,
  'configuracoes de cobranca': FATURAMENTO_CONFIG_ROUTE,
  'config cobranca': FATURAMENTO_CONFIG_ROUTE,
  'configuracao de cobranca': FATURAMENTO_CONFIG_ROUTE,
  'configuracao cobranca': FATURAMENTO_CONFIG_ROUTE,
  configuracao: FATURAMENTO_CONFIG_ROUTE,
  'configuracoes de cobrança': FATURAMENTO_CONFIG_ROUTE,
  acordos: FATURAMENTO_ACORDOS_ROUTE,
  acordo: FATURAMENTO_ACORDOS_ROUTE,
  configuracoes: '/app/configuracoes',
  cadastros: '/app/cadastro',
  cadastro: '/app/cadastro',
  gerenciamento: '/app/gerenciamento',
  transportadora: CADASTRO_TRANSPORTADORAS_ROUTE,
  transportadoras: CADASTRO_TRANSPORTADORAS_ROUTE,
  veiculo: CADASTRO_VEICULOS_ROUTE,
  veiculos: CADASTRO_VEICULOS_ROUTE,
  motorista: CADASTRO_MOTORISTAS_ROUTE,
  motoristas: CADASTRO_MOTORISTAS_ROUTE,
  estacionamento: '/app/gerenciamento/estacionamento',
  estacionamentos: '/app/gerenciamento/estacionamento',
  usuario: '/app/administracao/usuario',
  usuarios: '/app/administracao/usuario',
  horario: '/app/gerenciamento/horario',
  'fuso horario': '/app/gerenciamento/horario',
  fusohorario: '/app/gerenciamento/horario',
  parametros: '/app/configuracoes/parametros',
  parametro: '/app/configuracoes/parametros',
  cameras: '/app/configuracoes/cameras',
  camera: '/app/configuracoes/cameras',
  /** Submódulo "menu" na API ≈ tela Menu em Gerenciamento */
  menu: '/app/gerenciamento/menu',
  /** Submódulo "permissao" ≈ CRUD de roles em Administração */
  permissao: '/app/administracao/permissao',
  permissoes: '/app/administracao/permissao',
  /** Alias legado / API — gestão de usuários em Administração */
  acessos: '/app/administracao/usuario',
  admin: '/app/gerenciamento/menu',
  administracao: '/app/administracao',
  ecossistema: '/app/administracao/ecossistema',
  'mapa funcional': '/app/administracao/ecossistema',
  /** Alias legado — redireciona para Permissão */
  perfil: '/app/administracao/permissao',
  bancodados: '/app/gerenciamento/bancoDados',
  'banco de dados': '/app/gerenciamento/bancoDados',
  'banco de dado': '/app/gerenciamento/bancoDados',
  'banco dados': '/app/gerenciamento/bancoDados',
  auditoria: '/app/gerenciamento/auditoria',
  'auditoria logs': '/app/gerenciamento/auditoria',
  logs: '/app/gerenciamento/auditoria',
  custos: '/app/gerenciamento/custos',
  'custos gerenciais': '/app/gerenciamento/custos',
  custogerencial: '/app/gerenciamento/custos',
  'custo gerencial': '/app/gerenciamento/custos',
  erros: '/app/gerenciamento/erros',
  'monitor de erros': '/app/gerenciamento/erros',
  'erros do sistema': '/app/gerenciamento/erros',
  /** Pátio → Agendamentos (pasta) / Painel / Janelas; menu raiz Agendar. */
  agendamento: '/app/patio/agendamentos',
  agendamentos: '/app/patio/agendamentos',
  painel: '/app/patio/agendamentos/painel',
  'painel de agendamentos': '/app/patio/agendamentos/painel',
  janelas: '/app/patio/agendamentos/janelas',
  janela: '/app/patio/agendamentos/janelas',
  'janelas de agendamento': '/app/patio/agendamentos/janelas',
  destinacao: '/app/patio/agendamentos/destinacao',
  'destinar vaga': '/app/patio/agendamentos/destinacao',
  'destinar vagas': '/app/patio/agendamentos/destinacao',
  'destinacao lab': '/app/patio/agendamentos/destinacao',
  'destinação lab': '/app/patio/agendamentos/destinacao',
  'destinacao-lab': '/app/patio/agendamentos/destinacao',
  'destinacao dashboard': '/app/patio/agendamentos/destinacao?view=calendario',
  'destinação dashboard': '/app/patio/agendamentos/destinacao?view=calendario',
  'dashboard calendario': '/app/patio/agendamentos/destinacao?view=calendario',
  'dashboard / calendario': '/app/patio/agendamentos/destinacao?view=calendario',
  'destinacao-dashboard': '/app/patio/agendamentos/destinacao?view=calendario',
  calendario: '/app/patio/agendamentos/destinacao?view=calendario',
  agendar: '/app/agendar',
  'rede credenciada': REDE_CREDENCIADA_ROUTE,
  redecredenciada: REDE_CREDENCIADA_ROUTE,
  'mapa de estacionamentos': REDE_CREDENCIADA_ROUTE,
};

const ALIAS_PATH_PARA_ROTA: Record<string, string> = {
  '/app/movimento': PATIO_ENTRADA_SAIDA_ROUTE,
  '/app/movimentos': PATIO_MOVIMENTACOES_ROUTE,
  '/app/movimentos/lista': PATIO_MOVIMENTACOES_ROUTE,
  '/app/movimentos/operacao': PATIO_MOVIMENTACOES_ROUTE,
  '/app/movimentos/entrada-saida': PATIO_ENTRADA_SAIDA_ROUTE,
  '/app/patio': PATIO_ROUTE,
  '/app/agendamento/agendar': '/app/agendar',
  '/app/agendar': '/app/agendar',
  '/app/agendamento': '/app/patio/agendamentos/painel',
  '/app/agendamento/agendamentos': '/app/patio/agendamentos/painel',
  '/app/patio/agendamentos': '/app/patio/agendamentos',
  '/app/patio/agendamentos/painel': '/app/patio/agendamentos/painel',
  '/app/patio/agendamentos/janelas': '/app/patio/agendamentos/janelas',
  '/app/patio/agendamentos/destinacao': '/app/patio/agendamentos/destinacao',
  '/app/patio/agendamentos/destinacao-lab': '/app/patio/agendamentos/destinacao',
  '/app/patio/agendamentos/destinacao-dashboard': '/app/patio/agendamentos/destinacao',
  '/app/patio/agendamento': '/app/patio/agendamentos/painel',
  '/app/cadastro': CADASTRO_ROUTE,
  '/app/cadastro/transportadora': CADASTRO_TRANSPORTADORAS_ROUTE,
  '/app/cadastro/motorista': CADASTRO_MOTORISTAS_ROUTE,
  '/app/cadastro/veiculo': CADASTRO_VEICULOS_ROUTE,
  '/app/cadastro/estacionamento': CADASTRO_ESTACIONAMENTOS_ROUTE,
  '/app/gerencimento/menu': '/app/gerenciamento/menu',
  '/app/gerencimento/estacionamento': '/app/gerenciamento/estacionamento',
  '/app/gerenciamento/estacionamento': '/app/gerenciamento/estacionamento',
  '/app/configuracoes/horario': '/app/gerenciamento/horario',
  '/app/gerenciamento/horario': '/app/gerenciamento/horario',
  '/app/configuracoes/parametros': '/app/configuracoes/parametros',
  '/app/configuracoes/cameras': '/app/configuracoes/cameras',
  '/app/relatorio': '/app/relatorios',
  '/app/financeiro/pagamento/relatorio': PAGAMENTOS_RELATORIO_ROUTE,
  '/app/financeiro/pagamentos/relatorio': PAGAMENTOS_RELATORIO_ROUTE,
  '/app/gerenciamento': '/app/gerenciamento',
  '/app/gerenciamento/usuario': '/app/administracao/usuario',
  '/app/configuracoes/usuarios': '/app/administracao/usuario',
  '/app/administracao/usuario': '/app/administracao/usuario',
  '/app/financeiro': FINANCEIRO_ROUTE,
  '/app/financeiro/faturamento': FATURAMENTO_ROUTE,
  '/app/financeiro/faturamento/acordos': FATURAMENTO_ACORDOS_ROUTE,
  '/app/faturamento': FATURAMENTO_ROUTE,
  '/app/faturamento/acordos': FATURAMENTO_ACORDOS_ROUTE,
  '/app/faturamento/recebimentos': PAGAMENTOS_ROUTE,
  '/app/faturamento/config-cobranca': FATURAMENTO_CONFIG_ROUTE,
  '/app/faturamento/configuracao-cobranca': FATURAMENTO_CONFIG_ROUTE,
  '/app/faturamento/configuracao': FATURAMENTO_CONFIG_ROUTE,
  '/app/financeiro/faturamento/configuracao': FATURAMENTO_CONFIG_ROUTE,
  '/app/financeiro/faturamento/relatorio': FATURAMENTO_RELATORIO_ROUTE,
  '/app/faturamento/relatorio': FATURAMENTO_RELATORIO_ROUTE,
  '/app/cadastro/transportadoras/relatorio': CADASTRO_TRANSPORTADORAS_RELATORIO_ROUTE,
  '/app/cadastro/transportadora/relatorio': CADASTRO_TRANSPORTADORAS_RELATORIO_ROUTE,
  '/app/patio/movimentacoes/relatorio': PATIO_MOVIMENTACOES_RELATORIO_ROUTE,
  '/app/movimentos/relatorio': PATIO_MOVIMENTACOES_RELATORIO_ROUTE,
  '/app/movimentos/lista/relatorio': PATIO_MOVIMENTACOES_RELATORIO_ROUTE,
  '/app/financeiro/faturamento/config-cobranca': FATURAMENTO_CONFIG_ROUTE,
  '/app/financeiro/config-cobranca': FATURAMENTO_CONFIG_ROUTE,
  '/app/financeiro/faturamento/configuracao-cobranca': FATURAMENTO_CONFIG_ROUTE,
  '/app/financeiro/configuracao-cobranca': FATURAMENTO_CONFIG_ROUTE,
  '/app/financeiro/faturamento/recebimentos': PAGAMENTOS_ROUTE,
  '/app/financeiro/recebimentos': PAGAMENTOS_ROUTE,
  '/app/financeiro/pagamento': PAGAMENTOS_ROUTE,
  '/app/financeiro/pagamentos': PAGAMENTOS_ROUTE,
  ...Object.fromEntries(
    FATURAMENTO_TABS.map((t) => [`/app/faturamento/${t.path}`, t.route] as const)
  ),
  ...Object.fromEntries(
    FATURAMENTO_TABS.map((t) => [`/app/financeiro/faturamento/${t.path}`, t.route] as const)
  ),
  ...Object.fromEntries(FATURAMENTO_TABS.map((t) => [`/app/financeiro/${t.path}`, t.route] as const)),
};

function collectMenuStructureMatches(nomeNorm: string, subs: MenuSubItem[] | undefined, out: string[]): void {
  if (!subs?.length) return;
  for (const c of subs) {
    if (norm(c.label) === nomeNorm) out.push(c.route);
    collectMenuStructureMatches(nomeNorm, c.children, out);
  }
}

/**
 * Só resolve por label quando o match é único.
 * Labels repetidos (ex.: vários "Relatório") exigem rota da API ou do pai.
 */
function tryMatchMenuStructure(nome: string): string | null {
  const key = norm(nome);
  const matches: string[] = [];
  for (const node of MENU_STRUCTURE) {
    if (norm(node.label) === key) matches.push(node.route);
    collectMenuStructureMatches(key, node.children, matches);
  }
  const unique = [...new Set(matches)];
  return unique.length === 1 ? unique[0] : null;
}

/** Pais conhecidos cujo filho "Relatório" tem rota canônica própria. */
const RELATORIO_BY_PARENT: readonly { parent: string; relatorio: string }[] = [
  { parent: FATURAMENTO_ROUTE, relatorio: FATURAMENTO_RELATORIO_ROUTE },
  { parent: PAGAMENTOS_ROUTE, relatorio: PAGAMENTOS_RELATORIO_ROUTE },
  { parent: '/app/financeiro/pagamentos', relatorio: PAGAMENTOS_RELATORIO_ROUTE },
  { parent: CADASTRO_TRANSPORTADORAS_ROUTE, relatorio: CADASTRO_TRANSPORTADORAS_RELATORIO_ROUTE },
  { parent: '/app/cadastro/transportadora', relatorio: CADASTRO_TRANSPORTADORAS_RELATORIO_ROUTE },
  { parent: PATIO_MOVIMENTACOES_ROUTE, relatorio: PATIO_MOVIMENTACOES_RELATORIO_ROUTE },
];

function stripTrailingSlash(route: string): string {
  const t = route.trim();
  if (!t || t === '/') return t;
  return t.endsWith('/') ? t.replace(/\/+$/, '') : t;
}

function isRelatorioLabel(nome: string): boolean {
  const key = norm(nome);
  return key === 'relatorio' || key === 'relatorios';
}

function isGenericRelatorioRoute(route: string | null | undefined): boolean {
  const r = stripTrailingSlash(String(route ?? '')).toLowerCase();
  return !r || r === '/app/relatorio' || r === '/app/relatorios';
}

/**
 * Dado o pai (Faturamento, Pagamento, Transportadora, Movimentações…),
 * devolve a rota canônica do submenu Relatório.
 */
export function resolveRelatorioUnderParent(parentRoute: string | null | undefined): string | null {
  const p = stripTrailingSlash(String(parentRoute ?? '')).toLowerCase();
  if (!p.startsWith('/app/')) return null;

  // Rota do login já veio completa: …/movimentacoes/relatorio → identifica o pai pelo path.
  if (p.endsWith('/relatorio')) {
    const parentOfRelatorio = p.slice(0, -'/relatorio'.length);
    for (const { parent, relatorio } of RELATORIO_BY_PARENT) {
      const base = parent.toLowerCase();
      if (parentOfRelatorio === base || parentOfRelatorio.startsWith(`${base}/`)) {
        return relatorio;
      }
    }
  }

  for (const { parent, relatorio } of RELATORIO_BY_PARENT) {
    const base = parent.toLowerCase();
    if (p === base || p.startsWith(`${base}/`)) {
      return relatorio;
    }
  }

  // Não inventar `/app/cadastro/relatorio` etc. — só pais conhecidos.
  return null;
}

/**
 * Login envia a rota com o pai no path (ex.: `app/patio/movimentacoes/relatorio`).
 * Canonicaliza para a rota Angular correspondente; null se genérica/ambígua.
 */
export function canonicalizeRelatorioRouteFromLogin(
  route: string | null | undefined
): string | null {
  const fromApi = normalizeApiRota(route ?? undefined);
  if (!fromApi || isGenericRelatorioRoute(fromApi)) return null;

  const r = stripTrailingSlash(fromApi).toLowerCase();
  for (const { relatorio } of RELATORIO_BY_PARENT) {
    if (r === relatorio.toLowerCase()) return relatorio;
  }

  // Qualquer …/{pai}/relatorio cujo prefixo seja seção conhecida.
  if (r.endsWith('/relatorio')) {
    return resolveRelatorioUnderParent(fromApi);
  }

  return null;
}

function normalizeApiRota(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  let t = String(raw).trim();
  if (!t || t === '/app' || t === '/app/') return null;

  /**
   * API costuma enviar `app/{menu}/...` sem barra inicial.
   * Deve virar `/app/...` — nunca `/app/app/...` (bug do antigo `\/app${t}` quando t já começava com `app/`).
   */
  if (!t.startsWith('/')) {
    if (/^app\//i.test(t)) {
      t = `/${t}`;
    } else {
      t = `/app/${t.replace(/^\/+/, '')}`;
    }
  }

  const tl = t.toLowerCase();
  if (tl === '/app') return null;

  if (tl.startsWith('/app/')) {
    const aliased = ALIAS_PATH_PARA_ROTA[tl] ?? t;
    return normalizeLegacyAppRoute(aliased) ?? aliased;
  }

  const route = `/app${t}`.replace(/\/{2,}/g, '/');
  const routeL = route.toLowerCase();
  const aliased = ALIAS_PATH_PARA_ROTA[routeL] ?? route;
  return normalizeLegacyAppRoute(aliased) ?? aliased;
}

/**
 * Rótulo amigável na sidebar/UI. API e seeds legados ainda usam "Movimento(s)".
 */
export function formatAppMenuDisplayLabel(label: string, route?: string | null): string {
  const raw = (label ?? '').trim();
  const key = norm(raw);
  const path = (route ?? '').replace(/\/+$/, '').toLowerCase();

  if (
    path === PATIO_MOVIMENTACOES_ROUTE.toLowerCase() ||
    path.startsWith(`${PATIO_MOVIMENTACOES_ROUTE.toLowerCase()}/`) ||
    path === '/app/movimentos/lista' ||
    path.startsWith('/app/movimentos/lista/')
  ) {
    if (!raw || key === 'movimentos' || key === 'lista' || key === 'operacao' || key === 'movimentacoes') {
      return 'Movimentações';
    }
  }

  if (
    path === PATIO_ENTRADA_SAIDA_ROUTE.toLowerCase() ||
    path.startsWith(`${PATIO_ENTRADA_SAIDA_ROUTE.toLowerCase()}/`) ||
    path === '/app/movimentos/entrada-saida' ||
    path.startsWith('/app/movimentos/entrada-saida/')
  ) {
    if (!raw || key === 'movimento' || key === 'entrada e saida') {
      return 'Entrada e Saída';
    }
  }

  if (key === 'movimento') {
    return 'Entrada e Saída';
  }
  if (key === 'movimentos' || key === 'movimentacoes') {
    return 'Movimentações';
  }
  if (key === 'financeiro') {
    return 'Financeiro';
  }
  if (key === 'faturamento') {
    return 'Faturamento';
  }
  if (key === 'pagamentos' || key === 'pagamento' || key === 'recebimentos') {
    return 'Pagamento';
  }

  if (
    path === '/app/movimento' ||
    path === '/app/movimentos' ||
    path.startsWith('/app/movimentos/') ||
    path.startsWith('/app/movimento/') ||
    path === PATIO_ROUTE.toLowerCase() ||
    path.startsWith(`${PATIO_ROUTE.toLowerCase()}/`)
  ) {
    if (key === 'entrada e saida') {
      return 'Entrada e Saída';
    }
  }

  if (
    path === '/app/financeiro' ||
    path.startsWith('/app/financeiro/') ||
    path === FATURAMENTO_ROUTE.toLowerCase() ||
    path.startsWith(`${FATURAMENTO_ROUTE.toLowerCase()}/`) ||
    path === '/app/faturamento' ||
    path.startsWith('/app/faturamento/')
  ) {
    if (!raw || key === 'financeiro') {
      return 'Financeiro';
    }
    if (!raw || key === 'faturamento') {
      return 'Faturamento';
    }
  }

  if (
    path === CADASTRO_TRANSPORTADORAS_RELATORIO_ROUTE.toLowerCase() ||
    key === 'relatorio de transportadoras' ||
    key === 'relatorio transportadoras'
  ) {
    return raw || 'Relatório';
  }

  if (
    path === PATIO_MOVIMENTACOES_RELATORIO_ROUTE.toLowerCase() ||
    key === 'relatorio de movimentacoes' ||
    key === 'relatorio movimentacoes'
  ) {
    return raw || 'Relatório';
  }

  if (
    path === PAGAMENTOS_RELATORIO_ROUTE.toLowerCase() ||
    key === 'relatorio de pagamentos' ||
    key === 'relatorio pagamentos'
  ) {
    return raw || 'Relatório';
  }

  if (
    path === CADASTRO_TRANSPORTADORAS_ROUTE.toLowerCase() ||
    key === 'transportadora' ||
    key === 'transportadoras'
  ) {
    return 'Transportadora';
  }
  if (
    path === CADASTRO_VEICULOS_ROUTE.toLowerCase() ||
    path.startsWith(`${CADASTRO_VEICULOS_ROUTE.toLowerCase()}/`) ||
    key === 'veiculo' ||
    key === 'veiculos'
  ) {
    return 'Veículo';
  }
  if (
    path === CADASTRO_MOTORISTAS_ROUTE.toLowerCase() ||
    path.startsWith(`${CADASTRO_MOTORISTAS_ROUTE.toLowerCase()}/`) ||
    key === 'motorista' ||
    key === 'motoristas'
  ) {
    return 'Motorista';
  }
  if (
    path === CADASTRO_ESTACIONAMENTOS_ROUTE.toLowerCase() ||
    path.startsWith(`${CADASTRO_ESTACIONAMENTOS_ROUTE.toLowerCase()}/`) ||
    path === '/app/gerenciamento/estacionamento' ||
    path.startsWith('/app/gerenciamento/estacionamento/') ||
    key === 'estacionamento' ||
    key === 'estacionamentos'
  ) {
    return 'Estacionamento';
  }

  return raw || label;
}

/**
 * Define a rota do Angular para sidebar/navegação quando a API omite `rota` ou
 * envia só `/app` (equivalente a "sem rota").
 *
 * @param parentRoute rota do menu/submenu pai — obrigatória para labels ambíguos
 *        como "Relatório" (cadastro / pátio / faturamento / pagamento).
 */
export function resolveAppRouteFromNome(
  nome: string,
  rotaFromApi?: string | null,
  parentRoute?: string | null
): string {
  const fromApi = normalizeApiRota(rotaFromApi ?? undefined);
  const key = norm(nome);

  // Rota do login com pai no path tem prioridade (mesmo se o label não for "Relatório").
  const fromLoginRelatorio = canonicalizeRelatorioRouteFromLogin(rotaFromApi);
  if (fromLoginRelatorio) {
    return fromLoginRelatorio;
  }

  if (isRelatorioLabel(nome)) {
    if (parentRoute) {
      const underParent = resolveRelatorioUnderParent(parentRoute);
      if (underParent) return underParent;
    }
    if (fromApi && !isGenericRelatorioRoute(fromApi)) {
      return fromApi;
    }
    // Sem pai nem rota específica: não inventar `/app/relatorios` (misturava todos).
    const fromStructure = tryMatchMenuStructure(nome);
    if (fromStructure) return fromStructure;
    if (fromApi) return fromApi;
    return '/app/relatorios';
  }

  if (fromApi) return fromApi;

  if (key && ALIAS_NOME_PARA_ROTA[key]) {
    return ALIAS_NOME_PARA_ROTA[key];
  }

  const fromStructure = tryMatchMenuStructure(nome);
  if (fromStructure) return fromStructure;

  const slug = key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (slug) return `/app/${slug}`;
  return '/app/dashboard';
}

/** Rota → nome do ícone Material Symbols (mesmos usados em `MENU_STRUCTURE`). */
const ROUTE_TO_MATERIAL_ICON = new Map<string, string>();
/** Label normalizado → ícone (módulos de topo). */
const LABEL_TO_MATERIAL_ICON = new Map<string, string>();

for (const node of MENU_STRUCTURE) {
  LABEL_TO_MATERIAL_ICON.set(norm(node.label), node.icon);
  ROUTE_TO_MATERIAL_ICON.set(node.route, node.icon);
  if (node.children?.length) {
    const walk = (subs: MenuSubItem[]) => {
      for (const c of subs) {
        ROUTE_TO_MATERIAL_ICON.set(c.route, node.icon);
        if (c.children?.length) walk(c.children);
      }
    };
    walk(node.children);
  }
}
// Aliases legados da API (singular/plural)
LABEL_TO_MATERIAL_ICON.set('movimento', 'swap_horiz');
LABEL_TO_MATERIAL_ICON.set('movimentos', 'format_list_bulleted');
LABEL_TO_MATERIAL_ICON.set('entrada e saida', 'swap_horiz');
LABEL_TO_MATERIAL_ICON.set('transportadora', 'local_shipping');
LABEL_TO_MATERIAL_ICON.set('cadastro', 'local_shipping');
LABEL_TO_MATERIAL_ICON.set('estacionamento', 'local_parking');
ROUTE_TO_MATERIAL_ICON.set(PATIO_MOVIMENTACOES_ROUTE, 'format_list_bulleted');
ROUTE_TO_MATERIAL_ICON.set(PATIO_ENTRADA_SAIDA_ROUTE, 'swap_horiz');
ROUTE_TO_MATERIAL_ICON.set(PATIO_ROUTE, 'local_parking');
ROUTE_TO_MATERIAL_ICON.set('/app/movimentos/lista', 'format_list_bulleted');
ROUTE_TO_MATERIAL_ICON.set('/app/movimentos/entrada-saida', 'swap_horiz');
ROUTE_TO_MATERIAL_ICON.set('/app/movimentos', 'format_list_bulleted');
ROUTE_TO_MATERIAL_ICON.set('/app/movimento', 'swap_horiz');
ROUTE_TO_MATERIAL_ICON.set(CADASTRO_TRANSPORTADORAS_ROUTE, 'local_shipping');
ROUTE_TO_MATERIAL_ICON.set(CADASTRO_VEICULOS_ROUTE, 'directions_car');
ROUTE_TO_MATERIAL_ICON.set(CADASTRO_MOTORISTAS_ROUTE, 'badge');
ROUTE_TO_MATERIAL_ICON.set(CADASTRO_ESTACIONAMENTOS_ROUTE, 'local_parking');
ROUTE_TO_MATERIAL_ICON.set(CADASTRO_ROUTE, 'local_shipping');
ROUTE_TO_MATERIAL_ICON.set('/app/cadastro/transportadora', 'local_shipping');
ROUTE_TO_MATERIAL_ICON.set('/app/cadastro', 'local_shipping');
ROUTE_TO_MATERIAL_ICON.set('/app/cadastro/estacionamento', 'local_parking');
ROUTE_TO_MATERIAL_ICON.set('/app/gerenciamento/estacionamento', 'local_parking');

/** Ícones legados de lista que devem virar caminhão em Transportadora/Cadastro. */
const LEGACY_LIST_ICONS = new Set(['playlist_add', 'list', 'format_list_bulleted', 'playlist_add_check']);

/**
 * Ícone Material Symbols para a sidebar (`<span class="material-symbols-outlined">`).
 * Quando a API não manda `icone` ou manda só `menu`, recupera o mesmo símbolo do
 * `MENU_STRUCTURE` / rota resolvida (comportamento anterior ao seed local).
 */
export function resolveMaterialSymbolIconFromModule(
  nomeModulo: string,
  iconeApi?: string | null
): string {
  const key = norm(nomeModulo);
  const t = (iconeApi ?? '').trim();

  if (key === 'estacionamento') {
    if (!t || t === 'menu' || LEGACY_LIST_ICONS.has(t) || t === 'admin_panel_settings') {
      return 'local_parking';
    }
  }

  if (key === 'transportadora' || key === 'cadastro') {
    if (!t || t === 'menu' || LEGACY_LIST_ICONS.has(t)) {
      return 'local_shipping';
    }
  }

  if (t && t !== 'menu') {
    return t;
  }

  const byLabel = LABEL_TO_MATERIAL_ICON.get(key);
  if (byLabel) return byLabel;

  const route = resolveAppRouteFromNome(nomeModulo, null);
  if (ROUTE_TO_MATERIAL_ICON.has(route)) {
    return ROUTE_TO_MATERIAL_ICON.get(route)!;
  }

  let bestLen = -1;
  let bestIcon: string | null = null;
  for (const [r, icon] of ROUTE_TO_MATERIAL_ICON) {
    if (route === r || route.startsWith(r + '/')) {
      if (r.length > bestLen) {
        bestLen = r.length;
        bestIcon = icon;
      }
    }
  }
  if (bestIcon) return bestIcon;

  return 'menu';
}

