import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { unwrapResult } from '../mappers/configuracao-cobranca.mapper';
import type { AcordoDocumento, AcordoPeriodo } from '../models/acordo-documento.models';
import { mapAcordoDocumento, mapAcordoPeriodo } from './acordo-documento.util';

const API = `${environment.API_BASE_URL}/financeiro/ConfiguracaoCobranca`;

function linhas(raw: unknown): Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
}

/** PDF do acordo para assinatura e documentos assinados (por período do acordo). */
@Injectable({ providedIn: 'root' })
export class AcordoDocumentoService {
  private readonly http = inject(HttpClient);

  /** Períodos do acordo da configuração (GET /{configId} → `acordos`). */
  listarPeriodos(configuracaoId: number): Observable<AcordoPeriodo[]> {
    return this.http.get<unknown>(`${API}/${configuracaoId}`).pipe(
      map((body) => {
        const cfg = unwrapResult(body) as Record<string, unknown> | null;
        return linhas(cfg?.['acordos'] ?? cfg?.['Acordos'])
          .map(mapAcordoPeriodo)
          .filter((p) => p.id > 0);
      }),
    );
  }

  /** GET /acordos/{id}/pdf — PDF para as partes assinarem. */
  gerarPdf(acordoId: number): Observable<Blob> {
    return this.http.get(`${API}/acordos/${acordoId}/pdf`, { responseType: 'blob' });
  }

  listar(acordoId: number): Observable<AcordoDocumento[]> {
    return this.http
      .get<unknown>(`${API}/acordos/${acordoId}/anexos`)
      .pipe(map((body) => linhas(unwrapResult(body)).map(mapAcordoDocumento)));
  }

  anexar(acordoId: number, arquivo: File): Observable<AcordoDocumento | null> {
    const form = new FormData();
    form.append('arquivo', arquivo, arquivo.name);
    return this.http.post<unknown>(`${API}/acordos/${acordoId}/anexos`, form).pipe(
      map((body) => {
        const row = unwrapResult(body);
        return row && typeof row === 'object' && !Array.isArray(row)
          ? mapAcordoDocumento(row as Record<string, unknown>)
          : null;
      }),
    );
  }

  baixar(acordoId: number, documentoId: number): Observable<Blob> {
    return this.http.get(`${API}/acordos/${acordoId}/anexos/${documentoId}`, { responseType: 'blob' });
  }

  remover(acordoId: number, documentoId: number): Observable<void> {
    return this.http
      .delete<unknown>(`${API}/acordos/${acordoId}/anexos/${documentoId}`)
      .pipe(map(() => undefined));
  }
}
