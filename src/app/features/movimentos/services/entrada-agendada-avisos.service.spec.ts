import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { firstValueFrom, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ToastService } from '../../../core/api/services/toast.service';
import { SessionAccessService } from '../../../core/services/session-access.service';
import { EntradaSaidaService } from '../entrada-saida/entrada-saida.service';
import { EntradaAgendadaAvisosService } from './entrada-agendada-avisos.service';

describe('EntradaAgendadaAvisosService', () => {
  const api = { previaEntradaAgendada: vi.fn() };
  const toast = { error: vi.fn() };
  const router = { navigateByUrl: vi.fn() };
  const acesso = { canAccessRoute: vi.fn() };
  let respostas: boolean[];
  const dialog = { open: vi.fn() };

  function criar(previa: object, ...cliques: boolean[]) {
    vi.clearAllMocks();
    respostas = cliques;
    acesso.canAccessRoute.mockReturnValue(true);
    dialog.open.mockImplementation(() => ({ afterClosed: () => of(respostas.shift()) }));
    api.previaEntradaAgendada.mockReturnValue(of({ horario: 2, avisos: [], impedimento: null, ...previa }));
    TestBed.configureTestingModule({
      providers: [
        { provide: EntradaSaidaService, useValue: api },
        { provide: MatDialog, useValue: dialog },
        { provide: ToastService, useValue: toast },
        { provide: Router, useValue: router },
        { provide: SessionAccessService, useValue: acesso },
      ],
    });
    return TestBed.inject(EntradaAgendadaAvisosService);
  }

  it('no horário segue direto', async () => {
    expect(await firstValueFrom(criar({}).confirmar(1))).toBe(true);
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('mostra um aviso por vez e só libera no último', async () => {
    const s = criar({ avisos: ['a', 'b', 'c'] }, true, true, true);
    expect(await firstValueFrom(s.confirmar(1))).toBe(true);
    expect(dialog.open.mock.calls.map((c) => c[1].data.mensagem)).toEqual(['a', 'b', 'c']);
  });

  it('cancelar um aviso para ali e não libera', async () => {
    const s = criar({ avisos: ['a', 'b', 'c'] }, true, false);
    expect(await firstValueFrom(s.confirmar(1))).toBe(false);
    expect(dialog.open).toHaveBeenCalledTimes(2);
  });

  it('sem vaga não libera e leva à tela de janelas', async () => {
    const s = criar({ impedimento: 'Não há vaga' }, true);
    expect(await firstValueFrom(s.confirmar(1))).toBe(false);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/app/patio/agendamentos/janelas');
  });

  it('falha na consulta não libera', async () => {
    const s = criar({});
    api.previaEntradaAgendada.mockReturnValue(throwError(() => ({ message: 'Fora do ar' })));
    expect(await firstValueFrom(s.confirmar(1))).toBe(false);
    expect(toast.error).toHaveBeenCalledWith('Fora do ar');
  });
});
