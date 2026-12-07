import { Injectable, Injector } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { AUTH_TOKEN_STORAGE_KEY, normalizeBearerValue } from '../auth/auth-token.storage';
import {
  SESSION_ESTACIONAMENTO_KEY,
  type SessionEstacionamento,
} from '../auth/session-estacionamento';
import {
  decodeJwtPayload,
  extractJwtPermissionKeys,
  getJwtStringClaim,
  validateJwtPayload,
} from '../auth/jwt.util';
import { LoggedUser } from './user.service';
import { PermissionCacheService } from './permission-cache.service';
import { SessionAccessService, SessionMenuAccess, SessionSubMenuAccess } from './session-access.service';
import { resolveExibirNoSidebar } from '../../features/gerenciamento/services/menu-sidebar-visibility';
import { environment } from '../../../environments/environment';
import { ApiError } from '../api/models';
import { mergeServiceResultToRoot, readLoginServiceFailure, unwrapServiceResult } from '../api/utils/service-result.util';
import { getLoginMenusAppRouteValidationMessage } from '../utils/login-menus-app-route.validator';
import { normalizeLegacyAppRoute } from '../utils/app-route-normalizer';
import {
  formatAppMenuDisplayLabel,
  canonicalizeRelatorioRouteFromLogin,
  resolveAppRouteFromNome,
} from '../../features/gerenciamento/services/menu-route-resolver';
import { nestSubMenusByRouteGeneric } from '../../features/gerenciamento/services/menu-tree.util';
import { ToastService } from '../api/services/toast.service';
import { SessionInactivityService } from './session-inactivity.service';
import { MENSAGEM_LOGOUT_INATIVIDADE } from '../auth/session-inactivity.config';

export type { SessionEstacionamento } from '../auth/session-estacionamento';
export { SESSION_ESTACIONAMENTO_KEY } from '../auth/session-estacionamento';

export interface LoginRequest {
  userName: string;
  password: string;
}

/** Resposta esperada do backend (ajustar conforme contrato real da API). */
export interface LoginResponse {
  /** Envelope comum na API GTS: `{ jwt: { token: "eyJ..." } }`. */
  jwt?: { token?: string; Token?: string; refreshToken?: unknown };
  Jwt?: { token?: string; Token?: string };
  /** JWT / apiKey na raiz — veja {@link extractTokenFromLoginBody}. */
  token?: string;
  usuario?: {
    userName?: string;
    nome?: string;
    perfil?: string;
    permissoes?: { acessoConfiguracoes?: boolean; verHome?: boolean };
  };
  [key: string]: unknown;
}

export type LoginResult = { success: true } | { success: false; message: string };

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly LOGGED_USER_KEY = 'loggedUser';
  private readonly TOKEN_KEY = AUTH_TOKEN_STORAGE_KEY;
  private sessionExpiryTimer: ReturnType<typeof setTimeout> | null = null;
  /** Evita logout/navigate/toast duplicados em rajada de 401. */
  private endingSession = false;

  constructor(
    private http: HttpClient,
    private router: Router,
    private permissionCache: PermissionCacheService,
    private sessionAccess: SessionAccessService,
    private injector: Injector,
    private inactivity: SessionInactivityService
  ) {
    if (this.isLoggedIn()) {
      if (!this.hasValidSession()) {
        this.clearLocalSession();
      } else if (this.inactivity.expirouDesdeUltimoUso()) {
        // Navegador/aba reaberto depois do limite de inatividade: encerra já no bootstrap.
        this.clearLocalSession();
        // Toast depois do bootstrap (o componente de toast ainda não está inscrito aqui).
        setTimeout(() => this.mostrarToastErro(MENSAGEM_LOGOUT_INATIVIDADE));
      } else {
        this.iniciarMonitoresDeSessao();
      }
    }
  }

  /**
   * Faz login via API (POST).
   * Retorna Observable com success e, em caso de erro, a mensagem da API.
   */
  login(username: string, password: string): Observable<LoginResult> {
    if (this.tryEmergencyAdminLogin(username, password)) {
      return of({ success: true });
    }

    const body: LoginRequest = {
      userName: username,
      password
    };

    const url = `${environment.API_BASE_URL}/auth/Usuario/Login`;
    return this.http.post<LoginResponse>(url, body).pipe(
      map((res): LoginResult => {
        if (res && typeof res === 'object') {
          const fail = readLoginServiceFailure(res);
          if (fail) {
            return fail;
          }
        }
        const merged =
          res && typeof res === 'object'
            ? (mergeServiceResultToRoot(res as Record<string, unknown>) as unknown as LoginResponse)
            : res;
        return this.buildSessionFromLoginResponse(username, merged);
      }),
      catchError((err: unknown) => {
        const message = this.getLoginErrorMessage(err);
        return of({ success: false, message });
      })
    );
  }

  private tryEmergencyAdminLogin(username: string, password: string): boolean {
    const emergency = environment.emergencyAdmin;
    if (environment.production || !emergency?.enabled) return false;
    if (username !== emergency.username || password !== emergency.password) return false;

    const permissionKeys = ['*'];
    const accessToken = this.buildEmergencyToken(username, permissionKeys);
    const loggedUser: LoggedUser = {
      username,
      perfil: 'Admin',
      permissionKeys,
      permissoes: {
        acessoConfiguracoes: true,
        verHome: true,
      },
    };

    localStorage.setItem(this.TOKEN_KEY, accessToken);
    localStorage.setItem('isLoggedIn', 'true');
    localStorage.setItem(this.LOGGED_USER_KEY, JSON.stringify(loggedUser));
    sessionStorage.setItem('welcomeSeen', 'false');
    this.permissionCache.setKeys(permissionKeys);
    this.sessionAccess.clear();
    this.iniciarMonitoresDeSessao();

    return true;
  }

  private buildEmergencyToken(username: string, permissionKeys: string[]): string {
    const nowSec = Math.floor(Date.now() / 1000);
    const payload: Record<string, unknown> = {
      unique_name: username,
      role: 'Admin',
      Permission: permissionKeys,
      exp: nowSec + 12 * 60 * 60,
      iat: nowSec,
      iss: 'gts-frontend-dev-local',
      aud: 'gts-frontend'
    };

    const header = this.toBase64Url({ alg: 'none', typ: 'JWT' });
    const body = this.toBase64Url(payload);
    return `${header}.${body}.`;
  }

  private toBase64Url(value: Record<string, unknown>): string {
    const json = JSON.stringify(value);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  private getLoginErrorMessage(err: unknown): string {
    const gatewayFallback: Record<number, string> = {
      0: 'Sem conexão. Verifique sua rede.',
      400: 'Usuário ou senha inválido.',
      401: 'Usuário ou senha inválidos.',
      502: 'Servidor indisponível no momento. Tente novamente em instantes.',
      503: 'Serviço temporariamente indisponível. Tente novamente em instantes.',
      504: 'Tempo esgotado ao contactar o servidor. Tente novamente.',
    };

    const looksLikeHtml = (text: string): boolean => {
      const s = text.trim().toLowerCase();
      return (
        s.startsWith('<!doctype') ||
        s.startsWith('<html') ||
        s.includes('bad gateway') ||
        s.includes('nginx/') ||
        s.length > 280
      );
    };

    if (err && typeof err === 'object' && 'message' in err && typeof (err as ApiError).message === 'string') {
      const msg = (err as ApiError).message.trim();
      if (msg && !looksLikeHtml(msg)) return msg;
      const status = (err as ApiError).status;
      if (typeof status === 'number' && gatewayFallback[status]) return gatewayFallback[status];
    }
    if (err instanceof HttpErrorResponse) {
      const body = err.error;
      if (body && typeof body === 'object' && !(body instanceof ProgressEvent)) {
        const b = body as { notifications?: string[]; message?: string; title?: string };
        if (Array.isArray(b.notifications) && b.notifications.length > 0) {
          const text = b.notifications.filter((n): n is string => typeof n === 'string').join(' ').trim();
          if (text && !looksLikeHtml(text)) return text;
        }
        const msg = b.message ?? b.title;
        if (typeof msg === 'string' && msg.trim() && !looksLikeHtml(msg)) return msg.trim();
      }
      if (typeof body === 'string' && body.trim() && !looksLikeHtml(body)) return body.trim();
      return gatewayFallback[err.status] ?? `Erro na requisição (${err.status ?? 0}).`;
    }
    return 'Usuário ou senha inválidos.';
  }

  /**
   * Token atual (Bearer) persistido após login — usado pelo interceptor em todas as chamadas HTTP ao backend.
   */
  getAccessToken(): string | null {
    try {
      const raw = localStorage.getItem(this.TOKEN_KEY);
      return raw?.trim() ? raw : null;
    } catch {
      return null;
    }
  }

  /**
   * Persiste token e perfil **somente** a partir do JWT (claims), com validação de exp/nbf.
   * Ignora `usuario` no corpo da API se o token estiver presente.
   */
  private buildSessionFromLoginResponse(username: string, res: LoginResponse): LoginResult {
    const token = extractTokenFromLoginBody(res);
    if (!token) {
      return { success: false, message: 'Login não retornou token. Não é possível continuar.' };
    }

    const normalized = normalizeBearerValue(token);
    const payload = decodeJwtPayload(normalized);
    if (!payload) {
      return { success: false, message: 'Token inválido ou ilegível.' };
    }

    const validation = validateJwtPayload(payload);
    if (!validation.valid) {
      return { success: false, message: validation.message ?? 'Token inválido.' };
    }

    const permissionKeys = extractJwtPermissionKeys(payload);
    this.permissionCache.setKeys(permissionKeys);
    const jwtRole = resolveJwtRole(payload);
    const menusFromLogin = extractMenusFromLoginBody(res, jwtRole);
    const rotaInvalidaMsg = getLoginMenusAppRouteValidationMessage(menusFromLogin);
    if (rotaInvalidaMsg) {
      this.permissionCache.clear();
      return { success: false, message: rotaInvalidaMsg };
    }
    // Limpa cache anterior (outro perfil/sessão) e aplica só o que veio no login.
    this.sessionAccess.clear();
    this.sessionAccess.setMenus(menusFromLogin);
    if (this.sessionAccess.hasSessionMenus() && !this.sessionAccess.getDefaultRoute()) {
      this.permissionCache.clear();
      this.sessionAccess.clear();
      return {
        success: false,
        message: 'Usuário sem acesso às telas habilitadas para este sistema.'
      };
    }

    const loggedUser = buildLoggedUserFromJwtClaims(username, payload, permissionKeys);
    const empresaFromBody = readEstacionamentoIdFromLoginBody(res);
    if ((!loggedUser.empresaId || loggedUser.empresaId <= 0) && empresaFromBody) {
      loggedUser.empresaId = empresaFromBody;
    }

    const codExportacaoLogin =
      readCodExportacaoFromLoginBody(res) ??
      getJwtStringClaim(payload, 'CodExportacao', 'codExportacao');
    const empresaIdSessao =
      typeof loggedUser.empresaId === 'number' && loggedUser.empresaId > 0
        ? Math.trunc(loggedUser.empresaId)
        : null;
    const precisaSessaoPatio =
      isAdminPerfil(loggedUser.perfil) || isTransportadoraPerfil(loggedUser.perfil);

    if (precisaSessaoPatio && !empresaIdSessao) {
      clearSessionEstacionamentoStorage();
      if (isAdminPerfil(loggedUser.perfil)) {
        delete loggedUser.empresaId;
      }
    }

    localStorage.setItem(this.TOKEN_KEY, normalized);
    localStorage.setItem('isLoggedIn', 'true');
    localStorage.setItem(this.LOGGED_USER_KEY, JSON.stringify(loggedUser));
    sessionStorage.setItem('welcomeSeen', 'false');

    // Usa o estacionamento cadastrado no usuário; troca manual fica no topbar.
    if (precisaSessaoPatio && empresaIdSessao) {
      this.setSessionEstacionamento({
        id: empresaIdSessao,
        nome: null,
        razaoSocial: null,
        cnpj: null,
        codExportacao: codExportacaoLogin,
      });
    }

    this.iniciarMonitoresDeSessao();

    return { success: true };
  }

  /**
   * Sessão com flag de login + JWT presente e ainda não expirado (`exp`).
   */
  hasValidSession(): boolean {
    if (!this.isLoggedIn()) return false;
    const token = this.getAccessToken();
    if (!token) return false;
    const payload = decodeJwtPayload(normalizeBearerValue(token));
    if (!payload) return false;
    return validateJwtPayload(payload).valid;
  }

  /**
   * Encerra a sessão por token inválido/expirado ou 401 da API e volta ao login.
   */
  logoutDueToExpiry(message = 'Sessão expirada. Faça login novamente.'): void {
    if (this.endingSession) return;
    this.endingSession = true;
    try {
      if (this.isLoggedIn() || this.getAccessToken()) {
        this.mostrarToastErro(message);
      }
      this.logout();
    } finally {
      this.endingSession = false;
    }
  }

  /** Logout por inatividade (prazo de SESSAO_INATIVIDADE esgotado). */
  logoutDueToInactivity(): void {
    this.logoutDueToExpiry(MENSAGEM_LOGOUT_INATIVIDADE);
  }

  private mostrarToastErro(message: string): void {
    try {
      this.injector.get(ToastService).error(message);
    } catch {
      /* Toast opcional se DI ainda não estiver pronto */
    }
  }

  /** Expiração do JWT + controle de inatividade (só com sessão ativa). */
  private iniciarMonitoresDeSessao(): void {
    this.scheduleSessionExpiryWatch();
    if (!this.isLoggedIn()) return;
    this.inactivity.start({
      onExpirar: () => this.logoutDueToInactivity(),
      onLogoutOutraAba: () => {
        // A outra aba já limpou o storage; aqui só encerra timers e volta ao login.
        this.clearSessionExpiryWatch();
        this.clearLocalSession();
        void this.router.navigate(['/']);
      },
    });
  }

  /**
   * Faz logout
   */
  logout(): void {
    this.inactivity.stop();
    this.clearSessionExpiryWatch();
    this.clearLocalSession();
    void this.router.navigate(['/']);
  }

  private clearLocalSession(): void {
    localStorage.removeItem('isLoggedIn');
    localStorage.removeItem(this.LOGGED_USER_KEY);
    localStorage.removeItem(this.TOKEN_KEY);
    sessionStorage.removeItem('welcomeSeen');
    clearSessionEstacionamentoStorage();
    this.permissionCache.clear();
    this.sessionAccess.clear();
  }

  /** Limpa sessão sem toast (ex.: rota de login com token já expirado). */
  clearLocalSessionForLogin(): void {
    this.inactivity.stop();
    this.clearSessionExpiryWatch();
    this.clearLocalSession();
  }

  private scheduleSessionExpiryWatch(): void {
    this.clearSessionExpiryWatch();
    const token = this.getAccessToken();
    if (!token) return;
    const payload = decodeJwtPayload(normalizeBearerValue(token));
    if (!payload) return;

    const expRaw = payload['exp'];
    const exp = typeof expRaw === 'number' ? expRaw : Number(expRaw);
    if (!Number.isFinite(exp)) return;

    const msUntilExpiry = exp * 1000 - Date.now();
    if (msUntilExpiry <= 0) {
      this.logoutDueToExpiry();
      return;
    }

    // setTimeout estoura ~24,8 dias; para tokens longos reagendamos.
    const maxDelay = 2_147_483_647;
    const delay = Math.min(msUntilExpiry, maxDelay);
    this.sessionExpiryTimer = setTimeout(() => {
      if (delay < msUntilExpiry) {
        this.scheduleSessionExpiryWatch();
        return;
      }
      this.logoutDueToExpiry();
    }, delay);
  }

  private clearSessionExpiryWatch(): void {
    if (this.sessionExpiryTimer != null) {
      clearTimeout(this.sessionExpiryTimer);
      this.sessionExpiryTimer = null;
    }
  }

  /**
   * Verifica se o usuário está logado
   */
  isLoggedIn(): boolean {
    return localStorage.getItem('isLoggedIn') === 'true';
  }

  /**
   * Obtém o usuário logado
   */
  /**
   * Troca de e-mail confirmada (Meu perfil): atualiza o e-mail da sessão salva quando a troca
   * foi do próprio usuário logado neste navegador. O claim do JWT só muda no próximo login.
   */
  atualizarEmailDaSessao(usuarioId: number, email: string): boolean {
    const user = this.getLoggedUser();
    if (!user || !email || String(usuarioId) !== user.nameId) return false;
    localStorage.setItem(this.LOGGED_USER_KEY, JSON.stringify({ ...user, email }));
    return true;
  }

  getLoggedUser(): LoggedUser | null {
    const data = localStorage.getItem(this.LOGGED_USER_KEY);
    if (!data) return null;
    try {
      const u = JSON.parse(data) as LoggedUser;
      if (!Array.isArray(u.permissionKeys)) {
        u.permissionKeys = [];
      }
      return u;
    } catch {
      return null;
    }
  }

  /** True se o perfil da sessão é Admin (claim Role do JWT). */
  isAdmin(): boolean {
    return isAdminPerfil(this.getLoggedUser()?.perfil);
  }

  /**
   * Estacionamento da sessão:
   * - Admin / Transportadora: seleção obrigatória em sessionStorage
   * - Demais: claim JWT / loggedUser.empresaId
   */
  resolveEstacionamentoId(): number | null {
    if (this.isAdmin() || this.isTransportadoraRole()) {
      const sessionId = this.getSessionEstacionamento()?.id;
      return sessionId && sessionId > 0 ? sessionId : null;
    }

    const fromUser = this.getLoggedUser()?.empresaId;
    if (typeof fromUser === 'number' && Number.isFinite(fromUser) && fromUser > 0) {
      return Math.trunc(fromUser);
    }

    const token = this.getAccessToken();
    if (!token) return null;
    const payload = decodeJwtPayload(normalizeBearerValue(token));
    if (!payload) return null;
    return readEmpresaIdClaim(payload);
  }

  /** GUID global do pátio (sessão Admin/Transportadora ou claim `CodExportacao`). */
  resolveCodExportacao(): string | null {
    if (this.isAdmin() || this.isTransportadoraRole()) {
      const fromSession = this.getSessionEstacionamento()?.codExportacao?.trim();
      if (fromSession) return fromSession;
    }

    const token = this.getAccessToken();
    if (!token) return null;
    const payload = decodeJwtPayload(normalizeBearerValue(token));
    if (!payload) return null;
    return getJwtStringClaim(payload, 'CodExportacao', 'codExportacao');
  }

  /** Admin ou Transportadora logado sem estacionamento de sessão selecionado. */
  needsEstacionamentoSelection(): boolean {
    return (this.isAdmin() || this.isTransportadoraRole()) && !this.resolveEstacionamentoId();
  }

  /** Perfis que operam com pátio de sessão (topbar Trocar pátio). */
  canTrocarEstacionamentoSessao(): boolean {
    return this.isAdmin() || this.isTransportadoraRole();
  }

  /**
   * Aplica o estacionamento cadastrado (JWT/login) ou, para transportadora,
   * o único pátio vinculado — sem abrir modal.
   */
  bootstrapEstacionamentoSessao(): Observable<{ success: boolean; applied: boolean; message?: string }> {
    if (!this.canTrocarEstacionamentoSessao()) {
      return of({ success: true, applied: false });
    }

    const session = this.getSessionEstacionamento();
    if (session?.id) {
      return this.selecionarEstacionamentoSessao({
        estacionamentoId: session.id,
        codExportacao: session.codExportacao,
        nome: session.nome,
        razaoSocial: session.razaoSocial,
        cnpj: session.cnpj,
      }).pipe(map((res) => ({ success: res.success, applied: !!res.success, message: res.message })));
    }

    const empresaId = this.getLoggedUser()?.empresaId;
    if (typeof empresaId === 'number' && empresaId > 0) {
      return this.selecionarEstacionamentoSessao({ estacionamentoId: empresaId }).pipe(
        map((res) => ({ success: res.success, applied: !!res.success, message: res.message }))
      );
    }

    if (!this.isTransportadoraRole()) {
      return of({ success: true, applied: false });
    }

    return this.listarMeusEstacionamentos().pipe(
      catchError(() => of([])),
      switchMap((rows) => {
        if (rows.length !== 1) {
          return of({ success: true, applied: false });
        }
        const only = rows[0];
        return this.selecionarEstacionamentoSessao({
          estacionamentoId: only.id,
          codExportacao: only.codExportacao,
          nome: only.fantasia ?? only.nome,
          razaoSocial: only.razaoSocial,
          cnpj: only.cnpj,
        }).pipe(map((res) => ({ success: res.success, applied: !!res.success, message: res.message })));
      })
    );
  }

  getSessionEstacionamento(): SessionEstacionamento | null {
    try {
      const raw = sessionStorage.getItem(SESSION_ESTACIONAMENTO_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SessionEstacionamento;
      const id = Number(parsed?.id);
      if (!Number.isFinite(id) || id <= 0) return null;
      return {
        id: Math.trunc(id),
        nome: typeof parsed.nome === 'string' ? parsed.nome : null,
        razaoSocial: typeof parsed.razaoSocial === 'string' ? parsed.razaoSocial : null,
        cnpj: typeof parsed.cnpj === 'string' ? parsed.cnpj : null,
        codExportacao: typeof parsed.codExportacao === 'string' ? parsed.codExportacao : null,
      };
    } catch {
      return null;
    }
  }

  setSessionEstacionamento(value: SessionEstacionamento): void {
    const id = Number(value?.id);
    if (!Number.isFinite(id) || id <= 0) {
      throw new Error('Estacionamento inválido.');
    }
    const payload: SessionEstacionamento = {
      id: Math.trunc(id),
      nome: value.nome?.trim() || null,
      razaoSocial: value.razaoSocial?.trim() || null,
      cnpj: value.cnpj?.trim() || null,
      codExportacao: value.codExportacao?.trim() || null,
    };
    sessionStorage.setItem(SESSION_ESTACIONAMENTO_KEY, JSON.stringify(payload));

    // Espelha em loggedUser para telas que leem empresaId direto.
    const user = this.getLoggedUser();
    if (user) {
      user.empresaId = payload.id;
      localStorage.setItem(this.LOGGED_USER_KEY, JSON.stringify(user));
    }
  }

  clearSessionEstacionamento(): void {
    clearSessionEstacionamentoStorage();
    if (this.isAdmin() || this.isTransportadoraRole()) {
      const user = this.getLoggedUser();
      if (user) {
        delete user.empresaId;
        localStorage.setItem(this.LOGGED_USER_KEY, JSON.stringify(user));
      }
    }
  }

  /**
   * Admin/Transportadora: pede novo JWT com EmpresaId/CodExportacao do pátio (ou limpa).
   * Atualiza token + sessionStorage para o CurrentUser do backend refletir a seleção.
   */
  selecionarEstacionamentoSessao(input: {
    estacionamentoId?: number | null;
    codExportacao?: string | null;
    limpar?: boolean;
    nome?: string | null;
    razaoSocial?: string | null;
    cnpj?: string | null;
  }): Observable<{ success: boolean; message?: string }> {
    const url = `${environment.API_BASE_URL}/auth/Usuario/selecionar-estacionamento`;
    const body = {
      estacionamentoId: input.limpar ? null : input.estacionamentoId ?? null,
      codExportacao: input.limpar ? null : input.codExportacao?.trim() || null,
      limpar: !!input.limpar,
    };

    return this.http.post<unknown>(url, body).pipe(
      map((res) => {
        const root =
          res && typeof res === 'object'
            ? (mergeServiceResultToRoot(res as Record<string, unknown>) as Record<string, unknown>)
            : null;
        if (!root) {
          return { success: false, message: 'Resposta inválida ao selecionar estacionamento.' };
        }

        const fail = readLoginServiceFailure(root as LoginResponse);
        if (fail) return fail;

        const token = extractTokenFromLoginBody(root as LoginResponse);
        if (!token) {
          return { success: false, message: 'API não retornou novo token da sessão.' };
        }

        this.applyAccessToken(token);

        if (input.limpar) {
          this.clearSessionEstacionamento();
          return { success: true };
        }

        const estacionamentoId =
          Number(root['estacionamentoId'] ?? root['EstacionamentoId'] ?? input.estacionamentoId) || 0;
        const codExportacao = String(
          root['codExportacao'] ?? root['CodExportacao'] ?? input.codExportacao ?? ''
        ).trim();
        const razaoSocial = String(
          root['nomeRazaoSocial'] ?? root['NomeRazaoSocial'] ?? input.razaoSocial ?? ''
        ).trim();
        const fantasia = String(root['fantasia'] ?? root['Fantasia'] ?? input.nome ?? '').trim();
        const cnpj = String(root['cnpj'] ?? root['Cnpj'] ?? input.cnpj ?? '').trim();

        if (estacionamentoId > 0) {
          this.setSessionEstacionamento({
            id: estacionamentoId,
            nome: fantasia || razaoSocial || `Estacionamento #${estacionamentoId}`,
            razaoSocial: razaoSocial || null,
            cnpj: cnpj || null,
            codExportacao: codExportacao || null,
          });
        }

        return { success: true };
      }),
      catchError((err: unknown) => {
        const message = this.getLoginErrorMessage(err);
        return of({ success: false, message });
      })
    );
  }

  /**
   * Transportadora: pátios onde o CNPJ da transportadora está cadastrado.
   * Formato compatível com LookupOption do modal de seleção.
   */
  listarMeusEstacionamentos(): Observable<
    Array<{
      id: number;
      label: string;
      cnpj: string;
      nome?: string | null;
      fantasia?: string | null;
      razaoSocial?: string | null;
      cidade?: string | null;
      bairro?: string | null;
      estado?: string | null;
      telefone?: string | null;
      codExportacao?: string | null;
      ambiente?: number | null;
      ambienteDescricao?: string | null;
    }>
  > {
    const url = `${environment.API_BASE_URL}/auth/Usuario/meus-estacionamentos`;
    return this.http.get<unknown>(url).pipe(
      map((body) => {
        const raw = unwrapServiceResult<unknown>(body);
        const rows = Array.isArray(raw) ? raw : [];
        return rows
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const o = item as Record<string, unknown>;
            const id = Number(o['estacionamentoId'] ?? o['EstacionamentoId'] ?? 0);
            if (!Number.isFinite(id) || id <= 0) return null;
            const fantasia = String(o['fantasia'] ?? o['Fantasia'] ?? '').trim();
            const razaoSocial = String(o['nomeRazaoSocial'] ?? o['NomeRazaoSocial'] ?? '').trim();
            const cnpj = String(o['cnpjEstacionamento'] ?? o['CnpjEstacionamento'] ?? '').trim();
            const cidade = String(o['cidade'] ?? o['Cidade'] ?? '').trim();
            const bairro = String(o['bairro'] ?? o['Bairro'] ?? '').trim();
            const estado = String(o['estado'] ?? o['Estado'] ?? '').trim();
            const telefone = String(o['telefone'] ?? o['Telefone'] ?? '').trim();
            const codExportacao = String(o['codExportacao'] ?? o['CodExportacao'] ?? '').trim();
            const ambienteRaw = o['ambiente'] ?? o['Ambiente'];
            const ambiente =
              ambienteRaw === null || ambienteRaw === undefined || ambienteRaw === ''
                ? null
                : Number(ambienteRaw);
            const ambienteDescricao =
              String(o['ambienteDescricao'] ?? o['AmbienteDescricao'] ?? '').trim() ||
              (ambiente === 1
                ? 'Desenvolvimento'
                : ambiente === 2
                  ? 'Homologação'
                  : ambiente === 3
                    ? 'Produção'
                    : null);
            const nome = fantasia || razaoSocial || `Estacionamento #${id}`;
            return {
              id: Math.trunc(id),
              label: nome,
              cnpj,
              nome,
              fantasia: fantasia || null,
              razaoSocial: razaoSocial || null,
              cidade: cidade || null,
              bairro: bairro || null,
              estado: estado || null,
              telefone: telefone || null,
              codExportacao: codExportacao || null,
              ambiente: Number.isFinite(ambiente as number) ? (ambiente as number) : null,
              ambienteDescricao,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x != null);
      }),
      catchError(() => of([]))
    );
  }

  /** Substitui o Bearer atual e espelha EmpresaId / TransportadoraId no loggedUser. */
  private applyAccessToken(token: string): void {
    const normalized = normalizeBearerValue(token);
    localStorage.setItem(this.TOKEN_KEY, normalized);

    const payload = decodeJwtPayload(normalized);
    const user = this.getLoggedUser();
    if (user && payload) {
      const empresaId = readEmpresaIdClaim(payload);
      if (empresaId && empresaId > 0) {
        user.empresaId = empresaId;
      } else if (this.isAdmin() || this.isTransportadoraRole()) {
        delete user.empresaId;
      }

      const transportadoraId = readTransportadoraIdClaim(payload);
      if (transportadoraId && transportadoraId > 0) {
        user.transportadoraId = transportadoraId;
      } else {
        delete user.transportadoraId;
      }

      localStorage.setItem(this.LOGGED_USER_KEY, JSON.stringify(user));
    }

    this.iniciarMonitoresDeSessao();
  }

  isEstacionamentoRole(): boolean {
    const perfil = (this.getLoggedUser()?.perfil ?? '').trim().toLowerCase();
    return perfil === 'estacionamento';
  }

  /** Perfil de usuário vinculado a uma transportadora (claim Role). */
  isTransportadoraRole(): boolean {
    const perfil = (this.getLoggedUser()?.perfil ?? '').trim().toLowerCase();
    return perfil.includes('transportadora');
  }

  /**
   * Transportadora da sessão: `loggedUser.transportadoraId` ou claim JWT `TransportadoraId`.
   */
  resolveTransportadoraId(): number | null {
    const fromUser = this.getLoggedUser()?.transportadoraId;
    if (typeof fromUser === 'number' && Number.isFinite(fromUser) && fromUser > 0) {
      return Math.trunc(fromUser);
    }

    const token = this.getAccessToken();
    if (!token) return null;
    const payload = decodeJwtPayload(normalizeBearerValue(token));
    if (!payload) return null;
    return readTransportadoraIdClaim(payload);
  }

  /**
   * Verifica se a tela de boas-vindas já foi vista
   */
  hasSeenWelcome(): boolean {
    return sessionStorage.getItem('welcomeSeen') === 'true';
  }

  /**
   * Rota padrão pós-login: tela vazia (sem abrir menu/submenu).
   */
  getDefaultAuthorizedRoute(): string {
    return '/app/inicio';
  }

  /**
   * Marcar tela de boas-vindas como vista
   */
  markWelcomeAsSeen(): void {
    sessionStorage.setItem('welcomeSeen', 'true');
  }
}

function isAdminPerfil(perfil: string | null | undefined): boolean {
  const p = (perfil ?? '').trim().toLowerCase();
  return (
    p === 'admin' ||
    p === 'administrator' ||
    p === 'administrador' ||
    p === 'adm'
  );
}

function isTransportadoraPerfil(perfil: string | null | undefined): boolean {
  return (perfil ?? '').trim().toLowerCase().includes('transportadora');
}

function collectJwtRoles(payload: Record<string, unknown>): string[] {
  const keys = [
    'role',
    'Role',
    'http://schemas.microsoft.com/ws/2008/06/identity/claims/role',
  ];
  const out: string[] = [];
  for (const key of keys) {
    const raw = payload[key];
    if (typeof raw === 'string' && raw.trim()) {
      out.push(raw.trim());
      continue;
    }
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (typeof item === 'string' && item.trim()) out.push(item.trim());
      }
    }
  }
  return Array.from(new Set(out));
}

function resolveJwtRole(payload: Record<string, unknown>): string | null {
  const roles = collectJwtRoles(payload);
  if (!roles.length) return null;

  // Preferir papel de negócio (JWT pode trazer ["Api","Admin"] na claim Role).
  const admin = roles.find((r) => isAdminPerfil(r));
  if (admin) return admin;

  const skip = new Set(['api', 'apiinterna', 'api_interna']);
  const business = roles.find((r) => !skip.has(r.trim().toLowerCase()));
  return business ?? roles[0];
}

function clearSessionEstacionamentoStorage(): void {
  try {
    sessionStorage.removeItem(SESSION_ESTACIONAMENTO_KEY);
  } catch {
    /* ignore */
  }
}

/** Chaves cujo valor é a string JWT (não confundir com o objeto `jwt: { token }`). */
const TOKEN_STRING_KEYS = [
  'token',
  'Token',
  'accessToken',
  'AccessToken',
  'access_token',
  'apiKey',
  'ApiKey',
  'bearerToken',
  'BearerToken',
];

/**
 * Extrai o token da resposta do POST Login.
 * Suporta formato `{ jwt: { token: "eyJ..." } }` (API GTS) e token na raiz.
 */
function extractTokenFromLoginBody(res: LoginResponse): string | null {
  const r = res as Record<string, unknown>;

  /** Envelope `jwt` / `Jwt` com `token` dentro. */
  for (const wrapperKey of ['jwt', 'Jwt']) {
    const wrapper = r[wrapperKey];
    if (wrapper && typeof wrapper === 'object' && !Array.isArray(wrapper)) {
      const w = wrapper as Record<string, unknown>;
      for (const tk of TOKEN_STRING_KEYS) {
        const tv = w[tk];
        if (typeof tv === 'string' && tv.trim()) return tv;
      }
    }
  }

  for (const key of TOKEN_STRING_KEYS) {
    const v = r[key];
    if (typeof v === 'string' && v.trim()) return v;
  }

  const nestedKeys = ['data', 'Data', 'result', 'Result', 'usuario', 'Usuario'];
  for (const nk of nestedKeys) {
    const inner = r[nk];
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
      const nested = inner as Record<string, unknown>;
      for (const wk of ['jwt', 'Jwt']) {
        const wrapper = nested[wk];
        if (wrapper && typeof wrapper === 'object' && !Array.isArray(wrapper)) {
          const w = wrapper as Record<string, unknown>;
          for (const tk of TOKEN_STRING_KEYS) {
            const tv = w[tk];
            if (typeof tv === 'string' && tv.trim()) return tv;
          }
        }
      }
      for (const key of TOKEN_STRING_KEYS) {
        const v = nested[key];
        if (typeof v === 'string' && v.trim()) return v;
      }
    }
  }

  return null;
}

function buildLoggedUserFromJwtClaims(
  fallbackUsername: string,
  payload: Record<string, unknown>,
  permissionKeys: string[]
): LoggedUser {
  const uniqueName = getJwtStringClaim(payload, 'unique_name', 'uniqueName', 'preferred_username');
  const email = getJwtStringClaim(payload, 'email', 'Email');
  const nameId = getJwtStringClaim(payload, 'nameid', 'nameId', 'sub');
  const role = resolveJwtRole(payload);
  const empresaId = readEmpresaIdClaim(payload);
  const transportadoraId = readTransportadoraIdClaim(payload);

  const displayName = uniqueName ?? fallbackUsername;
  const perfil = role ?? 'Operador';

  const isAdmin = isAdminPerfil(perfil);
  const hasConfigInPermissions = permissionKeys.some((k) => /config/i.test(k));

  return {
    username: displayName,
    perfil,
    permissionKeys,
    email: email ?? undefined,
    nameId: nameId ?? undefined,
    empresaId: empresaId ?? undefined,
    transportadoraId: transportadoraId ?? undefined,
    permissoes: {
      acessoConfiguracoes: isAdmin || hasConfigInPermissions,
      verHome: true,
    },
  };
}

/** Claim `EmpresaId` do JWT (= EstacionamentoId do vínculo do usuário). */
function readEmpresaIdClaim(payload: Record<string, unknown>): number | null {
  const raw =
    payload['EmpresaId'] ??
    payload['empresaId'] ??
    payload['EstacionamentoId'] ??
    payload['estacionamentoId'];
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.trunc(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const n = Number(raw.trim());
    if (Number.isFinite(n) && n > 0) return Math.trunc(n);
  }
  return null;
}

/** Claim `TransportadoraId` do JWT (usuário vinculado a transportadora). */
function readTransportadoraIdClaim(payload: Record<string, unknown>): number | null {
  const raw = payload['TransportadoraId'] ?? payload['transportadoraId'];
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.trunc(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const n = Number(raw.trim());
    if (Number.isFinite(n) && n > 0) return Math.trunc(n);
  }
  return null;
}

/** `EstacionamentoId` / `estacionamentoId` no body do login (UsuarioAcessOutput). */
function readEstacionamentoIdFromLoginBody(res: LoginResponse): number | null {
  const root = res as Record<string, unknown>;
  const raw =
    root['estacionamentoId'] ??
    root['EstacionamentoId'] ??
    (root['result'] && typeof root['result'] === 'object'
      ? (root['result'] as Record<string, unknown>)['estacionamentoId'] ??
        (root['result'] as Record<string, unknown>)['EstacionamentoId']
      : null);
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.trunc(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const n = Number(raw.trim());
    if (Number.isFinite(n) && n > 0) return Math.trunc(n);
  }
  return null;
}

/** `CodExportacao` no body do login (UsuarioAcessOutput). */
function readCodExportacaoFromLoginBody(res: LoginResponse): string | null {
  const root = res as Record<string, unknown>;
  const raw =
    root['codExportacao'] ??
    root['CodExportacao'] ??
    (root['result'] && typeof root['result'] === 'object'
      ? (root['result'] as Record<string, unknown>)['codExportacao'] ??
        (root['result'] as Record<string, unknown>)['CodExportacao']
      : null);
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  return null;
}

function extractMenusFromLoginBody(res: LoginResponse, jwtRole?: string | null): SessionMenuAccess[] {
  const root = res as Record<string, unknown>;

  const candidates: unknown[] = [root['menus'], root['Menus']];
  const nestedKeys = ['result', 'Result', 'data', 'Data', 'usuario', 'Usuario'];
  for (const key of nestedKeys) {
    const value = root[key];
    const profileMenus = tryExtractProfileMenus(value, jwtRole);
    if (profileMenus) {
      candidates.unshift(profileMenus);
    }
    if (Array.isArray(value)) continue;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      candidates.push((value as Record<string, unknown>)['menus']);
      candidates.push((value as Record<string, unknown>)['Menus']);
    }
  }

  for (const candidate of candidates) {
    if (!Array.isArray(candidate)) continue;
    return candidate
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((menu) => {
        const id = toNumber(menu['id'] ?? menu['menuId'] ?? menu['moduleId']) ?? 0;
        const rotaRaw = toStringValue(menu['rota']) ?? toStringValue(menu['route']);
        const rota = normalizeLegacyAppRoute(rotaRaw) ?? rotaRaw;
        const descricaoRaw =
          toStringValue(menu['descricao']) ??
          toStringValue(menu['nome']) ??
          toStringValue(menu['menuDescricao']);
        const fromApi = toBoolean(
          menu['exibirNoSidebar'] ?? menu['mostrarSidebar'] ?? menu['exibeSidebar'] ?? menu['sidebar']
        );
        return {
          id,
          descricao: formatAppMenuDisplayLabel(descricaoRaw ?? '', rota),
          icone: toStringValue(menu['icone']),
          rota,
          ativo: toBoolean(menu['ativo'] ?? menu['isActive']),
          exibirNoSidebar: resolveExibirNoSidebar({
            id,
            kind: 'menu',
            rota,
            fromApi: fromApi === null ? undefined : fromApi,
          }),
          // Login só devolve menus do RolePermission → tratados como concedidos.
          selecionado: toBoolean(menu['selecionado'] ?? menu['selected']) ?? true,
          ordem: toNumber(menu['ordem'] ?? menu['menuOrdem']),
          subMenus: mapSubMenus(
            menu['subMenus'] ??
              menu['submenus'] ??
              menu['submodules'] ??
              menu['subModules'] ??
              menu['subMenusDto']
          ),
        };
      });
  }

  return [];
}

function mapSubMenus(value: unknown, parentRoute?: string | null): SessionSubMenuAccess[] {
  if (!Array.isArray(value)) return [];
  const shallow = value
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((sub) => mapSubMenuEntryShallow(sub));

  // 1º passo: resolve com pai explícito (API aninhada) ou irmão precedente (lista plana).
  const resolved = refineRelatorioRoutesAmongSiblings(
    shallow.map((sub, index) => {
      const parent = parentRoute ?? findPrecedingSectionParentRoute(shallow, index);
      const descricao = sub.descricao ?? '';
      const rota = resolveAppRouteFromNome(descricao, sub.rota ?? null, parent);
      const nestedRaw = sub._nestedRaw;
      const nestedFlat =
        nestedRaw != null ? mapSubMenus(nestedRaw, rota) : sub.subMenus ?? [];
      const { _nestedRaw: _, ...rest } = sub;
      return {
        ...rest,
        rota,
        subMenus: nestedFlat.length ? nestedFlat : undefined,
      };
    })
  );

  return nestSubMenusByRouteGeneric(resolved);
}

type ShallowSessionSub = SessionSubMenuAccess & { _nestedRaw?: unknown };

function mapSubMenuEntryShallow(sub: Record<string, unknown>): ShallowSessionSub {
  const id = toNumber(sub['id'] ?? sub['subMenuId'] ?? sub['menuId']) ?? 0;
  const rotaRaw = toStringValue(sub['rota']) ?? toStringValue(sub['subRota']);
  const rota = normalizeLegacyAppRoute(rotaRaw) ?? rotaRaw;
  const fromApi = toBoolean(
    sub['exibirNoSidebar'] ?? sub['mostrarSidebar'] ?? sub['exibeSidebar'] ?? sub['sidebar']
  );
  const nestedRaw =
    sub['subMenus'] ??
    sub['submenus'] ??
    sub['subModules'] ??
    sub['subModulesDto'] ??
    sub['SubMenus'];
  return {
    id,
    descricao:
      toStringValue(sub['descricao']) ??
      toStringValue(sub['nome']) ??
      toStringValue(sub['subDescricao']) ??
      toStringValue(sub['subNome']),
    rota,
    ativo: toBoolean(sub['ativo'] ?? sub['subAtivo']),
    exibirNoSidebar: resolveExibirNoSidebar({
      id,
      kind: 'sub',
      rota,
      fromApi: fromApi === null ? undefined : fromApi,
    }),
    selecionado: toBoolean(sub['selecionado'] ?? sub['subSelecionado']) ?? true,
    ordem: toNumber(sub['ordem'] ?? sub['subOrdem']),
    _nestedRaw: Array.isArray(nestedRaw) ? nestedRaw : undefined,
  };
}

/** Seções que podem ter um filho "Relatório" com rota própria. */
const RELATORIO_SECTION_PARENTS = [
  '/app/financeiro/faturamento',
  '/app/financeiro/pagamento',
  '/app/financeiro/pagamentos',
  '/app/cadastro/transportadoras',
  '/app/cadastro/transportadora',
  '/app/patio/movimentacoes',
] as const;

function normSessionRoute(route: string | null | undefined): string {
  return String(route ?? '')
    .trim()
    .toLowerCase()
    .replace(/\/+$/, '');
}

function isRelatorioSessionLabel(descricao: string | null | undefined): boolean {
  const label = (descricao ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return label === 'relatorio' || label === 'relatorios';
}

function findPrecedingSectionParentRoute(
  subs: SessionSubMenuAccess[],
  index: number
): string | null {
  const ordered = [...subs].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const target = subs[index];
  const ordIdx = ordered.indexOf(target);
  for (let i = ordIdx - 1; i >= 0; i--) {
    const sibling = ordered[i];
    // Evita ancorar o Relatório de pagamento no Relatório de faturamento (irmão precedente).
    if (isRelatorioSessionLabel(sibling?.descricao)) continue;
    const r = normSessionRoute(sibling?.rota);
    if (!r || r.endsWith('/relatorio') || r === '/app/relatorios' || r === '/app/relatorio') {
      continue;
    }
    for (const parent of RELATORIO_SECTION_PARENTS) {
      if (r === parent || r.startsWith(`${parent}/`)) {
        return parent.startsWith('/app/cadastro/transportadora')
          ? '/app/cadastro/transportadoras'
          : parent === '/app/financeiro/pagamentos'
            ? '/app/financeiro/pagamento'
            : parent;
      }
    }
  }
  return null;
}

function refineRelatorioRoutesAmongSiblings(subs: SessionSubMenuAccess[]): SessionSubMenuAccess[] {
  return subs.map((sub, index) => {
    const label = (sub.descricao ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const isRelatorio = label === 'relatorio' || label === 'relatorios';
    if (!isRelatorio) return sub;

    // Rota do login já traz o pai (app/patio/movimentacoes/relatorio, etc.).
    const fromLogin = canonicalizeRelatorioRouteFromLogin(sub.rota);
    if (fromLogin) {
      return fromLogin !== sub.rota ? { ...sub, rota: fromLogin } : sub;
    }

    const parent = findPrecedingSectionParentRoute(subs, index);
    if (!parent) return sub;
    const inferred = resolveAppRouteFromNome(sub.descricao ?? 'Relatório', sub.rota, parent);
    return inferred && inferred !== sub.rota ? { ...sub, rota: inferred } : sub;
  });
}

function tryExtractProfileMenus(value: unknown, jwtRole?: string | null): unknown[] | null {
  if (!Array.isArray(value)) return null;
  const profiles = value.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object');
  if (profiles.length === 0) return null;

  const normalizedRole = normalizeLooseText(jwtRole);
  if (normalizedRole) {
    for (const profile of profiles) {
      const perfil = normalizeLooseText(toStringValue(profile['perfil']) ?? toStringValue(profile['role']));
      const menus = profile['menus'] ?? profile['Menus'];
      if (perfil && perfil === normalizedRole && Array.isArray(menus)) {
        return menus;
      }
    }
  }

  for (const profile of profiles) {
    const menus = profile['menus'] ?? profile['Menus'];
    if (Array.isArray(menus)) {
      return menus;
    }
  }
  return null;
}

function toStringValue(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function toBoolean(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  return null;
}

function toNumber(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function normalizeLooseText(v: string | null | undefined): string {
  if (!v) return '';
  return v
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}
