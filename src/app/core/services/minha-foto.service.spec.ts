import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { MinhaFotoService } from './minha-foto.service';

const URL_FOTO = `${environment.API_BASE_URL}/auth/Usuario/me/foto`;
const ok = (result: unknown) => ({ success: true, message: 'ok', result });

describe('MinhaFotoService', () => {
  let servico: MinhaFotoService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servico = TestBed.inject(MinhaFotoService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('gravar envia o arquivo por PUT e atualiza a foto exibida', () => {
    servico.gravar(new File(['x'], 'foto.webp', { type: 'image/webp' })).subscribe();
    const req = http.expectOne({ url: URL_FOTO, method: 'PUT' });
    expect((req.request.body as FormData).get('arquivo')).toBeInstanceOf(File);
    req.flush(ok({ fotoUrl: 'https://r2/nova' }));
    expect(servico.url()).toBe('https://r2/nova');
  });

  it('recusa da API mantém a foto atual', () => {
    servico.definir('https://r2/atual');
    let erro: unknown;
    servico.gravar(new File(['x'], 'foto.webp')).subscribe({ error: (e) => (erro = e) });
    http.expectOne(URL_FOTO).flush({ success: false, notifications: ['A foto passa do limite de 150 KB.'] });
    expect(erro).toMatchObject({ message: 'A foto passa do limite de 150 KB.' });
    expect(servico.url()).toBe('https://r2/atual');
  });

  it('link vencido busca outro; falha com link novo volta às iniciais sem repetir', () => {
    vi.useFakeTimers();
    servico.definir('https://r2/a');
    vi.advanceTimersByTime(5 * 60 * 1000);
    servico.aoFalhar();
    http.expectOne({ url: URL_FOTO, method: 'GET' }).flush(ok({ fotoUrl: 'https://r2/b' }));
    expect(servico.url()).toBe('https://r2/b');

    servico.aoFalhar();
    http.expectNone(URL_FOTO);
    expect(servico.url()).toBeNull();
  });
});
