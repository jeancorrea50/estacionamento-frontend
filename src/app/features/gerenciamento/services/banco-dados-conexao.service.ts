import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  mergeServiceResultToRoot,
  throwIfServiceFailure,
} from '../../../core/api/utils/service-result.util';
import type {
  AmbienteBancoDados,
  BancoDadosConexao,
  BancoDadosConexaoFormPayload,
  BancoDadosConexaoMigration,
  BancoDadosConexaoOpcoes,
  BancoDadosConexaoSalvarResult,
  BancoDadosConexaoTestarResult,
  BancoDadosConexaoTransferirPayload,
  BancoDadosNomeSelect,
  BancoDadosNomeSugerido,
  EstacionamentoSelect,
  SelectItem,
  TipoBancoDados,
  TransferenciaBancoDados,
  TransferenciaEnfileiradaResult,
  ExcluirBancoEnfileiradoResult,
  AuditoriaEvento,
  AuditoriaListaResult,
  LimparDadosBancoResult,
  ExcluirTudoEstacionamentoPayload,
  ExcluirTudoEstacionamentoResult,
  EstacionamentoTenantStatus,
  SincronizarTenantResult,
  BackupRealizado,
  MigracoesBanco,
  PainelBackups,
  PainelMigracoes,
  RestauracaoRealizada,
  RestaurarPayload,
  ServidorBancoDados,
} from '../models/banco-dados-conexao.models';

function normalizeServidor(s: ServidorBancoDados): ServidorBancoDados {
  return {
    ...s,
    volumes: Array.isArray(s.volumes) ? s.volumes : [],
    bancos: Array.isArray(s.bancos) ? s.bancos : [],
    quantidadePerfis: Number(s.quantidadePerfis ?? 0) || 0,
  };
}

function normalizeMigracoesBanco(m: MigracoesBanco): MigracoesBanco {
  return {
    ...m,
    aplicadas: Number(m.aplicadas ?? 0) || 0,
    pendentes: Array.isArray(m.pendentes) ? m.pendentes : [],
  };
}

const API = `${environment.API_BASE_URL}/BancoDadosConexao`;

function peel<T>(body: unknown): T {
  if (body && typeof body === 'object') {
    const merged = mergeServiceResultToRoot(body as Record<string, unknown>);
    const r = merged['result'] ?? merged['Result'] ?? merged['data'] ?? merged['Data'] ?? merged;
    return r as T;
  }
  return body as T;
}

function normalizeMigrationItem(raw: Record<string, unknown>): BancoDadosConexaoMigration {
  return {
    id: Number(raw['id'] ?? raw['Id'] ?? 0),
    bancoDadosConexaoId: Number(raw['bancoDadosConexaoId'] ?? raw['BancoDadosConexaoId'] ?? 0),
    ambiente: Number(raw['ambiente'] ?? raw['Ambiente'] ?? 0) as BancoDadosConexaoMigration['ambiente'],
    host: String(raw['host'] ?? raw['Host'] ?? ''),
    porta: Number(raw['porta'] ?? raw['Porta'] ?? 0),
    nomeBanco: String(raw['nomeBanco'] ?? raw['NomeBanco'] ?? ''),
    migrationName: String(raw['migrationName'] ?? raw['MigrationName'] ?? ''),
    status: Number(raw['status'] ?? raw['Status'] ?? 0) as BancoDadosConexaoMigration['status'],
    statusDescricao: (raw['statusDescricao'] ?? raw['StatusDescricao']) as string | undefined,
    detalheFalhaJson: (raw['detalheFalhaJson'] ?? raw['DetalheFalhaJson'] ?? null) as string | null,
    dataCriacao: String(raw['dataCriacao'] ?? raw['DataCriacao'] ?? ''),
    dataUltimaAtualizacao: String(raw['dataUltimaAtualizacao'] ?? raw['DataUltimaAtualizacao'] ?? ''),
    dataAplicacao: (raw['dataAplicacao'] ?? raw['DataAplicacao'] ?? null) as string | null,
  };
}

function normalizeConexao(item: BancoDadosConexao): BancoDadosConexao {
  const rec = item as unknown as Record<string, unknown>;
  const rawMig = rec['migration'] ?? rec['Migration'];
  const list = Array.isArray(rawMig)
    ? rawMig
        .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
        .map(normalizeMigrationItem)
    : [];
  return { ...item, migration: list };
}

function normalizeExcluirTudo(
  raw: Record<string, unknown> | null | undefined,
  estacionamentoIdFallback: number
): ExcluirTudoEstacionamentoResult {
  const r = raw && typeof raw === 'object' ? raw : {};
  const linhasRaw = r['linhasRemovidas'] ?? r['LinhasRemovidas'];
  const linhasRemovidas: Record<string, number> = {};
  if (linhasRaw && typeof linhasRaw === 'object' && !Array.isArray(linhasRaw)) {
    for (const [k, v] of Object.entries(linhasRaw as Record<string, unknown>)) {
      linhasRemovidas[k] = Number(v ?? 0) || 0;
    }
  }
  const avisosRaw = r['avisos'] ?? r['Avisos'];
  return {
    estacionamentoId:
      Number(r['estacionamentoId'] ?? r['EstacionamentoId'] ?? estacionamentoIdFallback) ||
      estacionamentoIdFallback,
    descricao: String(r['descricao'] ?? r['Descricao'] ?? ''),
    codExportacao: String(r['codExportacao'] ?? r['CodExportacao'] ?? ''),
    linhasRemovidas,
    usuariosRemovidos: Number(r['usuariosRemovidos'] ?? r['UsuariosRemovidos'] ?? 0) || 0,
    avisos: Array.isArray(avisosRaw)
      ? avisosRaw.filter((a): a is string => typeof a === 'string' && !!a.trim())
      : [],
  };
}

function readNumOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeTenantStatus(
  raw: Record<string, unknown> | null | undefined,
  estacionamentoIdFallback: number
): EstacionamentoTenantStatus {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    estacionamentoId:
      readNumOrNull(r['estacionamentoId'] ?? r['EstacionamentoId']) ?? estacionamentoIdFallback,
    codExportacao: String(r['codExportacao'] ?? r['CodExportacao'] ?? ''),
    bancoAcessivel: Boolean(r['bancoAcessivel'] ?? r['BancoAcessivel'] ?? false),
    existeNoTenant: Boolean(r['existeNoTenant'] ?? r['ExisteNoTenant'] ?? false),
    estacionamentoIdNoTenant: readNumOrNull(
      r['estacionamentoIdNoTenant'] ?? r['EstacionamentoIdNoTenant']
    ),
    mensagem: String(r['mensagem'] ?? r['Mensagem'] ?? ''),
  };
}

function normalizeSincronizarTenant(
  raw: Record<string, unknown> | null | undefined,
  estacionamentoIdFallback: number
): SincronizarTenantResult {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    estacionamentoId:
      readNumOrNull(r['estacionamentoId'] ?? r['EstacionamentoId']) ?? estacionamentoIdFallback,
    codExportacao: String(r['codExportacao'] ?? r['CodExportacao'] ?? ''),
    criado: Boolean(r['criado'] ?? r['Criado'] ?? false),
    estacionamentoIdNoTenant:
      readNumOrNull(r['estacionamentoIdNoTenant'] ?? r['EstacionamentoIdNoTenant']) ?? 0,
    mensagem: String(r['mensagem'] ?? r['Mensagem'] ?? ''),
  };
}

@Injectable({ providedIn: 'root' })
export class BancoDadosConexaoService {
  private readonly http = inject(HttpClient);

  listar(): Observable<BancoDadosConexao[]> {
    return this.http.get<unknown>(API).pipe(
      map((body) => {
        const raw = peel<unknown>(body);
        const lista = Array.isArray(raw) ? (raw as BancoDadosConexao[]) : [];
        return lista.map(normalizeConexao);
      })
    );
  }

  obterPorId(id: number): Observable<BancoDadosConexao> {
    return this.http
      .get<unknown>(`${API}/${id}`)
      .pipe(map((body) => normalizeConexao(peel<BancoDadosConexao>(body))));
  }

  listarOpcoes(): Observable<BancoDadosConexaoOpcoes> {
    return this.http.get<unknown>(`${API}/opcoes`).pipe(map((body) => peel<BancoDadosConexaoOpcoes>(body)));
  }

  listarHosts(): Observable<SelectItem[]> {
    return this.http.get<unknown>(`${API}/opcoes/hosts`).pipe(
      map((body) => {
        const raw = peel<unknown>(body);
        return Array.isArray(raw) ? (raw as SelectItem[]) : [];
      })
    );
  }

  listarBancos(host?: string | null): Observable<BancoDadosNomeSelect[]> {
    let params = new HttpParams();
    if (host?.trim()) params = params.set('host', host.trim());
    return this.http.get<unknown>(`${API}/opcoes/bancos`, { params }).pipe(
      map((body) => {
        const raw = peel<unknown>(body);
        return Array.isArray(raw) ? (raw as BancoDadosNomeSelect[]) : [];
      })
    );
  }

  listarEstacionamentos(): Observable<EstacionamentoSelect[]> {
    return this.http.get<unknown>(`${API}/opcoes/estacionamentos`).pipe(
      map((body) => {
        const raw = peel<unknown>(body);
        return Array.isArray(raw) ? (raw as EstacionamentoSelect[]) : [];
      })
    );
  }

  /** GET /api/BancoDadosConexao/sugerir-nome */
  sugerirNome(params: {
    descricao: string;
    ambiente: AmbienteBancoDados | number;
    tipoBanco: TipoBancoDados | number;
    ignorarId?: number | null;
  }): Observable<BancoDadosNomeSugerido> {
    let httpParams = new HttpParams()
      .set('descricao', params.descricao.trim())
      .set('ambiente', String(params.ambiente))
      .set('tipoBanco', String(params.tipoBanco));
    if (params.ignorarId && params.ignorarId > 0) {
      httpParams = httpParams.set('ignorarId', String(params.ignorarId));
    }
    return this.http.get<unknown>(`${API}/sugerir-nome`, { params: httpParams }).pipe(
      map((body) => {
        const raw = peel<Record<string, unknown>>(body) ?? {};
        return {
          nomeBanco: String(raw['nomeBanco'] ?? raw['NomeBanco'] ?? '').trim(),
          descricaoSlug: String(raw['descricaoSlug'] ?? raw['DescricaoSlug'] ?? '').trim(),
          ambienteCodigo: String(raw['ambienteCodigo'] ?? raw['AmbienteCodigo'] ?? '').trim(),
          maxLength: Number(raw['maxLength'] ?? raw['MaxLength'] ?? 128) || 128,
          padrao: String(raw['padrao'] ?? raw['Padrao'] ?? ''),
        } satisfies BancoDadosNomeSugerido;
      })
    );
  }

  testar(payload: BancoDadosConexaoFormPayload & { id?: number }): Observable<BancoDadosConexaoTestarResult> {
    return this.http
      .post<unknown>(`${API}/testar`, payload)
      .pipe(map((body) => peel<BancoDadosConexaoTestarResult>(body)));
  }

  /**
   * POST /api/BancoDadosConexao — valida, grava perfil, enfileira migrations (202).
   * Resposta: `{ sucesso, mensagem, hangfireJobId, data: { perfil } }` ou envelope legado.
   */
  gravar(payload: BancoDadosConexaoFormPayload): Observable<BancoDadosConexaoSalvarResult> {
    return this.http.post<unknown>(API, payload).pipe(map((body) => this.mapSalvarResult(body)));
  }

  alterar(payload: BancoDadosConexaoFormPayload & { id: number }): Observable<BancoDadosConexaoSalvarResult> {
    return this.http.put<unknown>(API, payload).pipe(map((body) => this.mapSalvarResult(body)));
  }

  private mapSalvarResult(body: unknown): BancoDadosConexaoSalvarResult {
    if (!body || typeof body !== 'object') {
      return { perfil: peel<BancoDadosConexao>(body) };
    }
    const o = mergeServiceResultToRoot(body as Record<string, unknown>);
    const dataRaw = o['data'] ?? o['Data'];
    const data =
      dataRaw != null && typeof dataRaw === 'object' ? (dataRaw as Record<string, unknown>) : null;
    const perfilRaw =
      data?.['perfil'] ??
      data?.['Perfil'] ??
      o['perfil'] ??
      o['Perfil'] ??
      (o['id'] != null || o['Id'] != null ? o : null);

    return {
      perfil: normalizeConexao((perfilRaw ?? peel<BancoDadosConexao>(body)) as BancoDadosConexao),
      mensagem: String(o['mensagem'] ?? o['Mensagem'] ?? '').trim() || undefined,
      hangfireJobId: (o['hangfireJobId'] ?? o['HangfireJobId']) as string | undefined,
      migracaoEnfileirada: Boolean(o['migracaoEnfileirada'] ?? o['MigracaoEnfileirada'] ?? false),
    };
  }

  /** POST /api/BancoDadosConexao/transferir — enfileira BACPAC (202). */
  transferir(payload: BancoDadosConexaoTransferirPayload): Observable<TransferenciaEnfileiradaResult> {
    return this.http.post<unknown>(`${API}/transferir`, payload).pipe(
      map((body) => {
        if (!body || typeof body !== 'object') {
          return { sucesso: false, mensagem: 'Resposta inválida.' };
        }
        const o = mergeServiceResultToRoot(body as Record<string, unknown>);
        const dataRaw = o['data'] ?? o['Data'];
        const hasEnvelope =
          'hangfireJobId' in o ||
          'HangfireJobId' in o ||
          (dataRaw != null && typeof dataRaw === 'object');

        if (hasEnvelope) {
          return {
            sucesso: Boolean(o['sucesso'] ?? o['Sucesso'] ?? true),
            mensagem: String(o['mensagem'] ?? o['Mensagem'] ?? ''),
            hangfireJobId: (o['hangfireJobId'] ?? o['HangfireJobId']) as string | undefined,
            data: dataRaw as TransferenciaBancoDados | undefined,
          };
        }

        return { sucesso: true, data: peel<TransferenciaBancoDados>(body) };
      })
    );
  }

  /** POST /api/BancoDadosConexao/{id}/migrar — aplica migrations pendentes do Gts neste perfil. */
  migrar(id: number): Observable<{ sucesso: boolean; mensagem?: string; data?: unknown }> {
    return this.http.post<unknown>(`${API}/${id}/migrar`, {}).pipe(
      map((body) => {
        if (!body || typeof body !== 'object') {
          return { sucesso: false, mensagem: 'Resposta inválida.' };
        }
        const o = mergeServiceResultToRoot(body as Record<string, unknown>);
        return {
          sucesso: Boolean(o['sucesso'] ?? o['Sucesso'] ?? true),
          mensagem: String(o['mensagem'] ?? o['Mensagem'] ?? '').trim() || undefined,
          data: o['result'] ?? o['Result'] ?? o['data'] ?? o['Data'],
        };
      })
    );
  }

  /** POST /api/BancoDadosConexao/migrar-todos — aplica pendências em todos os perfis ativos. */
  migrarTodos(ambiente?: AmbienteBancoDados | null): Observable<{ sucesso: boolean; mensagem?: string; data?: unknown }> {
    let params = new HttpParams();
    if (ambiente != null) params = params.set('ambiente', String(ambiente));
    return this.http.post<unknown>(`${API}/migrar-todos`, {}, { params }).pipe(
      map((body) => {
        if (!body || typeof body !== 'object') {
          return { sucesso: false, mensagem: 'Resposta inválida.' };
        }
        const o = mergeServiceResultToRoot(body as Record<string, unknown>);
        return {
          sucesso: Boolean(o['sucesso'] ?? o['Sucesso'] ?? true),
          mensagem: String(o['mensagem'] ?? o['Mensagem'] ?? '').trim() || undefined,
          data: o['result'] ?? o['Result'] ?? o['data'] ?? o['Data'],
        };
      })
    );
  }

  /** POST /api/BancoDadosConexao/{id}/excluir — enfileira DROP (202). Só Dev/Homolog no backend. */
  excluir(id: number): Observable<ExcluirBancoEnfileiradoResult> {
    return this.http.post<unknown>(`${API}/${id}/excluir`, {}).pipe(
      map((body) => {
        if (!body || typeof body !== 'object') {
          return { sucesso: false, mensagem: 'Resposta inválida.' };
        }
        const o = mergeServiceResultToRoot(body as Record<string, unknown>);
        return {
          sucesso: Boolean(o['sucesso'] ?? o['Sucesso'] ?? true),
          mensagem: String(o['mensagem'] ?? o['Mensagem'] ?? '').trim() || undefined,
          hangfireJobId: (o['hangfireJobId'] ?? o['HangfireJobId']) as string | undefined,
          exclusaoEnfileirada: Boolean(o['exclusaoEnfileirada'] ?? o['ExclusaoEnfileirada'] ?? false),
        };
      })
    );
  }

  obterTransferencia(id: number): Observable<TransferenciaBancoDados> {
    return this.http
      .get<unknown>(`${API}/transferencias/${id}`)
      .pipe(map((body) => peel<TransferenciaBancoDados>(body)));
  }

  listarTransferencias(codExportacao?: string | null): Observable<TransferenciaBancoDados[]> {
    let params = new HttpParams();
    if (codExportacao?.trim()) params = params.set('codExportacao', codExportacao.trim());
    return this.http.get<unknown>(`${API}/transferencias`, { params }).pipe(
      map((body) => {
        const raw = peel<unknown>(body);
        return Array.isArray(raw) ? (raw as TransferenciaBancoDados[]) : [];
      })
    );
  }

  /** POST /api/BancoDadosConexao/{id}/limpar — zera dados operacionais (SQL Server). */
  limpar(id: number): Observable<LimparDadosBancoResult> {
    return this.http.post<unknown>(`${API}/${id}/limpar`, {}).pipe(
      map((body) => {
        if (!body || typeof body !== 'object') {
          return { sucesso: false, mensagem: 'Resposta inválida.' };
        }
        const o = mergeServiceResultToRoot(body as Record<string, unknown>);
        return {
          sucesso: Boolean(o['sucesso'] ?? o['Sucesso'] ?? true),
          mensagem: String(o['mensagem'] ?? o['Mensagem'] ?? '').trim() || undefined,
          hangfireJobId: (o['hangfireJobId'] ?? o['HangfireJobId']) as string | undefined,
          limpezaEnfileirada: Boolean(o['limpezaEnfileirada'] ?? o['LimpezaEnfileirada'] ?? false),
        };
      })
    );
  }

  /**
   * POST /api/BancoDadosConexao/estacionamentos/{estacionamentoId}/excluir-tudo
   * Remove o estacionamento, seus usuários e vínculos (banco do tenant + GtCentral). Irreversível.
   * `confirmacao` = descrição do estacionamento (ou Id, se vazia) — validada no backend.
   */
  excluirTudoEstacionamento(
    estacionamentoId: number,
    confirmacao: string
  ): Observable<ExcluirTudoEstacionamentoResult> {
    const payload: ExcluirTudoEstacionamentoPayload = { confirmacao };
    return this.http
      .post<unknown>(`${API}/estacionamentos/${estacionamentoId}/excluir-tudo`, payload)
      .pipe(
        map((body) => {
          throwIfServiceFailure(body);
          return normalizeExcluirTudo(peel<Record<string, unknown>>(body), estacionamentoId);
        })
      );
  }

  /** GET /api/BancoDadosConexao/estacionamentos/{estacionamentoId}/tenant-status */
  obterTenantStatus(estacionamentoId: number): Observable<EstacionamentoTenantStatus> {
    return this.http
      .get<unknown>(`${API}/estacionamentos/${estacionamentoId}/tenant-status`)
      .pipe(
        map((body) => {
          throwIfServiceFailure(body);
          return normalizeTenantStatus(peel<Record<string, unknown>>(body), estacionamentoId);
        })
      );
  }

  /** POST /api/BancoDadosConexao/estacionamentos/{estacionamentoId}/sincronizar-tenant (sem body) */
  sincronizarTenant(estacionamentoId: number): Observable<SincronizarTenantResult> {
    return this.http
      .post<unknown>(`${API}/estacionamentos/${estacionamentoId}/sincronizar-tenant`, null)
      .pipe(
        map((body) => {
          throwIfServiceFailure(body);
          return normalizeSincronizarTenant(peel<Record<string, unknown>>(body), estacionamentoId);
        })
      );
  }

  /* ------------------------------------------------------------ painel (abas) */

  /** GET painel/servidores — capacidade (disco, memória, bancos) de cada servidor SQL. */
  painelServidores(): Observable<ServidorBancoDados[]> {
    return this.http.get<unknown>(`${API}/painel/servidores`).pipe(
      map((body) => {
        const raw = peel<unknown>(body);
        return Array.isArray(raw) ? (raw as ServidorBancoDados[]).map(normalizeServidor) : [];
      })
    );
  }

  /** GET painel/migracoes — aplicadas/pendentes do GtCentral e de cada perfil. */
  painelMigracoes(): Observable<PainelMigracoes> {
    return this.http.get<unknown>(`${API}/painel/migracoes`).pipe(
      map((body) => {
        const raw = (peel<Partial<PainelMigracoes>>(body) ?? {}) as Partial<PainelMigracoes>;
        return {
          central: raw.central ? normalizeMigracoesBanco(raw.central) : null,
          perfis: Array.isArray(raw.perfis) ? raw.perfis.map(normalizeMigracoesBanco) : [],
          totalMigrationsGts: Number(raw.totalMigrationsGts ?? 0) || 0,
        };
      })
    );
  }

  /** GET painel/backups — .bak da pasta de backup do servidor central. */
  painelBackups(): Observable<PainelBackups> {
    return this.http.get<unknown>(`${API}/painel/backups`).pipe(
      map((body) => {
        const raw = (peel<Partial<PainelBackups>>(body) ?? {}) as Partial<PainelBackups>;
        return {
          restauracaoHabilitada: Boolean(raw.restauracaoHabilitada),
          motivoRestauracaoDesabilitada: raw.motivoRestauracaoDesabilitada ?? null,
          pastaBackup: String(raw.pastaBackup ?? ''),
          bancoCentral: String(raw.bancoCentral ?? ''),
          hostCentral: String(raw.hostCentral ?? ''),
          erro: raw.erro ?? null,
          arquivos: Array.isArray(raw.arquivos) ? raw.arquivos : [],
          bancosDisponiveis: Array.isArray(raw.bancosDisponiveis) ? raw.bancosDisponiveis : [],
        };
      })
    );
  }

  /** POST painel/backups — backup COPY_ONLY de um banco do servidor central. */
  realizarBackup(banco: string): Observable<BackupRealizado> {
    return this.http
      .post<unknown>(`${API}/painel/backups`, { banco })
      .pipe(map((body) => peel<BackupRealizado>(body)));
  }

  /** POST painel/restaurar — só fora da produção (o backend recusa em produção). */
  restaurar(payload: RestaurarPayload): Observable<RestauracaoRealizada> {
    return this.http.post<unknown>(`${API}/painel/restaurar`, payload).pipe(
      map((body) => {
        const raw = peel<RestauracaoRealizada>(body);
        return { ...raw, migrationsCentralAplicadas: raw?.migrationsCentralAplicadas ?? [] };
      })
    );
  }

  /** GET /api/BancoDadosConexao/auditoria */
  listarAuditoria(params?: {
    entidade?: string;
    pagina?: number;
    tamanho?: number;
  }): Observable<AuditoriaListaResult> {
    let httpParams = new HttpParams();
    if (params?.entidade?.trim()) httpParams = httpParams.set('entidade', params.entidade.trim());
    if (params?.pagina != null && params.pagina > 0) {
      httpParams = httpParams.set('pagina', String(params.pagina));
    }
    if (params?.tamanho != null && params.tamanho > 0) {
      httpParams = httpParams.set('tamanho', String(params.tamanho));
    }
    return this.http.get<unknown>(`${API}/auditoria`, { params: httpParams }).pipe(
      map((body) => this.mapAuditoriaLista(peel<unknown>(body)))
    );
  }

  private mapAuditoriaLista(raw: unknown): AuditoriaListaResult {
    const empty: AuditoriaListaResult = { itens: [], total: 0, pagina: 1, tamanho: 20 };
    if (!raw || typeof raw !== 'object') return empty;
    const o = raw as Record<string, unknown>;
    const listRaw = o['itens'] ?? o['Itens'] ?? o['items'] ?? o['Items'];
    const itens = Array.isArray(listRaw)
      ? listRaw
          .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
          .map((r) => this.normalizeAuditoriaEvento(r))
      : [];
    return {
      itens,
      total: Number(o['total'] ?? o['Total'] ?? itens.length) || 0,
      pagina: Number(o['pagina'] ?? o['Pagina'] ?? 1) || 1,
      tamanho: Number(o['tamanho'] ?? o['Tamanho'] ?? 20) || 20,
    };
  }

  private normalizeAuditoriaEvento(raw: Record<string, unknown>): AuditoriaEvento {
    return {
      id: Number(raw['id'] ?? raw['Id'] ?? 0),
      entidade: String(raw['entidade'] ?? raw['Entidade'] ?? ''),
      entidadeId: Number(raw['entidadeId'] ?? raw['EntidadeId'] ?? 0),
      acao: String(raw['acao'] ?? raw['Acao'] ?? ''),
      usuarioId: (raw['usuarioId'] ?? raw['UsuarioId'] ?? null) as number | null,
      usuarioNome: (raw['usuarioNome'] ?? raw['UsuarioNome'] ?? null) as string | null,
      detalheJson: (raw['detalheJson'] ?? raw['DetalheJson'] ?? null) as string | null,
      dataEvento: String(raw['dataEvento'] ?? raw['DataEvento'] ?? ''),
    };
  }
}
