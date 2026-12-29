import { TestBed } from '@angular/core/testing';
import { FaturaService } from '../../../financeiro/services/fatura.service';
import { signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ToastService } from '../../../../core/api/services/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import { SignalrDashboardService } from '../../../../core/services/signalr-dashboard.service';
import { VeiculoService } from '../../../cadastro/services/veiculo.service';
import { EstacionamentoService } from '../../../cadastro/services/estacionamento.service';
import { EstacionamentoConfiguracaoService } from '../../../configuracoes/services/estacionamento-configuracao.service';
import { EntradaSaidaService } from '../../entrada-saida/entrada-saida.service';
import { PortariaAlertasStore } from '../../services/portaria-alertas.store';
import { MovimentoService } from '../../entrada-saida/movimento.service';
import { EntradaSaidaStatus } from '../../models/entrada-saida.models';
import type { DecisaoPlaca } from '../../components/placa-lida-dialog/placa-lida.util';
import { MovimentosPageComponent } from './movimentos-page.component';
import { ParametrosEntradaService } from '../../../configuracoes/services/parametros-entrada.service';

describe('MovimentosPageComponent', () => {
  const entradaSaidaServiceMock = {
    buscar: vi.fn().mockReturnValue(
      of({
        items: [],
        totalCount: 0,
        numeroPagina: 1,
        tamanhoPagina: 20
      })
    ),
    resumoPortaria: vi.fn().mockReturnValue(of({ noPatio: 0, suspensos: 0, dias: [] })),
    getById: vi.fn().mockReturnValue(of(null)),
    create: vi.fn().mockReturnValue(of({})),
    update: vi.fn().mockReturnValue(of({})),
    suspenderPermanencia: vi.fn().mockReturnValue(of(void 0)),
    finalizarPermanencia: vi.fn().mockReturnValue(of(void 0)),
    saida: vi.fn().mockReturnValue(of(void 0)),
    baixarRecibo: vi.fn().mockReturnValue(of(new Blob(['%PDF']))),
    excluir: vi.fn().mockReturnValue(of(void 0)),
    obterPorPlaca: vi.fn().mockReturnValue(of(null)),
    obterValorEstacionamento: vi.fn().mockReturnValue(
      of({
        entradaSaidaId: 1,
        estacionamentoId: 1,
        transportadoraId: null,
        configuracaoCobrancaId: null,
        valor: null,
        origem: 'Indisponivel',
        valorUnitario: null,
        quantidadeUnidades: null,
        tipoTarifa: null,
        tipoCobranca: 'Avulso'
      })
    )
  };
  const toastServiceMock = {
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn()
  };
  const sessionAccessMock = {
    canAccessRoute: () => true,
  };
  const authServiceMock = {
    isTransportadoraRole: vi.fn().mockReturnValue(false),
    needsEstacionamentoSelection: vi.fn().mockReturnValue(false),
    resolveEstacionamentoId: vi.fn().mockReturnValue(1),
    resolveCodExportacao: vi.fn().mockReturnValue(null),
    isAdmin: vi.fn().mockReturnValue(false),
    getAccessToken: vi.fn().mockReturnValue(null)
  };

  const routerMock = { navigate: vi.fn().mockResolvedValue(true) };
  const veiculoServiceMock = {
    obterPorPlaca: vi.fn().mockReturnValue(of(null))
  };
  const movimentacoesHub = signal<never[]>([]);
  const signalrDashboardServiceMock = {
    dashboardAtualizado: signal(null).asReadonly(),
    movimentacoes: movimentacoesHub.asReadonly(),
    alertaOperacional: signal('').asReadonly(),
    connect: vi.fn().mockResolvedValue(undefined),
    clearState: vi.fn(),
    reconnectForSession: vi.fn().mockResolvedValue(undefined)
  };
  const estacionamentoConfigMock = {
    obterAtual: vi.fn().mockReturnValue(
      of({
        timeZoneId: 'America/Cuiaba',
        minutosToleranciaPermanencia: 15
      })
    ),
  };
  const parametrosMock = { obter: vi.fn().mockReturnValue(of({ dadosObrigatoriosEntrada: 1 })) };
  const estacionamentoServiceMock = {
    obterPorId: vi.fn().mockReturnValue(of(null)),
  };

  beforeEach(async () => {
    authServiceMock.isTransportadoraRole.mockReturnValue(false);
    await TestBed.configureTestingModule({
      imports: [MovimentosPageComponent],
      providers: [
        { provide: EntradaSaidaService, useValue: entradaSaidaServiceMock },
        { provide: MovimentoService, useValue: entradaSaidaServiceMock },
        { provide: ToastService, useValue: toastServiceMock },
        { provide: SessionAccessService, useValue: sessionAccessMock },
        { provide: AuthService, useValue: authServiceMock },
        { provide: Router, useValue: routerMock },
        { provide: VeiculoService, useValue: veiculoServiceMock },
        { provide: SignalrDashboardService, useValue: signalrDashboardServiceMock },
        { provide: EstacionamentoConfiguracaoService, useValue: estacionamentoConfigMock },
        { provide: EstacionamentoService, useValue: estacionamentoServiceMock },
        { provide: ParametrosEntradaService, useValue: parametrosMock },
        { provide: ActivatedRoute, useValue: { parent: {}, snapshot: { data: {} } } }
      ]
    }).compileComponents();
  });

  it('mostra motorista e transportadora do detalhe, com a linha da lista de reserva', () => {
    const component = TestBed.createComponent(MovimentosPageComponent).componentInstance;
    component.registros.set([{ id: 7, nomeMotorista: 'Da lista', nomeTransportadora: 'Transp lista' }] as never);
    const aninhado = {
      id: 7,
      motorista: { pessoaFisica: { nome: 'Ana' } },
      transportadora: { pessoa: { nomeRazaoSocial: 'Transp API' } }
    } as never;
    expect(component.nomeMotoristaDetalhe(aninhado)).toBe('Ana');
    expect(component.nomeTransportadoraDetalhe(aninhado)).toBe('Transp API');
    expect(component.nomeMotoristaDetalhe({ id: 7 } as never)).toBe('Da lista');
    expect(component.nomeTransportadoraDetalhe({ id: 7 } as never)).toBe('Transp lista');
    expect(component.nomeMotoristaDetalhe({ id: 99 } as never)).toBe('—');
  });

  it('deve orientar uso do registro rápido ao abrirNovo na portaria', () => {
    const fixture = TestBed.createComponent(MovimentosPageComponent);
    const component = fixture.componentInstance;
    component.abrirNovo();
    expect(toastServiceMock.success).toHaveBeenCalledWith(
      'Use o bloco "Registro Rápido de Movimentação" nesta tela para novos registros.'
    );
  });

  it('deve permitir finalizar apenas quando registro não finalizado e valor informado', () => {
    const fixture = TestBed.createComponent(MovimentosPageComponent);
    const component = fixture.componentInstance;
    component.registroSelecionado.set({ finalizado: false } as never);
    component.saidaValor.set(25);
    expect(component.podeFinalizar()).toBeTruthy();
    component.saidaValor.set(null);
    expect(component.podeFinalizar()).toBeFalsy();
    component.saidaValor.set(10);
    component.registroSelecionado.set({ finalizado: true } as never);
    expect(component.podeFinalizar()).toBeFalsy();
  });

  it('ao abrir Registrar saída deve consultar valor-estacionamento por entradaSaidaId e calcular total por diárias', () => {
    entradaSaidaServiceMock.getById.mockReturnValue(
      of({
        id: 4038,
        finalizado: false,
        transportadoraId: 0,
        transportadora: { id: 12 },
        dataHoraEntrada: '2026-08-01T10:00:00'
      })
    );
    entradaSaidaServiceMock.obterValorEstacionamento.mockReturnValue(
      of({
        entradaSaidaId: 4038,
        estacionamentoId: 1,
        transportadoraId: 12,
        configuracaoCobrancaId: 5,
        valor: 75,
        origem: 'ConfiguracaoCobranca',
        valorUnitario: 25,
        quantidadeUnidades: 3,
        tipoTarifa: 2,
        tipoCobranca: 'Faturado'
      })
    );

    const fixture = TestBed.createComponent(MovimentosPageComponent);
    const component = fixture.componentInstance;
    component.abrirPermanencia(
      {
        id: 4038,
        descricao: '',
        motoristaId: 0,
        nomeMotorista: '',
        transportadoraId: 12,
        nomeTransportadora: '',
        veiculoId: 0,
        placaVeiculo: 'LWN9515',
        dataHoraEntrada: '2026-08-01T10:00:00',
        dataHoraSaida: null,
        avulso: true
      },
      'finalizar'
    );

    expect(entradaSaidaServiceMock.obterValorEstacionamento).toHaveBeenCalledWith(4038);
    expect(component.saidaValorDiaria()).toBe(25);
    expect(component.saidaValorDiariaTexto()).toBe('25,00');
    expect(component.saidaValorBloqueado()).toBe(true);
    expect(component.saidaTipoTarifa()).toBe(2);
    expect(component.saidaLabelValorUnitario()).toBe('Valor da diária');
    expect(component.saidaLabelQuantidade()).toBe('Quantidade de diárias');
    expect(component.permanenciaOpen()).toBe(true);

    component.onPermanenciaDataHoraChange('2026-08-03T12:00');
    expect(component.saidaQuantidadeDiarias()).toBe(3);
    expect(component.saidaValor()).toBe(75);
  });

  it('dentro da tolerância mostra o R$ 0,00 da API mesmo com o relógio do computador adiantado', () => {
    entradaSaidaServiceMock.getById.mockReturnValue(
      of({
        id: 6123,
        finalizado: false,
        transportadoraId: 0,
        dataHoraEntrada: '2026-11-22T15:56:00'
      })
    );
    entradaSaidaServiceMock.obterValorEstacionamento.mockReturnValue(
      of({
        entradaSaidaId: 6123,
        estacionamentoId: 1,
        transportadoraId: null,
        configuracaoCobrancaId: null,
        valor: 0,
        origem: 'EstacionamentoConfiguracao',
        valorUnitario: 4,
        quantidadeUnidades: 0,
        tipoTarifa: 1,
        tipoCobranca: 'Avulso'
      })
    );

    const fixture = TestBed.createComponent(MovimentosPageComponent);
    const component = fixture.componentInstance;
    component.abrirPermanencia(
      {
        id: 6123,
        descricao: '',
        motoristaId: 0,
        nomeMotorista: '',
        transportadoraId: 0,
        nomeTransportadora: '',
        veiculoId: 0,
        placaVeiculo: 'QCC2123',
        dataHoraEntrada: '2026-11-22T15:56:00',
        dataHoraSaida: null,
        avulso: true
      },
      'finalizar'
    );

    expect(component.minutosToleranciaPermanencia()).toBe(15);
    component.onPermanenciaDataHoraChange('2026-11-22T17:57');
    expect(component.saidaQuantidadeDiarias()).toBe(0);
    expect(component.saidaValor()).toBe(0);
  });

  it('ao abrir Registrar saída com tarifa por hora deve rotular campos em horas', () => {
    entradaSaidaServiceMock.getById.mockReturnValue(
      of({
        id: 5038,
        finalizado: false,
        transportadoraId: 0,
        dataHoraEntrada: '2026-08-09T15:25:00'
      })
    );
    entradaSaidaServiceMock.obterValorEstacionamento.mockReturnValue(
      of({
        entradaSaidaId: 5038,
        estacionamentoId: 1,
        transportadoraId: null,
        configuracaoCobrancaId: null,
        valor: 22,
        origem: 'EstacionamentoConfiguracao',
        valorUnitario: 11,
        quantidadeUnidades: 2,
        tipoTarifa: 1,
        tipoCobranca: 'Avulso'
      })
    );

    const fixture = TestBed.createComponent(MovimentosPageComponent);
    const component = fixture.componentInstance;
    component.abrirPermanencia(
      {
        id: 5038,
        descricao: '',
        motoristaId: 0,
        nomeMotorista: '',
        transportadoraId: 0,
        nomeTransportadora: '',
        veiculoId: 0,
        placaVeiculo: 'IAA7771',
        dataHoraEntrada: '2026-08-09T15:25:00',
        dataHoraSaida: null,
        avulso: true
      },
      'finalizar'
    );

    expect(component.saidaTipoTarifa()).toBe(1);
    expect(component.saidaValorDiaria()).toBe(11);
    expect(component.saidaLabelValorUnitario()).toBe('Valor da hora');
    expect(component.saidaLabelQuantidade()).toBe('Quantidade de horas');
    // Quantidade e total são os da API: a data do formulário não muda a cobrança.
    component.onPermanenciaDataHoraChange('2026-08-09T23:00');
    expect(component.saidaQuantidadeDiarias()).toBe(2);
    expect(component.saidaValor()).toBe(22);
  });

  it('saída avulsa: recibo usa o valor gravado pelo servidor e avisa quando mudou', () => {
    const component = TestBed.createComponent(MovimentosPageComponent).componentInstance;
    const interno = component as unknown as {
      executarSaidaComPagamento(...args: unknown[]): void;
      ofertarReciboAposOperacao(opts: { valor?: number | null }): Promise<void>;
    };
    const gerarAvulso = vi.spyOn(TestBed.inject(FaturaService), 'gerarAvulso');
    const recibo = vi.spyOn(interno, 'ofertarReciboAposOperacao').mockResolvedValue(undefined);
    toastServiceMock.warning.mockClear();

    gerarAvulso.mockReturnValue(of({ valorTotal: 4 } as never));
    interno.executarSaidaComPagamento({ id: 7 }, 'ABC1D23', 'Avulso', false, 4, 5);
    expect(recibo).toHaveBeenLastCalledWith(expect.objectContaining({ valor: 4 }));
    expect(toastServiceMock.warning).not.toHaveBeenCalled();

    gerarAvulso.mockReturnValue(of({ valorTotal: 8 } as never));
    interno.executarSaidaComPagamento({ id: 7 }, 'ABC1D23', 'Avulso', false, 4, 5);
    expect(recibo).toHaveBeenLastCalledWith(expect.objectContaining({ valor: 8 }));
    expect(toastServiceMock.warning).toHaveBeenCalledOnce();
  });

  it('quando valor-estacionamento retorna 404 deve deixar a diária editável', () => {
    entradaSaidaServiceMock.getById.mockReturnValue(
      of({
        id: 10,
        finalizado: false,
        transportadoraId: 3,
        dataHoraEntrada: '2026-08-03T08:00:00'
      })
    );
    entradaSaidaServiceMock.obterValorEstacionamento.mockReturnValue(
      throwError(() => ({ message: 'Não encontrado', status: 404 }))
    );

    const fixture = TestBed.createComponent(MovimentosPageComponent);
    const component = fixture.componentInstance;
    component.abrirPermanencia(
      {
        id: 10,
        descricao: '',
        motoristaId: 0,
        nomeMotorista: '',
        transportadoraId: 3,
        nomeTransportadora: '',
        veiculoId: 0,
        placaVeiculo: 'ABC1D23',
        dataHoraEntrada: '2026-08-03T08:00:00',
        dataHoraSaida: null,
        avulso: true
      },
      'finalizar'
    );

    expect(component.saidaValorDiaria()).toBeNull();
    expect(component.saidaValor()).toBeNull();
    expect(component.saidaValorBloqueado()).toBe(false);
    component.onPermanenciaDataHoraChange('2026-08-03T18:00');
    component.onSaidaValorDiariaChange('15');
    expect(component.saidaQuantidadeDiarias()).toBe(1);
    expect(component.saidaValor()).toBe(15);
    expect(component.podeFinalizar()).toBe(true);
  });

  it('deve abrir pré-visualização do recibo sem download automático', () => {
    const fixture = TestBed.createComponent(MovimentosPageComponent);
    const component = fixture.componentInstance;
    const blob = new Blob(['%PDF'], { type: 'application/pdf' });

    (component as unknown as { abrirPreviewRecibo: (b: Blob, n: string) => void }).abrirPreviewRecibo(
      blob,
      'recibo-ABC1D23.pdf'
    );

    expect(component.reciboPreviewOpen()).toBe(true);
    expect(component.reciboPreviewUrl()).toBeTruthy();
    expect(component.reciboPreviewFileName()).toBe('recibo-ABC1D23.pdf');

    component.fecharPreviewRecibo();
    expect(component.reciboPreviewOpen()).toBe(false);
    expect(component.reciboPreviewUrl()).toBeNull();
  });

  it('imprimir deve abrir aba com URL própria (independente do modal)', () => {
    const fixture = TestBed.createComponent(MovimentosPageComponent);
    const component = fixture.componentInstance;
    const blob = new Blob(['%PDF'], { type: 'application/pdf' });
    (component as unknown as { abrirPreviewRecibo: (b: Blob, n: string) => void }).abrirPreviewRecibo(
      blob,
      'recibo-X.pdf'
    );

    const openSpy = vi.spyOn(window, 'open').mockReturnValue({
      focus: vi.fn(),
      print: vi.fn(),
      addEventListener: vi.fn()
    } as unknown as Window);

    component.imprimirReciboDaPreview();

    expect(openSpy).toHaveBeenCalled();
    const openedUrl = openSpy.mock.calls[0]?.[0];
    expect(typeof openedUrl).toBe('string');
    expect(String(openedUrl).startsWith('blob:')).toBe(true);

    component.fecharPreviewRecibo();
    openSpy.mockRestore();
  });

  it('só libera saída para movimento em aberto no pátio', () => {
    const component = TestBed.createComponent(MovimentosPageComponent).componentInstance;
    const aberto = (status: EntradaSaidaStatus, dataHoraSaida: string | null = null) =>
      component.estaAbertoNoPatio({ id: 1, status, dataHoraSaida } as never);

    expect(aberto(EntradaSaidaStatus.Entrada)).toBe(true);
    expect(aberto(EntradaSaidaStatus.Suspenso)).toBe(true);
    expect(aberto(EntradaSaidaStatus.Agendado)).toBe(false);
    expect(aberto(EntradaSaidaStatus.Cancelado)).toBe(false);
    expect(aberto(EntradaSaidaStatus.Saida, '2026-12-11T10:00:00')).toBe(false);
  });

  it('perfil Transportadora só libera recibo (sem ações operacionais)', () => {
    authServiceMock.isTransportadoraRole.mockReturnValue(true);
    entradaSaidaServiceMock.getById.mockClear();
    entradaSaidaServiceMock.suspenderPermanencia.mockClear();
    toastServiceMock.error.mockClear();

    const fixture = TestBed.createComponent(MovimentosPageComponent);
    const component = fixture.componentInstance;
    const item = {
      id: 10,
      descricao: '',
      motoristaId: 0,
      nomeMotorista: '',
      transportadoraId: 1,
      nomeTransportadora: '',
      veiculoId: 0,
      placaVeiculo: 'ABC1D23',
      dataHoraEntrada: '2026-08-01T10:00:00',
      dataHoraSaida: null,
      avulso: true
    };

    expect(component.podeAcoesOperacionaisPatio).toBe(false);
    expect(component.canAlterar).toBe(false);
    expect(component.canGravar).toBe(false);
    expect(component.podeVisualizarRecibo(item as never)).toBe(true);

    component.abrirPermanencia(item as never, 'finalizar');
    expect(toastServiceMock.error).toHaveBeenCalledWith(
      'Perfil Transportadora não pode registrar saída.'
    );
    expect(entradaSaidaServiceMock.getById).not.toHaveBeenCalled();

    toastServiceMock.error.mockClear();
    component.executarSuspensaoOuRetorno(item as never);
    expect(toastServiceMock.error).toHaveBeenCalledWith(
      'Perfil Transportadora não pode suspender ou retornar movimentos.'
    );
    expect(entradaSaidaServiceMock.suspenderPermanencia).not.toHaveBeenCalled();
  });

  describe('contagens dos chips em Movimentações', () => {
    const pagina = (totalCount: number) =>
      of({ items: [], totalCount, numeroPagina: 1, tamanhoPagina: 20 });

    afterEach(() => entradaSaidaServiceMock.buscar.mockReset().mockReturnValue(pagina(0)));

    function criarNaOperacao() {
      TestBed.inject(ActivatedRoute).snapshot.data = { movimentosView: 'operacao' };
      const component = TestBed.createComponent(MovimentosPageComponent).componentInstance;
      component.ngOnInit();
      return component;
    }

    it('conta pela API do pátio, sem depender do hub', () => {
      entradaSaidaServiceMock.buscar.mockImplementation(
        (f: { status?: EntradaSaidaStatus; dataInicial?: string }) => {
          if (f.status === EntradaSaidaStatus.Entrada) return pagina(f.dataInicial ? 2 : 7);
          if (f.status === EntradaSaidaStatus.Suspenso) return pagina(f.dataInicial ? 1 : 3);
          if (f.status === EntradaSaidaStatus.Saida) return pagina(4);
          if (f.status === EntradaSaidaStatus.Agendado) return pagina(5);
          return pagina(30);
        }
      );
      const component = criarNaOperacao();
      expect(component.contagensChips()).toEqual({
        noPatio: 7,
        suspensos: 3,
        entradasHoje: 7,
        agendados: 5,
        todos: 30
      });
    });

    it('falha em uma contagem não vira zero nem derruba as demais', () => {
      entradaSaidaServiceMock.buscar.mockImplementation((f: { status?: EntradaSaidaStatus }) =>
        f.status === EntradaSaidaStatus.Entrada ? throwError(() => new Error('x')) : pagina(1)
      );
      const component = criarNaOperacao();
      expect(component.contagensChips()).toEqual({
        noPatio: null,
        suspensos: 1,
        entradasHoje: null,
        agendados: 1,
        todos: 1
      });
    });

    it('ordenar recarrega só a lista', () => {
      const component = criarNaOperacao();
      entradaSaidaServiceMock.buscar.mockClear();
      component.ordenarPor('placa');
      expect(entradaSaidaServiceMock.buscar).toHaveBeenCalledTimes(1);
    });
  });

  it('portaria: um resumo e uma lista por recarga, e o hub recarrega no máximo a cada 10 s', async () => {
    vi.useFakeTimers();
    try {
      const { buscar, resumoPortaria } = entradaSaidaServiceMock;
      const dia = (entradas: number) => ({ dia: '2026-12-28T00:00:00', entradas, saidas: 1, agendados: 3 });
      resumoPortaria.mockReturnValue(of({ noPatio: 4, suspensos: 2, dias: [dia(5), dia(10)] }));
      buscar.mockClear();
      resumoPortaria.mockClear();
      const { componentInstance: c } = TestBed.createComponent(MovimentosPageComponent);
      TestBed.tick();

      expect([buscar.mock.calls.length, resumoPortaria.mock.calls.length]).toEqual([1, 1]);
      expect([c.veiculosNoPatio(), c.veiculosSuspensos(), c.kpiAgendados().valor]).toEqual([4, 2, 3]);
      expect(c.kpiEntradas()).toEqual({ valor: 10, variacao: 100, serie: [5, 10] });

      for (let i = 0; i < 3; i++) {
        movimentacoesHub.set([]);
        TestBed.tick();
        await vi.advanceTimersByTimeAsync(1000);
      }
      expect(resumoPortaria).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(resumoPortaria).toHaveBeenCalledTimes(2);

      // Movimento feito nesta tela: ela recarrega na hora, sem repetir pelo aviso do hub.
      movimentacoesHub.set([]);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(500);
      c.atualizarTela();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(resumoPortaria).toHaveBeenCalledTimes(3);

      // Saída concluída atualiza os números da portaria.
      (c as unknown as { finalizarAcaoPermanencia(m: string): void }).finalizarAcaoPermanencia('ok');
      expect(resumoPortaria).toHaveBeenCalledTimes(4);

      // Falha não zera o painel.
      resumoPortaria.mockReturnValue(throwError(() => ({ message: 'fora' })));
      c.atualizarTela();
      expect(c.veiculosNoPatio()).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('suspensão feita na tela aparece uma vez só nos alertas', () => {
    entradaSaidaServiceMock.resumoPortaria.mockReturnValue(of({ noPatio: 0, suspensos: 1, dias: [] }));
    const linha = { id: 7, placaVeiculo: 'ABC-1D23', nomeTransportadora: 'Trans Sul', estacionamentoId: 1 };
    entradaSaidaServiceMock.buscar.mockReturnValue(
      of({
        items: [{ ...linha, status: EntradaSaidaStatus.Suspenso, dataHoraEntrada: '2026-12-28T08:00:00' }],
        totalCount: 1,
        numeroPagina: 1,
        tamanhoPagina: 10
      })
    );
    const { componentInstance: c } = TestBed.createComponent(MovimentosPageComponent);
    TestBed.tick();
    const suspensas = () => c.ultimosAlertas().filter((a) => a.titulo === 'Permanência suspensa');
    expect(suspensas()).toHaveLength(1);
    TestBed.inject(PortariaAlertasStore).push({
      id: 'suspensao-7-1',
      titulo: 'Permanência suspensa',
      descricao: 'Placa ABC-1D23 - Trans Sul'
    });
    expect(suspensas()).toHaveLength(1);
  });

  it('excluir é só do administrador, pede confirmação e atualiza a lista', () => {
    const { componentInstance: c } = TestBed.createComponent(MovimentosPageComponent);
    const item = { id: 7, placaVeiculo: 'QTP3B77' } as never;
    const confirmado = new Subject<boolean>();
    const abrir = vi
      .spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => confirmado } as never);
    c.excluir(item);
    expect(abrir).not.toHaveBeenCalled();

    authServiceMock.isAdmin.mockReturnValue(true);
    const atualizar = vi.spyOn(c, 'atualizarTela').mockImplementation(() => undefined);
    c.excluir(item);
    expect(entradaSaidaServiceMock.excluir).not.toHaveBeenCalled();
    confirmado.next(true);
    expect(entradaSaidaServiceMock.excluir).toHaveBeenCalledWith(7);
    expect(atualizar).toHaveBeenCalledOnce();
    authServiceMock.isAdmin.mockReturnValue(false);
  });

  it('placa lida sem agendamento abre a entrada preenchida e não troca a que já está aberta', () => {
    const { componentInstance: c } = TestBed.createComponent(MovimentosPageComponent);
    TestBed.tick();
    c.abrirEntradaPelaCamera('QTP3B77');
    expect(c.entradaModalOpen()).toBe(true);
    expect(c.entradaPelaCamera()).toBe(true);
    const placa = () => c.registroRapido.placa.replace('-', '');
    expect(placa()).toBe('QTP3B77');
    c.abrirEntradaPelaCamera('SDF6E12');
    expect(placa()).toBe('QTP3B77');
  });

  it('a escolha feita na placa lida segue o mesmo fluxo dos botões da tela', () => {
    const { componentInstance: c } = TestBed.createComponent(MovimentosPageComponent);
    TestBed.tick();
    const saida = vi.spyOn(c, 'abrirPermanencia').mockImplementation(() => undefined);
    const suspensao = vi.spyOn(c, 'executarSuspensaoOuRetorno').mockImplementation(() => undefined);
    const decidir = (acao: DecisaoPlaca['acao'], suspenso = false) =>
      c.executarDecisaoPlaca({ acao, placa: 'QTP3B77', entradaSaidaId: 7, suspenso });

    decidir('registrarSaida');
    expect(saida).toHaveBeenCalledWith(expect.objectContaining({ id: 7, placaVeiculo: 'QTP3B77' }), 'finalizar');
    decidir('suspender');
    decidir('retornar', true);
    expect(suspensao.mock.calls.map(([m]) => m.status)).toEqual([EntradaSaidaStatus.Entrada, EntradaSaidaStatus.Suspenso]);
    decidir('corrigirPlaca');
    expect(c.entradaModalOpen()).toBe(true);
    expect(c.registroRapido.placa).toBe('');
  });

  describe('dados obrigatórios na entrada', () => {
    async function registrar(dadosObrigatoriosEntrada: number, campos: object = {}) {
      parametrosMock.obter.mockReturnValue(of({ dadosObrigatoriosEntrada }));
      const { componentInstance: c } = TestBed.createComponent(MovimentosPageComponent);
      TestBed.tick();
      entradaSaidaServiceMock.create.mockClear();
      toastServiceMock.error.mockClear();
      c.abrirModalEntrada();
      Object.assign(c.registroRapido, { placa: 'QTP-3B77', ...campos });
      c.abrirRegistroEntradaRapida();
      return entradaSaidaServiceMock.create.mock.calls[0]?.[0] as { motorista?: { cpf?: string } } | undefined;
    }

    it('cadastro completo exige o motorista', async () => {
      expect(await registrar(1)).toBeUndefined();
      expect(toastServiceMock.error).toHaveBeenCalledWith('Informe o nome do motorista.');
    });

    it('somente a placa registra sem motorista, e aceita quando ele vem completo', async () => {
      const semMotorista = await registrar(2);
      expect(semMotorista).toBeDefined();
      expect(semMotorista).not.toHaveProperty('motorista');
      expect((await registrar(2, { motorista: 'Ana', motoristaCpf: '529.982.247-25' }))?.motorista?.cpf).toBe('52998224725');
      expect(await registrar(2, { motorista: 'Ana' })).toBeUndefined();
    });
  });
});
