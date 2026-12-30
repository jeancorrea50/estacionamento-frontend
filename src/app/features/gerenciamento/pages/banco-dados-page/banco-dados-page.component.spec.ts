import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ToastService } from '../../../../core/api/services/toast.service';
import { EstacionamentoService } from '../../../cadastro/services/estacionamento.service';
import type {
  BancoDadosConexao,
  ExcluirTudoEstacionamentoResult,
} from '../../models/banco-dados-conexao.models';
import { BancoDadosConexaoService } from '../../services/banco-dados-conexao.service';
import type { GtsGridAction, GtsGridActionsParams, GtsPill } from '../../../../shared/grid';
import { BancoDadosPageComponent } from './banco-dados-page.component';

/** Ações configuradas na coluna padrão `gtsActionsColumn` (colId 'acoes'). */
function acoesDe<T>(cols: { colId?: string; cellRendererParams?: unknown }[]): GtsGridAction<T>[] {
  const col = cols.find((c) => c.colId === 'acoes');
  return (col?.cellRendererParams as GtsGridActionsParams<T>).actions;
}

function conexao(estacionamentos: BancoDadosConexao['estacionamentos']): BancoDadosConexao {
  return {
    id: 7,
    nome: 'Perfil Dev',
    tipoBanco: 1,
    ambiente: 1,
    host: 'sql.local',
    porta: 1433,
    nomeBanco: 'cuiaba_dev_01',
    usuario: 'sa',
    trustServerCertificate: true,
    encrypt: false,
    ativo: true,
    quantidadeEstacionamentos: estacionamentos?.length ?? 0,
    estacionamentos,
    migration: [],
  };
}

const ESTAC = {
  codExportacao: 'ABC',
  estacionamentoId: 42,
  descricao: 'Pátio Centro',
  isolationMode: 2 as const,
  ativo: true,
};

const RESULTADO: ExcluirTudoEstacionamentoResult = {
  estacionamentoId: 42,
  descricao: 'Pátio Centro',
  codExportacao: 'ABC',
  linhasRemovidas: { 'a|dbo.X': 3, 'GtCentral|dbo.Usuario': 2 },
  usuariosRemovidos: 2,
  avisos: ['aviso 1'],
};

describe('BancoDadosPageComponent — Excluir tudo (estacionamento)', () => {
  let fixture: ComponentFixture<BancoDadosPageComponent>;
  let component: BancoDadosPageComponent;

  const apiMock = {
    listar: vi.fn(),
    listarOpcoes: vi.fn(),
    listarEstacionamentos: vi.fn(),
    excluirTudoEstacionamento: vi.fn(),
    obterTenantStatus: vi.fn(),
    sincronizarTenant: vi.fn(),
    sugerirNome: vi.fn(),
  };
  const toastMock = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    apiMock.listar.mockReturnValue(of([conexao([ESTAC])]));
    apiMock.listarOpcoes.mockReturnValue(of(null));
    apiMock.listarEstacionamentos.mockReturnValue(of([]));
    apiMock.obterTenantStatus.mockReturnValue(
      of({
        estacionamentoId: 42,
        codExportacao: 'ABC',
        bancoAcessivel: true,
        existeNoTenant: true,
        estacionamentoIdNoTenant: 7,
        mensagem: 'Existe no tenant.',
      })
    );

    TestBed.configureTestingModule({
      imports: [BancoDadosPageComponent],
      providers: [
        { provide: BancoDadosConexaoService, useValue: apiMock },
        { provide: EstacionamentoService, useValue: { atualizarConexao: vi.fn() } },
        { provide: ToastService, useValue: toastMock },
        { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true) } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ aba: 'conexoes' }) } },
        },
      ],
    });

    fixture = TestBed.createComponent(BancoDadosPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.openEstacionamentos(component.lista()[0]);
    fixture.detectChanges();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function botao(texto: string): HTMLButtonElement {
    const b = Array.from(el().querySelectorAll('button')).find(
      (x) => x.textContent?.trim() === texto
    );
    if (!b) throw new Error(`botão "${texto}" não encontrado`);
    return b as HTMLButtonElement;
  }

  function digitar(valor: string): void {
    const input = el().querySelector('#bd-excluir-tudo-input') as HTMLInputElement;
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  /** Abre o ⋮ da linha do estacionamento e devolve o item do menu. O AG Grid monta as células de forma assíncrona. */
  async function itemDoMenu(texto: string): Promise<HTMLButtonElement> {
    const menus = () => el().querySelectorAll<HTMLButtonElement>('app-gts-grid-actions button');
    // Uma linha na grade de conexões e outra na de estacionamentos (a do modal, por último).
    for (let i = 0; i < 40 && menus().length < 2; i++) {
      await new Promise((r) => setTimeout(r, 25));
      fixture.detectChanges();
    }
    Array.from(menus()).at(-1)!.click();
    fixture.detectChanges();
    const item = Array.from(
      document.querySelectorAll<HTMLButtonElement>('button[mat-menu-item]'),
    ).find((b) => b.textContent?.includes(texto));
    if (!item) throw new Error(`ação "${texto}" não encontrada no menu`);
    return item;
  }

  it('configura as grades AG Grid (colunas, ações fixas à direita, paginação)', () => {
    const headers = component.conexoesColumnDefs.map((c) => c.headerName);
    expect(headers).toEqual([
      'Nome',
      'Ambiente',
      'Host / Database',
      'Tipo',
      'Estac.',
      'Migr.',
      'Ativo',
      'Criado por',
      'Alterado por',
      'Ações',
    ]);
    expect(component.conexoesColumnDefs.at(-1)?.pinned).toBe('right');
    expect(component.conexoesGridOptions.pagination).toBe(true);
    expect(component.estacsColumnDefs.at(-1)?.pinned).toBe('right');
    expect(acoesDe(component.conexoesColumnDefs).map((a) => a.id)).toEqual([
      'editar',
      'estacionamentos',
      'migrations',
      'migrar',
      'transferir',
      'limpar',
      'excluir',
    ]);
    expect(acoesDe(component.estacsColumnDefs).map((a) => a.id)).toEqual([
      'editar',
      'sincronizar',
      'excluirTudo',
    ]);
    expect(el().querySelector('ag-grid-angular.gts-grid')).not.toBeNull();
  });

  it('oculta colunas secundárias em grade estreita sem mudar a ordem das colunas', () => {
    const chamadas: any[] = [];
    const api = { applyColumnState: (p: any) => chamadas.push(p), getColumnDefs: () => [] };
    component.onConexoesGridSizeChanged({ clientWidth: 700, api } as any);

    const estado = chamadas[0];
    expect(estado.applyOrder).toBe(true);
    expect(estado.state.map((s: any) => s.colId)).toEqual(
      component.conexoesColumnDefs.map((c) => c.colId ?? String(c.field)),
    );
    const ocultas = estado.state.filter((s: any) => s.hide).map((s: any) => s.colId);
    expect(ocultas).toEqual(['tipo', 'migrations', 'criadoPor', 'alteradoPor']);
  });

  it('a ação Estacionamentos da grade de conexões abre o modal', () => {
    component.closeModalEstacs();
    const acao = acoesDe<BancoDadosConexao>(component.conexoesColumnDefs).find(
      (a) => a.id === 'estacionamentos',
    );
    acao!.run(component.lista()[0]);
    expect(component.modalEstacsOpen()).toBe(true);
    expect(component.conexaoEstacs()?.id).toBe(7);
  });

  it('tem "Excluir tudo" no menu da linha e só habilita a confirmação com a descrição digitada', async () => {
    (await itemDoMenu('Excluir tudo')).click();
    fixture.detectChanges();

    const confirmar = botao('Excluir tudo definitivamente');
    expect(confirmar.disabled).toBe(true);

    digitar('pátio centro');
    expect(confirmar.disabled).toBe(true);

    digitar('Pátio Centro');
    expect(confirmar.disabled).toBe(false);
  });

  it('usa o Id como texto de confirmação quando a descrição é vazia', () => {
    expect(component.textoConfirmacaoExcluirTudo({ ...ESTAC, descricao: '  ' })).toBe('42');
  });

  it('envia a confirmação, bloqueia duplo clique e recarrega em sucesso', () => {
    const resposta$ = new Subject<ExcluirTudoEstacionamentoResult>();
    apiMock.excluirTudoEstacionamento.mockReturnValue(resposta$);

    component.abrirExcluirTudo(ESTAC);
    fixture.detectChanges();
    digitar('Pátio Centro');

    component.confirmarExcluirTudo();
    component.confirmarExcluirTudo();
    fixture.detectChanges();

    expect(apiMock.excluirTudoEstacionamento).toHaveBeenCalledTimes(1);
    expect(apiMock.excluirTudoEstacionamento).toHaveBeenCalledWith(42, 'Pátio Centro');
    expect(botao('Excluindo...').disabled).toBe(true);
    expect(botao('Fechar').disabled).toBe(true);

    const chamadasListar = apiMock.listar.mock.calls.length;
    resposta$.next(RESULTADO);
    resposta$.complete();
    fixture.detectChanges();

    expect(component.excluindoTudoId()).toBeNull();
    expect(component.excluirTudoAlvo()).toBeNull();
    expect(component.ultimoExcluirTudo()).toEqual(RESULTADO);
    expect(component.totalLinhasRemovidas(RESULTADO)).toBe(5);
    expect(toastMock.success).toHaveBeenCalledWith(
      expect.stringContaining('5 linha(s) e 2 usuário(s) removidos · 1 aviso(s)')
    );
    expect(apiMock.listar.mock.calls.length).toBe(chamadasListar + 1);
    expect(el().textContent).toContain('aviso 1');
  });

  it('exibe a mensagem do backend em erro e mantém o painel aberto', () => {
    apiMock.excluirTudoEstacionamento.mockReturnValue(
      throwError(() => ({ status: 400, message: 'Confirmação não confere.' }))
    );

    component.abrirExcluirTudo(ESTAC);
    fixture.detectChanges();
    digitar('Pátio Centro');
    component.confirmarExcluirTudo();
    fixture.detectChanges();

    expect(toastMock.error).toHaveBeenCalledWith('Confirmação não confere.');
    expect(component.excluirTudoErro()).toBe('Confirmação não confere.');
    expect(component.excluirTudoAlvo()).not.toBeNull();
    expect(component.excluindoTudoId()).toBeNull();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('Confirmação não confere.');
  });
});

describe('BancoDadosPageComponent — estacionamento no tenant', () => {
  let component: BancoDadosPageComponent;
  const ESTAC_B = { ...ESTAC, codExportacao: 'DEF', estacionamentoId: 43, descricao: 'Pátio Sul' };

  const apiMock = {
    listar: vi.fn(),
    listarOpcoes: vi.fn(),
    listarEstacionamentos: vi.fn(),
    obterTenantStatus: vi.fn(),
    sincronizarTenant: vi.fn(),
    sugerirNome: vi.fn(),
  };
  const toastMock = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };

  function status(id: number, acessivel: boolean, existe: boolean) {
    return {
      estacionamentoId: id,
      codExportacao: '',
      bancoAcessivel: acessivel,
      existeNoTenant: existe,
      estacionamentoIdNoTenant: existe ? 1 : null,
      mensagem: `msg ${id}`,
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    apiMock.listar.mockReturnValue(of([conexao([ESTAC, ESTAC_B])]));
    apiMock.listarOpcoes.mockReturnValue(of(null));
    apiMock.listarEstacionamentos.mockReturnValue(of([]));

    TestBed.configureTestingModule({
      imports: [BancoDadosPageComponent],
      providers: [
        { provide: BancoDadosConexaoService, useValue: apiMock },
        { provide: EstacionamentoService, useValue: { atualizarConexao: vi.fn() } },
        { provide: ToastService, useValue: toastMock },
        { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true) } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ aba: 'conexoes' }) } },
        },
      ],
    });
    const fixture = TestBed.createComponent(BancoDadosPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('ao abrir o modal consulta cada linha em paralelo, tolerando erro por linha', () => {
    apiMock.obterTenantStatus.mockImplementation((id: number) =>
      id === 42 ? of(status(42, true, false)) : throwError(() => ({ message: 'Falhou' }))
    );

    component.openEstacionamentos(component.lista()[0]);

    expect(apiMock.obterTenantStatus).toHaveBeenCalledTimes(2);
    expect(component.tenantStatus()).toEqual({
      42: { estado: 'ausente', mensagem: 'msg 42' },
      43: { estado: 'erro', mensagem: 'Falhou' },
    });
  });

  it('mapeia banco inacessível e OK', () => {
    apiMock.obterTenantStatus.mockImplementation((id: number) =>
      of(id === 42 ? status(42, false, false) : status(43, true, true))
    );
    component.openEstacionamentos(component.lista()[0]);
    expect(component.tenantStatus()[42].estado).toBe('inacessivel');
    expect(component.tenantStatus()[43].estado).toBe('ok');
  });

  it('coluna No tenant vira pill e Sincronizar só habilita quando ausente', () => {
    apiMock.obterTenantStatus.mockImplementation((id: number) =>
      of(id === 42 ? status(42, true, false) : status(43, true, true))
    );
    component.openEstacionamentos(component.lista()[0]);

    const col = component.estacsColumnDefs.find((c) => c.colId === 'tenant');
    const pill = (col?.cellRendererParams as { pill: (r: typeof ESTAC) => GtsPill | null }).pill;
    expect(pill(ESTAC)).toEqual({ label: 'Ausente', tone: 'warning' });
    expect(pill(ESTAC_B)).toEqual({ label: 'OK', tone: 'success' });

    const sinc = acoesDe<typeof ESTAC>(component.estacsColumnDefs).find((x) => x.id === 'sincronizar')!;
    expect(sinc.disabled!(ESTAC)).toBe(false);
    expect(sinc.disabled!(ESTAC_B)).toBe(true);
  });

  it('sincronizar: estado "Sincronizando...", toast de sucesso e reconsulta o status', () => {
    apiMock.obterTenantStatus.mockReturnValue(of(status(42, true, false)));
    component.openEstacionamentos(component.lista()[0]);

    const resposta$ = new Subject<{
      estacionamentoId: number;
      codExportacao: string;
      criado: boolean;
      estacionamentoIdNoTenant: number;
      mensagem: string;
    }>();
    apiMock.sincronizarTenant.mockReturnValue(resposta$);
    apiMock.obterTenantStatus.mockReturnValue(of(status(42, true, true)));

    component.sincronizarTenant(ESTAC);
    component.sincronizarTenant(ESTAC); // duplo clique ignorado
    expect(apiMock.sincronizarTenant).toHaveBeenCalledTimes(1);
    expect(component.sincronizandoTenantId()).toBe(42);

    resposta$.next({
      estacionamentoId: 42,
      codExportacao: 'ABC',
      criado: true,
      estacionamentoIdNoTenant: 9,
      mensagem: '',
    });
    resposta$.complete();

    expect(component.sincronizandoTenantId()).toBeNull();
    expect(toastMock.success).toHaveBeenCalledWith('Estacionamento criado no banco do tenant.');
    expect(component.tenantStatus()[42].estado).toBe('ok');
  });

  it('sincronizar com erro mostra a mensagem do backend', () => {
    apiMock.obterTenantStatus.mockReturnValue(of(status(42, true, false)));
    component.openEstacionamentos(component.lista()[0]);
    apiMock.sincronizarTenant.mockReturnValue(throwError(() => ({ message: 'Sem permissão.' })));

    component.sincronizarTenant(ESTAC);
    expect(toastMock.error).toHaveBeenCalledWith('Sem permissão.');
    expect(component.sincronizandoTenantId()).toBeNull();
  });
});
