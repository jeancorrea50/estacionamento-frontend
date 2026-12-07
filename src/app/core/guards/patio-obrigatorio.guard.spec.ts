import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../services/auth.service';
import { rotaExigePatio } from '../layout/shell/nav.config';
import { NavService } from '../layout/shell/nav.service';
import { PatioSessaoService } from '../layout/shell/patio-sessao.service';
import { patioObrigatorioGuard } from './patio-obrigatorio.guard';

describe('rotaExigePatio', () => {
  it.each([
    '/app/patio/agendamentos/painel',
    '/app/patio/entrada-saida',
    '/app/patio/movimentacoes',
    '/app/patio/movimentacoes/relatorio?de=2026-12-01',
    '/app/agendar',
    '/app/patio/agendamentos/destinacao',
    '/app/patio/agendamentos/janelas',
    '/app/financeiro/faturamento/acordos',
    '/app/financeiro/pagamento/relatorio',
    '/app/gerenciamento/horario',
  ])('%s precisa de pátio', (url) => {
    expect(rotaExigePatio(url)).toBe(true);
  });

  it.each([
    '/app/inicio',
    '/app/rede-credenciada',
    '/app/administracao/ecossistema',
    '/app/gerenciamento/estacionamento',
    '/app/gerenciamento/menu',
    '/app/cadastro/transportadoras',
  ])('%s abre sem pátio', (url) => {
    expect(rotaExigePatio(url)).toBe(false);
  });
});

describe('patioObrigatorioGuard', () => {
  let precisa: boolean;
  const auth = {
    needsEstacionamentoSelection: vi.fn(() => precisa),
    isTransportadoraRole: vi.fn(() => false),
    isAdmin: vi.fn(() => true),
    bootstrapEstacionamentoSessao: vi.fn(() => of({ success: true, applied: false })),
  };
  const patio = { escolher: vi.fn(), versao: signal(0) };
  const nav = { primeiraRotaSemPatio: () => '/app/rede-credenciada' };

  const rodar = (url: string) =>
    TestBed.runInInjectionContext(() =>
      patioObrigatorioGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    ) as Promise<boolean | UrlTree>;

  beforeEach(() => {
    precisa = true;
    vi.clearAllMocks();
    auth.isTransportadoraRole.mockReturnValue(false);
    auth.isAdmin.mockReturnValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: PatioSessaoService, useValue: patio },
        { provide: NavService, useValue: nav },
      ],
    });
  });

  it('não pergunta nada em tela que abre sem pátio', async () => {
    expect(await rodar('/app/rede-credenciada')).toBe(true);
    expect(patio.escolher).not.toHaveBeenCalled();
  });

  it('não pergunta nada quando já há pátio na sessão', async () => {
    precisa = false;
    expect(await rodar('/app/patio/entrada-saida')).toBe(true);
    expect(patio.escolher).not.toHaveBeenCalled();
  });

  it('pede o pátio antes de entrar e entra depois de escolher', async () => {
    patio.escolher.mockImplementation(async () => {
      precisa = false;
      return { tipo: 'selecionado', id: 7 };
    });
    expect(await rodar('/app/patio/entrada-saida')).toBe(true);
    expect(patio.escolher).toHaveBeenCalledWith({ obrigatorio: true });
  });

  it('não entra quando o usuário fecha ou segue sem pátio', async () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigated', 'get').mockReturnValue(true);
    patio.escolher.mockResolvedValueOnce(undefined);
    expect(await rodar('/app/agendar')).toBe(false);
    patio.escolher.mockResolvedValueOnce({ tipo: 'sem-patio' });
    expect(await rodar('/app/agendar')).toBe(false);
  });

  it('no primeiro carregamento, sem pátio vai para uma tela que abre sem pátio', async () => {
    patio.escolher.mockResolvedValueOnce(undefined);
    const r = await rodar('/app/agendar');
    expect(r instanceof UrlTree && r.toString()).toBe('/app/rede-credenciada');
  });

  it('transportadora com um pátio só entra sem abrir a escolha', async () => {
    auth.isTransportadoraRole.mockReturnValue(true);
    auth.isAdmin.mockReturnValue(false);
    auth.bootstrapEstacionamentoSessao.mockImplementation(() => {
      precisa = false;
      return of({ success: true, applied: true });
    });
    expect(await rodar('/app/patio/agendamentos/painel')).toBe(true);
    expect(patio.escolher).not.toHaveBeenCalled();
  });
});
