import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { catchError, firstValueFrom, of } from 'rxjs';

import { AuthService } from '../services/auth.service';
import { rotaExigePatio } from '../layout/shell/nav.config';
import { NavService } from '../layout/shell/nav.service';
import { PatioSessaoService } from '../layout/shell/patio-sessao.service';
import { ECOSSISTEMA_ROUTE } from '../../features/ecossistema/ecossistema-rotas';

/**
 * Telas que precisam de pátio (`exigePatio` no nav.config): Admin/Transportadora sem pátio na
 * sessão escolhe um ANTES de entrar — a tela não é criada, então nenhum endpoint dela é chamado.
 * Escolheu → entra. Fechou ou seguiu sem pátio → fica onde estava (ou vai para uma tela sem pátio
 * quando é o primeiro carregamento). O backend continua validando o pátio da sessão.
 */
export const patioObrigatorioGuard: CanActivateChildFn = async (_route, state) => {
  const auth = inject(AuthService);
  if (!rotaExigePatio(state.url) || !auth.needsEstacionamentoSelection()) return true;

  const router = inject(Router);
  const nav = inject(NavService);
  const patio = inject(PatioSessaoService);

  // Transportadora com um pátio só: aplica direto, sem perguntar (mesma regra do layout).
  if (auth.isTransportadoraRole() && !auth.isAdmin()) {
    await firstValueFrom(auth.bootstrapEstacionamentoSessao().pipe(catchError(() => of(null))));
    if (!auth.needsEstacionamentoSelection()) {
      patio.versao.update((v) => v + 1);
      return true;
    }
  }

  const r = await patio.escolher({ obrigatorio: true });
  if (r?.tipo === 'selecionado' && !auth.needsEstacionamentoSelection()) return true;
  if (r?.tipo === 'ecossistema') return router.parseUrl(ECOSSISTEMA_ROUTE);
  return router.navigated ? false : router.parseUrl(nav.primeiraRotaSemPatio());
};
