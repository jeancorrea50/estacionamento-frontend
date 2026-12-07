import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ICellRendererParams } from 'ag-grid-community';
import { vi } from 'vitest';
import type {
  BancoDadosConexao,
  BancoDadosConexaoEstacionamento,
} from '../../models/banco-dados-conexao.models';
import {
  BdConexoesGridActionsRenderer,
  type BdConexoesGridContext,
} from './bd-conexoes-grid-actions.renderer';
import {
  BdEstacsGridActionsRenderer,
  type BdEstacsGridContext,
} from './bd-estacs-grid-actions.renderer';

function params<T>(data: T, context: unknown): ICellRendererParams<T> {
  return { data, context } as unknown as ICellRendererParams<T>;
}

describe('BdEstacsGridActionsRenderer', () => {
  const estac: BancoDadosConexaoEstacionamento = {
    codExportacao: 'ABC',
    estacionamentoId: 42,
    descricao: 'Pátio Centro',
    isolationMode: 2,
    ativo: true,
  };

  function montar(salvando = false, excluindoId: number | null = null) {
    const salvandoSig = signal(salvando);
    const excluindoSig = signal<number | null>(excluindoId);
    const ctx: BdEstacsGridContext = {
      salvandoVinculo: () => salvandoSig(),
      excluindoTudoId: () => excluindoSig(),
      editar: vi.fn(),
      excluirTudo: vi.fn(),
    };
    const fixture = TestBed.createComponent(BdEstacsGridActionsRenderer);
    fixture.componentInstance.agInit(params(estac, ctx));
    fixture.detectChanges();
    const botoes = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button')
    ) as HTMLButtonElement[];
    return { fixture, ctx, botoes, excluindoSig };
  }

  it('chama editar e excluirTudo do contexto', () => {
    const { ctx, botoes } = montar();
    expect(botoes.map((b) => b.textContent?.trim())).toEqual(['Editar', 'Excluir tudo']);
    botoes[0].click();
    botoes[1].click();
    expect(ctx.editar).toHaveBeenCalledWith(estac);
    expect(ctx.excluirTudo).toHaveBeenCalledWith(estac);
  });

  it('desabilita os botões e mostra "Excluindo..." durante a exclusão da própria linha', () => {
    const { fixture, botoes, excluindoSig } = montar();
    excluindoSig.set(42);
    fixture.detectChanges();
    expect(botoes.every((b) => b.disabled)).toBe(true);
    expect(botoes[1].textContent?.trim()).toBe('Excluindo...');
  });

  it('desabilita os botões enquanto salva vínculo', () => {
    const { botoes } = montar(true);
    expect(botoes.every((b) => b.disabled)).toBe(true);
  });
});

describe('BdConexoesGridActionsRenderer', () => {
  const conexao = { id: 7, nome: 'Perfil Dev', tipoBanco: 1, ambiente: 1 } as BancoDadosConexao;

  it('lê o tipo SQL Server e expõe o botão do menu com rótulo acessível', () => {
    const ctx = {
      migrandoId: () => null,
      limpandoId: () => null,
      excluindoId: () => null,
      podeExcluirBanco: () => true,
    } as unknown as BdConexoesGridContext;
    const fixture = TestBed.createComponent(BdConexoesGridActionsRenderer);
    fixture.componentInstance.agInit(params(conexao, ctx));
    fixture.detectChanges();

    expect(fixture.componentInstance.sqlServer).toBe(true);
    const trigger = (fixture.nativeElement as HTMLElement).querySelector('button');
    expect(trigger?.getAttribute('aria-label')).toBe('Ações da conexão Perfil Dev');
  });

  it('abre o menu em overlay com as ações e estados (Migrando..., Excluir só Dev/Homolog)', () => {
    const migrando = signal<number | null>(7);
    const ctx: BdConexoesGridContext = {
      migrandoId: () => migrando(),
      limpandoId: () => null,
      excluindoId: () => null,
      podeExcluirBanco: () => false,
      editar: vi.fn(),
      estacionamentos: vi.fn(),
      migrations: vi.fn(),
      migrar: vi.fn(),
      transferir: vi.fn(),
      limpar: vi.fn(),
      excluir: vi.fn(),
    };
    const fixture = TestBed.createComponent(BdConexoesGridActionsRenderer);
    fixture.componentInstance.agInit(params(conexao, ctx));
    fixture.detectChanges();

    ((fixture.nativeElement as HTMLElement).querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();

    // O painel do mat-menu fica no overlay container (body), fora da célula da grade.
    const itens = Array.from(document.querySelectorAll('.mat-mdc-menu-item')) as HTMLButtonElement[];
    const textos = itens.map((b) => b.textContent?.replace(/\s+/g, ' ').trim());
    expect(textos).toEqual([
      'editEditar',
      'local_parkingEstacionamentos',
      'historyMigrations',
      'upgradeMigrando...',
      'swap_horizTransferir',
      'cleaning_servicesLimpar dados',
    ]);
    expect(itens[3].disabled).toBe(true);
    expect(fixture.nativeElement.contains(itens[0])).toBe(false);

    itens[1].click();
    expect(ctx.estacionamentos).toHaveBeenCalledWith(conexao);
  });
});
