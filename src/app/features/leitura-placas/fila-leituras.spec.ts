import { TestBed } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { VisionService } from '../configuracoes/services/vision.service';
import { BancoAparelho, type Loja } from './banco-aparelho';
import { ConexaoService } from './conexao.service';
import { FilaLeituras, type RegistroAparelho } from './fila-leituras';

/** O disco do aparelho: continua igual quando a página "fecha" (novo TestBed). */
class DiscoFalso {
  readonly lojas = { registros: new Map<string, object>(), ocorrencias: new Map<string, object>() };
  readonly fotos = new Map<string, Blob>();
  livre = 10 * 1024 ** 3;
  cabeFoto = true;
  cabeRegistro = true;

  listar = async (loja: Loja) => [...this.lojas[loja].values()];
  gravar = async (loja: Loja, id: string, dados: object, foto?: Blob) => {
    if ((foto && !this.cabeFoto) || !this.cabeRegistro) throw new DOMException('cheio', 'QuotaExceededError');
    this.lojas[loja].set(id, structuredClone(dados));
    if (foto) this.fotos.set(id, foto);
  };
  apagar = async (loja: Loja, id: string) => {
    this.lojas[loja].delete(id);
    this.fotos.delete(id);
  };
  lerFoto = async (id: string) => this.fotos.get(id);
  espacoLivre = async () => this.livre;
  proteger = async () => undefined;
}

describe('FilaLeituras', () => {
  const camera = { id: 1, descricao: 'portao_1' };
  const passagem = (placa: string) => ({ placa, confianca: 0.9, imagem: new Blob(['x']), instante: Date.now() });
  const api = { registrarLeitura: vi.fn(), confirmarFoto: vi.fn(), registrarOcorrencia: vi.fn() };
  const semRede = () => throwError(() => ({ status: 0 }));
  const placas = () => api.registrarLeitura.mock.calls.map((c) => c[1].placa);
  let disco: DiscoFalso;
  let patio: number | null;
  let fila: FilaLeituras;

  function abrirPagina(): FilaLeituras {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: VisionService, useValue: api },
        { provide: BancoAparelho, useValue: disco },
        { provide: AuthService, useValue: { resolveEstacionamentoId: () => patio, resolveCodExportacao: () => 'COD' } },
      ],
    });
    fila = TestBed.inject(FilaLeituras);
    fila.iniciar();
    return fila;
  }
  const passar = (ms = 100) => vi.advanceTimersByTimeAsync(ms);
  const estado = () => TestBed.inject(ConexaoService).estado();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
    api.confirmarFoto.mockReturnValue(of(undefined));
    api.registrarOcorrencia.mockReturnValue(of(undefined));
    api.registrarLeitura.mockReturnValue(of({ uploadUrl: null }));
    disco = new DiscoFalso();
    patio = 5;
    abrirPagina();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('sem internet guarda no aparelho, reenvia com o mesmo identificador e apaga depois de recebido', async () => {
    api.registrarLeitura.mockReturnValueOnce(semRede());
    fila.adicionar(camera, passagem('ABC1D23'));
    await passar();
    expect(fila.pendentes()).toBe(1);
    expect(estado()).toBe('sem');
    expect(disco.lojas.registros.size).toBe(1);
    expect(disco.fotos.size).toBe(1);

    await passar(10_000);
    expect(fila.pendentes()).toBe(0);
    expect(estado()).toBe('voltou');
    const [a, b] = api.registrarLeitura.mock.calls.map((c) => c[1].eventoId);
    expect(a).toBe(b);
    expect(disco.lojas.registros.size + disco.fotos.size).toBe(0);
    await passar(8_000);
    expect(estado()).toBe('ok');
  });

  it('fechar a página sem internet não perde a placa nem a foto', async () => {
    api.registrarLeitura.mockReturnValue(semRede());
    fila.adicionar(camera, passagem('ABC1D23'));
    await passar();
    vi.clearAllTimers();

    api.registrarLeitura.mockReset();
    api.registrarLeitura.mockReturnValue(of({ uploadUrl: 'https://foto' }));
    abrirPagina();
    await passar();
    expect(placas()).toEqual(['ABC1D23']);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(api.confirmarFoto).toHaveBeenCalledTimes(1);
    expect(disco.lojas.registros.size + disco.fotos.size).toBe(0);
  });

  it('login de outro pátio não vê nem envia o que ficou guardado', async () => {
    api.registrarLeitura.mockReturnValue(semRede());
    fila.adicionar(camera, passagem('ABC1D23'));
    await passar();
    vi.clearAllTimers();

    api.registrarLeitura.mockClear();
    patio = 9;
    abrirPagina();
    await passar(30_000);
    expect(fila.registros()).toEqual([]);
    expect(api.registrarLeitura).not.toHaveBeenCalled();
    expect(disco.lojas.registros.size).toBe(1);
  });

  it('a foto só sai do aparelho depois de conferida na nuvem', async () => {
    api.registrarLeitura.mockReturnValue(of({ uploadUrl: 'https://foto' }));
    api.confirmarFoto.mockReturnValueOnce(throwError(() => ({ status: 409 })));
    fila.adicionar(camera, passagem('ABC1D23'));
    await passar();
    expect(fila.pendentes()).toBe(0);
    expect(disco.fotos.size).toBe(1);
    await passar(10_000);
    expect(api.confirmarFoto).toHaveBeenCalledTimes(2);
    expect(disco.fotos.size).toBe(0);
  });

  it('informa o andamento, sem repetir quando só falta a foto', async () => {
    const etapas: string[] = [];
    fila.andamento.subscribe((a) => etapas.push(`${a.placa}:${a.etapa}`));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('CORS')));
    api.registrarLeitura.mockReturnValueOnce(semRede()).mockReturnValueOnce(semRede());
    api.registrarLeitura.mockReturnValue(of({ uploadUrl: 'https://foto' }));
    fila.adicionar(camera, passagem('ABC1D23'));
    await passar(60_000);
    expect(etapas).toEqual(['ABC1D23:lida', 'ABC1D23:semInternet', 'ABC1D23:registrada']);
    expect(estado()).toBe('ok');
  });

  it('foto que não sobe não segura a próxima placa e é abandonada depois de sete dias', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('CORS')));
    api.registrarLeitura.mockReturnValue(of({ uploadUrl: 'https://foto' }));
    fila.adicionar(camera, passagem('ABC1D23'));
    await passar();
    fila.adicionar(camera, passagem('XYZ9999'));
    await passar();
    expect(placas()).toContain('XYZ9999');
    await passar(60 * 60_000);
    expect(disco.fotos.size).toBe(2);
    vi.setSystemTime(Date.now() + 7 * 24 * 60 * 60_000);
    await passar(5 * 60_000);
    expect(disco.fotos.size).toBe(0);
  });

  it('servidor que não responde é cancelado em 15 segundos e tentado de novo', async () => {
    api.registrarLeitura.mockReturnValueOnce(NEVER);
    fila.adicionar(camera, passagem('ABC1D23'));
    await passar(6_000);
    expect(estado()).toBe('lenta');
    await passar(9_500);
    expect(api.registrarLeitura).toHaveBeenCalledTimes(1);
    await passar(10_000);
    expect(api.registrarLeitura).toHaveBeenCalledTimes(2);
    expect(fila.pendentes()).toBe(0);
    expect(estado()).toBe('ok');
    expect(api.registrarOcorrencia.mock.calls[0][0]).toMatchObject({ tipo: 1, semConexao: false, guardados: 1, recebidos: 1 });
  });

  it('registro não aceito fica no aparelho até alguém conferir, sem segurar os outros', async () => {
    api.registrarLeitura.mockReturnValueOnce(throwError(() => ({ status: 400, message: 'Placa inválida.' })));
    fila.adicionar(camera, passagem('ABC1D23'));
    fila.adicionar(camera, passagem('XYZ9999'));
    await passar(60_000);
    expect(api.registrarLeitura).toHaveBeenCalledTimes(2);
    const [recusado] = fila.registros();
    expect(recusado).toMatchObject({ placa: 'ABC1D23', etapa: 'recusada', motivo: 'Placa inválida.' });
    expect(disco.lojas.registros.size).toBe(1);
    fila.descartar(recusado.eventoId);
    await passar();
    expect(disco.lojas.registros.size).toBe(0);
  });

  it('erro do servidor em um registro não segura os outros', async () => {
    api.registrarLeitura.mockImplementation((_: number, l: { placa: string }) =>
      l.placa === 'ABC1D23' ? throwError(() => ({ status: 500 })) : of({ uploadUrl: null }),
    );
    fila.adicionar(camera, passagem('ABC1D23'));
    fila.adicionar(camera, passagem('XYZ9999'));
    await passar(100);
    expect(fila.registros().map((r: RegistroAparelho) => r.placa)).toEqual(['ABC1D23']);
    expect(estado()).toBe('ok');
  });

  describe('registro da queda para o monitor de erros', () => {
    it('envia uma vez, quando tudo teve resposta, sem levar placas', async () => {
      api.registrarLeitura.mockReturnValue(semRede());
      fila.adicionar(camera, passagem('ABC1D23'));
      await passar();
      fila.adicionar({ id: 2, descricao: 'portao_2' }, passagem('XYZ9999'));
      await passar(60_000);
      expect(api.registrarOcorrencia).not.toHaveBeenCalled();

      api.registrarLeitura.mockReturnValueOnce(throwError(() => ({ status: 400 })));
      api.registrarLeitura.mockReturnValue(of({ uploadUrl: null }));
      await passar(20_000);
      expect(api.registrarOcorrencia).toHaveBeenCalledTimes(1);
      const enviada = api.registrarOcorrencia.mock.calls[0][0];
      expect(enviada).toMatchObject({
        tipo: 1, semConexao: true, quedas: 1, guardados: 2, recebidos: 1, naoAceitos: 1, cameraIds: [1, 2],
      });
      expect(Date.parse(enviada.fim) - Date.parse(enviada.inicio)).toBeGreaterThanOrEqual(60_000);
      expect(JSON.stringify(enviada)).not.toMatch(/ABC1D23|XYZ9999/);
      expect(disco.lojas.ocorrencias.size).toBe(0);
      await passar(60_000);
      expect(api.registrarOcorrencia).toHaveBeenCalledTimes(1);
    });

    it('continua depois de fechar a página e é repetida com o mesmo identificador se o envio falhar', async () => {
      api.registrarLeitura.mockReturnValue(semRede());
      fila.adicionar(camera, passagem('ABC1D23'));
      await passar();
      vi.clearAllTimers();
      const [{ id, inicio }] = [...disco.lojas.ocorrencias.values()] as { id: string; inicio: number }[];

      api.registrarLeitura.mockReturnValue(of({ uploadUrl: null }));
      api.registrarOcorrencia.mockReturnValueOnce(throwError(() => ({ status: 503 })));
      abrirPagina();
      await passar();
      expect(disco.lojas.ocorrencias.size).toBe(1);
      vi.clearAllTimers();
      abrirPagina();
      await passar();
      expect(api.registrarOcorrencia.mock.calls.map((c) => c[0].id)).toEqual([id, id]);
      expect(api.registrarOcorrencia.mock.calls[1][0]).toMatchObject({ recebidos: 1, inicio: new Date(inicio).toISOString() });
      expect(disco.lojas.ocorrencias.size).toBe(0);
    });

    it('internet boa não gera registro', async () => {
      fila.adicionar(camera, passagem('ABC1D23'));
      await passar(60_000);
      expect(api.registrarOcorrencia).not.toHaveBeenCalled();
    });
  });

  describe('espaço no aparelho', () => {
    it('avisa quando está acabando', async () => {
      disco.livre = 50 * 1024 * 1024;
      abrirPagina();
      await passar();
      expect(fila.espaco()).toBe('pouco');
    });

    it('cheio: avisa, envia assim mesmo e leva ao monitor de erros', async () => {
      disco.cabeFoto = disco.cabeRegistro = false;
      api.registrarLeitura.mockReturnValueOnce(semRede());
      fila.adicionar(camera, passagem('ABC1D23'));
      await passar();
      expect(fila.espaco()).toBe('cheio');
      expect(fila.pendentes()).toBe(1);
      await passar(10_000);
      expect(fila.pendentes()).toBe(0);
      expect(fila.espaco()).toBe('ok');
      const tipos = api.registrarOcorrencia.mock.calls.map((c) => [c[0].tipo, c[0].semGravar]);
      expect(tipos).toContainEqual([2, 1]);
    });

    it('sem espaço para a foto, ainda guarda a placa', async () => {
      disco.cabeFoto = false;
      api.registrarLeitura.mockReturnValue(semRede());
      fila.adicionar(camera, passagem('ABC1D23'));
      await passar();
      expect(fila.espaco()).toBe('cheio');
      expect(disco.lojas.registros.size).toBe(1);
    });
  });
});
