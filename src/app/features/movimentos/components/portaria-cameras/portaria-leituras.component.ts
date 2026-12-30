import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { PlacaComponent } from '../../../../shared/ui/placa/placa.component';
import { horaLeitura } from '../leituras-dialog/leitura-texto.util';
import { situacaoPendente, type PendenteCamera } from '../placa-lida-dialog/placa-lida.util';

/** Veículos lidos que esperam o operador. */
@Component({
  selector: 'app-fila-decisoes',
  standalone: true,
  imports: [PlacaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './portaria-leituras.component.scss',
  template: `
    @if (pendentes().length) {
      <section class="lst lst--fila" aria-labelledby="filaTitulo">
        <header>
          <h2 id="filaTitulo" role="status">Aguardando sua decisão ({{ pendentes().length }})</h2>
        </header>
        <ul>
          @for (p of pendentes(); track p.leituraId) {
            <li>
              <app-placa [valor]="p.placaLida" />
              <span class="lst__texto">
                <strong>{{ situacao(p) }}</strong>
                <span>{{ p.camera }} · {{ hora(p.dataHoraUtc) }}</span>
              </span>
              @if (podeDecidir()) {
                <button
                  type="button"
                  class="btn btn--primary"
                  [attr.aria-label]="'Decidir a placa ' + p.placaLida"
                  (click)="decidir.emit(p)"
                >
                  Decidir
                </button>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
})
export class FilaDecisoesComponent {
  readonly pendentes = input.required<PendenteCamera[]>();
  readonly podeDecidir = input(true);
  readonly timeZoneId = input<string | null>(null);
  readonly decidir = output<PendenteCamera>();
  readonly situacao = situacaoPendente;

  hora(utc: string): string {
    return horaLeitura(utc, this.timeZoneId(), false);
  }
}
