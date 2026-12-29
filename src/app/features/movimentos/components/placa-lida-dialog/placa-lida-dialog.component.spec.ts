import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { VisionService } from '../../../configuracoes/services/vision.service';
import { EntradaSaidaService } from '../../entrada-saida/entrada-saida.service';
import { PlacaLidaDialogComponent } from './placa-lida-dialog.component';
import type { PlacaLidaDialogData } from './placa-lida.util';

describe('PlacaLidaDialogComponent', () => {
  const vision = { listarLeituras: vi.fn() };
  const api = { previaEntradaAgendada: vi.fn(), entrarPeloAgendamento: vi.fn(), getById: vi.fn() };
  const router = { navigateByUrl: vi.fn() };
  const ref = { close: vi.fn(), disableClose: false };

  const agendado: PlacaLidaDialogData = {
    caso: 'agendado',
    placa: 'GTS4B27',
    cameraId: 1,
    leituraId: 5,
    placaCadastro: null,
    entradaSaidaId: 9,
    veiculoCadastrado: true,
    soAgendado: false,
    agendado: {
      entradaSaidaId: 9,
      placa: 'GTS4B27',
      motorista: 'Ana',
      transportadora: 'Trans Sul',
      dataHoraAgendada: '2026-12-29T15:00:00',
      horario: 2,
      motivo: null,
    },
    podeMudarJanela: true,
  };

  function criar(data: Partial<PlacaLidaDialogData> = {}) {
    TestBed.configureTestingModule({
      imports: [PlacaLidaDialogComponent],
      providers: [
        { provide: VisionService, useValue: vision },
        { provide: EntradaSaidaService, useValue: api },
        { provide: Router, useValue: router },
        { provide: MatDialogRef, useValue: ref },
        { provide: MAT_DIALOG_DATA, useValue: { ...agendado, ...data } },
      ],
    });
    const f = TestBed.createComponent(PlacaLidaDialogComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const clicar = (texto: string) => {
      const botao = [...el.querySelectorAll('button')].find((b) => b.textContent!.includes(texto));
      if (!botao) throw new Error(`Sem o botão "${texto}": ${el.textContent}`);
      botao.click();
      f.detectChanges();
    };
    return { f, el, clicar };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    ref.disableClose = false;
    vision.listarLeituras.mockReturnValue(of({ data: [{ id: 5, fotoUrl: 'data:image/png;base64,' }], rowCount: 1, pageCount: 1 }));
    api.previaEntradaAgendada.mockReturnValue(
      of({ horario: 2, resumo: 'Chegou 1 dia antes', avisos: ['Entra agora', 'Vaga fica livre', 'Ocupa hoje'], impedimento: null })
    );
    api.entrarPeloAgendamento.mockReturnValue(of(undefined));
  });

  it('fora do horário só dá entrada depois de tocar em cada aviso', () => {
    const { el, clicar } = criar();
    expect(el.textContent).toContain('Chegou 1 dia antes');
    expect(el.textContent).toContain('29/12/2026 às 15:00');
    expect(el.querySelector('img')).not.toBeNull();

    clicar('Entra agora');
    clicar('Vaga fica livre');
    clicar('Falta 1 aviso');
    expect(api.entrarPeloAgendamento).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Toque nos avisos que faltam');

    clicar('Ocupa hoje');
    clicar('Dar entrada');
    expect(api.entrarPeloAgendamento).toHaveBeenCalledWith(9);
    expect(ref.close).toHaveBeenCalledWith(expect.objectContaining({ acao: 'darEntrada', entradaSaidaId: 9 }));
  });

  it('recusa da API aparece no modal, que continua aberto', () => {
    api.previaEntradaAgendada.mockReturnValue(of({ horario: 1, avisos: [], impedimento: null }));
    api.entrarPeloAgendamento.mockReturnValue(throwError(() => ({ message: 'Pátio cheio.' })));
    const { el, clicar } = criar();
    clicar('Dar entrada');
    expect(el.textContent).toContain('Pátio cheio.');
    expect(ref.close).not.toHaveBeenCalled();
    expect(ref.disableClose).toBe(false);
  });

  it('sem vaga explica o motivo e não oferece a entrada', () => {
    api.previaEntradaAgendada.mockReturnValue(of({ horario: 2, avisos: [], impedimento: 'Não há vaga às 10:42.' }));
    const { el, clicar } = criar();
    expect(el.textContent).toContain('Não há vaga às 10:42.');
    expect(el.textContent).not.toContain('Dar entrada');
    clicar('Mudar a janela');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/app/patio/agendamentos/janelas');
    expect(ref.close).toHaveBeenCalledWith();
  });

  it('falha na consulta permite tentar de novo', () => {
    api.previaEntradaAgendada.mockReturnValueOnce(throwError(() => ({ message: 'Fora do ar' })));
    const { el, clicar } = criar();
    expect(el.textContent).toContain('Fora do ar');
    clicar('Tentar de novo');
    expect(el.textContent).toContain('Chegou 1 dia antes');
  });

  it('sem agendamento usa a placa do cadastro ao registrar a entrada', () => {
    const { clicar } = criar({ caso: 'semAgendamento', agendado: null, entradaSaidaId: null, placaCadastro: 'GTS4127' });
    clicar('Registrar entrada');
    expect(ref.close).toHaveBeenCalledWith(expect.objectContaining({ acao: 'registrarEntrada', placa: 'GTS4127' }));
  });

  const movimento = { id: 9, dataHoraEntrada: '2026-12-28T06:10:00', motorista: { pessoaFisica: { nome: 'Rita' } } };

  it('na saída oferece registrar, suspender ou decidir depois', () => {
    api.getById.mockReturnValue(of({ ...movimento, permanenciaSuspensa: false, finalizado: false }));
    const { el, clicar } = criar({ caso: 'saida', agendado: null });
    expect(el.textContent).toContain('Rita, entrou em 28/12/2026 às 06:10');
    clicar('Suspender');
    expect(ref.close).toHaveBeenCalledWith(expect.objectContaining({ acao: 'suspender', suspenso: false }));
  });

  it('permanência suspensa volta ao pátio pelo retorno', () => {
    api.getById.mockReturnValue(of({ ...movimento, permanenciaSuspensa: true, finalizado: false }));
    const { clicar } = criar({ caso: 'suspenso', agendado: null });
    clicar('Retornar ao pátio');
    expect(ref.close).toHaveBeenCalledWith(expect.objectContaining({ acao: 'retornar', suspenso: true }));
  });

  it('quem já saiu não tem o que registrar', () => {
    api.getById.mockReturnValue(of({ ...movimento, permanenciaSuspensa: false, finalizado: true }));
    const { el } = criar({ caso: 'saida', agendado: null });
    expect(el.textContent).toContain('A saída já foi registrada');
    expect(el.textContent).not.toContain('Registrar saída');
  });
});
