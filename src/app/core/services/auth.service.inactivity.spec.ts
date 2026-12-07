import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { ToastService } from '../api/services/toast.service';
import { AUTH_TOKEN_STORAGE_KEY } from '../auth/auth-token.storage';
import {
  MENSAGEM_LOGOUT_INATIVIDADE,
  SESSAO_INATIVIDADE,
} from '../auth/session-inactivity.config';
import { AuthService } from './auth.service';
import { SessionInactivityService } from './session-inactivity.service';

const MIN = 60_000;

function jwtValido(): string {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  const exp = Math.floor(Date.now() / 1000) + 8 * 3600;
  return `${b64({ alg: 'none' })}.${b64({ exp, Permission: ['*'] })}.x`;
}

describe('AuthService — logout por inatividade', () => {
  const toast = { error: vi.fn(), success: vi.fn(), warning: vi.fn(), show: vi.fn() };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T10:00:00Z'));
    localStorage.clear();
    toast.error.mockReset();
    localStorage.setItem('isLoggedIn', 'true');
    localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, jwtValido());
    localStorage.setItem('loggedUser', JSON.stringify({ username: 'u', perfil: 'Admin' }));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ToastService, useValue: toast },
      ],
    });
  });

  afterEach(() => {
    TestBed.inject(SessionInactivityService).stop();
    localStorage.clear();
    vi.useRealTimers();
  });

  it('no bootstrap, desloga quando o último uso passou de 15 min', () => {
    localStorage.setItem(SESSAO_INATIVIDADE.chaveUltimoUso, String(Date.now() - 16 * MIN));

    const auth = TestBed.inject(AuthService);
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBeNull();

    vi.advanceTimersByTime(0);
    expect(toast.error).toHaveBeenCalledWith(MENSAGEM_LOGOUT_INATIVIDADE);
  });

  it('com uso recente mantém a sessão, e após 15 min sem uso desloga com a mensagem', () => {
    localStorage.setItem(SESSAO_INATIVIDADE.chaveUltimoUso, String(Date.now() - 2 * MIN));
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const auth = TestBed.inject(AuthService);
    const inatividade = TestBed.inject(SessionInactivityService);
    expect(auth.isLoggedIn()).toBe(true);
    expect(inatividade.estaAtivo).toBe(true);

    vi.advanceTimersByTime(14 * MIN);
    expect(inatividade.avisoVisivel()).toBe(true);

    vi.advanceTimersByTime(1 * MIN);
    expect(auth.isLoggedIn()).toBe(false);
    expect(toast.error).toHaveBeenCalledWith(MENSAGEM_LOGOUT_INATIVIDADE);
    expect(navigate).toHaveBeenCalledWith(['/']);
    expect(inatividade.estaAtivo).toBe(false);
  });

  it('logout manual para o controle de inatividade', () => {
    const auth = TestBed.inject(AuthService);
    const inatividade = TestBed.inject(SessionInactivityService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    expect(inatividade.estaAtivo).toBe(true);

    auth.logout();
    expect(inatividade.estaAtivo).toBe(false);
    vi.advanceTimersByTime(30 * MIN);
    expect(toast.error).not.toHaveBeenCalled();
  });
});
