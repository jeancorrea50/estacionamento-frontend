import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../../environments/environment';
import type { ApiError } from '../../../core/api/models';
import type {
  EstacionamentoTenantStatus,
  ExcluirTudoEstacionamentoResult,
  SincronizarTenantResult,
} from '../models/banco-dados-conexao.models';
import { BancoDadosConexaoService } from './banco-dados-conexao.service';

describe('BancoDadosConexaoService — excluirTudoEstacionamento', () => {
  let service: BancoDadosConexaoService;
  let httpMock: HttpTestingController;
  const url = `${environment.API_BASE_URL}/BancoDadosConexao/estacionamentos/42/excluir-tudo`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [BancoDadosConexaoService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(BancoDadosConexaoService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('faz POST no endpoint com { confirmacao } e desembrulha o envelope', () => {
    let res: ExcluirTudoEstacionamentoResult | undefined;
    service.excluirTudoEstacionamento(42, 'Pátio Centro').subscribe((r) => (res = r));

    const req = httpMock.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ confirmacao: 'Pátio Centro' });
    req.flush({
      success: true,
      message: 'ok',
      result: {
        estacionamentoId: 42,
        descricao: 'Pátio Centro',
        codExportacao: 'ABC123',
        linhasRemovidas: { 'gts_dev_01|dbo.Movimento': 10, 'GtCentral|dbo.Usuario': 2 },
        usuariosRemovidos: 2,
        avisos: ['Banco do tenant indisponível'],
      },
    });

    expect(res).toEqual({
      estacionamentoId: 42,
      descricao: 'Pátio Centro',
      codExportacao: 'ABC123',
      linhasRemovidas: { 'gts_dev_01|dbo.Movimento': 10, 'GtCentral|dbo.Usuario': 2 },
      usuariosRemovidos: 2,
      avisos: ['Banco do tenant indisponível'],
    });
  });

  it('aceita envelope com `data` e normaliza campos ausentes', () => {
    let res: ExcluirTudoEstacionamentoResult | undefined;
    service.excluirTudoEstacionamento(42, '42').subscribe((r) => (res = r));

    httpMock.expectOne(url).flush({ data: { descricao: '', codExportacao: 'X' } });

    expect(res).toEqual({
      estacionamentoId: 42,
      descricao: '',
      codExportacao: 'X',
      linhasRemovidas: {},
      usuariosRemovidos: 0,
      avisos: [],
    });
  });

  it('emite erro quando o envelope 200 vem com success: false', () => {
    let erro: ApiError | undefined;
    service.excluirTudoEstacionamento(42, 'x').subscribe({
      next: () => {
        throw new Error('não deveria emitir');
      },
      error: (e: ApiError) => (erro = e),
    });

    httpMock
      .expectOne(url)
      .flush({ success: false, notifications: ['Confirmação não confere.'] });

    expect(erro?.message).toBe('Confirmação não confere.');
  });

  it('propaga erro HTTP 404', () => {
    let status: number | undefined;
    service.excluirTudoEstacionamento(42, 'x').subscribe({
      error: (e: { status?: number }) => (status = e.status),
    });

    httpMock
      .expectOne(url)
      .flush({ message: 'Estacionamento não encontrado.' }, { status: 404, statusText: 'Not Found' });

    expect(status).toBe(404);
  });
});

describe('BancoDadosConexaoService — tenant do estacionamento', () => {
  let service: BancoDadosConexaoService;
  let httpMock: HttpTestingController;
  const base = `${environment.API_BASE_URL}/BancoDadosConexao/estacionamentos/42`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [BancoDadosConexaoService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(BancoDadosConexaoService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('GET tenant-status desembrulha e normaliza', () => {
    let res: EstacionamentoTenantStatus | undefined;
    service.obterTenantStatus(42).subscribe((r) => (res = r));

    const req = httpMock.expectOne(`${base}/tenant-status`);
    expect(req.request.method).toBe('GET');
    req.flush({
      success: true,
      result: {
        estacionamentoId: 42,
        codExportacao: 'ABC',
        bancoAcessivel: true,
        existeNoTenant: false,
        estacionamentoIdNoTenant: null,
        mensagem: 'Ausente no tenant.',
      },
    });

    expect(res).toEqual({
      estacionamentoId: 42,
      codExportacao: 'ABC',
      bancoAcessivel: true,
      existeNoTenant: false,
      estacionamentoIdNoTenant: null,
      mensagem: 'Ausente no tenant.',
    });
  });

  it('POST sincronizar-tenant sem body', () => {
    let res: SincronizarTenantResult | undefined;
    service.sincronizarTenant(42).subscribe((r) => (res = r));

    const req = httpMock.expectOne(`${base}/sincronizar-tenant`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    req.flush({
      data: {
        estacionamentoId: 42,
        codExportacao: 'ABC',
        criado: true,
        estacionamentoIdNoTenant: 7,
        mensagem: 'Criado.',
      },
    });

    expect(res).toEqual({
      estacionamentoId: 42,
      codExportacao: 'ABC',
      criado: true,
      estacionamentoIdNoTenant: 7,
      mensagem: 'Criado.',
    });
  });

  it('propaga success:false como erro', () => {
    let msg: string | undefined;
    service.sincronizarTenant(42).subscribe({ error: (e: { message?: string }) => (msg = e.message) });
    httpMock
      .expectOne(`${base}/sincronizar-tenant`)
      .flush({ success: false, notifications: ['Banco do tenant inacessível.'] });
    expect(msg).toBe('Banco do tenant inacessível.');
  });
});
