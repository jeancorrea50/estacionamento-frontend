import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../../environments/environment';
import { StatusErroSistema, rotuloStatusErro, type ErroSistemaPagina } from '../models/erro-sistema.models';
import { ErroSistemaApiService } from './erro-sistema-api.service';

describe('ErroSistemaApiService', () => {
  let service: ErroSistemaApiService;
  let httpMock: HttpTestingController;
  const base = `${environment.API_BASE_URL}/ErroSistema`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ErroSistemaApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ErroSistemaApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('listar envia só os filtros preenchidos e desembrulha o envelope', () => {
    let res: ErroSistemaPagina | undefined;
    service
      .listar({ dataInicio: '2026-12-01', dataFim: null, status: StatusErroSistema.Novo, texto: '', pagina: 2, tamanho: 25 })
      .subscribe((r) => (res = r));

    const req = httpMock.expectOne((r) => r.url === base);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('dataInicio')).toBe('2026-12-01');
    expect(req.request.params.get('status')).toBe('1');
    expect(req.request.params.get('pagina')).toBe('2');
    expect(req.request.params.has('dataFim')).toBe(false);
    expect(req.request.params.has('texto')).toBe(false);
    req.flush({ success: true, result: { pagina: 2, tamanho: 25, total: 0, itens: [] } });

    expect(res?.pagina).toBe(2);
  });

  it('atualizarStatus faz PATCH no endpoint de status', () => {
    service.atualizarStatus(7, { status: StatusErroSistema.Resolvido, observacao: 'corrigido' }).subscribe();

    const req = httpMock.expectOne(`${base}/7/status`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ status: 3, observacao: 'corrigido' });
    req.flush({ success: true, result: true });
  });

  it('baixarPdf pede blob sem paginação', () => {
    service.baixarPdf({ dataInicio: '2026-12-01', pagina: 3, tamanho: 25 }).subscribe();

    const req = httpMock.expectOne((r) => r.url === `${base}/relatorio/pdf`);
    expect(req.request.responseType).toBe('blob');
    expect(req.request.params.has('pagina')).toBe(false);
    expect(req.request.params.has('tamanho')).toBe(false);
    req.flush(new Blob(['%PDF'], { type: 'application/pdf' }));
  });

  it('rotuloStatusErro aceita número e nome do enum', () => {
    expect(rotuloStatusErro(StatusErroSistema.Analisando)).toBe('Analisando');
    expect(rotuloStatusErro('Resolvido')).toBe('Resolvido');
  });
});
