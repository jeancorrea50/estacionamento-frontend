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
          useValue: { cameras: [{ id: 1, descricao: 'Pista 1' }, { id: 2, descricao: 'Pista 2' }], cameraId, timeZoneId: 'America/Cuiaba' },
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
    const el = f.nativeElement as HTMLElement;
    const clicar = async (alvo: string) => {
      [...el.querySelectorAll('button')]
        .find((b) => b.getAttribute('aria-label') === alvo || b.textContent?.trim().endsWith(alvo))!
        .click();
      await passar(1);
    };
    const preencher = async (rotulo: string, valor: string) => {
      const campo = el.querySelector<HTMLInputElement | HTMLSelectElement>(`[aria-label="${rotulo}"]`)!;
      if (campo instanceof HTMLSelectElement) {
        campo.selectedIndex = [...campo.options].findIndex((o) => o.text.trim() === valor);
        campo.dispatchEvent(new Event('change'));
      } else {
        campo.value = valor;
        campo.dispatchEvent(new Event('input'));
      }
      await passar(1);
    };
    return { c: f.componentInstance, passar, el, clicar, preencher };
  }

  it('abre com os registros e as fotos da câmera pedida, em uma consulta', async () => {
    const { el } = await criar();
    expect(api.listarLeituras).toHaveBeenCalledOnce();
    expect(api.listarLeituras.mock.calls[0][0]).toMatchObject({ cameraId: 2, incluirFoto: true, numeroPagina: 1 });
    expect(el.textContent).toContain('ABC1D23');
    expect(el.textContent).toContain('11:00:00');
    expect([...el.querySelectorAll('img')].map((i) => i.src)).toEqual(['https://foto/1', 'https://foto/2']);
  });

  it('pede 10 registros por página e navega até a última', async () => {
    const { el, clicar } = await criar();
    expect(api.listarLeituras.mock.lastCall![0]).toMatchObject({ numeroPagina: 1, tamanhoPagina: 10 });
    await clicar('Próxima página');
    expect(api.listarLeituras.mock.lastCall![0]).toMatchObject({ cameraId: 2, numeroPagina: 2, tamanhoPagina: 10 });
    expect(el.querySelector('.trn-list-footer__info')!.textContent!.replace(/\s+/g, ' ')).toContain('Mostrando 11 a 12 de 30');
    await clicar('Última página');
    expect(api.listarLeituras.mock.lastCall![0]).toMatchObject({ numeroPagina: 3 });
    expect(el.querySelector<HTMLButtonElement>('[aria-label="Próxima página"]')!.disabled).toBe(true);
  });

  it.each([
    ['Placa ou parte dela', 'abc', { placa: 'ABC', cameraId: 2, sentido: null }],
    ['Sentido', 'Saída', { placa: '', cameraId: 2, sentido: 2 }],
  ])('%s só filtra ao buscar e volta para a primeira página', async (rotulo, valor, esperado) => {
    const { clicar, preencher } = await criar();
    await clicar('Última página');
    api.listarLeituras.mockClear();
    await preencher(rotulo, valor);
    expect(api.listarLeituras).not.toHaveBeenCalled();
    await clicar('Buscar');
    expect(api.listarLeituras).toHaveBeenCalledOnce();
    expect(api.listarLeituras.mock.calls[0][0]).toMatchObject({ ...esperado, numeroPagina: 1 });
  });

  it('escolher a câmera já busca, da primeira página', async () => {
    const { clicar, preencher } = await criar();
    await clicar('Última página');
    api.listarLeituras.mockClear();
    await preencher('Câmera', 'Pista 1');
    expect(api.listarLeituras).toHaveBeenCalledOnce();
    expect(api.listarLeituras.mock.calls[0][0]).toMatchObject({ cameraId: 1, numeroPagina: 1 });
  });

  it('trocar de página mantém o filtro buscado e ignora campo ainda não buscado', async () => {
    const { clicar, preencher } = await criar();
    await preencher('Placa ou parte dela', 'abc');
    await clicar('Buscar');
    await preencher('Placa ou parte dela', 'xyz');
    await clicar('Próxima página');
    expect(api.listarLeituras.mock.lastCall![0]).toMatchObject({ placa: 'ABC', numeroPagina: 2 });
  });

  it('limpar tira todos os filtros e volta para a primeira página', async () => {
    const { el, clicar } = await criar();
    await clicar('Próxima página');
    await clicar('Limpar');
    expect(api.listarLeituras.mock.lastCall![0]).toMatchObject({ placa: '', cameraId: null, sentido: null, numeroPagina: 1 });
    expect(el.textContent).not.toContain('Limpar');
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

  it('foto que ainda está subindo avisa e aparece sozinha quando fica pronta', async () => {
    const subindo = { ...leitura(1, 'ABC1D23'), temFoto: false, fotoUrl: null, fotoSalvando: true };
    api.listarLeituras.mockReturnValue(of({ data: [subindo], rowCount: 1, pageCount: 1 }));
    const { el, passar } = await criar();
    expect(el.textContent).toContain('Salvando foto...');

    api.listarLeituras.mockReturnValueOnce(throwError(() => new Error('fora')));
    await passar(8_000);
    expect(el.textContent).toContain('Salvando foto...');

    api.listarLeituras.mockReturnValue(of({ data: [leitura(1, 'ABC1D23')], rowCount: 1, pageCount: 1 }));
    await passar(8_000);
    expect(el.querySelector('.lei-card img')).toBeTruthy();
    expect(el.textContent).not.toContain('Salvando foto...');

    api.listarLeituras.mockClear();
    await passar(30_000);
    expect(api.listarLeituras).not.toHaveBeenCalled();
  });

  it('falha ao buscar oferece tentar de novo', async () => {
    api.listarLeituras.mockReturnValueOnce(throwError(() => new Error('fora')));
    const { el, passar } = await criar(null);
    expect(el.textContent).toContain('Não foi possível buscar');
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Tentar de novo'))!.click();
    await passar(1);
    expect(el.textContent).toContain('ABC1D23');
  });
});
