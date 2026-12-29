import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { desenharPlaca } from './placa.util';

/** Placa do veículo como na rua. O tamanho acompanha o `font-size`; as cores ficam em placa.css. */
@Component({
  selector: 'app-placa',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let d = desenho();
    @if (!previa() || d.modelo !== 'outra') {
      <span class="gts-placa" [class]="'gts-placa--' + d.modelo">
        @if (d.modelo !== 'outra') {
          <span class="gts-placa__pais" aria-hidden="true"><span>BRASIL</span></span>
        }
        <span class="gts-placa__texto">{{ d.texto }}</span>
      </span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      vertical-align: middle;
    }
  `,
})
export class PlacaComponent {
  readonly valor = input.required<string | null | undefined>();
  /** Ao digitar: só aparece quando a placa está completa. */
  readonly previa = input(false);
  readonly desenho = computed(() => desenharPlaca(this.valor()));
}
