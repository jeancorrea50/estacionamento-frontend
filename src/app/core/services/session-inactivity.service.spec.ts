import { TestBed } from '@angular/core/testing';
import { vi, type Mock } from 'vitest';
import { SESSAO_INATIVIDADE } from '../auth/session-inactivity.config';
import { SessionInactivityService } from './session-inactivity.service';

const MIN = 60_000;
const CHAVE = SESSAO_INATIVIDADE.chaveUltimoUso;

describe('SessionInactivityService', () => {
  let service: SessionInactivityService;
  let onExpirar: Mock<() => void>;
  let onLogoutOutraAba: Mock<() => void>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T10:00:00Z'));
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(SessionInactivityService);
    onExpirar = vi.fn<() => void>();
    onLogoutOutraAba = vi.fn<() => void>();
  });

  afterEach(() => {
    service.stop();
    localStorage.clear();
    vi.useRealTimers();
  });

  function iniciar(): void {
    service.start({ onExpirar, onLogoutOutraAba });
  }

  function storageEvent(key: string | null, newValue: string | null): void {
    window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
  }

  it('grava o último uso ao iniciar', () => {
    iniciar();
    expect(Number(localStorage.getItem(CHAVE))).toBe(Date.now());
    expect(service.estaAtivo).toBe(true);
  });

  it('mostra o aviso aos 14 min com contagem de 60s e desloga aos 15 min', () => {
    iniciar();

    vi.advanceTimersByTime(14 * MIN - 1);
    expect(service.avisoVisivel()).toBe(false);

    vi.advanceTimersByTime(1);
    expect(service.avisoVisivel()).toBe(true);
    expect(service.segundosRestantes()).toBe(60);

    vi.advanceTimersByTime(30_000);
    expect(service.segundosRestantes()).toBe(30);
    expect(onExpirar).not.toHaveBeenCalled();

    vi.advanceTimersByTime(30_000);
    expect(onExpirar).toHaveBeenCalledTimes(1);
    expect(service.avisoVisivel()).toBe(false);
    expect(service.estaAtivo).toBe(false);
  });

  it('atividade do usuário (com throttle) adia o logout', () => {
    iniciar();
    vi.advanceTimersByTime(10 * MIN);
    window.dispatchEvent(new Event('mousemove'));
    expect(Number(localStorage.getItem(CHAVE))).toBe(Date.now());

    // Dentro do throttle não regrava.
    const gravado = localStorage.getItem(CHAVE);
    vi.advanceTimersByTime(1_000);
    window.dispatchEvent(new Event('keydown'));
    expect(localStorage.getItem(CHAVE)).toBe(gravado);

    vi.advanceTimersByTime(14 * MIN);
    expect(onExpirar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1 * MIN);
    expect(onExpirar).toHaveBeenCalledTimes(1);
  });

  it('com o aviso aberto, só "Continuar conectado" renova a sessão', () => {
    iniciar();
    vi.advanceTimersByTime(14 * MIN + 10_000);
    expect(service.avisoVisivel()).toBe(true);

    window.dispatchEvent(new Event('mousemove'));
    expect(service.avisoVisivel()).toBe(true);

    service.continuarConectado();
    expect(service.avisoVisivel()).toBe(false);
    vi.advanceTimersByTime(14 * MIN);
    expect(onExpirar).not.toHaveBeenCalled();
  });

  it('uso em outra aba (storage) esconde o aviso e reagenda', () => {
    iniciar();
    vi.advanceTimersByTime(14 * MIN + 5_000);
    expect(service.avisoVisivel()).toBe(true);

    localStorage.setItem(CHAVE, String(Date.now()));
    storageEvent(CHAVE, String(Date.now()));
    expect(service.avisoVisivel()).toBe(false);

    vi.advanceTimersByTime(14 * MIN);
    expect(onExpirar).not.toHaveBeenCalled();
  });

  it('logout em outra aba encerra esta aba', () => {
    iniciar();
    storageEvent('isLoggedIn', null);
    expect(onLogoutOutraAba).toHaveBeenCalledTimes(1);
    expect(service.estaAtivo).toBe(false);
  });

  it('stop() limpa timers: nada dispara depois do logout', () => {
    iniciar();
    service.stop();
    vi.advanceTimersByTime(30 * MIN);
    expect(onExpirar).not.toHaveBeenCalled();
    expect(service.avisoVisivel()).toBe(false);
  });

  it('expirouDesdeUltimoUso: true só com último uso além do limite', () => {
    expect(service.expirouDesdeUltimoUso()).toBe(false); // sem registro
    localStorage.setItem(CHAVE, String(Date.now() - 16 * MIN));
    expect(service.expirouDesdeUltimoUso()).toBe(true);
    localStorage.setItem(CHAVE, String(Date.now() - 5 * MIN));
    expect(service.expirouDesdeUltimoUso()).toBe(false);
  });

  it('ao voltar para a aba depois do limite, desloga', () => {
    iniciar();
    // Simula timers congelados em segundo plano: só o relógio anda.
    vi.setSystemTime(Date.now() + 20 * MIN);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onExpirar).toHaveBeenCalledTimes(1);
  });
});
