import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import type { VisionService } from '../configuracoes/services/vision.service';
import { FilaLeituras } from './fila-leituras';

describe('FilaLeituras', () => {
  const passagem = (placa: string) => ({
    placa,
    confianca: 0.9,
    imagem: new Blob(['x']),
    instante: 0,
  });
  const api = { registrarLeitura: vi.fn(), confirmarFoto: vi.fn() };
  const placas = () => api.registrarLeitura.mock.calls.map((c) => c[1].placa);
  let fila: FilaLeituras;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    api.confirmarFoto.mockReturnValue(of(undefined));
    fila = new FilaLeituras(api as unknown as VisionService);
  });

  afterEach(() => {
    fila.encerrar();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('sem internet guarda e reenvia com o mesmo identificador', async () => {
    api.registrarLeitura.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    api.registrarLeitura.mockReturnValue(of({ uploadUrl: null }));
    fila.adicionar(1, passagem('ABC1D23'));
    await vi.advanceTimersByTimeAsync(100);
    expect(fila.pendentes()).toBe(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fila.pendentes()).toBe(0);
    const [a, b] = api.registrarLeitura.mock.calls.map((c) => c[1].eventoId);
    expect(a).toBe(b);
  });

  it('informa o andamento, sem repetir quando só falta a foto', async () => {
    const etapas: string[] = [];
    fila = new FilaLeituras(api as unknown as VisionService, (a) => etapas.push(`${a.placa}:${a.etapa}`));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('CORS')));
    api.registrarLeitura.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    api.registrarLeitura.mockReturnValue(of({ uploadUrl: 'https://foto' }));
    fila.adicionar(1, passagem('ABC1D23'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(etapas).toEqual(['ABC1D23:lida', 'ABC1D23:semInternet', 'ABC1D23:registrada']);

    api.registrarLeitura.mockReturnValue(throwError(() => ({ status: 403 })));
    fila.adicionar(1, passagem('XYZ9999'));
    await vi.advanceTimersByTimeAsync(100);
    expect(etapas.slice(3)).toEqual(['XYZ9999:lida', 'XYZ9999:recusada']);
  });

  it('foto que não sobe não segura a próxima placa e é abandonada depois das tentativas', async () => {
    const envio = vi.fn().mockRejectedValue(new TypeError('CORS'));
    vi.stubGlobal('fetch', envio);
    api.registrarLeitura.mockReturnValue(of({ uploadUrl: 'https://foto' }));
    fila.adicionar(1, passagem('ABC1D23'));
    await vi.advanceTimersByTimeAsync(100);
    fila.adicionar(1, passagem('XYZ9999'));
    await vi.advanceTimersByTimeAsync(100);
    expect(placas()).toContain('XYZ9999');

    await vi.advanceTimersByTimeAsync(40 * 60_000);
    expect(fila.pendentes()).toBe(0);
    expect(envio).toHaveBeenCalledTimes(20);
  });

  it('nuvem parada não segura a próxima placa e a foto sobe quando ela volta', async () => {
    const envio = vi.fn().mockReturnValueOnce(new Promise(() => undefined));
    vi.stubGlobal('fetch', envio);
    api.registrarLeitura.mockReturnValue(of({ uploadUrl: 'https://foto' }));
    fila.adicionar(1, passagem('ABC1D23'));
    await vi.advanceTimersByTimeAsync(100);
    fila.adicionar(1, passagem('XYZ9999'));
    await vi.advanceTimersByTimeAsync(100);
    expect(placas()).toEqual(['ABC1D23', 'XYZ9999']);
    expect(fila.pendentes()).toBe(0);
    expect(envio.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('foto que falhou uma vez é reenviada e confirmada', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('rede')).mockResolvedValue({ ok: true }));
    api.registrarLeitura.mockReturnValue(of({ uploadUrl: 'https://foto' }));
    fila.adicionar(1, passagem('ABC1D23'));
    await vi.advanceTimersByTimeAsync(100);
    expect(api.confirmarFoto).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.confirmarFoto).toHaveBeenCalledTimes(1);
  });

  it('leitura recusada pelo servidor sai da fila', async () => {
    api.registrarLeitura.mockReturnValue(throwError(() => ({ status: 400 })));
    fila.adicionar(1, passagem('ABC1D23'));
    await vi.advanceTimersByTimeAsync(100);
    expect(fila.pendentes()).toBe(0);
  });
});
