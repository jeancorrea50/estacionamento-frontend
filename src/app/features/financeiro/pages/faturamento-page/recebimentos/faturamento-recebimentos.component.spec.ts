import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { delay, of } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../../../../core/services/auth.service';
import { FaturaService } from '../../../services/fatura.service';
import { PagamentoService } from '../../../services/pagamento.service';
import { FaturamentoRecebimentosComponent } from './faturamento-recebimentos.component';
import type { RecebimentoListaItem } from './faturamento-recebimentos.types';

describe('FaturamentoRecebimentosComponent', () => {
  function montar() {
    const pagina = {
      items: [],
      totalCount: 0,
      resumo: {
        totalRecebidoPeriodo: 0,
        pagamentosParciais: 0,
        quantidadePagamentosParciais: 0,
        valorPendente: 0,
        quantidadePendentes: 0,
        recebimentosDoDia: 0
      }
    };
    const api = {
      listar: vi.fn(() => of(pagina)),
      excluir: vi.fn(() => of(true).pipe(delay(1)))
    };
    const faturas = { excluir: vi.fn(() => of(undefined)) };
    TestBed.configureTestingModule({
      providers: [
        { provide: PagamentoService, useValue: api },
        { provide: FaturaService, useValue: faturas },
        { provide: AuthService, useValue: { isAdmin: () => true } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(true) }) } },
        { provide: MatSnackBar, useValue: { open: vi.fn() } }
      ]
    });
    const cmp = TestBed.runInInjectionContext(() => new FaturamentoRecebimentosComponent());
    return { cmp, api, faturas };
  }

  it('exclui a cobrança em aberto e recusa a que tem pagamento', () => {
    const { cmp, faturas } = montar();
    const row = { id: 'AVL-1', faturaId: 3, valorRecebido: 0, dataPagamento: null, rowVersion: 'AAA=' } as unknown as RecebimentoListaItem;

    cmp.excluirCobranca({ ...row, valorRecebido: 10 });
    expect(faturas.excluir).not.toHaveBeenCalled();

    cmp.excluirCobranca(row);
    expect(faturas.excluir).toHaveBeenCalledWith(3, 'AAA=');
  });

  it('recarrega a lista depois de estornar (antes continuava mostrando "Pago")', async () => {
    const { cmp, api } = montar();

    cmp.estornarPagamento({
      id: 'FAT-1',
      faturaId: 2,
      valorRecebido: 50,
      status: 'Pago',
      rowVersion: 'AAA='
    } as unknown as RecebimentoListaItem);
    await new Promise((r) => setTimeout(r, 20));

    expect(api.excluir).toHaveBeenCalledWith(2, 'AAA=');
    expect(api.listar).toHaveBeenCalledTimes(1);
  });
});
