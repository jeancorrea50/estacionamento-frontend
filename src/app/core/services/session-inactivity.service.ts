import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { CHAVE_SESSAO_LOGADA, SESSAO_INATIVIDADE } from '../auth/session-inactivity.config';

export interface SessionInactivityHandlers {
  /** Prazo de inatividade esgotado (nesta aba ou em outra). */
  onExpirar: () => void;
  /** Outra aba encerrou a sessão (logout manual, 401, expiração). */
  onLogoutOutraAba: () => void;
}

/** Eventos que contam como uso da tela. `scroll` usa captura (não borbulha; o shell rola no main). */
const EVENTOS_ATIVIDADE = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

/**
 * Controle de inatividade da sessão.
 *
 * - Último uso fica no localStorage (todas as abas compartilham; evento `storage` sincroniza).
 * - Aviso em `timeout - avisoAntes`; logout em `timeout`. Os prazos são sempre recalculados a
 *   partir do timestamp gravado, então timers atrasados (aba em segundo plano) não estendem a sessão.
 * - Só fica ativo entre `start()` (sessão válida) e `stop()` (logout).
 */
@Injectable({ providedIn: 'root' })
export class SessionInactivityService {
  private readonly doc = inject(DOCUMENT);
  private readonly cfg = SESSAO_INATIVIDADE;

  /** Aviso "sua sessão vai expirar" visível. */
  readonly avisoVisivel = signal(false);
  /** Segundos até o logout (atualizado a cada 1s enquanto o aviso está visível). */
  readonly segundosRestantes = signal(0);

  private ativo = false;
  private handlers: SessionInactivityHandlers | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private contagem: ReturnType<typeof setInterval> | null = null;
  private ultimoRegistro = 0;
  private removerListeners: Array<() => void> = [];

  get estaAtivo(): boolean {
    return this.ativo;
  }

  /** Inicia (ou reinicia) o monitoramento e registra uso agora (login / sessão restaurada). */
  start(handlers: SessionInactivityHandlers): void {
    this.handlers = handlers;
    if (!this.ativo) {
      this.ativo = true;
      this.escutar();
    }
    this.registrarUso(true);
  }

  /** Para timers e listeners (logout). Não apaga o último uso: outras abas usam para decidir. */
  stop(): void {
    this.ativo = false;
    this.handlers = null;
    this.limparTimers();
    this.removerListeners.forEach((r) => r());
    this.removerListeners = [];
    this.avisoVisivel.set(false);
    this.segundosRestantes.set(0);
  }

  /** Botão "Continuar conectado". */
  continuarConectado(): void {
    if (!this.ativo) return;
    this.registrarUso(true);
  }

  /** Bootstrap: o último uso gravado já passou do limite? (sem registro = não expirou). */
  expirouDesdeUltimoUso(agora = Date.now()): boolean {
    const ultimo = this.lerUltimoUso();
    return ultimo != null && agora - ultimo >= this.cfg.timeoutMs;
  }

  // ------------------------------------------------------------------ internos

  private readonly onAtividade = (): void => {
    // Com o aviso aberto, só o botão "Continuar conectado" renova (evita renovação acidental).
    if (!this.ativo || this.avisoVisivel()) return;
    this.registrarUso(false);
  };

  private readonly onVisibilidade = (): void => {
    if (!this.ativo || this.doc.visibilityState !== 'visible') return;
    // Primeiro reavalia (a aba pode ter ficado oculta além do limite); se seguir ativa, conta uso.
    this.agendar();
    if (this.ativo && !this.avisoVisivel()) this.registrarUso(true);
  };

  private readonly onStorage = (e: StorageEvent): void => {
    if (!this.ativo) return;
    if (e.key === this.cfg.chaveUltimoUso) {
      this.agendar();
      return;
    }
    // key null = localStorage.clear(); remoção da flag de login = logout em outra aba.
    if (e.key === null || (e.key === CHAVE_SESSAO_LOGADA && e.newValue !== 'true')) {
      const h = this.handlers;
      if (this.expirouDesdeUltimoUso()) {
        this.expirar();
      } else {
        this.stop();
        h?.onLogoutOutraAba();
      }
    }
  };

  private escutar(): void {
    const win = this.doc.defaultView;
    if (!win) return;
    const opts: AddEventListenerOptions = { passive: true, capture: true };
    for (const ev of EVENTOS_ATIVIDADE) {
      win.addEventListener(ev, this.onAtividade, opts);
      this.removerListeners.push(() => win.removeEventListener(ev, this.onAtividade, opts));
    }
    this.doc.addEventListener('visibilitychange', this.onVisibilidade);
    this.removerListeners.push(() =>
      this.doc.removeEventListener('visibilitychange', this.onVisibilidade)
    );
    win.addEventListener('storage', this.onStorage);
    this.removerListeners.push(() => win.removeEventListener('storage', this.onStorage));
  }

  private registrarUso(forcar: boolean): void {
    const agora = Date.now();
    if (!forcar && agora - this.ultimoRegistro < this.cfg.throttleMs) return;
    this.ultimoRegistro = agora;
    try {
      localStorage.setItem(this.cfg.chaveUltimoUso, String(agora));
    } catch {
      /* storage cheio/bloqueado: segue só com o relógio desta aba */
    }
    this.agendar(agora);
  }

  /** Recalcula aviso/logout a partir do último uso gravado. */
  private agendar(ultimoFallback = Date.now()): void {
    if (!this.ativo) return;
    this.limparTimer();
    const ultimo = this.lerUltimoUso() ?? ultimoFallback;
    const restante = ultimo + this.cfg.timeoutMs - Date.now();

    if (restante <= 0) {
      this.expirar();
      return;
    }
    if (restante <= this.cfg.avisoAntesMs) {
      this.mostrarAviso();
      this.timer = setTimeout(() => this.agendar(), restante);
      return;
    }
    this.ocultarAviso();
    this.timer = setTimeout(() => this.agendar(), restante - this.cfg.avisoAntesMs);
  }

  private mostrarAviso(): void {
    this.atualizarContagem();
    if (this.avisoVisivel()) return;
    this.avisoVisivel.set(true);
    this.contagem = setInterval(() => this.atualizarContagem(), 1000);
  }

  private atualizarContagem(): void {
    const ultimo = this.lerUltimoUso();
    if (ultimo == null) return;
    const ms = ultimo + this.cfg.timeoutMs - Date.now();
    this.segundosRestantes.set(Math.max(0, Math.ceil(ms / 1000)));
  }

  private ocultarAviso(): void {
    if (this.contagem != null) {
      clearInterval(this.contagem);
      this.contagem = null;
    }
    this.avisoVisivel.set(false);
  }

  private expirar(): void {
    const h = this.handlers;
    this.stop();
    h?.onExpirar();
  }

  private limparTimer(): void {
    if (this.timer != null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private limparTimers(): void {
    this.limparTimer();
    this.ocultarAviso();
  }

  private lerUltimoUso(): number | null {
    try {
      const raw = localStorage.getItem(this.cfg.chaveUltimoUso);
      const n = raw == null ? NaN : Number(raw);
      return Number.isFinite(n) && n > 0 ? n : null;
    } catch {
      return null;
    }
  }
}
