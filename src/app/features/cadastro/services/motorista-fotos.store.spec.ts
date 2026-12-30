import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { environment } from '../../../../environments/environment';
import { ToastService } from '../../../core/api/services/toast.service';
import { PermissionCacheService } from '../../../core/services/permission-cache.service';
import { MotoristaFotosStore } from './motorista-fotos.store';

const MOTORISTA = `${environment.API_BASE_URL}/Motorista`;
const ok = (result: unknown) => ({ success: true, message: 'ok', result });
const arquivo = () => new File(['x'], 'foto.webp', { type: 'image/webp' });

describe('MotoristaFotosStore', () => {
  let store: MotoristaFotosStore;
  let http: HttpTestingController;
  let podeAlterar = true;
  const toast = { error: vi.fn(), success: vi.fn() };

  beforeEach(() => {
    podeAlterar = true;
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:previa');
    URL.revokeObjectURL = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        MotoristaFotosStore,
        { provide: ToastService, useValue: toast },
        { provide: MatDialog, useValue: {} },
        { provide: PermissionCacheService, useValue: { allows: () => podeAlterar } },
      ],
    });
    store = TestBed.inject(MotoristaFotosStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('cadastro salvo: carrega as fotos e troca na hora', async () => {
    store.abrir(7);
    http.expectOne(`${MOTORISTA}/7/fotos`).flush(ok({ fotoUrl: 'a', cnhUrl: null }));
    expect(store.fotoUrl()).toBe('a');

    const envio = store.escolher('foto-cnh', arquivo());
    http.expectOne({ url: `${MOTORISTA}/7/foto-cnh`, method: 'PUT' }).flush(ok({ fotoUrl: 'a', cnhUrl: 'c' }));
    await envio;
    expect(store.cnhUrl()).toBe('c');
    expect(store.ocupada()).toBeNull();
  });

  it('cadastro novo: só envia depois de salvar; sem permissão de alterar usa POST', async () => {
    podeAlterar = false;
    store.abrir(null);
    await store.escolher('foto', arquivo());
    expect(store.fotoUrl()).toBe('blob:previa');
    http.expectNone(() => true);

    const envio = store.enviarPendentes(9);
    http.expectOne({ url: `${MOTORISTA}/9/foto`, method: 'POST' }).flush(ok({ fotoUrl: 'n', cnhUrl: null }));
    await envio;
    expect(toast.error).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:previa');
  });

  it('falha no envio depois de salvar avisa que o motorista foi salvo', async () => {
    store.abrir(null);
    await store.escolher('foto', arquivo());
    const envio = store.enviarPendentes(9);
    http.expectOne(`${MOTORISTA}/9/foto`).flush({ success: false, notifications: ['Falhou.'] });
    await envio;
    expect(toast.error).toHaveBeenCalledWith('Motorista salvo, mas a foto não foi enviada. Falhou.');
  });

  it('resposta atrasada de outro motorista é ignorada', () => {
    store.abrir(1);
    const antiga = http.expectOne(`${MOTORISTA}/1/fotos`);
    store.abrir(2);
    http.expectOne(`${MOTORISTA}/2/fotos`).flush(ok({ fotoUrl: 'dois', cnhUrl: null }));
    antiga.flush(ok({ fotoUrl: 'um', cnhUrl: null }));
    expect(store.fotoUrl()).toBe('dois');
  });
});
