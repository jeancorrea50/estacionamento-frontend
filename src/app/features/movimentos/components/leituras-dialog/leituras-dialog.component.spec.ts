import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { VisionService } from '../../../configuracoes/services/vision.service';
import { LeiturasDialogComponent } from './leituras-dialog.component';

describe('LeiturasDialogComponent', () => {
  const api = { listarLeituras: vi.fn(), obterFoto: vi.fn() };
  const ref = { close: vi.fn(), disableClose: false };
  const leitura = (id: number, placa: string) => ({
    id,
    placa,
    cameraId: 2,
    cameraDescricao: 'Pista 2',
    placaCadastro: null,
    confianca: 0.97,
    sentido: 1,
    situacao: 3,
    dataHoraUtc: '2026-12-28T15:00:00',
    temFoto: true,
    fotoUrl: `https://foto/${id}`,
  });

  beforeEach(() => {
    vi.useFakeTimers();
    api.listarLeituras.mockReset();
    api.obterFoto.mockReset();
    api.listarLeituras.mockReturnValue(
      of({ data: [leitura(1, 'ABC1D23'), leitura(2, 'XYZ9A88')], rowCount: 30, pageCount: 3 })
    );
  });
  afterEach(() => vi.useRealTimers());

  async function criar(cameraId: number | null = 2) {
    TestBed.configureTestingModule({
      imports: [LeiturasDialogComponent],
      providers: [
        { provide: VisionService, useValue: api },
        { provide: MatDialogRef, useValue: ref },
        {
          provide: MAT_DIALOG_DATA,
          useValue: { cameras: [{ id: 2, descricao: 'Pista 2' }], cameraId, timeZoneId: 'America/Cuiaba' },
        },
      ],
    });
    const f = TestBed.createComponent(LeiturasDialogComponent);
    const passar = async (ms: number) => {
      f.detectChanges();
      await vi.advanceTimersByTimeAsync(ms);
      f.detectChanges();
    };
    await passar(1);
    return { f, c: f.componentInstance, passar, el: f.nativeElement as HTMLElement };
  }

  it('abre com os registros e as fotos da câmera pedida, em uma consulta', async () => {
    const { el } = await criar();
    expect(api.listarLeituras).toHaveBeenCalledOnce();
    expect(api.listarLeituras.mock.calls[0][0]).toMatchObject({ cameraId: 2, incluirFoto: true, numeroPagina: 1 });
    expect(el.textContent).toContain('ABC-1D23');
    expect(el.textContent).toContain('11:00:00');
    expect([...el.querySelectorAll('img')].map((i) => i.src)).toEqual(['https://foto/1', 'https://foto/2']);
  });

  it('espera terminar de digitar e volta para a primeira página', async () => {
    const { c, passar } = await criar();
    c.pagina.set(3);
    await passar(1);
    api.listarLeituras.mockClear();
    for (const t of ['a', 'ab', 'abc']) {
      c.buscarPlaca(t);
      await passar(100);
    }
    expect(api.listarLeituras).not.toHaveBeenCalled();
    await passar(400);
    expect(api.listarLeituras).toHaveBeenCalledOnce();
    expect(api.listarLeituras.mock.calls[0][0]).toMatchObject({ placa: 'ABC', numeroPagina: 1 });
  });

  it('abre a foto grande, navega e o Esc volta para a lista sem fechar', async () => {
    const { c, el, passar } = await criar();
    el.querySelector<HTMLButtonElement>('.lei-card')!.click();
    await passar(1);
    expect(el.querySelector<HTMLImageElement>('.lei-foto img')!.src).toBe('https://foto/1');
    expect(ref.disableClose).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(c.aberta()?.placa).toBe('XYZ9A88');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(c.aberta()).toBeNull();
    expect(ref.disableClose).toBe(false);
    expect(ref.close).not.toHaveBeenCalled();
  });

  it('foto vencida pede outro endereço uma vez; se falhar de novo, mostra sem foto', async () => {
    const { c, el, passar } = await criar();
    api.obterFoto.mockReturnValue(of('https://foto/nova'));
    c.fotoFalhou(c.leituras()[0]);
    expect(c.leituras()[0].fotoUrl).toBe('https://foto/nova');
    c.fotoFalhou(c.leituras()[0]);
    await passar(1);
    expect(api.obterFoto).toHaveBeenCalledOnce();
    expect(el.textContent).toContain('Sem foto');
  });

  it('foto que não existe não deixa a imagem quebrada na tela', async () => {
    const { c } = await criar();
    api.obterFoto.mockReturnValue(of('https://foto/1'));
    c.fotoFalhou(c.leituras()[0]);
    expect(c.leituras()[0].fotoUrl).toBeNull();
  });

  it('falha ao buscar oferece tentar de novo', async () => {
    api.listarLeituras.mockReturnValueOnce(throwError(() => new Error('fora')));
    const { el, passar } = await criar(null);
    expect(el.textContent).toContain('Não foi possível buscar');
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Tentar de novo'))!.click();
    await passar(1);
    expect(el.textContent).toContain('ABC-1D23');
  });
});
