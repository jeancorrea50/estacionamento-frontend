import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { throwIfServiceFailure, unwrapServiceResult } from '../utils/service-result.util';
import { ApiError } from '../models';
import type {
  ConfirmarEmailRequest,
  EsqueciSenhaFlowResult,
  RedefinirSenhaRequest,
  RedefinirSenhaResultDto,
  RegistroResult,
  RegisterInputRegister,
  RegisterInputUpdate,
  UsuarioCadastroOpcoes,
  UsuarioDetalheOutput,
  UsuarioOutput
} from '../types/usuario-api.types';

const FOTO_TIMEOUT_MS = 60000;
const API_BASE = environment.API_BASE_URL;
/** Contrato Swagger: tag Usuario — `GET|PUT|DELETE /api/auth/Usuario`, `GET /api/auth/Usuario/{id}` (id int32). */
const USUARIO_BASE = `${API_BASE}/auth/Usuario`;
const HTTP_TIMEOUT_MS = 60000;

/** Query de `GET /api/auth/Usuario` (UsuarioFiltroInput). */
export interface UsuarioListarFiltro {
  estacionamentoId?: number | null;
  transportadoraCodExportacao?: string | null;
}

function idSeg(id: string | number | undefined): string {
  if (id === undefined || id === null) return '';
  return String(id);
}

/**
 * Após `unwrapServiceResult`, o back pode devolver array direto ou um objeto paginado
 * (`itens`, `Items`, `data`, etc.) dentro de `result`.
 */
function extrairArrayUsuario(payload: unknown): UsuarioOutput[] {
  if (payload == null) {
    return [];
  }
  if (Array.isArray(payload)) {
    return payload as UsuarioOutput[];
  }
  if (typeof payload !== 'object') {
    return [];
  }
  const p = payload as Record<string, unknown>;
  const candidatos = [
    'itens',
    'Items',
    'data',
    'Data',
    'results',
    'Results',
    'lista',
    'Lista',
    'usuarios',
    'Usuarios',
    'users',
    'Users',
    'rows',
    'Rows'
  ];
  for (const k of candidatos) {
    const v = p[k];
    if (Array.isArray(v)) {
      return v as UsuarioOutput[];
    }
  }
  return [];
}

@Injectable({ providedIn: 'root' })
export class UsuarioApiService {
  private http = inject(HttpClient);

  /** GET api/auth/Usuario — listagem (única rota de consulta em lote no Swagger). */
  /** Filtros opcionais da API (Admin: visão global com estacionamento/transportadora do GtCentral). */
  listar(filtro?: UsuarioListarFiltro): Observable<UsuarioOutput[]> {
    let params = new HttpParams();
    if (filtro?.estacionamentoId && filtro.estacionamentoId > 0) {
      params = params.set('EstacionamentoId', String(filtro.estacionamentoId));
    }
    if (filtro?.transportadoraCodExportacao?.trim()) {
      params = params.set('TransportadoraCodExportacao', filtro.transportadoraCodExportacao.trim());
    }
    return this.http.get<unknown>(USUARIO_BASE, { params }).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map((body) => {
        const unwrapped = unwrapServiceResult<unknown>(body);
        return extrairArrayUsuario(unwrapped);
      })
    );
  }

  /** GET api/auth/Usuario/opcoes-cadastro */
  obterOpcoesCadastro(): Observable<UsuarioCadastroOpcoes> {
    return this.http.get<unknown>(`${USUARIO_BASE}/opcoes-cadastro`).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map((body) => unwrapServiceResult<UsuarioCadastroOpcoes>(body))
    );
  }

  /** GET api/auth/Usuario/{id} */
  obterPorId(id: string | number): Observable<UsuarioDetalheOutput> {
    return this.http.get<unknown>(`${USUARIO_BASE}/${encodeURIComponent(idSeg(id))}`).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map((body) => unwrapServiceResult<UsuarioDetalheOutput>(body))
    );
  }

  /**
   * POST api/auth/Usuario/Register
   * @returns conteúdo de result (pode conter RegistroResult).
   */
  register(dto: RegisterInputRegister): Observable<RegistroResult | unknown> {
    return this.http.post<unknown>(`${USUARIO_BASE}/Register`, dto).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map((body) => unwrapServiceResult<RegistroResult | unknown>(body))
    );
  }

  /** PUT api/auth/Usuario/{id} */
  atualizar(id: string | number, dto: RegisterInputUpdate): Observable<unknown> {
    return this.http
      .put<unknown>(`${USUARIO_BASE}/${encodeURIComponent(idSeg(id))}`, dto)
      .pipe(
        timeout(HTTP_TIMEOUT_MS),
        map((body) => unwrapServiceResult<unknown>(body))
      );
  }

  /** Foto de outro usuário: POST só inclui (permissão gravar); PUT inclui ou troca (alterar). */
  gravarFoto(id: string | number, arquivo: File, trocar: boolean): Observable<string | null> {
    const form = new FormData();
    form.append('arquivo', arquivo, arquivo.name);
    return this.http
      .request<unknown>(trocar ? 'PUT' : 'POST', `${USUARIO_BASE}/${encodeURIComponent(idSeg(id))}/foto`, {
        body: form,
      })
      .pipe(
        timeout(FOTO_TIMEOUT_MS),
        map((body) => unwrapServiceResult<{ fotoUrl: string | null }>(body)?.fotoUrl ?? null)
      );
  }

  removerFoto(id: string | number): Observable<void> {
    return this.http.delete<unknown>(`${USUARIO_BASE}/${encodeURIComponent(idSeg(id))}/foto`).pipe(
      timeout(FOTO_TIMEOUT_MS),
      map((body) => throwIfServiceFailure(body))
    );
  }

  /** DELETE api/auth/Usuario/{id} */
  excluir(id: string | number): Observable<unknown> {
    return this.http.delete<unknown>(`${USUARIO_BASE}/${encodeURIComponent(idSeg(id))}`).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map((body) => {
        if (body == null) return null;
        if (typeof body === 'object' && body !== null && 'success' in (body as object)) {
          return unwrapServiceResult<unknown>(body);
        }
        return body;
      })
    );
  }

  /** POST api/auth/Usuario/confirmar-email (público). */
  confirmarEmail(dto: ConfirmarEmailRequest): Observable<unknown> {
    return this.http.post<unknown>(`${USUARIO_BASE}/confirmar-email`, dto).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map((body) => {
        if (body == null) return null;
        if (typeof body === 'object' && 'success' in (body as object)) {
          return unwrapServiceResult<unknown>(body);
        }
        return body;
      })
    );
  }

  /** POST api/auth/Usuario/{id}/reenviar-confirmacao-email */
  reenviarConfirmacaoEmail(id: string | number): Observable<RegistroResult | unknown> {
    return this.http
      .post<unknown>(`${USUARIO_BASE}/${encodeURIComponent(idSeg(id))}/reenviar-confirmacao-email`, {})
      .pipe(
        timeout(HTTP_TIMEOUT_MS),
        map((body) => {
          throwIfServiceFailure(body);
          return unwrapServiceResult<RegistroResult | unknown>(body);
        })
      );
  }

  /** POST api/auth/Usuario/esqueci-senha (público, sem Bearer). */
  esqueciSenha(email: string): Observable<EsqueciSenhaFlowResult> {
    return this.http.post<unknown>(`${USUARIO_BASE}/esqueci-senha`, { email }).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map((body) => mapEsqueciSenhaEnvelope(body))
    );
  }

  /** POST api/auth/Usuario/redefinir-senha (público, sem Bearer). */
  redefinirSenha(dto: RedefinirSenhaRequest): Observable<RedefinirSenhaResultDto> {
    return this.http.post<unknown>(`${USUARIO_BASE}/redefinir-senha`, dto).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map((body) => {
        throwIfServiceFailure(body);
        return unwrapServiceResult<RedefinirSenhaResultDto>(body);
      })
    );
  }
}

const MENSAGEM_ESQUECI_SENHA_GENERICA =
  'Se existir uma conta com este e-mail, você receberá instruções para redefinir a senha.';

function pickTrimmedString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function mapEsqueciSenhaEnvelope(body: unknown): EsqueciSenhaFlowResult {
  throwIfServiceFailure(body);
  if (body == null || typeof body !== 'object') {
    const err: ApiError = { message: 'Resposta inválida do servidor.', status: undefined };
    throw err;
  }
  const b = body as Record<string, unknown>;
  const envelopeMsg = pickTrimmedString(b['message'] ?? b['Message']);
  const result = (b['result'] ?? b['Result']) as Record<string, unknown> | undefined;
  const resultMsg =
    result && typeof result === 'object'
      ? pickTrimmedString(result['mensagem'] ?? result['Mensagem'])
      : null;
  const userMessage =
    [envelopeMsg, resultMsg, MENSAGEM_ESQUECI_SENHA_GENERICA].find((m) => m && m.length > 0) ??
    MENSAGEM_ESQUECI_SENHA_GENERICA;

  let devLink: string | null = null;
  let emailEnviado: boolean | undefined;
  if (result && typeof result === 'object') {
    const raw = result['linkRedefinicaoNoFrontend'] ?? result['LinkRedefinicaoNoFrontend'];
    devLink = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    const ev = result['emailEnviado'] ?? result['EmailEnviado'];
    if (typeof ev === 'boolean') {
      emailEnviado = ev;
    }
  }

  return { userMessage, devLink, emailEnviado };
}
