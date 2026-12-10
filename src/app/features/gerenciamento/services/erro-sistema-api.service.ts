import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type {
  ErroSistemaDashboard,
  ErroSistemaDetalhe,
  ErroSistemaFiltro,
  ErroSistemaPagina,
  ErroSistemaStatusInput,
} from '../models/erro-sistema.models';

interface ApiEnvelope<T> {
  success?: boolean;
  message?: string;
  result?: T;
}

/** Monitor de erros da API (backend: api/ErroSistema, só Admin). */
@Injectable({ providedIn: 'root' })
export class ErroSistemaApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.API_BASE_URL}/ErroSistema`;

  listar(filtro: ErroSistemaFiltro): Observable<ErroSistemaPagina> {
    return this.http
      .get<ApiEnvelope<ErroSistemaPagina>>(this.base, { params: toParams(filtro) })
      .pipe(map((r) => r.result ?? { pagina: 1, tamanho: 0, total: 0, itens: [] }));
  }

  dashboard(filtro: ErroSistemaFiltro): Observable<ErroSistemaDashboard | null> {
    return this.http
      .get<ApiEnvelope<ErroSistemaDashboard>>(`${this.base}/dashboard`, { params: toParams(filtro) })
      .pipe(map((r) => r.result ?? null));
  }

  obter(id: number): Observable<ErroSistemaDetalhe | null> {
    return this.http
      .get<ApiEnvelope<ErroSistemaDetalhe>>(`${this.base}/${id}`)
      .pipe(map((r) => r.result ?? null));
  }

  atualizarStatus(id: number, input: ErroSistemaStatusInput): Observable<void> {
    return this.http
      .patch<ApiEnvelope<boolean>>(`${this.base}/${id}/status`, input)
      .pipe(map(() => undefined));
  }

  baixarPdf(filtro: ErroSistemaFiltro): Observable<Blob> {
    const { pagina: _p, tamanho: _t, ...semPaginacao } = filtro;
    return this.http.get(`${this.base}/relatorio/pdf`, { params: toParams(semPaginacao), responseType: 'blob' });
  }
}

function toParams(filtro: ErroSistemaFiltro): HttpParams {
  let params = new HttpParams();
  for (const [chave, valor] of Object.entries(filtro)) {
    if (valor === null || valor === undefined || valor === '') continue;
    params = params.set(chave, String(valor));
  }
  return params;
}
