import { Pipe, PipeTransform } from '@angular/core';

/** `yyyy-MM-dd` ou Date → "01/12/2026 a 30/12/2026" (um dia só quando os dois são iguais). */
@Pipe({ name: 'rotuloPeriodo', standalone: true })
export class RotuloPeriodoPipe implements PipeTransform {
  transform(inicio: string | Date | null | undefined, fim?: string | Date | null): string {
    const de = this.dia(inicio);
    const ate = this.dia(fim);
    if (de && ate && de !== ate) return `${de} a ${ate}`;
    if (de) return de;
    return ate ? `até ${ate}` : '';
  }

  private dia(v: string | Date | null | undefined): string {
    if (!v) return '';
    if (v instanceof Date) return v.toLocaleDateString('pt-BR');
    return v.slice(0, 10).split('-').reverse().join('/');
  }
}
