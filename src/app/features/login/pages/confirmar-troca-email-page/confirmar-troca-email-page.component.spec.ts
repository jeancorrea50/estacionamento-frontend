import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { ConfirmarTrocaEmailPageComponent } from './confirmar-troca-email-page.component';

const URL = `${environment.API_BASE_URL}/auth/Usuario/confirmar-troca-email`;

describe('ConfirmarTrocaEmailPageComponent', () => {
  let http: HttpTestingController;
  let auth: { atualizarEmailDaSessao: ReturnType<typeof vi.fn>; hasValidSession: ReturnType<typeof vi.fn> };

  function criar(query: Record<string, string>, mesmoUsuarioLogado = false) {
    auth = {
      atualizarEmailDaSessao: vi.fn(() => mesmoUsuarioLogado),
      hasValidSession: vi.fn(() => mesmoUsuarioLogado),
    };
    TestBed.configureTestingModule({
      imports: [ConfirmarTrocaEmailPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        { provide: AuthService, useValue: auth },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ConfirmarTrocaEmailPageComponent);
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => http.verify());

  it('envia o código do link e mostra sucesso', () => {
    const fixture = criar({ c: 'cod-abc' });
    expect(fixture.componentInstance.status()).toBe('loading');

    const req = http.expectOne({ url: URL, method: 'POST' });
    expect(req.request.body).toEqual({ codigo: 'cod-abc' });
    req.flush({ success: true, message: 'ok', result: { emailAlterado: true, usuarioId: 7, email: 'nova@exemplo.com' } });
    fixture.detectChanges();

    expect(fixture.componentInstance.status()).toBe('ok');
    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('nova@exemplo.com');
    expect(texto).toContain('Ir para o sistema');
    expect(fixture.componentInstance.linkSistema()).toBe('/');
    expect(auth.atualizarEmailDaSessao).toHaveBeenCalledWith(7, 'nova@exemplo.com');
  });

  it('com o mesmo usuário logado, atualiza a sessão e volta ao perfil', () => {
    const fixture = criar({ c: 'cod-abc' }, true);

    http
      .expectOne(URL)
      .flush({ success: true, message: 'ok', result: { emailAlterado: true, usuarioId: 7, email: 'nova@exemplo.com' } });
    fixture.detectChanges();

    expect(fixture.componentInstance.linkSistema()).toBe('/app/perfil');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Voltar ao meu perfil');
  });

  it('sem código na URL não chama a API', () => {
    const fixture = criar({});

    http.expectNone(URL);
    expect(fixture.componentInstance.status()).toBe('error');
    expect(fixture.componentInstance.message()).toContain('Link inválido');
  });

  it('mostra a mensagem da API quando o link expirou', () => {
    const fixture = criar({ c: 'cod-velho' });

    http
      .expectOne(URL)
      .flush(
        { success: false, message: 'Link inválido ou expirado.', result: null },
        { status: 400, statusText: 'Bad Request' },
      );
    fixture.detectChanges();

    expect(fixture.componentInstance.status()).toBe('error');
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')).not.toBeNull();
  });
});
