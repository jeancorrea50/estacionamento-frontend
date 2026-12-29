import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AvisoPassagemComponent } from './aviso-passagem.component';
import { AvisoPassagemService } from './aviso-passagem.service';

describe('AvisoPassagemComponent', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function criar() {
    const f = TestBed.createComponent(AvisoPassagemComponent);
    const servico = TestBed.inject(AvisoPassagemService);
    const texto = () => {
      f.detectChanges();
      return (f.nativeElement as HTMLElement).textContent ?? '';
    };
    return { f, servico, texto };
  }

  it('mostra um por vez e some sozinho', async () => {
    const { servico, texto } = criar();
    const fim = vi.fn();
    void servico.mostrar({ tipo: 'entrada', placa: 'ABC1D23', detalhe: 'pista 1' }).then(fim);
    void servico.mostrar({ tipo: 'saida', placa: 'XYZ4756' });
    expect(texto()).toMatch(/Entrada registrada.*ABC1D23.*pista 1/s);
    expect(texto()).not.toContain('Saída');
    await vi.advanceTimersByTimeAsync(2_500);
    expect(fim).toHaveBeenCalledOnce();
    expect(texto()).toContain('Saída registrada');
    await vi.advanceTimersByTimeAsync(2_500);
    expect(texto().trim()).toBe('');
  });

  it('não repete o mesmo registro, nem com a placa no outro padrão', async () => {
    const { servico, texto } = criar();
    void servico.mostrar({ tipo: 'entrada', placa: 'ABC1D23' });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(texto().trim()).toBe('');
    await servico.mostrar({ tipo: 'entrada', placa: 'abc-1323' });
    expect(servico.atual()).toBeNull();
    void servico.mostrar({ tipo: 'saida', placa: 'ABC1D23' });
    expect(texto()).toContain('Saída registrada');
    await vi.advanceTimersByTimeAsync(61_000);
    void servico.mostrar({ tipo: 'entrada', placa: 'ABC1D23' });
    expect(texto()).toContain('Entrada registrada');
  });
});
