import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastService } from '../../../../core/api/services/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { TipoChamado, type ChamadoCriar } from '../../../backlog/models/chamado.models';
import { ChamadoApiService } from '../../../backlog/services/chamado-api.service';
import { NovoChamadoPageComponent } from './novo-chamado-page.component';

describe('NovoChamadoPageComponent', () => {
  const api = { criar: vi.fn(), similares: vi.fn(() => of([])) };
  const criar = async () => {
    const f = TestBed.createComponent(NovoChamadoPageComponent);
    await f.whenStable();
    return f;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [NovoChamadoPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ tipo: 'sugestao' }) } },
        },
        { provide: ChamadoApiService, useValue: api },
        { provide: ToastService, useValue: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } },
        {
          provide: AuthService,
          useValue: {
            getLoggedUser: () => ({ username: 'ana' }),
            getSessionEstacionamento: () => null,
            isLoggedIn: () => true,
          },
        },
      ],
    });
  });

  it('abre no assunto do link e não avança sem o relato', async () => {
    const c = (await criar()).componentInstance;
    expect(c.r()?.tipo).toBe(TipoChamado.Melhoria);
    c.avancar();
    expect(c.passo()).toBe(0);
    expect(c.erro()).toContain('título');
  });

  it('envia uma vez só e leva para o acompanhamento', async () => {
    const f = await criar();
    const c = f.componentInstance;
    const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    c.reportar.alterar({ titulo: 'Quero filtrar por placa', descricao: 'Na lista' });
    c.avancar();
    c.avancar();
    expect(c.passo()).toBe(2);
    await f.whenStable();

    const resposta = new Subject<{ id: number; aceitaAnexos: boolean }>();
    api.criar.mockReturnValue(resposta);
    const enviar = (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      'button[type=submit]',
    )!;
    enviar.click();
    enviar.click();
    expect(api.criar).toHaveBeenCalledTimes(1);
    expect((api.criar.mock.calls[0][0] as ChamadoCriar).tipo).toBe(TipoChamado.Melhoria);
    resposta.next({ id: 8, aceitaAnexos: true });
    resposta.complete();
    await vi.waitFor(() => expect(ir).toHaveBeenCalledWith(['/suporte/chamados', 8]));
    expect(c.podeSair()).toBe(true);
  });

  it('pergunta antes de sair com relato não enviado', async () => {
    const c = (await criar()).componentInstance;
    expect(c.podeSair()).toBe(true);
    c.reportar.alterar({ descricao: 'algo' });
    const pergunta = vi.spyOn(globalThis, 'confirm').mockReturnValue(false);
    expect(c.podeSair()).toBe(false);
    pergunta.mockRestore();
  });
});
