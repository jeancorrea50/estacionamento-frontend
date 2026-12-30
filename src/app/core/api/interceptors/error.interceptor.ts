import { HttpErrorResponse, HttpHandlerFn, HttpRequest } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { ApiError, ApiErrorResponseBody } from '../models';
import { ToastService } from '../services/toast.service';
import { AuthService } from '../../services/auth.service';

/**
 * Status 0 no Angular costuma ser: offline, CORS bloqueando leitura da resposta,
 * ou erro de rede — mesmo quando a aba Rede mostra 4xx/5xx (corpo inacessível ao JS).
 */
const DEFAULT_MESSAGES: Record<number, string> = {
  0: 'Sem conexão com o servidor. Verifique a internet e tente de novo.',
  400: 'Requisição inválida.',
  401: 'Não autorizado. Faça login novamente.',
  403: 'Acesso negado.',
  404: 'Recurso não encontrado.',
  422: 'Dados inválidos.',
  500: 'Erro interno no servidor (500). Consulte os logs da API.',
  502: 'Servidor indisponível (502). Tente mais tarde.',
  503: 'Serviço temporariamente indisponível (503).',
  504: 'Tempo esgotado ao contatar o servidor (504).'
};

function parseFieldErrors(errors: Record<string, string[]> | string[]): Record<string, string[]> | undefined {
  if (Array.isArray(errors)) return undefined;
  if (errors && typeof errors === 'object') {
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(errors)) {
      if (Array.isArray(v)) out[k] = v;
      else if (typeof v === 'string') out[k] = [v];
    }
    return Object.keys(out).length ? out : undefined;
  }
  return undefined;
}

/** Corpo HTML (nginx 502/etc.) não deve ir para o toast. */
function isHtmlOrGatewayBody(raw: string): boolean {
  const s = raw.trim().toLowerCase();
  return (
    s.startsWith('<!doctype') ||
    s.startsWith('<html') ||
    s.includes('<center><h1>') ||
    s.includes('bad gateway') ||
    s.includes('nginx/')
  );
}

function sanitizeErrorMessage(candidate: string | undefined, status: number, fallback: string): string {
  const text = (candidate ?? '').trim();
  if (!text) return fallback;
  if (isHtmlOrGatewayBody(text)) {
    return DEFAULT_MESSAGES[status] ?? fallback;
  }
  // Evita toast gigante com página HTML truncada.
  if (text.length > 280) {
    return DEFAULT_MESSAGES[status] ?? fallback;
  }
  return text;
}

function extractNotificationsMessage(
  body: ApiErrorResponseBody & { notifications?: string[] | string; Notifications?: string[] | string }
): string | undefined {
  const nRaw = body.notifications ?? body.Notifications;
  if (Array.isArray(nRaw) && nRaw.length > 0) {
    const fromNotifications = nRaw.filter((n): n is string => typeof n === 'string').join(' ').trim();
    if (fromNotifications) return fromNotifications;
  }
  if (typeof nRaw === 'string' && nRaw.trim()) return nRaw.trim();

  const msg =
    body.message ??
    body.title ??
    (body as { erro?: string }).erro ??
    (body as { Message?: string }).Message ??
    (body as { Title?: string }).Title ??
    (body as { Erro?: string }).Erro;
  return typeof msg === 'string' && msg.trim() ? msg.trim() : undefined;
}

function toApiError(res: HttpErrorResponse): ApiError {
  const status = res.status;
  const fallback = DEFAULT_MESSAGES[status] ?? `Erro na requisição (${status}).`;
  let message = fallback;
  let fieldErrors: Record<string, string[]> | undefined;

  let body: unknown = res.error;
  // responseType: 'text' (ou proxies) devolvem o JSON de erro como string.
  if (typeof body === 'string' && body.trim()) {
    const raw = body.trim();
    try {
      body = JSON.parse(raw) as unknown;
    } catch {
      message = sanitizeErrorMessage(raw, status, fallback);
      return { message, status, fieldErrors };
    }
  }

  if (body && typeof body === 'object' && !(body instanceof ProgressEvent)) {
    const b = body as ApiErrorResponseBody & { notifications?: string[] | string; Notifications?: string[] | string };
    const fromBody = extractNotificationsMessage(b);
    if (fromBody) message = sanitizeErrorMessage(fromBody, status, fallback);

    if (b.errors) fieldErrors = parseFieldErrors(b.errors as Record<string, string[]> | string[]);
    if (fieldErrors && Object.keys(fieldErrors).length > 0) {
      const flat = Object.values(fieldErrors)
        .flat()
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
      const generic =
        message === fallback ||
        /validation error|requisição inválida|one or more validation/i.test(message);
      if (flat.length > 0 && generic) {
        message = sanitizeErrorMessage(flat.join(' '), status, fallback);
      }
    }
  }

  return { message, status, fieldErrors };
}

/** Endpoint de login: toast é exibido pela própria tela de login com mensagem da API. */
function isLoginRequest(req: HttpRequest<unknown>): boolean {
  return req.url.toLowerCase().includes('auth/usuario/login');
}

/** Consulta CNPJ (BrasilAPI direta): mensagem de erro é exibida no próprio campo do formulário. */
function isBrasilApiCnpjRequest(req: HttpRequest<unknown>): boolean {
  return (
    req.url.includes('brasilapi.com.br') ||
    req.url.includes('nominatim.openstreetmap.org') ||
    req.url.includes('router.project-osrm.org')
  );
}

/** ViaCEP: feedback na própria tela (ex.: "Cep não encontrado!"), sem toast genérico. */
function isViaCepRequest(req: HttpRequest<unknown>): boolean {
  const u = req.url.toLowerCase();
  return u.includes('viacep.com.br') || u.includes('/viacep/');
}

/** Confirmação de e-mail (cadastro ou troca em Meu perfil): feedback na própria página. */
function isConfirmarEmailRequest(req: HttpRequest<unknown>): boolean {
  const u = req.url.toLowerCase();
  return u.includes('auth/usuario/confirmar-email') || u.includes('auth/usuario/confirmar-troca-email');
}

/** Esqueci / redefinir senha: mensagens na própria página (evita toast duplicado). */
function isPasswordResetPublicRequest(req: HttpRequest<unknown>): boolean {
  const u = req.url.toLowerCase();
  return u.includes('auth/usuario/esqueci-senha') || u.includes('auth/usuario/redefinir-senha');
}

/** Convite de transportadora: UI (modal/lista/página pública) trata a mensagem. */
function isConviteTransportadoraRequest(req: HttpRequest<unknown>): boolean {
  const u = req.url.toLowerCase();
  return (
    u.includes('/transportadora/convite') ||
    u.includes('/public/convite-transportadora') ||
    u.includes('/convitetransportadora')
  );
}

/**
 * GET da config de horário: 404 = ainda não cadastrada (cenário esperado).
 * O toast genérico atrapalhava o fluxo da aba Horário.
 */
function isEstacionamentoConfiguracaoAtualGet(req: HttpRequest<unknown>): boolean {
  if (req.method !== 'GET') return false;
  const u = req.url.toLowerCase().split('?')[0];
  return (
    u.endsWith('/estacionamentoconfiguracao') ||
    u.endsWith('/estacionamentoconfiguracao/') ||
    /\/estacionamentoconfiguracao\/estacionamento\/\d+$/.test(u)
  );
}

function isNullReferenceMessage(message: string | undefined): boolean {
  const m = String(message ?? '').toLowerCase();
  return m.includes('nullreferenceexception') || m.includes('object reference not set');
}

/**
 * Lookups do registro rápido em Movimentos: 404 = sem cadastro prévio (esperado).
 * A tela preenche silenciosamente quando houver dado; não deve exibir toast.
 */
function isMovimentosLookupSilencioso(req: HttpRequest<unknown>): boolean {
  if (req.method !== 'GET') return false;
  const u = req.url.toLowerCase().split('?')[0];
  return (
    u.includes('/entradasaida/buscar-por-placa/') ||
    u.includes('/movimento/buscar-por-placa/') ||
    u.includes('/motorista/cpf/') ||
    (u.includes('/transportadora/') && u.includes('/motorista/cpf/'))
  );
}

/** GET valor-estacionamento: ausência de config ativa (404) é cenário esperado na saída. */
function isValorEstacionamentoGet(req: HttpRequest<unknown>): boolean {
  if (req.method !== 'GET') return false;
  const u = req.url.toLowerCase().split('?')[0];
  return u.includes('/entradasaida/valor-estacionamento')
    || u.includes('/movimento/valor-estacionamento');
}

/** Sugestão de NomeBanco: feedback fica no formulário (verde/vermelho), sem toast. */
function isSugerirNomeBancoGet(req: HttpRequest<unknown>): boolean {
  if (req.method !== 'GET') return false;
  return req.url.toLowerCase().includes('/bancodadosconexao/sugerir-nome');
}

/**
 * Câmeras e leitura de placas: rodam sozinhas e tentam de novo; toast repetido atrapalharia a portaria.
 * A tela mostra a situação da conexão na faixa do topo.
 */
function isLeituraPlacaAutomatica(req: HttpRequest<unknown>): boolean {
  return req.method === 'GET'
    ? /\/vision\/cameras$/i.test(req.url)
    : req.method === 'POST' && /\/vision\/(cameras\/\d+\/(status|leituras)|aparelho\/ocorrencias)/i.test(req.url);
}

/**
 * Lista de notificações, chamados parecidos e contato do cadastro: rodam sozinhas em segundo plano.
 * Falha nelas não pode encher a tela de avisos nem derrubar a sessão de quem está trabalhando.
 */
function isConsultaSegundoPlano(req: HttpRequest<unknown>): boolean {
  const u = req.url.toLowerCase().split('?')[0];
  return (
    (req.method === 'GET' && (u.endsWith('/notificacoes') || u.endsWith('/chamado/contato'))) ||
    u.endsWith('/chamado/similares')
  );
}

/** Escrita de Motorista: toast fica na tela (notifications). Evita sobrescrever com genérico. */
function isMotoristaWriteRequest(req: HttpRequest<unknown>): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return false;
  const u = req.url.toLowerCase().split('?')[0];
  return u.endsWith('/motorista') || /\/motorista\/\d+$/.test(u);
}

/**
 * Padroniza erros HTTP em ApiError, exibe toast e repassa o erro com mensagem e fieldErrors.
 * Não exibe toast para: login (tela exibe); BrasilAPI CNPJ (formulário exibe abaixo do campo).
 */
export function errorInterceptor(req: HttpRequest<unknown>, next: HttpHandlerFn) {
  const toast = inject(ToastService);
  const injector = inject(Injector);
  return next(req).pipe(
    catchError((err: unknown) => {
      const apiError = err instanceof HttpErrorResponse ? toApiError(err) : {
        message: err instanceof Error ? err.message : 'Ocorreu um erro inesperado.',
        status: undefined,
        fieldErrors: undefined
      };

      const isUnauthorized =
        apiError.status === 401 &&
        !isLoginRequest(req) &&
        !isConfirmarEmailRequest(req) &&
        !isPasswordResetPublicRequest(req) &&
        !isConsultaSegundoPlano(req) &&
        !isConviteTransportadoraRequest(req);

      if (isUnauthorized) {
        // Injector evita dependência circular AuthService ↔ HttpClient.
        injector.get(AuthService).logoutDueToExpiry(
          apiError.message?.trim() || 'Sessão expirada. Faça login novamente.'
        );
        apiError.toastShown = true;
        return throwError(() => apiError);
      }

      const skipToast =
        isLoginRequest(req) ||
        isBrasilApiCnpjRequest(req) ||
        isViaCepRequest(req) ||
        isConfirmarEmailRequest(req) ||
        isPasswordResetPublicRequest(req) ||
        isConviteTransportadoraRequest(req) ||
        isSugerirNomeBancoGet(req) ||
        isMotoristaWriteRequest(req) ||
        isLeituraPlacaAutomatica(req) ||
        isConsultaSegundoPlano(req) ||
        (isEstacionamentoConfiguracaoAtualGet(req) &&
          (apiError.status === 404 ||
            apiError.status === 204 ||
            apiError.status === 403 ||
            isNullReferenceMessage(apiError.message))) ||
        (isMovimentosLookupSilencioso(req) && (apiError.status === 404 || apiError.status === 204)) ||
        (isValorEstacionamentoGet(req) && (apiError.status === 404 || apiError.status === 204));
      if (!skipToast) {
        toast.error(apiError.message);
        apiError.toastShown = true;
      }
      return throwError(() => apiError);
    })
  );
}
