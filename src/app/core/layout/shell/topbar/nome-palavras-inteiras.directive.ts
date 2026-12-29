import { DestroyRef, Directive, ElementRef, afterNextRender, effect, inject, input } from '@angular/core';

/** Ligações e pontuação que não devem sobrar antes das reticências ("Logística e…"). */
const SOBRA_FINAL = /(?:[\s,;.\-–]+|\s(?:e|de|da|do|das|dos))$/i;

/**
 * Maior começo do texto que cabe, sempre em palavras inteiras.
 * `cabe` responde se um texto entra no espaço disponível.
 */
export function cortarEmPalavras(texto: string, cabe: (t: string) => boolean): string {
  const limpo = texto.trim().replace(/\s+/g, ' ');
  if (cabe(limpo)) return limpo;

  const palavras = limpo.split(' ');
  for (let n = palavras.length - 1; n > 0; n--) {
    let parte = palavras.slice(0, n).join(' ');
    while (SOBRA_FINAL.test(parte)) parte = parte.replace(SOBRA_FINAL, '');
    if (cabe(`${parte}…`)) return `${parte}…`;
  }
  // Uma palavra só, maior que o espaço: o CSS (text-overflow) resolve.
  return limpo;
}

/**
 * Mostra o nome sem partir palavra. Se não couber em uma linha, marca `is-longo`
 * (letra menor, até a altura máxima do CSS); se ainda sobrar, tira palavras do fim.
 */
@Directive({ selector: '[appNomePalavrasInteiras]' })
export class NomePalavrasInteirasDirective {
  readonly nome = input.required<string>({ alias: 'appNomePalavrasInteiras' });

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    effect(() => this.ajustar(this.nome()));

    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.ajustar(this.nome());
      void document.fonts?.ready.then(() => this.ajustar(this.nome()));
      if (typeof ResizeObserver === 'undefined') return;
      // Observa o botão, e não o texto, porque o texto muda de tamanho ao ser ajustado.
      const alvo = this.el.closest('button') ?? this.el;
      let largura = 0;
      const ro = new ResizeObserver(([e]) => {
        if (e.contentRect.width === largura) return;
        largura = e.contentRect.width;
        this.ajustar(this.nome());
      });
      ro.observe(alvo);
      destroyRef.onDestroy(() => ro.disconnect());
    });
  }

  private ajustar(nome: string): void {
    const el = this.el;
    el.classList.remove('is-longo');
    el.textContent = nome;
    const linha = parseFloat(getComputedStyle(el).lineHeight);
    if (!(el.scrollHeight > linha * 1.5)) return;

    el.classList.add('is-longo');
    el.textContent = cortarEmPalavras(nome, (t) => {
      el.textContent = t;
      return el.scrollHeight <= el.clientHeight + 1;
    });
  }
}
