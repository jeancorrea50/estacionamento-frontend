import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ToastService } from '../../../../core/api/services/toast.service';
import { ParametrosEntradaService } from '../../services/parametros-entrada.service';
import { ParametrosPageComponent } from './parametros-page.component';

describe('ParametrosPageComponent', () => {
  const p = {
    configurado: true,
    liberacaoAutomaticaCamera: false,
    somenteAgendamento: false,
    regraSemAgendamento: 1,
    dadosObrigatoriosEntrada: 1,
  };
  const api = { obter: vi.fn(), salvar: vi.fn((x: object) => of({ ...x, configurado: true })) };

  async function criar(campos: object = {}) {
    vi.clearAllMocks();
    api.obter.mockReturnValue(of({ ...p, ...campos }));
    TestBed.configureTestingModule({
      imports: [ParametrosPageComponent],
      providers: [
        provideRouter([]),
        { provide: ParametrosEntradaService, useValue: api },
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    const f = TestBed.createComponent(ParametrosPageComponent);
    const el = f.nativeElement as HTMLElement;
    const pintar = async () => {
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
    };
    await pintar();
    const botao = (t: string) => [...el.querySelectorAll('button')].find((b) => b.textContent!.includes(t))!;
    return { el, pintar, botao };
  }

  it('só salva o que mudou, sem o campo de controle', async () => {
    const { el, pintar, botao } = await criar();
    expect(botao('Salvar').disabled).toBe(true);
    (el.querySelector('[name=liberacao]') as HTMLInputElement).click();
    (el.querySelectorAll('[name=dados]')[1] as HTMLInputElement).click();
    await pintar();
    expect(el.textContent).toContain('Entrada automática');
    botao('Salvar').click();
    const { configurado: _, ...input } = p;
    expect(api.salvar).toHaveBeenCalledWith({ ...input, liberacaoAutomaticaCamera: true, dadosObrigatoriosEntrada: 2 });
    await pintar();
    expect(botao('Salvar').disabled).toBe(true);
  });

  it('somente agendamento bloqueia quem não tem agendamento', async () => {
    const { el } = await criar({ somenteAgendamento: true });
    expect(el.textContent).toContain('Entrada bloqueada');
    expect(el.querySelector('select')).toBeNull();
  });

  it('pátio sem fuso explica e não deixa salvar', async () => {
    const { el, botao } = await criar({ configurado: false });
    expect(el.textContent).toContain('fuso horário');
    expect((el.querySelector('fieldset') as HTMLFieldSetElement).disabled).toBe(true);
    expect(botao('Salvar').disabled).toBe(true);
  });
});
