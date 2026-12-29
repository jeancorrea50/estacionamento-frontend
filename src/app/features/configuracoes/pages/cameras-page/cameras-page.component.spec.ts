import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ToastService } from '../../../../core/api/services/toast.service';
import type { VisionAgente, VisionCamera } from '../../models/vision.models';
import { VisionService } from '../../services/vision.service';
import { CamerasPageComponent } from './cameras-page.component';

describe('CamerasPageComponent', () => {
  it('ao adicionar o computador, mostra o comando pronto com pátio e chave', async () => {
    const agente = { id: 1, descricao: 'PC', codExportacao: 'PATIO01', chave: 'gtv_abc' } as VisionAgente;
    TestBed.configureTestingModule({
      imports: [CamerasPageComponent],
      providers: [
        {
          provide: VisionService,
          useValue: { listarAgentes: () => of([]), listarCameras: () => of([]), criarAgente: () => of(agente) },
        },
        { provide: ToastService, useValue: {} },
        { provide: MatDialog, useValue: {} },
      ],
    });
    const f = TestBed.createComponent(CamerasPageComponent);
    f.detectChanges();
    await new Promise((r) => setTimeout(r, 5));
    f.componentInstance.aba.set('computadores');
    f.componentInstance.agenteForm.setValue({ descricao: 'PC' });
    f.componentInstance.adicionarAgente();
    f.detectChanges();

    const comando = f.nativeElement.querySelector('.cam-chave code').textContent;
    expect(comando).toContain(`'${location.origin}/estac/api/vision/agente/instalador.zip'`);
    expect(comando).toContain('$env:TEMP\\gtvision');
    expect(comando).toMatch(/-ApiUrl '[^']+\/estac' -CodigoPatio 'PATIO01' -Chave 'gtv_abc'$/);
  });

  it('edita no painel e avisa quando o nome foi numerado', async () => {
    const camera = {
      id: 1, descricao: 'pista 1', ocrAtivo: true, entradaAutomatica: false, tipoFonte: 3, sentido: 1,
      agenteId: null, enderecoExibicao: 'outro', confiancaMinima: 0.8, areaX: null,
      areaY: null, areaLargura: null, areaAltura: null,
    } as unknown as VisionCamera;
    const api = {
      listarAgentes: () => of([]),
      listarCameras: () => of([camera]),
      salvarCamera: vi.fn(() => of({ ...camera, descricao: 'portaria_1' })),
    };
    const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      imports: [CamerasPageComponent],
      providers: [
        { provide: VisionService, useValue: api },
        { provide: ToastService, useValue: toast },
        { provide: MatDialog, useValue: {} },
      ],
    });
    const f = TestBed.createComponent(CamerasPageComponent);
    f.detectChanges();
    await new Promise((r) => setTimeout(r, 5));
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('aside')).toBeNull();

    (el.querySelector('[aria-label="Editar câmera pista 1"]') as HTMLButtonElement).click();
    f.detectChanges();
    expect(el.querySelector('aside')!.textContent).toContain('Ler neste aparelho');
    f.componentInstance.form.patchValue({ descricao: 'Portaria', sentido: 3 });
    f.componentInstance.salvar();
    f.detectChanges();
    expect(api.salvarCamera).toHaveBeenCalledWith(1, expect.objectContaining({ sentido: 3 }));
    expect(toast.show).toHaveBeenCalledWith('Já existe uma câmera com esse nome. Salva como "portaria_1".');
    expect(el.querySelector('aside')).toBeNull();
  });
});
