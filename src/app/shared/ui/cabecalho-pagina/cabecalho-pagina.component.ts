import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Cabeçalho padrão das telas: ícone, título, descrição curta e, no canto direito, a ação principal
 * (conteúdo projetado). No celular as ações descem para uma linha própria.
 */
@Component({
  selector: 'app-cabecalho-pagina',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="cab">
      <span class="cab__icone" aria-hidden="true">
        <span class="material-symbols-outlined">{{ icone() }}</span>
      </span>
      <div class="cab__texto">
        <h1 class="cab__titulo">{{ titulo() }}</h1>
        @if (descricao()) {
          <p class="cab__descricao">{{ descricao() }}</p>
        }
      </div>
      <div class="cab__acoes"><ng-content /></div>
    </header>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .cab {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }

    .cab__icone {
      display: grid;
      flex-shrink: 0;
      place-items: center;
      width: 44px;
      height: 44px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--primary, #3d8bff) 16%, transparent);
      color: color-mix(in srgb, var(--primary, #3d8bff) 80%, var(--text));
    }

    .cab__texto {
      flex: 1 1 200px;
      min-width: 0;
    }

    .cab__titulo {
      margin: 0;
      color: var(--text);
      font-size: 18px;
      font-weight: 600;
      line-height: 1.3;
      letter-spacing: -0.02em;
    }

    .cab__descricao {
      margin: 2px 0 0;
      color: var(--muted, #92929f);
      font-size: 13px;
      line-height: 1.4;
    }

    .cab__acoes {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .cab__acoes:empty {
      display: none;
    }

    @media (max-width: 640px) {
      .cab__icone {
        width: 38px;
        height: 38px;
      }

      .cab__acoes {
        width: 100%;
      }

      .cab__acoes ::ng-deep > .btn {
        flex: 1 1 auto;
        justify-content: center;
      }
    }
  `,
})
export class CabecalhoPaginaComponent {
  readonly titulo = input.required<string>();
  readonly descricao = input('');
  readonly icone = input.required<string>();
}
