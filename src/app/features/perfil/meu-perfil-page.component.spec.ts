import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { environment } from '../../../environments/environment';
import { MeuPerfilApiService } from './meu-perfil-api.service';
import { MeuPerfilPageComponent } from './meu-perfil-page.component';
import type { MeuPerfil } from './meu-perfil.types';

const ME = `${environment.API_BASE_URL}/auth/Usuario/me`;

function perfil(extra: Partial<MeuPerfil> = {}): MeuPerfil {
  return {
    usuarioId: 3,
    userName: 'maria',
    email: 'maria@exemplo.com',
    emailConfirmado: true,
    perfil: 'Operador',
    nome: 'Maria Silva',
    telefone: '65981324241',
    documento: '123.456.789-01',
    podeEditarDadosPessoais: true,
    motivoBloqueioDadosPessoais: null,
    endereco: {
      cep: '78000-000',
      logradouro: 'Rua A',
      numero: '10',
      complemento: null,
      bairro: 'Centro',
      cidade: 'Cuiabá',
      estado: 'MT',
    },
    ...extra,
  };
}

const ok = (result: unknown) => ({ success: true, message: 'ok', result });

describe('MeuPerfilApiService', () => {
  let api: MeuPerfilApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(MeuPerfilApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('usa as rotas /me (usuário do token, sem id na URL)', () => {
    api.obter().subscribe();
    http.expectOne({ url: ME, method: 'GET' }).flush(ok(perfil()));

    api.atualizar({ nome: 'X', telefone: null, endereco: null }).subscribe();
    http.expectOne({ url: ME, method: 'PUT' }).flush(ok(perfil()));

    api.alterarSenha({ senhaAtual: 'a', novaSenha: 'b', confirmarNovaSenha: 'b' }).subscribe();
    http.expectOne({ url: `${ME}/alterar-senha`, method: 'POST' }).flush(ok({ senhaAlterada: true }));

    api.solicitarTrocaEmail({ novoEmail: 'n@x.com', senhaAtual: 'a' }).subscribe();
    const troca = http.expectOne({ url: `${ME}/alterar-email`, method: 'POST' });
    expect(troca.request.body).toEqual({ novoEmail: 'n@x.com', senhaAtual: 'a' });
    troca.flush(ok({ novoEmail: 'n@x.com', emailDeConfirmacaoEnviado: true }));
  });

  it('confirma a troca de e-mail pela rota pública com o código do link', () => {
    let resultado: unknown;
    api.confirmarTrocaEmail('cod-123').subscribe((r) => (resultado = r));

    const req = http.expectOne({ url: `${environment.API_BASE_URL}/auth/Usuario/confirmar-troca-email`, method: 'POST' });
    expect(req.request.body).toEqual({ codigo: 'cod-123' });
    req.flush(ok({ emailAlterado: true, email: 'n@x.com' }));
    expect(resultado).toEqual({ emailAlterado: true, email: 'n@x.com' });
  });
});

describe('MeuPerfilPageComponent', () => {
  let http: HttpTestingController;

  function criar(p: MeuPerfil) {
    TestBed.configureTestingModule({
      imports: [MeuPerfilPageComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(MeuPerfilPageComponent);
    http.expectOne({ url: ME, method: 'GET' }).flush(ok(p));
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  afterEach(() => http.verify());

  it('preenche o formulário com telefone e CEP formatados', () => {
    const c = criar(perfil());
    expect(c.form.controls.nome.value).toBe('Maria Silva');
    expect(c.form.controls.telefone.value).toBe('(65) 98132-4241');
    expect(c.form.controls.cep.value).toBe('78000-000');
    expect(c.form.controls.nome.enabled).toBe(true);
  });

  it('com dados pessoais bloqueados, só o telefone fica editável e o endereço não é enviado', () => {
    const c = criar(perfil({ podeEditarDadosPessoais: false, motivoBloqueioDadosPessoais: 'Empresa' }));
    expect(c.form.controls.nome.disabled).toBe(true);
    expect(c.form.controls.cep.disabled).toBe(true);
    expect(c.form.controls.telefone.enabled).toBe(true);

    c.form.controls.telefone.setValue('(65) 3322-1100');
    c.form.markAsDirty();
    c.salvar();

    const req = http.expectOne({ url: ME, method: 'PUT' });
    expect(req.request.body).toEqual({ nome: 'Maria Silva', telefone: '(65) 3322-1100', endereco: null });
    req.flush(ok(perfil({ podeEditarDadosPessoais: false })));
  });

  it('endereço parcial não é enviado e leva para a aba Endereço', () => {
    const c = criar(perfil({ endereco: null }));
    c.form.patchValue({ cep: '78000-000' });
    c.form.markAsDirty();
    c.salvar();

    http.expectNone({ url: ME, method: 'PUT' });
    expect(c.aba()).toBe('endereco');
  });

  it('não envia troca de senha com confirmação diferente', () => {
    const c = criar(perfil());
    c.senhaForm.setValue({ senhaAtual: 'Atual@1', novaSenha: 'Nova@123', confirmarNovaSenha: 'Outra@123' });
    c.alterarSenha();

    http.expectNone({ url: `${ME}/alterar-senha` });
    expect(c.senhaForm.hasError('senhasDiferentes')).toBe(true);
  });

  it('pede a troca de e-mail e mantém o e-mail atual até a confirmação', () => {
    const c = criar(perfil());
    c.emailForm.setValue({ novoEmail: ' nova@exemplo.com ', senhaAtual: 'Atual@1' });
    c.alterarEmail();

    const req = http.expectOne({ url: `${ME}/alterar-email`, method: 'POST' });
    expect(req.request.body).toEqual({ novoEmail: 'nova@exemplo.com', senhaAtual: 'Atual@1' });
    req.flush(ok({ novoEmail: 'nova@exemplo.com', emailDeConfirmacaoEnviado: true }));

    expect(c.emailPendente()).toBe('nova@exemplo.com');
    expect(c.perfil()?.email).toBe('maria@exemplo.com');
    expect(c.emailForm.controls.senhaAtual.value).toBe('');
  });

  it('não envia troca de e-mail inválido, sem senha ou igual ao atual', () => {
    const c = criar(perfil());
    c.emailForm.setValue({ novoEmail: 'invalido', senhaAtual: 'Atual@1' });
    c.alterarEmail();
    c.emailForm.setValue({ novoEmail: 'nova@exemplo.com', senhaAtual: '' });
    c.alterarEmail();
    c.emailForm.setValue({ novoEmail: 'MARIA@exemplo.com', senhaAtual: 'Atual@1' });
    c.alterarEmail();

    http.expectNone({ url: `${ME}/alterar-email` });
    expect(c.emailPendente()).toBeNull();
  });

  it('"Já confirmei" recarrega o perfil e limpa o aviso quando o e-mail já é o novo', () => {
    const c = criar(perfil());
    c.emailForm.setValue({ novoEmail: 'nova@exemplo.com', senhaAtual: 'Atual@1' });
    c.alterarEmail();
    http.expectOne({ url: `${ME}/alterar-email`, method: 'POST' }).flush(ok({ novoEmail: 'nova@exemplo.com', emailDeConfirmacaoEnviado: true }));

    c.carregar();
    http.expectOne({ url: ME, method: 'GET' }).flush(ok(perfil()));
    expect(c.emailPendente()).toBe('nova@exemplo.com');

    c.carregar();
    http.expectOne({ url: ME, method: 'GET' }).flush(ok(perfil({ email: 'Nova@exemplo.com' })));
    expect(c.emailPendente()).toBeNull();
    expect(c.perfil()?.email).toBe('Nova@exemplo.com');
  });

  it('erro da API na troca de e-mail não marca e-mail pendente', () => {
    const c = criar(perfil());
    c.emailForm.setValue({ novoEmail: 'nova@exemplo.com', senhaAtual: 'errada' });
    c.alterarEmail();

    http
      .expectOne({ url: `${ME}/alterar-email`, method: 'POST' })
      .flush({ success: false, message: 'Senha atual incorreta.', result: null }, { status: 400, statusText: 'Bad Request' });

    expect(c.emailPendente()).toBeNull();
    expect(c.trocandoEmail()).toBe(false);
  });
});
