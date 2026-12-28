import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { CameraService } from '../../services/camera.service';
import { CameraPreviewComponent } from './camera-preview.component';

describe('CameraPreviewComponent', () => {
  it('entra e sai da tela cheia pelo botão e pelo Esc', async () => {
    TestBed.configureTestingModule({
      imports: [CameraPreviewComponent],
      providers: [{ provide: CameraService, useValue: { isSupported: () => false, stopStream: vi.fn() } }],
    });
    const f = TestBed.createComponent(CameraPreviewComponent);
    f.autoDetectChanges();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const botao = (t: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(t));

    botao('Tela cheia')!.click();
    await f.whenStable();
    expect(el.querySelector('[role=dialog]')).not.toBeNull();
    expect(document.body.style.overflow).toBe('hidden');

    botao('Sair da tela cheia')!.click();
    await f.whenStable();
    expect(el.querySelector('[role=dialog]')).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(botao('Tela cheia')).toBeTruthy();

    f.componentInstance.expandirCameras();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(f.componentInstance.expanded).toBe(false);
  });
});
