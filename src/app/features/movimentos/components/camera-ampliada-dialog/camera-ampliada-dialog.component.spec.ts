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
  const falhou = vi.fn();

  async function criar(cameras: VisionCamera[], cameraId: number | null, comVideo = [1, 2]) {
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
            falhou,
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

  it('o quadro mostra todas; escolher uma amplia, e "Ver todas" volta', async () => {
    const { f, el, titulo } = await criar([cam(1), cam(2), cam(3)], null);
    expect(el.querySelector('h2')!.textContent).toBe('Todas as câmeras');
    expect(el.querySelectorAll('.amp__quadro li').length).toBe(3);
    expect(el.querySelectorAll('.amp__quadro canvas').length).toBe(2);
    expect(el.querySelector('.amp__quadro')!.textContent).toContain('Sem imagem da câmera');
    (el.querySelector('[aria-label="Ampliar a câmera pista 2"]') as HTMLButtonElement).click();
    expect(titulo()).toBe('pista 2 | 2 de 3');
    f.componentInstance.verTodas();
    f.detectChanges();
    expect(el.querySelector('.amp__quadro')).not.toBeNull();
  });

  it('câmeras fora da tela entram uma por vez no quadro; a que não abre é avisada e solta a conexão', async () => {
    const criadas: { src: string; naturalWidth: number; onerror: (() => void) | null }[] = [];
    vi.stubGlobal('Image', function () {
      const img = { src: '', naturalWidth: 0, onerror: null };
      criadas.push(img);
      return img;
    });
    try {
      const { f } = await criar([cam(1), cam(2), cam(3)], null);
      const c = f.componentInstance as unknown as { revezar(): void };
      const abertas = () => criadas.filter((i) => i.src).map((i) => i.src);
      expect(abertas()).toEqual(['http://127.0.0.1/1']);
      c.revezar();
      expect(abertas()).toEqual(['http://127.0.0.1/1']);
      criadas.at(-1)!.naturalWidth = 640;
      c.revezar();
      expect(abertas()).toEqual(['http://127.0.0.1/2']);
      criadas.at(-1)!.onerror!();
      expect(falhou).toHaveBeenCalledWith('http://127.0.0.1/2');
      expect(abertas()).toEqual([]);
      c.revezar();
      f.destroy();
      expect(abertas()).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
