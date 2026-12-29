import { inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, Router } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';
import { SessionAccessService } from '../../core/services/session-access.service';
import { BACKLOG_ROUTE } from '../backlog/backlog-rotas';
import type { NovoChamadoPageComponent } from './pages/novo/novo-chamado-page.component';
import { SUPORTE_CHAMADOS_ROUTE, SUPORTE_ROUTE } from './suporte-rotas';

/** Exige login e guarda o endereço, para voltar à Central depois de entrar. */
export const suporteGuard: CanActivateFn = (_rota, estado) => {
  const auth = inject(AuthService);
  if (auth.isLoggedIn()) {
    if (auth.hasValidSession()) return true;
    auth.clearLocalSessionForLogin();
  }
  return inject(Router).createUrlTree(['/'], { queryParams: { destino: estado.url } });
};

/** Quem não cuida do backlog acompanha os próprios chamados pela Central. */
export const backlogOuSuporteGuard: CanActivateFn = (rota) => {
  if (inject(SessionAccessService).canAccessRoute(BACKLOG_ROUTE)) return true;
  const id = Number(rota.queryParamMap.get('chamado'));
  return inject(Router).createUrlTree(
    Number.isInteger(id) && id > 0 ? [SUPORTE_CHAMADOS_ROUTE, id] : [SUPORTE_ROUTE],
  );
};

export const sairDoFormularioGuard: CanDeactivateFn<NovoChamadoPageComponent> = (pagina) =>
  pagina.podeSair();
