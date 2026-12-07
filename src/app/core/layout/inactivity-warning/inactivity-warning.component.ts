import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { SessionInactivityService } from '../../services/session-inactivity.service';

/**
 * Aviso de sessão prestes a expirar por inatividade (fica no shell logado).
 * Persistente até o usuário clicar em "Continuar conectado" ou a sessão encerrar.
 */
@Component({
  selector: 'app-inactivity-warning',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (inatividade.avisoVisivel()) {
      <div
        class="inat"
        role="alertdialog"
        aria-modal="false"
        aria-labelledby="inat-titulo"
        aria-describedby="inat-texto"
      >
        <span class="material-symbols-outlined inat__ico" aria-hidden="true">timer</span>
        <div class="inat__corpo">
          <strong id="inat-titulo" class="inat__titulo">Você ainda está aí?</strong>
          <p id="inat-texto" class="inat__texto" aria-live="polite">
            Sua sessão vai expirar em {{ inatividade.segundosRestantes() }}s por inatividade.
          </p>
        </div>
        <button #continuar type="button" class="inat__btn" (click)="inatividade.continuarConectado()">
          Continuar conectado
        </button>
      </div>
    }
  `,
  styles: [
    `
      .inat {
        position: fixed;
        z-index: 2000;
        right: 16px;
        bottom: 16px;
        display: flex;
        align-items: center;
        gap: 12px;
        max-width: min(460px, calc(100vw - 32px));
        padding: 14px 16px;
        border-radius: 12px;
        border: 1px solid color-mix(in srgb, #ca8a04 50%, var(--border-subtle, transparent));
        background: var(--card-bg, var(--surface, #1a1b26));
        color: var(--text, inherit);
        box-shadow: var(--shadow-lg, 0 8px 24px rgba(0, 0, 0, 0.28));
      }

      .inat__ico {
        color: #ca8a04;
        font-size: 28px;
      }

      .inat__corpo {
        flex: 1;
        min-width: 0;
      }

      .inat__titulo {
        display: block;
        font-size: 0.9375rem;
      }

      .inat__texto {
        margin: 2px 0 0;
        font-size: 0.8125rem;
        color: var(--muted, inherit);
      }

      .inat__btn {
        height: 36px;
        padding: 0 14px;
        border-radius: var(--btn-radius, 6px);
        border: 1px solid var(--btn-primary-border, #1d4ed8);
        background: var(--btn-primary-bg, var(--primary, #2563eb));
        color: var(--btn-primary-text, #fff);
        font: inherit;
        font-size: 0.8125rem;
        font-weight: 600;
        white-space: nowrap;
        cursor: pointer;
      }

      .inat__btn:focus-visible {
        outline: 2px solid var(--primary, #5b7cff);
        outline-offset: 2px;
      }
    `,
  ],
})
export class InactivityWarningComponent {
  readonly inatividade = inject(SessionInactivityService);
  private readonly continuar = viewChild<ElementRef<HTMLButtonElement>>('continuar');

  constructor() {
    // Leva o foco ao botão quando o aviso aparece (teclado/leitor de tela).
    effect(() => {
      this.continuar()?.nativeElement.focus();
    });
  }
}
