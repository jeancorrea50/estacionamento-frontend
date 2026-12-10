import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TransportadoraLookupService, TransportadoraCentralOption } from './transportadora-lookup.service';
import { AuthService } from '../../../core/services/auth.service';
import { PermissionCacheService } from '../../../core/services/permission-cache.service';
import { environment } from '../../../../environments/environment';

describe('TransportadoraLookupService — catálogo central', () => {
  let service: TransportadoraLookupService;
  let httpMock: HttpTestingController;
  let admin = true;
  const base = `${environment.API_BASE_URL}/Transportadora/central`;

  beforeEach(() => {
    admin = true;
    TestBed.configureTestingModule({
      providers: [
        TransportadoraLookupService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { isAdmin: () => admin } },
        { provide: PermissionCacheService, useValue: { has: () => false } }
      ]
    });
    service = TestBed.inject(TransportadoraLookupService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('busca no GtCentral por termo e mapeia CodExportacao, nome e CNPJ', () => {
    let opts: TransportadoraCentralOption[] | undefined;

    service.searchCentral('rapidos').subscribe((r) => (opts = r));

    const req = httpMock.expectOne((r) => r.url.startsWith(base) && r.method === 'GET');
    expect(req.request.url).toContain('termo=rapidos');
    req.flush({
      success: true,
      result: [
        { codExportacao: 'abc-1', cnpj: '12345678000195', razaoSocial: 'Rápidos LTDA', fantasia: 'Rápidos' },
        { codExportacao: '', cnpj: '000', razaoSocial: 'Sem código', fantasia: null }
      ]
    });

    expect(opts).toEqual([{ codExportacao: 'abc-1', cnpj: '12345678000195', label: 'Rápidos — 12345678000195' }]);
  });

  it('não chama a API sem termo ou para quem não é Admin', () => {
    let vazio: TransportadoraCentralOption[] | undefined;
    service.searchCentral('   ').subscribe((r) => (vazio = r));
    expect(vazio).toEqual([]);

    admin = false;
    let semAdmin: TransportadoraCentralOption[] | undefined;
    service.searchCentral('rapidos').subscribe((r) => (semAdmin = r));
    expect(semAdmin).toEqual([]);

    httpMock.expectNone(() => true);
  });
});
