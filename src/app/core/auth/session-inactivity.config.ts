/**
 * Logout por inatividade — configuração central (não espalhar estes tempos pelo código).
 * Decisão de produto: 15 minutos sem uso encerram a sessão; aviso 60s antes.
 */
export const SESSAO_INATIVIDADE = {
  /** Tempo sem uso até o logout. */
  timeoutMs: 15 * 60_000,
  /** Antecedência do aviso "Sua sessão vai expirar em 60s". */
  avisoAntesMs: 60_000,
  /** Intervalo mínimo entre gravações do último uso (mousemove/scroll disparam muito). */
  throttleMs: 5_000,
  /** localStorage: timestamp (ms) do último uso — compartilhado entre abas. */
  chaveUltimoUso: 'gts.sessao.ultimoUso',
} as const;

/** Mesma chave que o AuthService usa para marcar sessão ativa (logout numa aba = remoção dela). */
export const CHAVE_SESSAO_LOGADA = 'isLoggedIn';

export const MENSAGEM_LOGOUT_INATIVIDADE = 'Sessão encerrada por inatividade. Faça login novamente.';
