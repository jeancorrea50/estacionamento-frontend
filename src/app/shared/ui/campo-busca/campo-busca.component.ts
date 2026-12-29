import { Component, ElementRef, inject, input, output } from '@angular/core';

/**
 * Campo de busca/filtro padrão: lupa à esquerda e "x" de limpar à direita, dentro do campo.
 * O `<input>` vai no conteúdo e mantém o binding da tela (ngModel, formControl ou value/input);
 * precisa de `placeholder`, que é o que esconde o "x" quando está vazio. Visual em `styles.css`.
 */
@Component({
  selector: 'app-campo-busca',
  standalone: true,
  template: `
    <span class="material-symbols-outlined campo-busca__lupa" aria-hidden="true" (click)="buscar.emit()">search</span>
    <ng-content />
    <button
      type="button"
      class="campo-busca__limpar"
      [attr.aria-label]="rotuloLimpar()"
      title="Limpar"
      (mousedown)="$event.preventDefault()"
      (click)="limpar($event)"
    >
      <span class="material-symbols-outlined" aria-hidden="true">close</span>
    </button>
  `,
  host: { '(click)': 'focar($event)' },
})
export class CampoBuscaComponent {
  readonly rotuloLimpar = input('Limpar busca');
  /** Clique na lupa, para telas em que ela dispara a busca. */
  readonly buscar = output<void>();
  /** Depois de esvaziar o campo; use quando a tela guarda mais que o texto (ex.: id selecionado). */
  readonly limpo = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  focar(evento: Event): void {
    if (evento.target !== this.campo) this.campo?.focus();
  }

  limpar(evento: Event): void {
    evento.stopPropagation();
    const campo = this.campo;
    if (!campo) return;
    campo.value = '';
    // O mesmo evento da digitação: a tela recebe o valor vazio pelo binding que já usa.
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    this.limpo.emit();
    campo.focus();
  }

  private get campo(): HTMLInputElement | null {
    return this.host.querySelector('input');
  }
}
