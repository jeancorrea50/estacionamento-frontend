import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * Um filtro dentro da `app-barra-filtros`: rótulo com ícone + o campo da tela (conteúdo projetado).
 * `valor` é o texto da etiqueta; vazio = filtro inativo.
 */
@Component({
  selector: 'app-filtro',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="filtro__rotulo">
      <span class="material-symbols-outlined" aria-hidden="true">{{ icone() }}</span>
      {{ rotulo() }}
    </span>
    <ng-content />
  `,
})
export class FiltroComponent {
  readonly rotulo = input.required<string>();
  readonly icone = input.required<string>();
  readonly valor = input<string | null | undefined>('');
  /** Sempre preenchido (ex.: período obrigatório): mostra a etiqueta, mas sem remover nem contar. */
  readonly fixo = input(false);
  /** Voltar este filtro ao estado vazio. */
  readonly limpar = output<void>();
}
