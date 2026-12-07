import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from './auth.service';

describe('AuthService — e-mail da sessão após troca confirmada', () => {
  let auth: AuthService;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      'loggedUser',
      JSON.stringify({ username: 'maria', perfil: 'Operador', permissionKeys: [], nameId: '7', email: 'antigo@x.com' }),
    );
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => localStorage.clear());

  it('atualiza o e-mail quando a troca é do usuário da sessão', () => {
    expect(auth.atualizarEmailDaSessao(7, 'novo@x.com')).toBe(true);
    expect(auth.getLoggedUser()?.email).toBe('novo@x.com');
    expect(auth.getLoggedUser()?.username).toBe('maria');
  });

  it('não mexe na sessão quando a troca é de outro usuário', () => {
    expect(auth.atualizarEmailDaSessao(8, 'novo@x.com')).toBe(false);
    expect(auth.getLoggedUser()?.email).toBe('antigo@x.com');
  });

  it('sem sessão salva não faz nada', () => {
    localStorage.removeItem('loggedUser');
    expect(auth.atualizarEmailDaSessao(7, 'novo@x.com')).toBe(false);
    expect(localStorage.getItem('loggedUser')).toBeNull();
  });
});
