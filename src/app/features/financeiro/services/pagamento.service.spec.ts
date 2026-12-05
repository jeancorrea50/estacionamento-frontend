import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { mapRawSearchItem, mapSearchToListaItem } from '../mappers/fatura.mapper';
import { ModalidadeRecebimento, StatusFatura } from '../models/fatura.models';
import { PagamentoService } from './pagamento.service';

describe('PagamentoService', () => {
  let service: PagamentoService;
  let httpMock: HttpTestingController;
  const base = `${environment.API_BASE_URL}/financeiro/pagamento`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule]
    });
    service = TestBed.inject(PagamentoService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('deve listar pagamentos com resumo do dashboard', () => {
    let totalRecebido = 0;
    let itemsLen = 0;
    service
      .listar({
        numeroPagina: 1,
        tamanhoPagina: 20,
        dataInicial: '2026-08-01',
        dataFinal: '2026-08-31'
      })
      .subscribe((page) => {
        totalRecebido = page.resumo.totalRecebidoPeriodo;
        itemsLen = page.items.length;
        expect(page.resumo.quantidadePagamentosParciais).toBe(1);
        expect(page.resumo.quantidadePendentes).toBe(2);
        expect(page.resumo.pagamentosDoDia).toBe(100);
        expect(page.items[0].faturaId).toBe(21);
        expect(page.items[0].id).toBe('FAT-21');
        expect(page.items[0].status).toBe('Pago');
        expect(page.items[0].formaPagamento).toBe('PIX');
        expect(page.items[0].comprovante).toBe('Sem comprovante');
      });

    const req = httpMock.expectOne((r) => r.url === base);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('NumeroPagina')).toBe('1');
    expect(req.request.params.get('TamanhoPagina')).toBe('20');
    expect(req.request.params.get('DataInicial')).toBe('2026-08-01');
    expect(req.request.params.get('DataFinal')).toBe('2026-08-31');
    req.flush({
      Result: {
        Resumo: {
          TotalRecebidoPeriodo: 1500,
          PagamentosParciais: 200,
          QuantidadePagamentosParciais: 1,
          ValorPendente: 400,
          QuantidadePendentes: 2,
          PagamentosDoDia: 100
        },
        Itens: {
          Results: [
            {
              Id: 21,
              Numero: 'FAT-21',
              TransportadoraId: 5,
              TransportadoraNome: 'Transp B',
              ValorTotal: 1500,
              ValorRecebido: 1500,
              SaldoRestante: 0,
              DataPagamento: '2026-08-02T00:00:00',
              FormaPagamento: ModalidadeRecebimento.Pix,
              Status: StatusFatura.Pago,
              Comprovante: 'Sem comprovante'
            }
          ],
          RowCount: 1,
          CurrentPage: 1,
          PageSize: 20
        }
      }
    });
    expect(totalRecebido).toBe(1500);
    expect(itemsLen).toBe(1);
  });
});

/**
 * Controle de versão da fatura no pagamento: a versão (rowVersion, base64) vem da listagem
 * e volta no POST/PUT/DELETE; se a fatura mudou, a API responde 409.
 */
describe('PagamentoService — rowVersion', () => {
  let service: PagamentoService;
  let httpMock: HttpTestingController;
  const base = `${environment.API_BASE_URL}/financeiro/pagamento`;
  // base64 com '+', '/' e '=' para garantir a codificação na query.
  const versao = 'AAAAAAAA+/8=';

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(PagamentoService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('traz a rowVersion da listagem para o item da lista', () => {
    let rowVersion: string | null | undefined;
    service.listar({ numeroPagina: 1, tamanhoPagina: 20 }).subscribe((page) => {
      rowVersion = page.items[0].rowVersion;
    });

    httpMock.expectOne((r) => r.url === base).flush({
      Result: {
        Resumo: {},
        Itens: {
          Results: [
            {
              Id: 8,
              Numero: 'FAT-8',
              ValorTotal: 500,
              ValorRecebido: 0,
              SaldoRestante: 500,
              Status: StatusFatura.EmAberto,
              RowVersion: versao
            }
          ],
          RowCount: 1,
          CurrentPage: 1,
          PageSize: 20
        }
      }
    });

    expect(rowVersion).toBe(versao);
  });

  it('envia a rowVersion no POST e no PUT', () => {
    service
      .gravar({
        faturaId: 8,
        valorRecebido: 100,
        dataPagamento: '2026-12-04T00:00:00',
        modalidadeRecebimento: ModalidadeRecebimento.Pix,
        rowVersion: versao
      })
      .subscribe();
    const post = httpMock.expectOne(base);
    expect(post.request.method).toBe('POST');
    expect(post.request.body.rowVersion).toBe(versao);
    post.flush({ Result: null });

    service
      .alterar({
        id: 8,
        valorRecebido: 100,
        dataPagamento: '2026-12-04T00:00:00',
        modalidadeRecebimento: ModalidadeRecebimento.Pix,
        rowVersion: versao
      })
      .subscribe();
    const put = httpMock.expectOne(base);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body.rowVersion).toBe(versao);
    put.flush({ Result: null });
  });

  it('envia a rowVersion codificada no DELETE', () => {
    service.excluir(8, versao).subscribe();

    const req = httpMock.expectOne(`${base}/8?rowVersion=AAAAAAAA%2B%2F8%3D`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });

  it('DELETE sem rowVersion mantém a URL antiga', () => {
    service.excluir(8).subscribe();

    const req = httpMock.expectOne(`${base}/8`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });

  it('listagem de faturas também carrega a rowVersion (pagamento pela tela de faturas)', () => {
    const item = mapSearchToListaItem(mapRawSearchItem({ Id: 3, Numero: 'FT-3', RowVersion: versao }));
    expect(item.rowVersion).toBe(versao);
  });
});
