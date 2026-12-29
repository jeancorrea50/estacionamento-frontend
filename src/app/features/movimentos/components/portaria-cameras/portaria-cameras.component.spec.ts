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
import { EntradaAgendadaAvisosService } from '../../services/entrada-agendada-avisos.service';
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
  const movimentos = { entrarPeloAgendamento: vi.fn() };
  const avisos = { confirmar: vi.fn(() => of(true)) };
  const toast = { error: vi.fn(), success: vi.fn() };

  async function criar(cameras: VisionCamera[] | Error) {
    api.listarCameras.mockReturnValue(cameras instanceof Error ? throwError(() => cameras) : of(cameras));
    TestBed.configureTestingModule({
      imports: [PortariaCamerasComponent],
      providers: [
        provideRouter([]),
        { provide: VisionService, useValue: api },
        { provide: EntradaSaidaService, useValue: movimentos },
        { provide: EntradaAgendadaAvisosService, useValue: avisos },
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

    it('mostra os dados e o operador dá a entrada antecipada', async () => {
      const f = await criar([comPendente]);
      const entrou = vi.fn();
      f.componentInstance.entrou.subscribe(entrou);
      for (const t of ['ABC1D23', 'Maria', 'Trans Sul', '29/12/2026 às 10:00', 'Chegou antes'])
        expect(texto(f)).toContain(t);

      movimentos.entrarPeloAgendamento.mockReturnValue(of(undefined));
      f.nativeElement.querySelector('.ocr-pendentes button').click();
      f.detectChanges();
      expect(movimentos.entrarPeloAgendamento).toHaveBeenCalledWith(9);
      expect(entrou).toHaveBeenCalledOnce();
      expect(texto(f)).not.toContain('Trans Sul');
    });

    it('sem confirmar os avisos, não registra e libera o botão', async () => {
      const f = await criar([comPendente]);
      movimentos.entrarPeloAgendamento.mockClear();
      avisos.confirmar.mockReturnValueOnce(of(false));
      f.componentInstance.darEntrada(pendente);
      expect(movimentos.entrarPeloAgendamento).not.toHaveBeenCalled();
      expect(f.componentInstance.registrandoId()).toBeNull();
    });

    it('recusa da API mantém o aviso na tela', async () => {
      const f = await criar([comPendente]);
      movimentos.entrarPeloAgendamento.mockReturnValue(throwError(() => ({ message: 'Pátio cheio.' })));
      f.componentInstance.darEntrada(pendente);
      f.detectChanges();
      expect(toast.error).toHaveBeenCalledWith('Pátio cheio.');
      expect(texto(f)).toContain('Trans Sul');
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
    const com = (id: number, situacao: number, placa = 'ABC1D23', sentido = 1) =>
      ({ ...camera, sentido, ultimaLeitura: { id, placa, situacao, sentido, placaCadastro: null, dataHoraUtc: '2026-12-28T15:00:00' } }) as unknown as VisionCamera;

    async function abrir() {
      const f = await criar([com(1, 1)]);
      const abriu = vi.fn();
      f.componentInstance.semAgendamento.subscribe(abriu);
      const chegar = (c: VisionCamera) => {
        api.listarCameras.mockReturnValue(of([c]));
        f.componentInstance.acompanhar({ cameraId: 1, placa: c.ultimaLeitura!.placa, etapa: 'registrada' });
        f.detectChanges();
      };
      return { f, abriu, chegar };
    }

    it('mostra o passo a passo e abre a entrada de quem não tem agendamento, uma vez só', async () => {
      const { f, abriu, chegar } = await abrir();
      expect(abriu).not.toHaveBeenCalled(); // leitura antiga, de antes de abrir a tela

      f.componentInstance.acompanhar({ cameraId: 1, placa: 'XYZ9A88', etapa: 'lida' });
      f.detectChanges();
      expect(texto(f)).toContain('Consultando o agendamento');

      chegar(com(2, 1, 'XYZ9A88'));
      expect(texto(f)).toContain('Sem agendamento');
      chegar(com(3, 1, 'XYZ9A88'));
      expect(abriu.mock.calls).toEqual([['XYZ9A88']]);

      // O operador pode abrir de novo quando quiser.
      f.nativeElement.querySelector('.ocr-processo button').click();
      expect(abriu).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['agendado', 3, 1, 'Tem agendamento'],
      ['no pátio', 4, 1, 'Já está no pátio'],
      ['entrada automática', 6, 1, 'Entrada registrada'],
      ['saída sem entrada', 5, 2, 'Saída sem entrada'],
    ])('%s mostra o resultado sem abrir a entrada', async (_, situacao, sentido, titulo) => {
      const { f, abriu, chegar } = await abrir();
      chegar(com(2, situacao, 'XYZ9A88', sentido));
      expect(texto(f)).toContain(titulo);
      expect(abriu).not.toHaveBeenCalled();
    });
  });
});
