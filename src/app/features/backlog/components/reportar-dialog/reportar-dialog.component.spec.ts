import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastService } from '../../../../core/api/services/toast.service';
import type { ChamadoCriar } from '../../models/chamado.models';
import { ChamadoApiService } from '../../services/chamado-api.service';
import { ReportarService, novoRascunho, type Rascunho } from '../../services/reportar.service';
import { ReportarDialogComponent } from './reportar-dialog.component';

describe('ReportarDialogComponent', () => {
  const rascunho = signal<Rascunho | null>(null);
  const reportar = {
    rascunho,
    alterar: (p: Partial<Rascunho>) => rascunho.update((r) => ({ ...r!, ...p })),
    concluir: vi.fn(),
    registrado$: new Subject<number>(),
  };
  const api = {
    criar: vi.fn(),
    similares: vi.fn(() => of([])),
    contato: vi.fn(),
    iniciarAnexo: vi.fn(),
    confirmarAnexo: vi.fn(() => of(true)),
  };
  const toast = { success: vi.fn(), warning: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    api.contato.mockReturnValue(of({ email: 'ana@x.com', celular: '11987654321' }));
    rascunho.set({
      ...novoRascunho('/app/gerenciamento/erros', 'gtsistema.com', []),
      titulo: 'Tela não abre',
      descricao: 'Fica em branco',
    });
    TestBed.configureTestingModule({
      imports: [ReportarDialogComponent],
      providers: [
        { provide: ReportarService, useValue: reportar },
        { provide: ChamadoApiService, useValue: api },
        { provide: ToastService, useValue: toast },
      ],
    });
  });

  const criar = async () => {
    const f = TestBed.createComponent(ReportarDialogComponent);
    await f.whenStable();
    return f;
  };

  it('duplo clique envia uma vez só', async () => {
    const resposta = new Subject<{ id: number; aceitaAnexos: boolean }>();
    api.criar.mockReturnValue(resposta);
    const f = await criar();
    const botao = (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      'button[type=submit]',
    )!;
    botao.click();
    botao.click();
    expect(api.criar).toHaveBeenCalledTimes(1);
    resposta.next({ id: 1, aceitaAnexos: true });
    resposta.complete();
    await vi.waitFor(() => expect(reportar.concluir).toHaveBeenCalled());
  });

  it('repetido: avisa, exige a confirmação e reenvia com a mesma chave', async () => {
    api.criar.mockReturnValueOnce(
      throwError(() => ({ status: 409, message: 'Já existe um chamado aberto igual: #5.' })),
    );
    const f = await criar();
    await f.componentInstance.enviar();
    await f.whenStable();
    expect(f.nativeElement.textContent).toContain('#5');
    expect(f.nativeElement.querySelector('button[type=submit]').disabled).toBe(true);

    api.criar.mockReturnValueOnce(of({ id: 6, aceitaAnexos: true }));
    f.componentInstance.registrarDuplicado.set(true);
    await f.componentInstance.enviar();
    const [a, b] = api.criar.mock.calls.map((c) => c[0] as ChamadoCriar);
    expect(b.registrarDuplicado).toBe(true);
    expect(b.chaveEnvio).toBe(a.chaveEnvio);
  });

  it('arquivo que falhou é reenviado sem criar outro chamado', async () => {
    const blob = new Blob(['x'], { type: 'image/webp' });
    reportar.alterar({
      arquivos: [
        { id: 'a', nome: 'a.webp', blob, contentType: 'image/webp', hash: 'h', previa: '' },
      ],
    });
    api.criar.mockReturnValue(of({ id: 9, aceitaAnexos: true }));
    api.iniciarAnexo.mockReturnValue(of({ anexoId: 1, uploadUrl: 'https://r2/x' }));
    const envio = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('rede'));
    const f = await criar();
    await f.componentInstance.enviar();
    expect(reportar.concluir).not.toHaveBeenCalled();
    expect(f.componentInstance.erro()).toContain('#9');

    envio.mockResolvedValueOnce(new Response(null, { status: 200 }));
    await f.componentInstance.enviar();
    expect(api.criar).toHaveBeenCalledTimes(1);
    expect(api.confirmarAnexo).toHaveBeenCalledWith(9, 1);
    expect(reportar.concluir).toHaveBeenCalled();
    envio.mockRestore();
  });

  const inputs = (f: { nativeElement: HTMLElement }) =>
    [...f.nativeElement.querySelectorAll<HTMLInputElement>('app-contato-campos input')].map(
      (i) => i.type,
    );

  it('contato completo no cadastro: mostra e não pede nada', async () => {
    const f = await criar();
    expect(f.nativeElement.textContent).toContain('(11) 98765-4321 · ana@x.com');
    expect(inputs(f)).toEqual([]);
  });

  it('só com e-mail no cadastro: celular é opcional e vai só com dígitos', async () => {
    api.contato.mockReturnValue(of({ email: 'ana@x.com', celular: null }));
    api.criar.mockReturnValue(of({ id: 1, aceitaAnexos: true }));
    const f = await criar();
    expect(inputs(f)).toEqual(['tel']);

    const campo = f.nativeElement.querySelector('input[type=tel]') as HTMLInputElement;
    campo.value = '1198';
    campo.dispatchEvent(new Event('input'));
    await f.componentInstance.enviar();
    expect(f.componentInstance.erro()).toContain('Celular inválido');
    expect(api.criar).not.toHaveBeenCalled();

    campo.value = '11987654321';
    campo.dispatchEvent(new Event('input'));
    expect(rascunho()?.contatoCelular).toBe('(11) 98765-4321');
    await f.componentInstance.enviar();
    const enviado = api.criar.mock.calls[0][0] as ChamadoCriar;
    expect(enviado.contatoCelular).toBe('11987654321');
    expect(enviado.contatoEmail).toBeNull();
  });

  it('sem contato no cadastro: exige celular ou e-mail', async () => {
    api.contato.mockReturnValue(of({ email: null, celular: null }));
    api.criar.mockReturnValue(of({ id: 1, aceitaAnexos: true }));
    const f = await criar();
    expect(inputs(f)).toEqual(['tel', 'text']);
    await f.componentInstance.enviar();
    expect(f.componentInstance.erro()).toBe('Informe um celular ou e-mail para contato.');
    expect(api.criar).not.toHaveBeenCalled();

    reportar.alterar({ contatoEmail: ' bia@x.com ' });
    await f.componentInstance.enviar();
    expect((api.criar.mock.calls[0][0] as ChamadoCriar).contatoEmail).toBe('bia@x.com');
  });

  it('consulta do contato falhou: não bloqueia e deixa a API decidir', async () => {
    api.contato.mockReturnValue(throwError(() => new Error('rede')));
    api.criar.mockReturnValue(of({ id: 1, aceitaAnexos: true }));
    const f = await criar();
    expect(inputs(f)).toEqual(['tel', 'text']);
    await f.componentInstance.enviar();
    expect(api.criar).toHaveBeenCalledTimes(1);
  });

  it('não envia só com o modelo em branco', async () => {
    const f = await criar();
    rascunho.set({ ...novoRascunho('/app', 'x', []), titulo: 'Tela não abre' });
    await f.componentInstance.enviar();
    expect(api.criar).not.toHaveBeenCalled();
  });
});
