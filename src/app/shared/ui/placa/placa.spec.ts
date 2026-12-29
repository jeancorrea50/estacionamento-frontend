import { TestBed } from '@angular/core/testing';
import { gtsPlacaRenderer } from '../../grid/gts-grid-placa.renderer';
import { PlacaComponent } from './placa.component';

describe('Placa', () => {
  it.each([
    ['abc1d23', 'mercosul', 'ABC1D23'],
    ['ABC-1D23', 'mercosul', 'ABC1D23'],
    ['XYZ4756', 'antiga', 'XYZ-4756'],
    ['ABC1', 'outra', 'ABC1'],
    [null, 'outra', '—'],
  ])('%s é %s', (valor, modelo, texto) => {
    const f = TestBed.createComponent(PlacaComponent);
    f.componentRef.setInput('valor', valor);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector(`.gts-placa--${modelo} .gts-placa__texto`)?.textContent).toBe(texto);
    expect(!!el.querySelector('.gts-placa__pais')).toBe(modelo !== 'outra');

    // A grade desenha igual ao componente.
    if (valor) expect((gtsPlacaRenderer({ value: valor }) as HTMLElement).className).toBe(`gts-placa gts-placa--${modelo}`);
  });

  it('linha sem placa fica vazia na grade', () => {
    expect(gtsPlacaRenderer({ value: '' })).toBe('');
    expect(gtsPlacaRenderer({ value: '—' })).toBe('—');
  });
});
