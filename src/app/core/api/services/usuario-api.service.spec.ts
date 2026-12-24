import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { UsuarioApiService } from './usuario-api.service';
import { environment } from '../../../../environments/environment';

describe('UsuarioApiService — listar com filtros', () => {
  let service: UsuarioApiService;
  let httpMock: HttpTestingController;
  const base = `${environment.API_BASE_URL}/auth/Usuario`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [UsuarioApiService, provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(UsuarioApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('envia EstacionamentoId e TransportadoraCodExportacao na query', () => {
    service.listar({ estacionamentoId: 7, transportadoraCodExportacao: ' abc-1 ' }).subscribe();

    const req = httpMock.expectOne((r) => r.url === base && r.method === 'GET');
    expect(req.request.params.get('EstacionamentoId')).toBe('7');
    expect(req.request.params.get('TransportadoraCodExportacao')).toBe('abc-1');
    req.flush({ success: true, result: [] });
  });

  it('sem filtros não envia query', () => {
    service.listar({ estacionamentoId: null, transportadoraCodExportacao: '' }).subscribe();

    const req = httpMock.expectOne((r) => r.url === base && r.method === 'GET');
    expect(req.request.params.keys().length).toBe(0);
    req.flush({ success: true, result: [] });
  });
});
