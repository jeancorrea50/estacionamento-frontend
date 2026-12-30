import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, tap, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { throwIfServiceFailure, unwrapServiceResult } from '../api/utils/service-result.util';

const URL_FOTO = `${environment.API_BASE_URL}/auth/Usuario/me/foto`;
const ENVIO_TIMEOUT_MS = 60000;
/** O link vale 5 minutos; antes disso, uma falha não é por vencimento. */
const INTERVALO_MINIMO_MS = 4 * 60 * 1000;

/** Foto do usuário logado, compartilhada entre "Meu perfil" e a barra superior. */
@Injectable({ providedIn: 'root' })
export class MinhaFotoService {
  private readonly http = inject(HttpClient);
  private readonly _url = signal<string | null>(null);
  private carregadaEm = 0;

  readonly url = this._url.asReadonly();

  definir(url: string | null | undefined): void {
    this.carregadaEm = Date.now();
    this._url.set(url || null);
  }

  /** A foto é um detalhe da barra: sem ela, ficam as iniciais. */
  carregar(): void {
    this.definir(null);
    this.http
      .get<unknown>(URL_FOTO)
      .pipe(timeout(15000), map((b) => unwrapServiceResult<{ fotoUrl: string | null }>(b)))
      .subscribe({ next: (r) => this.definir(r?.fotoUrl), error: () => undefined });
  }

  /** Imagem não abriu: busca outro link se o atual venceu; senão volta às iniciais. */
  aoFalhar(): void {
    if (Date.now() - this.carregadaEm >= INTERVALO_MINIMO_MS) this.carregar();
    else this.definir(null);
  }

  gravar(arquivo: File): Observable<string | null> {
    const form = new FormData();
    form.append('arquivo', arquivo, arquivo.name);
    return this.http.put<unknown>(URL_FOTO, form).pipe(
      timeout(ENVIO_TIMEOUT_MS),
      map((b) => unwrapServiceResult<{ fotoUrl: string | null }>(b)?.fotoUrl ?? null),
      tap((url) => this.definir(url)),
    );
  }

  remover(): Observable<void> {
    return this.http.delete<unknown>(URL_FOTO).pipe(
      timeout(ENVIO_TIMEOUT_MS),
      map((b) => throwIfServiceFailure(b)),
      tap(() => this.definir(null)),
    );
  }
}
