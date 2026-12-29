import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';

import { AuthService } from '../../services/auth.service';
import { SessionAccessService } from '../../services/session-access.service';
import { flattenNav } from './nav.config';
import { NavService } from './nav.service';

describe('NavService: item ativo do menu', () => {
  const eventos = new Subject<unknown>();
  let nav: NavService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        NavService,
        { provide: Router, useValue: { url: '/', events: eventos } },
        { provide: AuthService, useValue: { isAdmin: () => true } },
        {
          provide: SessionAccessService,
          useValue: { allowedRoutes: signal([]), filterSidebarItems: (i: unknown) => i },
        },
      ],
    });
    nav = TestBed.inject(NavService);
  });

  const abrir = (url: string) => eventos.next(new NavigationEnd(1, url, url));
  const marcados = () => flattenNav().filter((d) => nav.ehAtivo(d.item)).map((d) => d.item.id);

  it('abrir qualquer tela do menu marca só ela', () => {
    for (const d of flattenNav()) {
      abrir(d.item.route!);
      expect(marcados(), d.item.route).toEqual([d.item.id]);
    }
  });

  it('Relatório do pátio não marca Movimentações', () => {
    abrir('/app/patio/movimentacoes/relatorio?periodo=mes');
    expect(marcados()).toEqual(['movimentacoes-relatorio']);
  });

  it('tela interna mantém marcado o item de origem', () => {
    abrir('/app/cadastro/transportadoras/10/editar');
    expect(marcados()).toEqual(['transportadoras']);
  });
});
