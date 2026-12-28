import { HttpErrorResponse, HttpHandlerFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { ApiRegistroService, mascararCorpo } from '../../services/api-registro.service';

/** Login, senha e o próprio backlog não entram no registro. */
const IGNORAR = /\/auth\/usuario\/|\/chamado(\/|\?|$)|\/notificacoes/i;

function traceIdDe(corpo: unknown): string | null {
  const id = (corpo as { traceId?: unknown } | null)?.traceId;
  return typeof id === 'string' ? id : null;
}

/** Guarda as últimas chamadas à API para o botão "Reportar". Fica por dentro do errorInterceptor. */
export function apiRegistroInterceptor(req: HttpRequest<unknown>, next: HttpHandlerFn) {
  const registro = inject(ApiRegistroService);
  // Outro usuário pode entrar na mesma aba: não herda as chamadas do anterior.
  if (/\/auth\/usuario\/login/i.test(req.url)) registro.limpar();
  if (!req.url.startsWith(environment.apiUrl) || IGNORAR.test(req.url)) return next(req);

  const inicio = Date.now();
  const anotar = (status: number, erro?: unknown) =>
    registro.adicionar({
      quando: new Date(inicio).toISOString(),
      metodo: req.method,
      url: req.urlWithParams,
      status,
      duracaoMs: Date.now() - inicio,
      traceId: traceIdDe(erro),
      requisicao: mascararCorpo(req.body),
      resposta: mascararCorpo(erro),
    });

  return next(req).pipe(
    tap({
      next: (e) => {
        if (e instanceof HttpResponse) anotar(e.status);
      },
      error: (e: unknown) => {
        if (e instanceof HttpErrorResponse) {
          anotar(e.status, e.error instanceof ProgressEvent ? null : e.error);
        }
      },
    }),
  );
}
