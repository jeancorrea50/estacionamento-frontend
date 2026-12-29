import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ToastService } from '../../../core/api/services/toast.service';
import { ToastComponent } from './toast.component';

describe('ToastComponent', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('empilha até três, tira o mais antigo e não repete o mesmo aviso', () => {
    const f = TestBed.createComponent(ToastComponent);
    const toast = TestBed.inject(ToastService);
    const textos = () => f.componentInstance.abertos().map((t) => t.message);
    toast.success('A', 'ABC1D23');
    toast.success('B');
    toast.success('A', 'ABC1D23');
    expect(textos()).toEqual(['B', 'A']);
    toast.error('C');
    toast.error('D');
    expect(textos()).toEqual(['A', 'C', 'D']);
    f.detectChanges();
    expect(f.nativeElement.querySelectorAll('.gts-placa').length).toBe(1);

    vi.advanceTimersByTime(4_600);
    expect(textos()).toEqual(['C', 'D']);
    vi.advanceTimersByTime(3_500);
    expect(textos()).toEqual([]);
  });
});
