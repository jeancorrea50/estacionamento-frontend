import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { VisionService } from './vision.service';

describe('VisionService', () => {
  let service: VisionService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(VisionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('envia só os filtros preenchidos e devolve a página', () => {
    let total = 0;
    service
      .listarLeituras({ placa: '', sentido: 2, cameraId: null, numeroPagina: 1, tamanhoPagina: 10 })
      .subscribe((p) => (total = p.rowCount));
    const req = http.expectOne((r) => r.url.endsWith('/vision/leituras'));
    expect(req.request.params.keys().sort()).toEqual(['numeroPagina', 'sentido', 'tamanhoPagina']);
    req.flush({ success: true, result: { data: [], rowCount: 7, pageCount: 1 } });
    expect(total).toBe(7);
  });

  it('cria com POST, altera com PUT e trata recusa em resposta 200', () => {
    const input = {} as never;
    service.salvarCamera(null, input).subscribe();
    http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/vision/cameras')).flush({ success: true, result: { id: 1 } });

    let erro = '';
    service.salvarCamera(5, input).subscribe({ error: (e: { message: string }) => (erro = e.message) });
    http
      .expectOne((r) => r.method === 'PUT' && r.url.endsWith('/vision/cameras/5'))
      .flush({ success: false, notifications: ['Endereço inválido.'] });
    expect(erro).toBe('Endereço inválido.');
  });
});
