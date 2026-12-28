import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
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
    f.componentInstance.agenteForm.setValue({ descricao: 'PC' });
    f.componentInstance.adicionarAgente();
    f.detectChanges();

    const comando = f.nativeElement.querySelector('.cam-chave code').textContent;
    expect(comando).toContain(`'${location.origin}/estac/api/vision/agente/instalador.zip'`);
    expect(comando).toContain('$env:TEMP\\gtvision');
    expect(comando).toMatch(/-ApiUrl '[^']+\/estac' -CodigoPatio 'PATIO01' -Chave 'gtv_abc'$/);
  });

  it('liga e desliga a leitura na lista, e a recusa mantém como estava', async () => {
    const camera = { id: 1, descricao: 'Pista 1', ocrAtivo: true, tipoFonte: 3, enderecoExibicao: 'outro' } as VisionCamera;
    const api = { listarAgentes: () => of([]), listarCameras: () => of([camera]), alternarOcr: vi.fn(() => of(undefined)) };
    const toast = { error: vi.fn() };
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
    const chave = () => f.nativeElement.querySelector('[role=switch]') as HTMLInputElement;
    expect(f.nativeElement.textContent).toContain('Ler neste aparelho');
    expect(chave().checked).toBe(true);

    chave().click();
    f.detectChanges();
    expect(api.alternarOcr).toHaveBeenCalledWith(1, false);
    expect(chave().checked).toBe(false);

    api.alternarOcr.mockReturnValue(throwError(() => ({ message: 'Sem permissão.' })));
    chave().click();
    f.detectChanges();
    expect(toast.error).toHaveBeenCalledWith('Sem permissão.');
    expect(chave().checked).toBe(false);
  });
});
