import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ToastService } from '../../../../core/api/services/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import type { VisionCamera } from '../../../configuracoes/models/vision.models';
import { EntradaSaidaService } from '../../entrada-saida/entrada-saida.service';
import { VisionService } from '../../../configuracoes/services/vision.service';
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
  const api = { listarCameras: vi.fn() };
  const movimentos = { getById: vi.fn() };
  const toast = { error: vi.fn(), success: vi.fn() };

  async function criar(cameras: VisionCamera[] | Error) {
    api.listarCameras.mockReturnValue(cameras instanceof Error ? throwError(() => cameras) : of(cameras));
    TestBed.configureTestingModule({
      imports: [PortariaCamerasComponent],
      providers: [
        provideRouter([]),
        { provide: VisionService, useValue: api },
        { provide: EntradaSaidaService, useValue: movimentos },
        { provide: ToastService, useValue: toast },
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

  function espiarDialogo(decisao: object | undefined) {
    return vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(decisao) } as never);
  }
  const dados = (abrir: { mock: { calls: unknown[][] } }, i = 0) =>
    (abrir.mock.calls[i][1] as { data: PlacaLidaDialogData }).data;

  const texto = (f: { nativeElement: HTMLElement }) => f.nativeElement.textContent ?? '';

  it('sem câmera configurada ou sem acesso, não mostra nada', async () => {
    expect((await criar([])).nativeElement.children.length).toBe(0);
    TestBed.resetTestingModule();
    expect((await criar(new Error('403'))).nativeElement.children.length).toBe(0);
  });

  it('com câmera configurada, mostra só o vídeo e os registros dela', async () => {
    const f = await criar([camera, { ...camera, id: 2, descricao: 'Pista 2' }]);
    const abrir = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({} as never);
    expect(texto(f)).toContain('Sem leitura');
    expect(f.nativeElement.querySelector('.ocr-camera__video img').src).toBe(camera.videoUrl);
    expect(f.nativeElement.querySelector('input')).toBeNull();
    const botoes = [...f.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    expect(botoes.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Verificar conexão da câmera Pista 1',
      'Ver últimos registros da câmera Pista 1',
      'Verificar conexão da câmera Pista 2',
      'Ver últimos registros da câmera Pista 2',
    ]);
    botoes[3].click();
    expect((abrir.mock.calls[0][1]!.data as { cameraId: number }).cameraId).toBe(2);
  });

  it('verificar conexão consulta na hora e explica a câmera desconectada', async () => {
    const f = await criar([camera]);
    api.listarCameras.mockReturnValue(of([{ ...camera, agenteOnline: false, conectada: false }]));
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

  describe('veículo agendado', () => {
    const pendente = {
      entradaSaidaId: 9,
      placa: 'ABC1D23',
      motorista: 'Maria',
      transportadora: 'Trans Sul',
      dataHoraAgendada: '2026-12-29T10:00:00',
      horario: 2,
      motivo: null,
    };
    const comPendente = { ...camera, pendentes: [pendente] } as VisionCamera;

    it('abre a decisão e, com a entrada dada, tira o aviso e atualiza a tela', async () => {
      const f = await criar([comPendente]);
      const entrou = vi.fn();
      f.componentInstance.entrou.subscribe(entrou);
      for (const t of ['ABC1D23', 'Maria', 'Trans Sul', '29/12/2026 às 10:00', 'Chegou antes'])
        expect(texto(f)).toContain(t);

      const abrir = espiarDialogo({ acao: 'darEntrada' });
      f.nativeElement.querySelector('.ocr-pendentes button').click();
      f.detectChanges();
      expect(dados(abrir)).toMatchObject({ caso: 'agendado', entradaSaidaId: 9, agendado: pendente });
      expect(entrou).toHaveBeenCalledOnce();
      expect(texto(f)).not.toContain('Trans Sul');
    });

    it('decidir depois mantém o aviso na tela', async () => {
      const f = await criar([comPendente]);
      espiarDialogo(undefined);
      f.nativeElement.querySelector('.ocr-pendentes button').click();
      f.detectChanges();
      expect(texto(f)).toContain('Trans Sul');
    });

    it('perfil só de consulta não decide', async () => {
      const f = await criar([comPendente]);
      f.componentRef.setInput('podeDecidir', false);
      f.detectChanges();
      expect(f.nativeElement.querySelector('.ocr-pendentes button')).toBeNull();
    });

    it('avisa a entrada feita pela câmera uma vez só, e não a que já existia ao abrir', async () => {
      const comLeitura = (id: number) =>
        ({ ...camera, ultimaLeitura: { id, placa: 'ABC1D23', situacao: 6, dataHoraUtc: '2026-12-28T15:00:00' } }) as VisionCamera;
      toast.success.mockClear();
      const f = await criar([comLeitura(1)]);
      const entrou = vi.fn();
      f.componentInstance.entrou.subscribe(entrou);
      expect(toast.success).not.toHaveBeenCalled();

      api.listarCameras.mockReturnValue(of([comLeitura(2)]));
      f.componentInstance.acompanhar({ cameraId: 1, placa: 'ABC1D23', etapa: 'registrada' });
      f.componentInstance.acompanhar({ cameraId: 1, placa: 'ABC1D23', etapa: 'registrada' });
      expect(entrou).toHaveBeenCalledOnce();
      expect(toast.success).toHaveBeenCalledOnce();
    });
  });

  describe('placa lida', () => {
    const com = (id: number, situacao: number, placa = 'ABC1D23', sentido = 1, extra: object = {}) =>
      ({
        ...camera,
        sentido,
        ultimaLeitura: { id, cameraId: 1, placa, situacao, sentido, placaCadastro: null, entradaSaidaId: 7, dataHoraUtc: '2026-12-28T15:00:00' },
        ...extra,
      }) as unknown as VisionCamera;
    const agendado = (motivo: string | null) => ({
      pendentes: [{ entradaSaidaId: 7, placa: 'XYZ9A88', dataHoraAgendada: '2026-12-28T12:00:00', horario: 1, motivo }],
    });

    async function preparar(decisao?: object) {
      const f = await criar([com(1, 1)]);
      const abrir = espiarDialogo(decisao);
      const decidiu = vi.fn();
      f.componentInstance.decidiu.subscribe(decidiu);
      const chegar = (c: VisionCamera) => {
        api.listarCameras.mockReturnValue(of([c]));
        f.componentInstance.acompanhar({ cameraId: 1, placa: c.ultimaLeitura!.placa, etapa: 'registrada' });
        f.detectChanges();
      };
      return { f, abrir, decidiu, chegar };
    }

    it('sem agendamento abre a decisão uma vez só e entrega a escolha à tela', async () => {
      const decisao = { acao: 'registrarEntrada', placa: 'XYZ9A88' };
      const { f, abrir, decidiu, chegar } = await preparar(decisao);
      expect(abrir).not.toHaveBeenCalled(); // leitura antiga, de antes de abrir a tela

      f.componentInstance.acompanhar({ cameraId: 1, placa: 'XYZ9A88', etapa: 'lida' });
      f.detectChanges();
      expect(texto(f)).toContain('Consultando o agendamento');

      chegar(com(2, 1, 'XYZ9A88'));
      chegar(com(3, 1, 'XYZ9A88'));
      expect(abrir).toHaveBeenCalledOnce();
      expect(dados(abrir)).toMatchObject({ caso: 'semAgendamento', placa: 'XYZ9A88', leituraId: 2, veiculoCadastrado: false });
      expect(decidiu).toHaveBeenCalledWith(decisao);

      // O operador pode abrir de novo quando quiser.
      f.nativeElement.querySelector('.ocr-processo button').click();
      expect(abrir).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['agendado na entrada', 3, 1, 'agendado'],
      ['no pátio, na saída', 4, 2, 'saida'],
      ['sem entrada, na saída', 5, 2, 'semEntrada'],
      ['agendado, na saída', 3, 2, 'semEntrada'],
    ])('%s abre a decisão', async (_, situacao, sentido, caso) => {
      const { abrir, chegar } = await preparar();
      chegar(com(2, situacao, 'XYZ9A88', sentido, agendado(null)));
      expect(dados(abrir)).toMatchObject({ caso, entradaSaidaId: 7 });
    });

    it('entrada automática só avisa', async () => {
      const { f, abrir, chegar } = await preparar();
      chegar(com(2, 6, 'XYZ9A88'));
      expect(texto(f)).toContain('Entrada registrada');
      expect(abrir).not.toHaveBeenCalled();
    });

    it('espera a câmera terminar a entrada automática antes de perguntar', async () => {
      const { abrir, chegar } = await preparar();
      chegar(com(2, 3, 'XYZ9A88', 1, { entradaAutomatica: true, ...agendado(null) }));
      expect(abrir).not.toHaveBeenCalled();
      chegar(com(2, 3, 'XYZ9A88', 1, { entradaAutomatica: true, ...agendado('Pátio cheio.') }));
      expect(dados(abrir)).toMatchObject({ caso: 'agendado' });
    });

    it('já no pátio só pergunta se a permanência estiver suspensa', async () => {
      const { abrir, chegar } = await preparar();
      movimentos.getById.mockReturnValue(of({ id: 7, permanenciaSuspensa: false }));
      chegar(com(2, 4, 'XYZ9A88'));
      expect(abrir).not.toHaveBeenCalled();
      movimentos.getById.mockReturnValue(of({ id: 7, permanenciaSuspensa: true }));
      chegar(com(3, 4, 'XYZ9A88'));
      expect(dados(abrir)).toMatchObject({ caso: 'suspenso' });
    });

    it('com outra janela aberta não interrompe; a placa fica no painel', async () => {
      const { f, abrir, chegar } = await preparar();
      f.componentRef.setInput('ocupado', true);
      chegar(com(2, 1, 'XYZ9A88'));
      expect(abrir).not.toHaveBeenCalled();
      f.nativeElement.querySelector('.ocr-processo button').click();
      expect(abrir).toHaveBeenCalledOnce();
    });
  });
});
