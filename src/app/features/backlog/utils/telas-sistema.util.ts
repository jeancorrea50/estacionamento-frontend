import { flattenNav } from '../../../core/layout/shell/nav.config';
import {
  DESTINACAO_DASHBOARD_ROUTE,
  DESTINACAO_LAB_ROUTE,
} from '../../agendamento/agendamento-rotas';
import { FATURAMENTO_TABS } from '../../financeiro/faturamento-rotas';

export interface TelaSistema {
  rota: string;
  nome: string;
  grupo: string;
}

/** Telas que existem, mas não têm item próprio no menu. */
const FORA_DO_MENU: TelaSistema[] = [
  { rota: DESTINACAO_LAB_ROUTE, nome: 'Destinação › Lab', grupo: 'Planejamento' },
  { rota: DESTINACAO_DASHBOARD_ROUTE, nome: 'Destinação › Dashboard', grupo: 'Planejamento' },
  ...FATURAMENTO_TABS.map((t) => ({
    rota: t.route,
    nome: `Financeiro › Faturamento › ${t.label}`,
    grupo: 'Gestão',
  })),
  { rota: '/app/dashboard', nome: 'Dashboard', grupo: 'Outras' },
  { rota: '/app/inicio', nome: 'Início', grupo: 'Outras' },
  { rota: '/app/perfil', nome: 'Meu perfil', grupo: 'Outras' },
  { rota: '/', nome: 'Login', grupo: 'Outras' },
];

/**
 * Todas as telas do sistema, a partir do menu completo (não o filtrado pelo perfil): tela nova no
 * menu já aparece aqui.
 */
export function telasDoSistema(): TelaSistema[] {
  const doMenu = flattenNav()
    .filter((e) => e.item.route)
    .map((e) => ({
      rota: e.item.route!,
      nome: [e.parent?.label, e.section?.label, e.item.label].filter(Boolean).join(' › '),
      grupo: e.group.label,
    }));
  const vistas = new Set<string>();
  return [...doMenu, ...FORA_DO_MENU].filter((t) => {
    const chave = t.rota.toLowerCase();
    return vistas.has(chave) ? false : vistas.add(chave);
  });
}

/** Tela mais específica que casa com a URL atual. */
export function telaDaUrl(url: string, telas: TelaSistema[]): TelaSistema | null {
  const limpa = url.split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
  return (
    telas
      .filter((t) => {
        const r = t.rota.toLowerCase();
        return r !== '/' && (limpa === r || limpa.startsWith(`${r}/`));
      })
      .sort((a, b) => b.rota.length - a.rota.length)[0] ?? null
  );
}
