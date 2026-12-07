import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { unwrapServiceResult } from '../../core/api/utils/service-result.util';
import type { AlterarMinhaSenhaInput, MeuPerfil, MeuPerfilInput } from './meu-perfil.types';

const ME_URL = `${environment.API_BASE_URL}/auth/Usuario/me`;
const HTTP_TIMEOUT_MS = 30000;

/** "Meu perfil": o usuário é sempre o do token; nada aqui identifica usuário pelo corpo. */
@Injectable({ providedIn: 'root' })
export class MeuPerfilApiService {
  private readonly http = inject(HttpClient);

  obter(): Observable<MeuPerfil> {
    return this.http.get<unknown>(ME_URL).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map((body) => unwrapServiceResult<MeuPerfil>(body)),
    );
  }

  atualizar(input: MeuPerfilInput): Observable<MeuPerfil> {
    return this.http.put<unknown>(ME_URL, input).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map((body) => unwrapServiceResult<MeuPerfil>(body)),
    );
  }

  alterarSenha(input: AlterarMinhaSenhaInput): Observable<void> {
    return this.http.post<unknown>(`${ME_URL}/alterar-senha`, input).pipe(
      timeout(HTTP_TIMEOUT_MS),
      map((body) => {
        unwrapServiceResult<unknown>(body);
      }),
    );
  }
}
