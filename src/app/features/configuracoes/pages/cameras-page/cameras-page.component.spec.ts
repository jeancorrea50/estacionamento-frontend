import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { ToastService } from '../../../../core/api/services/toast.service';
import type { VisionAgente } from '../../models/vision.models';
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
});
