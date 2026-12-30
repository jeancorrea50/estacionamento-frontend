import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ToastService } from '../../../../core/api/services/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import type { VisionCamera } from '../../../configuracoes/models/vision.models';
import { FilaLeituras, type AndamentoLeitura } from '../../../leitura-placas/fila-leituras';
import { VisionService } from '../../../configuracoes/services/vision.service';
import { AvisoPassagemService } from '../aviso-passagem/aviso-passagem.service';
import { CameraAmpliadaDialogComponent } from '../camera-ampliada-dialog/camera-ampliada-dialog.component';
import { PlacaLidaDialogComponent } from '../placa-lida-dialog/placa-lida-dialog.component';
import type { PlacaLidaDialogData } from '../placa-lida-dialog/placa-lida.util';
import { PortariaCamerasComponent } from './portaria-cameras.component';

const camera = {
  id: 1,
  descricao: 'Pista 1',
  agenteOnline: true,
  conectada: true,
  ocrAtivo: true,
  sentido: 1,
  videoUrl: 'http://127.0.0.1:8765/camera/1?token=a',
  ultimoErro: null,
  ultimaLeitura: null,
} as unknown as VisionCamera;

describe('PortariaCamerasComponent', () => {
  const api = { listarCameras: vi.fn(), listarLeituras: vi.fn(() => of({ data: [], rowCount: 0, pageCount: 0 })) };
  const toast = { error: vi.fn(), success: vi.fn(), show: vi.fn() };
  let andamento = new Subject<AndamentoLeitura>();
  beforeEach(() => {
    vi.clearAllMocks();
    andamento = new Subject();
  });

  async function criar(cameras: VisionCamera[] | Error, pc = true) {
    api.listarCameras.mockReturnValue(cameras instanceof Error ? throwError(() => cameras) : of(cameras));
    TestBed.configureTestingModule({
      imports: [PortariaCamerasComponent],
      providers: [
        provideRouter([]),
        { provide: VisionService, useValue: api },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: pc }) } },
        { provide: ToastService, useValue: toast },
        { provide: FilaLeituras, useValue: { iniciar: vi.fn(), andamento } },
        { provide: AuthService, useValue: { isAdmin: () => true } },
        { provide: SessionAccessService, useValue: { canAccessRoute: () => false } },
      ],
    });
    const f = TestBed.createComponent(PortariaCamerasComponent);
    f.detectChanges();
    await new Promise((r) => setTimeout(r, 5));
    f.detectChanges();
    return f;
  }

  const texto = (f: { nativeElement: HTMLElement }) => f.nativeElement.textContent ?? '';

  it('sem câmera configurada ou sem acesso, não mostra nada', async () => {
    expect((await criar([])).nativeElement.children.length).toBe(0);
    TestBed.resetTestingModule();
    expect((await criar(new Error('403'))).nativeElement.children.length).toBe(0);
  });

  it('mostra o vídeo, e "Verificar conexão" só na câmera com problema', async () => {
    const f = await criar([camera, { ...camera, id: 2, descricao: 'Pista 2', agenteOnline: false, conectada: false }]);
    const rotulos = [...f.nativeElement.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    expect(f.nativeElement.querySelector('.ocr-camera__video img').src).toBe(camera.videoUrl);
    expect(rotulos).toEqual([
      null, // Ver todas
      'Ampliar a câmera Pista 1',
      'Verificar conexão da câmera Pista 2',
      'Ampliar a câmera Pista 2',
      'Câmera anterior',
      'Próxima câmera',
    ]);
    expect(texto(f)).toContain('1 de 2 ligada');
  });

  it('com 3 câmeras ou mais mostra duas por fileira; com uma só, nada de carrossel nem "Ver todas"', async () => {
    const varias = await criar([1, 2, 3].map((id) => ({ ...camera, id })));
    expect(varias.nativeElement.querySelector('.ocr__lista--varias')).not.toBeNull();
    expect(varias.nativeElement.querySelectorAll('.ocr__ponto').length).toBe(3);
    TestBed.resetTestingModule();
    const uma = await criar([camera]);
    expect(uma.nativeElement.querySelector('.ocr__lista--varias, .ocr__passos, .ocr__todas')).toBeNull();
  });

  it('no PC mostra no máximo 6 câmeras; as demais ficam no "Ver todas", e com ele aberto a última cede a conexão', async () => {
    const f = await criar([1, 2, 3, 4, 5, 6, 7, 8].map((id) => ({ ...camera, id, videoUrl: `http://127.0.0.1/${id}` })));
    const videos = () => [...f.nativeElement.querySelectorAll('.ocr-camera__video img')].map((i) => i.getAttribute('src'));
    expect(videos().length).toBe(6);
    expect(f.nativeElement.querySelectorAll('.ocr__ponto').length).toBe(6);
    expect(texto(f)).toContain('8 de 8 ligadas');
    expect(f.nativeElement.querySelector('.ocr__todas').textContent).toContain('(8)');

    const fechou = new Subject<void>();
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => fechou } as never);
    f.componentInstance.verTodas();
    f.detectChanges();
    expect(videos()[4]).toBe('http://127.0.0.1/5');
    expect(videos()[5]).toMatch(/^data:/);
    fechou.next();
    f.detectChanges();
    expect(videos()[5]).toBe('http://127.0.0.1/6');
  });

  it('no tablet e no celular o carrossel tem todas', async () => {
    const f = await criar([1, 2, 3, 4, 5, 6, 7, 8].map((id) => ({ ...camera, id })), false);
    expect(f.nativeElement.querySelectorAll('.ocr-camera').length).toBe(8);
    expect(f.nativeElement.querySelector('.ocr__todas').textContent).not.toContain('(8)');
  });

  it('"Ver todas" abre o quadro, sem câmera escolhida', async () => {
    const f = await criar([camera, { ...camera, id: 2 }]);
    const abrir = vi.spyOn(TestBed.inject(MatDialog), 'open');
    f.nativeElement.querySelector('.ocr__todas').click();
    expect(abrir.mock.calls[0][0]).toBe(CameraAmpliadaDialogComponent);
    expect((abrir.mock.calls[0][1]!.data as { cameraId: number | null }).cameraId).toBeNull();
  });

  it('o carrossel marca a câmera visível conforme rola', async () => {
    const c = (await criar([1, 2, 3].map((id) => ({ ...camera, id })))).componentInstance;
    const lista = (scrollLeft: number) =>
      ({ scrollLeft, clientWidth: 300, scrollWidth: 840, children: [{ offsetLeft: 0 }, { offsetLeft: 280 }] }) as unknown as HTMLElement;
    c.aoRolar(lista(290));
    expect(c.visivel()).toBe(1);
    c.aoRolar(lista(540));
    expect(c.visivel()).toBe(2);
    c.aoRolar(lista(0));
    expect(c.visivel()).toBe(0);
  });

  it('placa que ficou no aparelho avisa no centro da tela e, ao registrar, busca o resultado', async () => {
    const f = await criar([camera]);
    andamento.next({ cameraId: 1, placa: 'ABC1D23', etapa: 'semInternet' });
    f.detectChanges();
    expect(TestBed.inject(AvisoPassagemService).atual()?.tipo).toBe('guardado');
    expect(texto(f)).toContain('Guardada neste aparelho');
    api.listarCameras.mockClear();
    andamento.next({ cameraId: 1, placa: 'ABC1D23', etapa: 'registrada' });
    f.detectChanges();
    expect(api.listarCameras).toHaveBeenCalledTimes(1);
    expect(texto(f)).not.toContain('Guardada neste aparelho');
  });

  it('verificar conexão consulta na hora e explica a câmera desconectada', async () => {
    const f = await criar([{ ...camera, agenteOnline: false, conectada: false }]);
    (f.nativeElement.querySelector('[aria-label^="Verificar conexão"]') as HTMLButtonElement).click();
    f.detectChanges();
    expect(texto(f)).toContain('Desconectada');
    expect(toast.error).toHaveBeenCalledWith('Pista 1: O computador da leitura está desligado ou sem internet.');
    expect(f.componentInstance.verificandoId()).toBeNull();
  });

  describe('verificar conexão espera o próximo aviso', () => {
    const antes = { ...camera, agenteOnline: true, conectada: true, ultimoContatoUtc: '2026-12-28T15:00:00' } as VisionCamera;
    afterEach(() => vi.useRealTimers());

    async function verificar() {
      const f = await criar([antes]);
      toast.error.mockClear();
      toast.success.mockClear();
      vi.useFakeTimers();
      f.componentInstance.verificarConexao(antes);
      return f;
    }

    it('o estado antigo não basta; responde com o que veio no aviso novo', async () => {
      const f = await verificar();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(f.componentInstance.verificandoId()).toBe(antes.id);
      expect(toast.success).not.toHaveBeenCalled();

      api.listarCameras.mockReturnValue(
        of([{ ...antes, conectada: false, ultimoErro: 'A câmera parou de enviar imagem.', ultimoContatoUtc: '2026-12-28T15:00:15' }])
      );
      await vi.advanceTimersByTimeAsync(2_500);
      expect(toast.error).toHaveBeenCalledWith('Pista 1: A câmera parou de enviar imagem.');
      expect(f.componentInstance.verificandoId()).toBeNull();
    });

    it('sem aviso novo, diz que não houve resposta e libera o botão', async () => {
      const f = await verificar();
      await vi.advanceTimersByTimeAsync(46_000);
      expect(toast.error).toHaveBeenCalledOnce();
      expect(toast.error.mock.calls[0][0]).toContain('não respondeu');
      expect(f.componentInstance.verificandoId()).toBeNull();
    });
  });

  it('consulta mais devagar quando não há o que acompanhar', async () => {
    vi.useFakeTimers();
    try {
      const chamadasEm = async (cameras: VisionCamera[], ms: number) => {
        TestBed.resetTestingModule();
        const criando = criar(cameras);
        await vi.advanceTimersByTimeAsync(5);
        const f = await criando;
        api.listarCameras.mockClear();
        await vi.advanceTimersByTimeAsync(ms);
        f.destroy();
        return api.listarCameras.mock.calls.length;
      };
      expect(await chamadasEm([camera], 60_500)).toBe(12);
      expect(await chamadasEm([{ ...camera, ocrAtivo: false }], 60_500)).toBe(4);
      expect(await chamadasEm([], 60_500)).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('explica quando o vídeo não abre neste computador', async () => {
    const f = await criar([camera]);
    f.nativeElement.querySelector('.ocr-camera__video img').dispatchEvent(new Event('error'));
    f.detectChanges();
    expect(texto(f)).toContain('abre só no computador da portaria');
  });

  describe('decisão do operador', () => {
    const pendente = (leituraId: number, placa = 'ABC1D23', extra: object = {}) => ({
      leituraId,
      decisao: 1,
      sentido: 1,
      dataHoraUtc: `2026-12-29T14:00:0${leituraId}`,
      temFoto: true,
      placaLida: placa,
      entradaSaidaId: 90 + leituraId,
      placa,
      motorista: 'Maria',
      transportadora: 'Trans Sul',
      dataHoraAgendada: '2026-12-29T10:00:00',
      horario: 2,
      motivo: null,
      ...extra,
    });
    const com = (pendentes: object[], extra: object = {}) => ({ ...camera, pendentes, ...extra }) as unknown as VisionCamera;

    async function preparar(inicial: VisionCamera = camera) {
      const f = await criar([inicial]);
      const c = f.componentInstance;
      const fechamentos: Subject<object | undefined>[] = [];
      const abertos = TestBed.inject(MatDialog).openDialogs;
      const abrir = vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(() => {
        const fim = new Subject<object | undefined>();
        fechamentos.push(fim);
        const ref = { afterClosed: () => fim, close: vi.fn(() => fechar(undefined, ref)) };
        abertos.push(ref as never);
        return ref as never;
      });
      const fechar = (valor?: object, ref = abertos.at(-1) as object) => {
        const i = abertos.indexOf(ref as never);
        if (i < 0) return;
        abertos.splice(i, 1);
        fechamentos.splice(i, 1)[0].next(valor);
        f.detectChanges();
      };
      const chegar = (cam: VisionCamera) => {
        api.listarCameras.mockReturnValue(of([cam]));
        c.atualizar();
        f.detectChanges();
      };
      const dados = (i: number) => (abrir.mock.calls[i][1] as { data: PlacaLidaDialogData }).data;
      return { f, c, abrir, fechar, chegar, dados };
    }

    it('abre sozinha, uma por vez, e "decidir depois" mantém na fila sem reabrir', async () => {
      const { c, abrir, fechar, chegar, dados } = await preparar();
      const fila = com([pendente(2, 'XYZ9A88'), pendente(1)]);
      chegar(fila);
      expect(abrir).toHaveBeenCalledOnce();
      expect(dados(0)).toMatchObject({ posicao: 1, total: 2, pendente: { leituraId: 1, camera: 'Pista 1' } });

      fechar();
      expect(dados(1)).toMatchObject({ posicao: 2, total: 2, pendente: { leituraId: 2 } });
      fechar();
      chegar(fila);
      // O mesmo veículo parado, lido de novo.
      chegar(com([pendente(3), pendente(2, 'XYZ9A88')]));
      expect(abrir).toHaveBeenCalledTimes(2);
      expect(c.pendentes().length).toBe(2);

      c.decidirPendente(c.pendentes()[0]);
      expect(abrir).toHaveBeenCalledTimes(3);
    });

    it('o que já estava na fila ao abrir a tela não abre sozinho', async () => {
      const { abrir, chegar } = await preparar(com([pendente(1)]));
      chegar(com([pendente(1)]));
      expect(abrir).not.toHaveBeenCalled();
    });

    it('não interrompe o operador: abre quando ele termina', async () => {
      const { f, abrir, chegar } = await preparar();
      f.componentRef.setInput('ocupado', true);
      chegar(com([pendente(1)]));
      expect(abrir).not.toHaveBeenCalled();
      f.componentRef.setInput('ocupado', false);
      chegar(com([pendente(1)]));
      expect(abrir).toHaveBeenCalledOnce();
    });

    it('perfil só de consulta não recebe a janela', async () => {
      const { f, abrir, chegar } = await preparar();
      f.componentRef.setInput('podeDecidir', false);
      chegar(com([pendente(1)]));
      expect(abrir).not.toHaveBeenCalled();
    });

    it('a câmera ampliada dá lugar à decisão', async () => {
      const { f, abrir, chegar } = await preparar();
      f.nativeElement.querySelector('[aria-label^="Ampliar"]').click();
      expect(abrir.mock.calls[0][0]).toBe(CameraAmpliadaDialogComponent);
      chegar(com([pendente(1)]));
      expect(abrir.mock.calls[1][0]).toBe(PlacaLidaDialogComponent);
      expect(TestBed.inject(MatDialog).openDialogs.length).toBe(1);
    });

    it('com a entrada dada, sai da fila e avisa; as outras escolhas vão para a tela', async () => {
      const { c, fechar, chegar } = await preparar();
      const entrou = vi.fn();
      const decidiu = vi.fn();
      c.entrou.subscribe(entrou);
      c.decidiu.subscribe(decidiu);
      chegar(com([pendente(1)]));
      api.listarCameras.mockReturnValue(of([camera]));
      fechar({ acao: 'darEntrada' });
      expect(c.pendentes()).toEqual([]);
      expect(entrou).toHaveBeenCalledOnce();
      const aviso = TestBed.inject(AvisoPassagemService);
      expect(aviso.atual()).toEqual({ tipo: 'entrada', placa: 'ABC1D23', detalhe: 'Pista 1' });
      aviso.fechar();

      chegar(com([pendente(3, 'QQQ1Q11')]));
      api.listarCameras.mockReturnValue(of([camera]));
      fechar({ acao: 'recusar' });
      expect(c.pendentes()).toEqual([]);
      expect(toast.success).toHaveBeenCalledWith('Entrada recusada.', 'QQQ1Q11');
      expect(decidiu).not.toHaveBeenCalled();

      chegar(com([pendente(2, 'XYZ9A88')]));
      fechar({ acao: 'registrarSaida' });
      expect(decidiu).toHaveBeenCalledWith({ acao: 'registrarSaida' });
    });

    it('espera a câmera terminar a entrada automática, mas não para sempre', async () => {
      const { abrir, chegar } = await preparar();
      const registrando = com([pendente(1)], { entradaAutomatica: true });
      const agora = vi.spyOn(performance, 'now');
      const t0 = performance.now();
      agora.mockReturnValue(t0);
      chegar(registrando);
      expect(abrir).not.toHaveBeenCalled();
      agora.mockReturnValue(t0 + 5_000);
      chegar(registrando);
      agora.mockRestore();
      expect(abrir).toHaveBeenCalledOnce();
    });
  });

  describe('avisos', () => {
    const lida = (id: number, situacao: number, placa = 'ABC1D23', resultado: number | null = null) =>
      ({ ...camera, ultimaLeitura: { id, placa, situacao, resultado, sentido: 1, dataHoraUtc: '2026-12-28T15:00:00' } }) as unknown as VisionCamera;

    async function preparar(inicial: VisionCamera) {
      const f = await criar([inicial]);
      const chegar = (c: VisionCamera) => {
        api.listarCameras.mockReturnValue(of([c]));
        f.componentInstance.atualizar();
      };
      return { f, chegar };
    }

    it('entrada pela câmera avisa uma vez, e não a que já existia ao abrir', async () => {
      const { f, chegar } = await preparar(lida(1, 6));
      const entrou = vi.fn();
      f.componentInstance.entrou.subscribe(entrou);
      // Primeiro lida como agendada; o registro vem logo depois, na mesma leitura.
      chegar(lida(2, 3));
      const aviso = TestBed.inject(AvisoPassagemService);
      expect(aviso.atual()).toBeNull();
      chegar(lida(2, 6));
      expect(aviso.atual()).toEqual({ tipo: 'entrada', placa: 'ABC1D23', detalhe: 'Pista 1 · automática' });
      aviso.fechar();
      chegar(lida(2, 6));
      expect(aviso.atual()).toBeNull();
      expect(entrou).toHaveBeenCalledOnce();
    });

    it('saída registrada em outro aparelho também avisa', async () => {
      const { chegar } = await preparar(lida(1, 4, 'ABC1D23', 2));
      const aviso = TestBed.inject(AvisoPassagemService);
      expect(aviso.atual()).toBeNull();
      chegar(lida(2, 4));
      chegar(lida(2, 4, 'ABC1D23', 2));
      expect(aviso.atual()).toMatchObject({ tipo: 'saida', placa: 'ABC1D23' });
    });

    it('bloqueada avisa em vermelho uma vez por veículo', async () => {
      const { chegar } = await preparar(camera);
      chegar(lida(2, 7));
      chegar(lida(3, 7));
      expect(toast.error).toHaveBeenCalledOnce();
      chegar(lida(4, 7, 'XYZ9A88'));
      expect(toast.error).toHaveBeenCalledTimes(2);
    });

    it('câmera desconectada avisa só na queda', async () => {
      const { chegar } = await preparar(camera);
      const caida = { ...camera, conectada: false } as VisionCamera;
      chegar(caida);
      chegar(caida);
      expect(toast.show).toHaveBeenCalledOnce();
      expect(toast.show.mock.calls[0]).toEqual([expect.stringContaining('Câmera Pista 1 desconectada.'), 'warning']);
    });
  });
});
