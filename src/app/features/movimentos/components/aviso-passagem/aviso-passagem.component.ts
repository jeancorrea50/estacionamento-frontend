import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { PlacaComponent } from '../../../../shared/ui/placa/placa.component';
import { AvisoPassagemService, type TipoPassagem } from './aviso-passagem.service';

const TEXTO: Record<TipoPassagem, { titulo: string; icone: string }> = {
  entrada: { titulo: 'Entrada registrada', icone: 'login' },
  saida: { titulo: 'Saída registrada', icone: 'logout' },
  guardado: { titulo: 'Salvo neste aparelho', icone: 'save' },
  retorno: { titulo: 'Retorno ao pátio registrado', icone: 'keyboard_return' },
};

@Component({
  selector: 'app-aviso-passagem',
  standalone: true,
  imports: [PlacaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './aviso-passagem.component.scss',
  host: { '(document:keydown.escape)': 'fechar()' },
  template: `
    <div #camada class="av" popover="manual" role="status">
      @if (servico.atual(); as a) {
        @for (x of [a]; track x) {
          <button type="button" class="av__cartao" [class]="'av__cartao--' + a.tipo" (click)="fechar()">
            <span class="av__icone material-symbols-outlined" aria-hidden="true">{{ texto[a.tipo].icone }}</span>
            <strong>{{ texto[a.tipo].titulo }}</strong>
            <app-placa [valor]="a.placa" />
            @if (a.detalhe) {
              <span class="av__detalhe">{{ a.detalhe }}</span>
            }
          </button>
        }
      }
    </div>
  `,
})
export class AvisoPassagemComponent {
  readonly servico = inject(AvisoPassagemService);
  readonly texto = TEXTO;
  private readonly camada = viewChild.required<ElementRef<HTMLElement>>('camada');

  constructor() {
    // Reabrir a cada aviso o põe acima de qualquer janela que tenha aberto depois.
    effect(() => {
      const el = this.camada().nativeElement;
      const aviso = this.servico.atual();
      el.hidePopover?.();
      if (aviso) el.showPopover?.();
    });
  }

  fechar(): void {
    if (this.servico.atual()) this.servico.fechar();
  }
}
