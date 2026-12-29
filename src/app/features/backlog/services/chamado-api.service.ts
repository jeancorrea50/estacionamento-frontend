import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { SKIP_MUTATION_THROTTLE_HEADER } from '../../../core/api/interceptors/mutation-throttle.interceptor';
import {
  MEUS_CHAMADOS,
  type ChamadoCard,
  type ChamadoContato,
  type ChamadoCriado,
  type ChamadoCriar,
  type ChamadoDetalhe,
  type ChamadoFiltro,
  type ChamadoQuadro,
  type ChamadoRelatorio,
  type ChamadoRelatorioFiltro,
  type ChamadoSimilar,
  type ChamadoTriagem,
  type StatusChamado,
} from '../models/chamado.models';

interface Envelope<T> {
  result: T;
}

/** Filtro vazio não vai na URL. */
function paraParams(filtro: object): HttpParams {
  let params = new HttpParams();
  for (const [chave, valor] of Object.entries(filtro)) {
    if (valor !== null && valor !== '' && valor !== false)
      params = params.set(chave, String(valor));
  }
  return params;
}

@Injectable({ providedIn: 'root' })
export class ChamadoApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.API_BASE_URL}/Chamado`;

  listar(filtro: ChamadoFiltro): Observable<ChamadoQuadro> {
    return this.http
      .get<Envelope<ChamadoQuadro>>(this.base, { params: paraParams(filtro) })
      .pipe(map((r) => r.result));
  }

  meus(): Observable<ChamadoCard[]> {
    return this.http
      .get<Envelope<ChamadoQuadro>>(this.base, { params: paraParams(MEUS_CHAMADOS) })
      .pipe(map((r) => r.result.itens));
  }

  relatorio(filtro: ChamadoRelatorioFiltro): Observable<ChamadoRelatorio> {
    return this.http
      .get<Envelope<ChamadoRelatorio>>(`${this.base}/relatorio`, { params: paraParams(filtro) })
      .pipe(map((r) => r.result));
  }

  relatorioExcel(filtro: ChamadoRelatorioFiltro): Observable<Blob> {
    return this.http.get(`${this.base}/relatorio/excel`, {
      params: paraParams(filtro),
      responseType: 'blob',
    });
  }

  obter(id: number): Observable<ChamadoDetalhe> {
    return this.http.get<Envelope<ChamadoDetalhe>>(`${this.base}/${id}`).pipe(map((r) => r.result));
  }

  similares(titulo: string, telaRota: string): Observable<ChamadoSimilar[]> {
    // É consulta: repetir o mesmo título não pode cair no aviso de operação duplicada.
    return this.http
      .post<Envelope<ChamadoSimilar[]>>(
        `${this.base}/similares`,
        { titulo, telaRota },
        { headers: { [SKIP_MUTATION_THROTTLE_HEADER]: '1' } },
      )
      .pipe(map((r) => r.result ?? []));
  }

  contato(): Observable<ChamadoContato> {
    return this.http
      .get<Envelope<ChamadoContato>>(`${this.base}/contato`)
      .pipe(map((r) => r.result));
  }

  criar(input: ChamadoCriar): Observable<ChamadoCriado> {
    return this.http.post<Envelope<ChamadoCriado>>(this.base, input).pipe(map((r) => r.result));
  }

  mover(
    id: number,
    status: StatusChamado,
    versao: string,
    comentario: string | null = null,
  ): Observable<unknown> {
    return this.http.patch(`${this.base}/${id}/status`, { status, versao, comentario });
  }

  triar(id: number, input: ChamadoTriagem): Observable<unknown> {
    return this.http.patch(`${this.base}/${id}/triagem`, input);
  }

  comentar(id: number, texto: string): Observable<unknown> {
    return this.http.post(`${this.base}/${id}/comentarios`, { texto });
  }

  markdown(id: number): Observable<string> {
    return this.http
      .get<Envelope<string>>(`${this.base}/${id}/markdown`)
      .pipe(map((r) => r.result));
  }

  iniciarAnexo(
    id: number,
    input: { nome: string; contentType: string; tamanhoBytes: number; hashSha256: string },
  ): Observable<{ anexoId: number; uploadUrl: string | null }> {
    return this.http
      .post<Envelope<{ anexoId: number; uploadUrl: string | null }>>(
        `${this.base}/${id}/anexos`,
        input,
        {
          headers: { [SKIP_MUTATION_THROTTLE_HEADER]: '1' },
        },
      )
      .pipe(map((r) => r.result));
  }

  confirmarAnexo(id: number, anexoId: number): Observable<unknown> {
    return this.http.post(
      `${this.base}/${id}/anexos/${anexoId}/confirmar`,
      {},
      { headers: { [SKIP_MUTATION_THROTTLE_HEADER]: '1' } },
    );
  }
}
