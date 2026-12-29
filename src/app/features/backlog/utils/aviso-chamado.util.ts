import type { NotificacaoDto } from '../../../core/models/notificacao.models';

/** Número do chamado a que o aviso se refere, ou null se for de outro assunto. */
export function chamadoIdDoAviso(n: NotificacaoDto): number | null {
  if (n.tipo !== 'Chamado') return null;
  try {
    const id = Number((JSON.parse(n.dadosJson ?? '{}') as { chamadoId?: unknown }).chamadoId);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}
