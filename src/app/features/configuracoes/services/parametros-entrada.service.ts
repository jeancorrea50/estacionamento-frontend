import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { unwrapServiceResult } from '../../../core/api/utils/service-result.util';
import type { ParametrosEntrada, ParametrosEntradaInput } from '../models/parametros-entrada.models';

@Injectable({ providedIn: 'root' })
export class ParametrosEntradaService {
  private readonly http = inject(HttpClient);

  obter(): Observable<ParametrosEntrada> {
    return this.http
      .get<unknown>(`${environment.API_BASE_URL}/EntradaSaida/parametros`)
      .pipe(map((b) => unwrapServiceResult<ParametrosEntrada>(b)));
  }

  salvar(input: ParametrosEntradaInput): Observable<ParametrosEntrada> {
    return this.http
      .put<unknown>(`${environment.API_BASE_URL}/EstacionamentoConfiguracao/parametros-entrada`, input)
      .pipe(map((b) => unwrapServiceResult<ParametrosEntrada>(b)));
  }
}
