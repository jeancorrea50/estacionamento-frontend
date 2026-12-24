import type { ApiError } from '../../core/api/models';

/**
 * Motivo devolvido pela API (o interceptor já normaliza para `ApiError`) ou o texto padrão.
 * Use nos erros de gravação/exclusão: o usuário precisa saber por que foi recusado.
 */
export function mensagemErroApi(err: unknown, fallback: string): string {
  if (!err || typeof err !== 'object') return fallback;
  const { notifications, message } = err as Partial<ApiError> & { notifications?: unknown };
  if (Array.isArray(notifications)) {
    const texto = notifications.filter((n): n is string => typeof n === 'string').join(' ').trim();
    if (texto) return texto;
  }
  return (typeof message === 'string' && message.trim()) || fallback;
}
