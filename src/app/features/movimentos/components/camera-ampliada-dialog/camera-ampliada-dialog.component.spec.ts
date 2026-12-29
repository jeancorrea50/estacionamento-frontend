import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { VisionCamera } from '../../../configuracoes/models/vision.models';
import { VisionService } from '../../../configuracoes/services/vision.service';
import { CameraAmpliadaDialogComponent } from './camera-ampliada-dialog.component';

const cam = (id: number) =>
  ({ id, descricao: `pista ${id}`, agenteOnline: true, conectada: true, ocrAtivo: true, sentido: 3, ultimaLeitura: null }) as unknown as VisionCamera;

describe('CameraAmpliadaDialogComponent', () => {
  const ref = { close: vi.fn() };

  async function criar(cameras: VisionCamera[], cameraId: number, comVideo = [1, 2]) {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [CameraAmpliadaDialogComponent],
      providers: [
        {
          provide: VisionService,
          useValue: {
            listarLeituras: () =>
              of({ data: [{ id: 1, fotoUrl: 'data:image/png;base64,', dataHoraUtc: '2026-12-28T15:00:00' }] }),
          },
        },
        { provide: MatDialogRef, useValue: ref },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            cameraId,
            cameras: signal(cameras),
            fonte: (c: VisionCamera) => (comVideo.includes(c.id) ? { url: `http://127.0.0.1/${c.id}` } : null),
            quadro: () => null,
            timeZoneId: 'America/Cuiaba',
          },
        },
      ],
    });
    const f = TestBed.createComponent(CameraAmpliadaDialogComponent);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const titulo = () => {
      f.detectChanges();
      return `${el.querySelector('h2')!.textContent} | ${el.querySelector('.amp__conta')?.textContent}`;
    };
    return { f, el, titulo };
  }

  it('passa de câmera em círculo pelas setas, pelo teclado e pelo arrasto', async () => {
    const { f, el, titulo } = await criar([cam(1), cam(2), cam(3)], 2);
    expect(titulo()).toBe('pista 2 | 2 de 3');
    (el.querySelector('[aria-label="Próxima câmera"]') as HTMLButtonElement).click();
    expect(titulo()).toBe('pista 3 | 3 de 3');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(titulo()).toBe('pista 1 | 1 de 3');
    f.componentInstance.arrastar({ clientX: 10 } as PointerEvent);
    f.componentInstance.soltar({ clientX: 90 } as PointerEvent);
    expect(titulo()).toBe('pista 3 | 3 de 3');
  });

  it('com uma câmera só, sem setas nem miniaturas', async () => {
    const { el } = await criar([cam(1)], 1);
    expect(el.textContent).toContain('Ao vivo');
    expect(el.querySelector('.amp__seta, .amp__miniaturas')).toBeNull();
  });

  it('sem vídeo mostra a última foto com o horário', async () => {
    const { el } = await criar([cam(1)], 1, []);
    expect(el.textContent).toContain('Última foto · ');
    expect(el.textContent).not.toContain('Ao vivo');
  });
});
