import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ToastService } from '../../../../core/api/services/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import type { VisionCamera } from '../../../configuracoes/models/vision.models';
import { VisionService } from '../../../configuracoes/services/vision.service';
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
  const api = { listarCameras: vi.fn(), listarLeituras: vi.fn(), alternarOcr: vi.fn(), obterFoto: vi.fn() };
  const toast = { error: vi.fn(), success: vi.fn() };

  async function criar(cameras: VisionCamera[] | Error) {
    api.listarCameras.mockReturnValue(cameras instanceof Error ? throwError(() => cameras) : of(cameras));
    api.listarLeituras.mockReturnValue(of({ data: [], rowCount: 0, pageCount: 0 }));
    TestBed.configureTestingModule({
      imports: [PortariaCamerasComponent],
      providers: [
        provideRouter([]),
        { provide: VisionService, useValue: api },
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

  it('mostra a hora UTC no fuso do pátio, com ou sem Z', async () => {
    const f = await criar([]);
    f.componentRef.setInput('timeZoneId', 'America/Cuiaba');
    expect(f.componentInstance.hora('2026-12-24T15:00:00')).toContain('11:00:00');
    expect(f.componentInstance.hora('2026-12-24T15:00:00Z')).toContain('11:00:00');
  });
});
