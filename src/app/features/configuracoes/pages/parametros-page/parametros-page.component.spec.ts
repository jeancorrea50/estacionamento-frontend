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
    const botao = (t: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent!.includes(t))!;
    return { el, pintar, botao };
  }

  const campo = (el: HTMLElement, nome: string, i = 0) =>
    el.querySelectorAll<HTMLInputElement>(`[name=${nome}]`)[i];

  it('só salva o que mudou nas duas abas, sem o campo de controle', async () => {
    const { el, pintar, botao } = await criar();
    expect(botao('Salvar').disabled).toBe(true);
    campo(el, 'dados', 0).click();
    botao('Câmera').click();
    await pintar();
    campo(el, 'liberacao').click();
    await pintar();
    botao('Salvar').click();
    const { configurado: _, ...input } = p;
    expect(api.salvar).toHaveBeenCalledWith({
      ...input,
      liberacaoAutomaticaCamera: true,
      dadosObrigatoriosEntrada: 2,
    });
    await pintar();
    expect(botao('Salvar').disabled).toBe(true);
  });

  it('somente agendamento bloqueia quem não tem agendamento e leva à aba Entrada e saída', async () => {
    const { el, pintar, botao } = await criar({
      somenteAgendamento: true,
      liberacaoAutomaticaCamera: true,
    });
    botao('Câmera').click();
    await pintar();
    expect(el.textContent).toContain('Bloqueado');
    expect(campo(el, 'regra')).toBeUndefined();
    botao('Alterar').click();
    await pintar();
    expect(campo(el, 'somenteAgendamento').checked).toBe(true);
  });

  it('com a câmera desligada, mostra a regra gravada sem deixar mudar', async () => {
    const { el, pintar, botao } = await criar({ regraSemAgendamento: 2 });
    botao('Câmera').click();
    await pintar();
    expect(campo(el, 'regra', 0).checked).toBe(true);
    expect(campo(el, 'regra', 0).disabled).toBe(true);
    expect(el.textContent).toContain('Toda entrada passa pelo operador');
  });

  it('avisa que a liberação depende do motorista só quando o cadastro é completo', async () => {
    const { el, pintar, botao } = await criar({
      liberacaoAutomaticaCamera: true,
      regraSemAgendamento: 2,
    });
    botao('Câmera').click();
    await pintar();
    expect(el.textContent).toContain('único motorista vinculado');
    botao('Entrada e saída').click();
    await pintar();
    campo(el, 'dados', 0).click();
    botao('Câmera').click();
    await pintar();
    expect(el.textContent).not.toContain('único motorista vinculado');
  });

  it('o ícone de ajuda abre e fecha a explicação', async () => {
    const { el, pintar } = await criar();
    const ajuda = el.querySelector<HTMLButtonElement>(
      '[aria-label="O que faz: Dados obrigatórios"]',
    )!;
    expect(el.textContent).not.toContain('nome e CPF');
    ajuda.click();
    await pintar();
    expect(el.textContent).toContain('nome e CPF');
    ajuda.click();
    await pintar();
    expect(el.textContent).not.toContain('nome e CPF');
  });

  it('pátio sem fuso explica e não deixa salvar, mas mantém a ajuda', async () => {
    const { el, botao } = await criar({ configurado: false });
    expect(el.textContent).toContain('fuso horário');
    expect(campo(el, 'dados').disabled).toBe(true);
    expect(campo(el, 'somenteAgendamento').disabled).toBe(true);
    expect(el.querySelector<HTMLButtonElement>('.par__ajuda')!.disabled).toBe(false);
    expect(botao('Salvar').disabled).toBe(true);
  });
});
