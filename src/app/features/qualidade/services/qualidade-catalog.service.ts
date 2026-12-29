import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { listarTodosCasosQualidade, QUALIDADE_INVENTARIO } from '../data/qualidade-inventario.data';
import { listarSpecsOrfaos } from '../data/qualidade-automacao-mapa.data';
import type {
  QualidadeArtefatoSuite,
  QualidadeCasoView,
  QualidadeExecucaoStorePayload,
  QualidadeModulo,
  QualidadeResumoIndicadores,
  QualidadeStatus,
} from '../models/qualidade.models';
import { QualidadeExecutionRepository } from '../repositories/qualidade-execution.repository';
import { LocalQualidadeExecutionRepository } from '../repositories/local-qualidade-execution.repository';
import { QualidadeAutomacaoResultadosService } from './qualidade-automacao-resultados.service';

/** Fallback: se o token abstrato não estiver no injector, usa store local. */

export interface QualidadeCatalogSnapshot {
  modulos: QualidadeModulo[];
  casos: QualidadeCasoView[];
  resumo: QualidadeResumoIndicadores;
  specsOrfaos: string[];
  store: QualidadeExecucaoStorePayload;
  vitest: QualidadeArtefatoSuite;
  backend: QualidadeArtefatoSuite;
  playwright: QualidadeArtefatoSuite;
}

/** Aprovado só quando todos os testes do caso rodaram e passaram; uma falha basta para falhar. */
export function statusDeArtefato(
  specs: string[] | undefined,
  suites: QualidadeArtefatoSuite[]
): 'aprovado' | 'falhou' | 'nao_executado' | null {
  if (!specs?.length) return null;
  const resultados = specs.map((spec) => {
    const key = spec.replace(/\\/g, '/');
    return suites.find((s) => s.porArquivo[key])?.porArquivo[key] ?? null;
  });
  if (resultados.includes('falhou')) return 'falhou';
  if (resultados.every((r) => r === 'aprovado')) return 'aprovado';
  return resultados.some((r) => r !== null) ? 'nao_executado' : null;
}

export function statusEfetivo(
  manual: QualidadeStatus | undefined,
  artefato: 'aprovado' | 'falhou' | 'nao_executado' | null,
  tipoCobertura: string
): QualidadeStatus {
  // Falha na publicação sempre aparece, mesmo com um registro manual antigo de aprovação.
  if (artefato === 'falhou') return 'falhou';
  if (manual) return manual;
  if (artefato === 'aprovado') return 'aprovado';
  if (tipoCobertura === 'sem_cobertura') return 'nao_automatizado';
  return 'nao_executado';
}

@Injectable({ providedIn: 'root' })
export class QualidadeCatalogService {
  private readonly localRepo = inject(LocalQualidadeExecutionRepository);
  private readonly automacao = inject(QualidadeAutomacaoResultadosService);
  private readonly repo: QualidadeExecutionRepository =
    inject(QualidadeExecutionRepository, { optional: true }) ?? this.localRepo;

  /** Expõe o repositório ativo (local agora; HTTP no futuro). */
  get executionRepo(): QualidadeExecutionRepository {
    return this.repo;
  }

  carregarSnapshot(): Observable<QualidadeCatalogSnapshot> {
    return forkJoin({
      store: this.repo.carregar(),
      vitest: this.automacao.carregarVitest().pipe(
        catchError(() => of(this.automacao.artefatoVazio('vitest', 'Falha ao ler artefato')))
      ),
      backend: this.automacao.carregarBackend().pipe(
        catchError(() => of(this.automacao.artefatoVazio('xunit', 'Falha ao ler artefato')))
      ),
      playwright: this.automacao.carregarPlaywright().pipe(
        catchError(() => of(this.automacao.artefatoVazio('playwright', 'Falha ao ler artefato')))
      ),
    }).pipe(map(({ store, vitest, backend, playwright }) => this.montar(store, vitest, backend, playwright)));
  }

  private montar(
    store: QualidadeExecucaoStorePayload,
    vitest: QualidadeArtefatoSuite,
    backend: QualidadeArtefatoSuite,
    playwright: QualidadeArtefatoSuite
  ): QualidadeCatalogSnapshot {
    const rows = listarTodosCasosQualidade();
    const casos: QualidadeCasoView[] = rows.map((row) => {
      const ultimo = store.ultimosPorCaso[row.caso.id] ?? null;
      const artefatoStatus = statusDeArtefato(row.caso.automacaoSpecPaths, [
        vitest,
        backend,
        playwright,
      ]);
      return {
        caso: row.caso,
        moduloId: row.moduloId,
        moduloTitulo: row.moduloTitulo,
        telaId: row.telaId,
        telaTitulo: row.telaTitulo,
        funcionalidadeId: row.funcionalidadeId,
        funcionalidadeTitulo: row.funcionalidadeTitulo,
        ultimoRegistro: ultimo,
        artefatoStatus,
        statusEfetivo: statusEfetivo(
          ultimo?.status,
          artefatoStatus,
          row.caso.tipoCobertura
        ),
      };
    });

    const resumo = this.calcularResumo(casos);
    return {
      modulos: QUALIDADE_INVENTARIO,
      casos,
      resumo,
      specsOrfaos: listarSpecsOrfaos(),
      store,
      vitest,
      backend,
      playwright,
    };
  }

  private calcularResumo(casos: QualidadeCasoView[]): QualidadeResumoIndicadores {
    const inventariados = casos.length;
    let comAutomacaoMapeada = 0;
    let comArtefatoCi = 0;
    let manuaisRegistrados = 0;
    let aprovados = 0;
    let falhos = 0;
    let bloqueados = 0;
    let naoExecutados = 0;
    let naoAutomatizados = 0;
    let comprovados = 0;

    const criticos = casos.filter((c) => c.caso.severidade === 'critica');

    for (const c of casos) {
      if ((c.caso.automacaoSpecPaths?.length ?? 0) > 0) comAutomacaoMapeada += 1;
      if (c.artefatoStatus === 'aprovado' || c.artefatoStatus === 'falhou') comArtefatoCi += 1;
      if (c.ultimoRegistro?.origem === 'manual') manuaisRegistrados += 1;

      switch (c.statusEfetivo) {
        case 'aprovado':
          aprovados += 1;
          if (c.ultimoRegistro || c.artefatoStatus) comprovados += 1;
          break;
        case 'falhou':
          falhos += 1;
          if (c.ultimoRegistro || c.artefatoStatus) comprovados += 1;
          break;
        case 'bloqueado':
          bloqueados += 1;
          break;
        case 'nao_automatizado':
          naoAutomatizados += 1;
          break;
        case 'nao_executado':
        case 'em_execucao':
        case 'nao_aplicavel':
          naoExecutados += 1;
          break;
      }
    }

    const percentualCoberturaComprovada =
      inventariados === 0 ? 0 : Math.round((comprovados / inventariados) * 1000) / 10;

    return {
      inventariados,
      comAutomacaoMapeada,
      comArtefatoCi,
      manuaisRegistrados,
      aprovados,
      falhos,
      bloqueados,
      naoExecutados,
      naoAutomatizados,
      percentualCoberturaComprovada,
      criticos: criticos.length,
      criticosAprovados: criticos.filter((c) => c.statusEfetivo === 'aprovado').length,
      criticosFalhos: criticos.filter((c) => c.statusEfetivo === 'falhou').length,
    };
  }
}
