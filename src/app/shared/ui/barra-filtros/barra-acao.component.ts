import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Ação secundária da `app-barra-filtros` (importar, exportar…). Quem desenha é a barra. */
@Component({
  selector: 'app-barra-acao',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  host: { hidden: '' },
})
export class BarraAcaoComponent {
  readonly rotulo = input.required<string>();
  readonly icone = input.required<string>();
  readonly desabilitada = input(false);
  readonly acionar = output<void>();
}
