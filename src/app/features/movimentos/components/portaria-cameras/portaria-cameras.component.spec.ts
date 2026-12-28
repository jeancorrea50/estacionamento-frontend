import { Component } from '@angular/core';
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
import { CameraPreviewComponent } from '../camera-preview/camera-preview.component';
import { PortariaCamerasComponent } from './portaria-cameras.component';

@Component({ selector: 'app-camera-preview', standalone: true, template: 'WEBCAM' })
class WebcamFalsa {}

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
  const api = { listarCameras: vi.fn(), alternarOcr: vi.fn() };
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
    }).overrideComponent(PortariaCamerasComponent, {
      remove: { imports: [CameraPreviewComponent] },
      add: { imports: [WebcamFalsa] },
    });
    const f = TestBed.createComponent(PortariaCamerasComponent);
    f.detectChanges();
    await new Promise((r) => setTimeout(r, 5));
    f.detectChanges();
    return f;
  }

  const texto = (f: { nativeElement: HTMLElement }) => f.nativeElement.textContent ?? '';

  it('sem câmera configurada ou sem acesso, mantém a webcam como antes', async () => {
    expect(texto(await criar([]))).toContain('WEBCAM');
    TestBed.resetTestingModule();
    const f = await criar(new Error('403'));
    expect(texto(f)).toContain('WEBCAM');
    expect(texto(f)).not.toContain('Leitura de placas');
  });

  it('com câmera configurada, não liga a webcam sozinha', async () => {
    const f = await criar([camera]);
    expect(texto(f)).toContain('Lendo placas');
    expect(texto(f)).not.toContain('WEBCAM');
    expect(f.nativeElement.querySelector('.ocr-camera__video img').src).toBe(camera.videoUrl);
  });

  it('cada câmera abre os próprios registros, e a busca abre todas', async () => {
    const f = await criar([camera, { ...camera, id: 2, descricao: 'Pista 2' }]);
    const abrir = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({} as never);
    const botoes = [...f.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    botoes.filter((b) => b.textContent?.includes('Últimos registros'))[1].click();
    botoes.find((b) => b.textContent?.includes('Buscar placa'))!.click();
    expect(abrir.mock.calls.map((c) => (c[1]!.data as { cameraId: number | null }).cameraId)).toEqual([2, null]);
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

  it('recusa ao desligar a leitura mostra o motivo e mantém ligada', async () => {
    const f = await criar([camera]);
    api.alternarOcr.mockReturnValue(throwError(() => ({ message: 'Sem permissão.' })));
    f.componentInstance.alternarOcr(camera);
    expect(toast.error).toHaveBeenCalledWith('Sem permissão.');
    expect(f.componentInstance.cameras()[0].ocrAtivo).toBe(true);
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
      f.componentInstance.vinculada();
      f.componentInstance.vinculada();
      expect(entrou).toHaveBeenCalledOnce();
      expect(toast.success).toHaveBeenCalledOnce();
    });
  });

  it('mostra a hora UTC no fuso do pátio, com ou sem Z', async () => {
    const f = await criar([]);
    f.componentRef.setInput('timeZoneId', 'America/Cuiaba');
    expect(f.componentInstance.hora('2026-12-24T15:00:00')).toContain('11:00:00');
    expect(f.componentInstance.hora('2026-12-24T15:00:00Z')).toContain('11:00:00');
  });
});
