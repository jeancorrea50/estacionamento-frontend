export const SUPORTE_PATH = 'suporte';
export const SUPORTE_ROUTE = `/${SUPORTE_PATH}`;
export const SUPORTE_NOVO_ROUTE = `${SUPORTE_ROUTE}/novo`;
export const SUPORTE_CHAMADOS_ROUTE = `${SUPORTE_ROUTE}/chamados`;
export const SUPORTE_LABEL = 'Central de Suporte';

/** Só endereço da própria Central: o destino vem da URL e não pode levar para outro site. */
export function destinoSuporte(valor: unknown): string | null {
  return typeof valor === 'string' && /^\/suporte(?:[/?]|$)/.test(valor) ? valor : null;
}
