import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  convertToParamMap,
  provideRouter,
  type UrlTree,
} from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../core/services/auth.service';
import { SessionAccessService } from '../../core/services/session-access.service';
import { backlogOuSuporteGuard, suporteGuard } from './suporte.guards';

describe('guardas da Central de Suporte', () => {
  const auth = {
    isLoggedIn: vi.fn(),
    hasValidSession: vi.fn(),
    clearLocalSessionForLogin: vi.fn(),
  };
  const acesso = { canAccessRoute: vi.fn() };
  const texto = (r: unknown) => TestBed.inject(Router).serializeUrl(r as UrlTree);
  const entrar = () =>
    TestBed.runInInjectionContext(() =>
      suporteGuard(
        {} as ActivatedRouteSnapshot,
        { url: '/suporte/chamados/7' } as RouterStateSnapshot,
      ),
    );
  const backlog = (chamado?: string) =>
    TestBed.runInInjectionContext(() =>
      backlogOuSuporteGuard(
        {
          queryParamMap: convertToParamMap(chamado ? { chamado } : {}),
        } as unknown as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
      ),
    );

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: SessionAccessService, useValue: acesso },
      ],
    });
  });

  it('sem login vai para a entrada e guarda o destino', () => {
    auth.isLoggedIn.mockReturnValue(false);
    expect(texto(entrar())).toBe('/?destino=%2Fsuporte%2Fchamados%2F7');
  });

  it('sessão vencida é limpa; sessão válida entra', () => {
    auth.isLoggedIn.mockReturnValue(true);
    auth.hasValidSession.mockReturnValue(false);
    expect(texto(entrar())).toContain('destino=');
    expect(auth.clearLocalSessionForLogin).toHaveBeenCalled();
    auth.hasValidSession.mockReturnValue(true);
    expect(entrar()).toBe(true);
  });

  it('backlog: gestor entra; cliente vai para o próprio chamado na Central', () => {
    acesso.canAccessRoute.mockReturnValue(true);
    expect(backlog()).toBe(true);
    acesso.canAccessRoute.mockReturnValue(false);
    expect(texto(backlog('12'))).toBe('/suporte/chamados/12');
    expect(texto(backlog('x'))).toBe('/suporte');
  });
});
