import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injectable,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorIntl, MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';
import { Observable, Subject, firstValueFrom, forkJoin, from, of } from 'rxjs';
import { catchError, concatMap, finalize, map, switchMap, toArray } from 'rxjs/operators';

import { ToastService } from '../../../../../core/api/services/toast.service';
import { AuthService } from '../../../../../core/services/auth.service';
import {
  GTS_GRID_DEFAULT_COL_DEF,
  gtsActionsColumn,
  gtsEscapeHtml,
  gtsGridOptions,
  gtsPillColumn,
  injectGtsGridTheme,
  type GtsPill,
} from '../../../../../shared/grid';
import {
  CadastroConfirmDialogComponent,
  type CadastroConfirmDialogData,
} from '../../../../cadastro/components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';
import type {
  VagaDisponibilidadeResumo,
  VagaReservaTransportadoraItem,
} from '../../../models/vaga-disponibilidade.models';
import type { ModalidadeAgendamento } from '../../../models/janela-agendamento.models';
import { JanelaAgendamentoService } from '../../../services/janela-agendamento.service';
import { VagaDisponibilidadeService } from '../../../services/vaga-disponibilidade.service';
import {
  DestinacaoDiaComponent,
  type OcupacaoHorario,
  type PainelModalidade,
} from './destinacao-dia/destinacao-dia.component';
import { janelaCobreDia } from './cota-acordo.util';
import {
  Destinacao,
  DestinacaoFormData,
  DestinacaoFormResult,
  Empresa,
  GrupoDestinacao,
  ItemDestinacao,
  MODALIDADES,
  Modalidade,
  RECORRENCIA_LABEL,
  STATUS_LABEL,
  StatusRegra,
} from './destinacao.models';
import {
  agruparDestinacoes,
  agruparPorTransportadora,
  hojeISO,
  ocupacaoPorHorario,
  somarDias,
  vagasAtivas,
} from './destinacao.mapper';
import {
  DESTINACAO_DIALOG_CONFIG,
  DestinacaoFormDialogComponent,
} from './destinacao-form/destinacao-form-dialog.component';
import {
  agregarSlotsCapacidade,
  janelaAplicaNoDia,
  slotsFromJanelaDetalhe,
} from './janela-slots-dia.util';
import {
  aplicarTransferenciaSaldo,
  type SlotTransferenciaResultado,
} from './transferencia-saldo.util';
import { CampoBuscaComponent } from '../../../../../shared/ui/campo-busca/campo-busca.component';

type FiltroStatus = StatusRegra | 'todas';
type ModalidadeVisao = 'estacionamento' | 'limpeza';
type SlotDia = { horaInicio: string; horaFim: string; capacidade: number };

/** Linha da grade de horários de um período (`item = null` → rodapé "Total por dia"). */
interface LinhaHorarioGrid {
  item: ItemDestinacao | null;
  idx: number;
}

/** Configuração da grade de um período (memoizada por `Destinacao`). */
interface GradeHorarios {
  linhas: LinhaHorarioGrid[];
  total: LinhaHorarioGrid[];
  colunas: ColDef<LinhaHorarioGrid>[];
}

const PILL_STATUS_ITEM: Record<ItemDestinacao['status'], GtsPill['tone']> = {
  ativa: 'success',
  pausada: 'warning',
};

/** Célula em branco no rodapé (pill/ações não se aplicam ao total). */
const celulaVazia = (): string => '';

function horaLocal(d: Date = new Date()): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Rótulos pt-BR do paginador (o app não tem MatPaginatorIntl global). */
@Injectable()
export class DestinacaoPaginatorIntl extends MatPaginatorIntl {
  override itemsPerPageLabel = 'Por página';
  override nextPageLabel = 'Próxima página';
  override previousPageLabel = 'Página anterior';
  override firstPageLabel = 'Primeira página';
  override lastPageLabel = 'Última página';
  override getRangeLabel = (page: number, size: number, total: number): string => {
    if (!total) return '0 de 0';
    const ini = page * size + 1;
    const fim = Math.min(ini + size - 1, total);
    return `${ini}–${fim} de ${total}`;
  };
}

/**
 * Destinação › Destinar: disponibilidade do dia + destinações agrupadas por transportadora.
 * Cada horário de uma destinação é uma reserva da API (`/Agendamento/vagas/reservas`).
 */
@Component({
  selector: 'app-destinacao-painel',
  standalone: true,
  imports: [CampoBuscaComponent, 
    FormsModule,
    DatePipe,
    MatMenuModule,
    MatPaginatorModule,
    DestinacaoDiaComponent,
    AgGridAngular,
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: DestinacaoPaginatorIntl }],
  templateUrl: './destinacao-painel.component.html',
  styleUrl: './destinacao-painel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DestinacaoPainelComponent implements OnInit {
  private readonly api = inject(VagaDisponibilidadeService);
  private readonly janelasApi = inject(JanelaAgendamentoService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly podeGerenciar = input(false);

  readonly modalidadesVisao = MODALIDADES.filter((m) => m.id !== 'ambos');
  readonly statusLabel = STATUS_LABEL;
  readonly recorrenciaLabel = RECORRENCIA_LABEL;
  readonly modalidadeLabel = Object.fromEntries(MODALIDADES.map((m) => [m.id, m.label])) as Record<
    Modalidade,
    string
  >;

  /** Destinador nulo = o próprio pátio (estacionamento da sessão). */
  readonly patio: Empresa = {
    id: 0,
    nome: this.auth.getSessionEstacionamento()?.nome?.trim() || 'Pátio',
  };

  // ─── Dados ────────────────────────────────────────────────────────────
  private readonly reservas = signal<VagaReservaTransportadoraItem[]>([]);
  private readonly resumo = signal<VagaDisponibilidadeResumo | null>(null);
  readonly carregando = signal(false);
  readonly erroCarga = signal(false);
  private readonly recarregar$ = new Subject<void>();

  readonly destinacoes = computed(() => agruparDestinacoes(this.reservas(), this.patio, hojeISO()));

  // ─── Painel do dia ────────────────────────────────────────────────────
  readonly visao = signal<ModalidadeVisao>('estacionamento');
  readonly data = signal(hojeISO());
  readonly ehHoje = computed(() => this.data() === hojeISO());

  /** Resumo do dia anterior (delta "vs. ontem"). */
  private readonly resumoOntem = signal<VagaDisponibilidadeResumo | null>(null);
  /** Slots das janelas do dia por modalidade (capacidade por horário). */
  private readonly slotsDia = signal<Record<ModalidadeVisao, SlotDia[]>>({
    estacionamento: [],
    limpeza: [],
  });
  /** 'HH:mm' — atualizado a cada recarga para marcar a coluna "agora". */
  readonly horaAtual = signal(horaLocal());

  /** Destinadas por modalidade; "Ambos" conta nas duas (mesma regra do backend). */
  readonly painelModalidades = computed<Record<ModalidadeVisao, PainelModalidade>>(() => {
    const r = this.resumo();
    const o = this.resumoOntem();
    return {
      estacionamento: {
        capacidade: r?.capacidadeEstacionamento ?? null,
        destinadas: r?.vagasReservadasEstacionamento ?? 0,
        destinadasOntem: o ? o.vagasReservadasEstacionamento : undefined,
      },
      limpeza: {
        capacidade: r?.capacidadeLimpeza ?? null,
        destinadas: r?.vagasReservadasLimpeza ?? 0,
        destinadasOntem: o ? o.vagasReservadasLimpeza : undefined,
      },
    };
  });

  readonly ocupacaoHorarios = computed<OcupacaoHorario[]>(() =>
    ocupacaoPorHorario(this.slotsDia()[this.visao()], this.reservas(), this.data(), this.visao()),
  );

  readonly destinacoesAtivas = computed(
    () => this.destinacoes().filter((d) => d.status === 'ativa').length,
  );
  readonly vagasDestinadasDia = computed(() =>
    this.destinacoes().reduce((s, d) => s + vagasAtivas(d), 0),
  );

  // ─── Filtros ──────────────────────────────────────────────────────────
  /** O texto só é aplicado no Buscar/Enter (padrão de toolbar do projeto). */
  readonly buscaDigitada = signal('');
  readonly filtroTexto = signal('');
  readonly filtroModalidade = signal<Modalidade | 'todas'>('todas');
  readonly filtroStatus = signal<FiltroStatus>('ativa');

  readonly temFiltro = computed(
    () =>
      !!this.filtroTexto() ||
      this.filtroModalidade() !== 'todas' ||
      this.filtroStatus() !== 'ativa',
  );

  // ─── Lista + paginação ────────────────────────────────────────────────
  readonly pageIndex = signal(0);
  readonly pageSize = signal(10);
  readonly abertos = signal<ReadonlySet<string>>(new Set());
  /** Ação em lote em andamento (evita clique duplo). */
  readonly ocupado = signal(false);

  readonly grupos = computed<GrupoDestinacao[]>(() =>
    agruparPorTransportadora(this.destinacoes(), {
      termo: this.filtroTexto(),
      modalidade: this.filtroModalidade(),
      status: this.filtroStatus(),
    }),
  );

  readonly gruposPagina = computed(() => {
    const ini = this.pageIndex() * this.pageSize();
    return this.grupos().slice(ini, ini + this.pageSize());
  });

  readonly resumoLista = computed(() => {
    const ds = this.destinacoes();
    const transp = new Set(ds.filter((d) => d.transportadoraId).map((d) => d.transportadoraId))
      .size;
    return { transportadoras: transp, ativas: this.destinacoesAtivas(), total: ds.length };
  });

  ngOnInit(): void {
    this.recarregar$
      .pipe(
        switchMap(() => {
          const data = this.data();
          this.carregando.set(true);
          this.horaAtual.set(horaLocal());
          const slots = (m: ModalidadeAgendamento) =>
            this.slotsDaModalidade(data, m);
          return forkJoin({
            resumo: this.api.resumoParaTransportadora(data).pipe(catchError(() => of(null))),
            resumoOntem: this.api
              .resumoParaTransportadora(somarDias(data, -1))
              .pipe(catchError(() => of(null))),
            reservas: this.api.listarReservas(data).pipe(catchError(() => of(null))),
            slotsEst: slots(1),
            slotsLimp: slots(2),
          }).pipe(finalize(() => this.carregando.set(false)));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ resumo, resumoOntem, reservas, slotsEst, slotsLimp }) => {
        this.erroCarga.set(reservas == null);
        this.resumo.set(resumo);
        this.resumoOntem.set(resumoOntem);
        this.slotsDia.set({ estacionamento: slotsEst, limpeza: slotsLimp });
        this.reservas.set(reservas ?? []);
        this.ajustarPagina();
      });
    this.atualizar();
  }

  // ─── Helpers de template ──────────────────────────────────────────────
  vagasAtivas(d: Destinacao): number {
    return vagasAtivas(d);
  }

  usadasHoje(d: Destinacao): number {
    return d.itens.filter((i) => i.status === 'ativa').reduce((s, i) => s + i.usadasHoje, 0);
  }

  /** Saldo com transferência automática (só faz sentido no dia corrente). */
  saldosTransferencia(d: Destinacao): SlotTransferenciaResultado[] {
    if (!d.transferenciaSaldo || !this.ehHoje()) return [];
    return aplicarTransferenciaSaldo(
      d.itens.map((i) => ({
        horaInicio: i.horaInicio,
        horaFim: i.horaFim,
        vagas: i.vagas,
        usadas: i.usadasHoje,
      })),
      this.horaAtual(),
    );
  }

  saldoItem(d: Destinacao, item: ItemDestinacao): SlotTransferenciaResultado | null {
    const lista = this.saldosTransferencia(d);
    if (!lista.length) return null;
    const ini = this.normHoraItem(item.horaInicio);
    const fim = this.normHoraItem(item.horaFim);
    return lista.find((s) => s.horaInicio === ini && s.horaFim === fim) ?? null;
  }

  /** Uma linha só — evita quebrar a altura das linhas da tabela. */
  labelSaldoTransferencia(d: Destinacao, item: ItemDestinacao, idx: number): string {
    const s = this.saldoItem(d, item);
    if (!s) return '—';
    let t = String(s.saldoEfetivo);
    if (s.recebido > 0) t += ` (+${s.recebido})`;
    if (s.encerrado && s.transferido > 0) {
      t += idx < d.itens.length - 1 ? ' →' : ' · fim';
    }
    return t;
  }

  totalSaldoUtilizavel(d: Destinacao): number {
    return this.saldosTransferencia(d)
      .filter((s) => !s.encerrado)
      .reduce((a, s) => a + s.saldoEfetivo, 0);
  }

  private normHoraItem(raw: string | null | undefined): string {
    const m = String(raw ?? '')
      .trim()
      .match(/^(\d{1,2}):(\d{2})/);
    if (!m) return '';
    return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
  }

  // ─── Grade de horários de cada período (shared/grid) ──────────────────
  readonly gridTheme = injectGtsGridTheme();
  /** Rodapé "Total por dia" é linha fixa (pinned): não entra na ordenação. */
  readonly horariosDefaultColDef = GTS_GRID_DEFAULT_COL_DEF;
  readonly horariosGridOptions = gtsGridOptions<LinhaHorarioGrid>(
    { emptyMessage: 'Nenhum horário neste período.' },
    {
      pagination: false,
      domLayout: 'autoHeight',
      rowHeight: 40,
      getRowId: (p) => (p.data.item ? String(p.data.item.id) : 'total'),
      rowClassRules: { 'is-inativo': (p) => !!p.data?.item && p.data.item.status !== 'ativa' },
      getRowClass: (p) => (p.node.rowPinned ? 'dst-grid-total' : undefined),
    },
  );
  private readonly gradesCache = new WeakMap<Destinacao, { chave: string; grade: GradeHorarios }>();

  /**
   * Linhas/colunas da grade de um período. Memoizado por período (o objeto muda a cada recarga)
   * e pelo estado que altera as colunas — evita recriar colunas a cada detecção de mudanças.
   */
  gradeHorarios(g: GrupoDestinacao, d: Destinacao): GradeHorarios {
    const comSaldo = d.transferenciaSaldo && this.ehHoje();
    const chave = [comSaldo, this.horaAtual(), this.podeGerenciar(), g.avulso].join('|');
    const cache = this.gradesCache.get(d);
    if (cache?.chave === chave) return cache.grade;
    const grade: GradeHorarios = {
      linhas: d.itens.map((item, idx) => ({ item, idx })),
      total: [{ item: null, idx: -1 }],
      colunas: this.colunasHorarios(g, d, comSaldo),
    };
    this.gradesCache.set(d, { chave, grade });
    return grade;
  }

  private colunasHorarios(
    g: GrupoDestinacao,
    d: Destinacao,
    comSaldo: boolean,
  ): ColDef<LinhaHorarioGrid>[] {
    const usadasRatio = (usadas: number, vagas: number) =>
      `${usadas}<span class="gts-grid__muted">/${vagas}</span>`;
    const colunas: ColDef<LinhaHorarioGrid>[] = [
      {
        headerName: 'Horário',
        colId: 'janela',
        flex: 1,
        minWidth: 130,
        cellClass: 'gts-grid__key gts-grid__mono',
        valueGetter: (p) => (p.data?.item ? p.data.item.janela : 'Total por dia'),
      },
      {
        headerName: 'Vagas/dia',
        colId: 'vagas',
        width: 110,
        minWidth: 100,
        cellClass: 'gts-grid__num',
        headerClass: 'gts-grid__th-right',
        valueGetter: (p) =>
          p.data?.item ? p.data.item.vagas : this.plural(vagasAtivas(d), 'vaga', 'vagas'),
      },
      {
        headerName: `Usadas ${this.ehHoje() ? 'hoje' : 'no dia'}`,
        colId: 'usadas',
        width: 120,
        minWidth: 110,
        cellClass: 'gts-grid__num',
        headerClass: 'gts-grid__th-right',
        cellClassRules: {
          'dst-grid-warn': (p) => !!p.data?.item && p.data.item.usadasHoje >= p.data.item.vagas,
        },
        valueGetter: (p) => (p.data?.item ? p.data.item.usadasHoje : this.usadasHoje(d)),
        cellRenderer: (p: ICellRendererParams<LinhaHorarioGrid>) =>
          p.data?.item
            ? usadasRatio(p.data.item.usadasHoje, p.data.item.vagas)
            : usadasRatio(this.usadasHoje(d), vagasAtivas(d)),
      },
    ];
    if (comSaldo) {
      const saldoDe = (l: LinhaHorarioGrid | undefined) =>
        l?.item ? this.saldoItem(d, l.item) : null;
      colunas.push({
        headerName: 'Saldo hoje',
        colId: 'saldo',
        width: 120,
        minWidth: 110,
        cellClass: 'gts-grid__num',
        headerClass: 'gts-grid__th-right',
        cellClassRules: {
          'dst-grid-ok': (p) => {
            const s = saldoDe(p.data);
            return !!s && !s.encerrado && s.saldoEfetivo > 0;
          },
          'dst-grid-warn': (p) => {
            const s = saldoDe(p.data);
            return !!s && s.encerrado && s.transferido > 0;
          },
        },
        valueGetter: (p) =>
          p.data?.item
            ? this.labelSaldoTransferencia(d, p.data.item, p.data.idx)
            : this.totalSaldoUtilizavel(d),
        tooltipValueGetter: (p) => (p.data?.item ? String(p.value) : null),
        // O texto tem setas/recebido: ordena pelo saldo efetivo numérico.
        comparator: (_a, _b, nA, nB) =>
          (saldoDe(nA?.data)?.saldoEfetivo ?? -1) - (saldoDe(nB?.data)?.saldoEfetivo ?? -1),
      });
    }
    colunas.push(
      {
        headerName: 'Quem paga',
        colId: 'pagador',
        flex: 2,
        minWidth: 200,
        valueGetter: (p) => {
          const item = p.data?.item;
          if (!item) return '';
          if (item.faturamento.tipo === 'terceiro') {
            return item.faturamento.pagador?.nome ?? 'Pagador não informado';
          }
          return g.avulso ? 'Motorista' : 'A própria transportadora';
        },
        cellRenderer: (p: ICellRendererParams<LinhaHorarioGrid, string>) => {
          const item = p.data?.item;
          if (!item) return '';
          const texto = gtsEscapeHtml(p.value);
          return item.faturamento.tipo === 'terceiro'
            ? `<span class="gts-grid__icon-list"><span class="gts-pill" data-tone="info"><span class="gts-pill__dot" aria-hidden="true"></span>Terceiro</span><span>${texto}</span></span>`
            : `<span class="gts-grid__muted">${texto}</span>`;
        },
        tooltipValueGetter: (p) => (p.data?.item?.faturamento.tipo === 'terceiro' ? p.value : null),
      },
      gtsPillColumn<LinhaHorarioGrid>(
        'Situação',
        (l) =>
          l.item
            ? { label: this.statusLabel[l.item.status], tone: PILL_STATUS_ITEM[l.item.status] }
            : null,
        {
          cellRendererSelector: (p) => (p.node.rowPinned ? { component: celulaVazia } : undefined),
        },
      ),
    );
    if (this.podeGerenciar()) {
      colunas.push(
        gtsActionsColumn<LinhaHorarioGrid>(
          {
            rowLabel: (l) => 'do horário ' + (l.item?.janela ?? ''),
            actions: [
              {
                id: 'alterar',
                icon: 'edit',
                label: 'Alterar',
                display: 'text',
                variant: 'primary',
                run: () => this.editar(d),
              },
              {
                id: 'pausar',
                icon: 'pause',
                label: (l) => (l.item?.status === 'ativa' ? 'Pausar horário' : 'Reativar horário'),
                overflow: true,
                // Período encerrado não pausa/reativa (mesma regra do menu anterior).
                hidden: () => d.status === 'encerrada',
                run: (l) => {
                  if (l.item) void this.alternarPausa(d, l.item);
                },
              },
              {
                id: 'excluir',
                icon: 'delete',
                label: 'Excluir horário',
                variant: 'danger',
                overflow: true,
                run: (l) => {
                  if (l.item) void this.excluir(d, l.item);
                },
              },
            ],
          },
          {
            cellRendererSelector: (p) =>
              p.node.rowPinned ? { component: celulaVazia } : undefined,
          },
        ),
      );
    }
    return colunas;
  }

  plural(n: number, um: string, varios: string): string {
    return `${n} ${n === 1 ? um : varios}`;
  }

  // ─── Painel do dia ────────────────────────────────────────────────────
  setData(iso: string | null): void {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    this.data.set(iso);
    this.atualizar();
  }

  mudarDia(delta: number): void {
    this.setData(somarDias(this.data(), delta));
  }

  irParaHoje(): void {
    this.setData(hojeISO());
  }

  atualizar(): void {
    this.recarregar$.next();
  }

  /**
   * Slots do dia: disponibilidade com grade completa; se vier vazia, monta a
   * partir do cadastro de janelas (faixas × vagasPorSlot) que cobrem o dia.
   */
  private slotsDaModalidade(data: string, m: ModalidadeAgendamento): Observable<SlotDia[]> {
    return this.janelasApi.disponibilidade(data, m, null, { incluirEsgotados: true }).pipe(
      map((d) =>
        (d.slots ?? []).map(
          (s): SlotDia => ({
            horaInicio: s.horaInicio,
            horaFim: s.horaFim,
            capacidade: s.capacidade,
          }),
        ),
      ),
      catchError(() => of([] as SlotDia[])),
      switchMap((slots) => (slots.length ? of(slots) : this.slotsDoCadastro(data, m))),
    );
  }

  private slotsDoCadastro(data: string, m: ModalidadeAgendamento): Observable<SlotDia[]> {
    return this.janelasApi.buscar({ ativo: true, modalidade: m, tamanhoPagina: 100 }).pipe(
      switchMap((page) => {
        const candidatos = (page.items ?? []).filter(
          (j) => janelaCobreDia(j, data) && (j.modalidade === m || j.modalidade === 3),
        );
        if (!candidatos.length) return of([] as SlotDia[]);
        return forkJoin(
          candidatos.map((j) => this.janelasApi.obterPorId(j.id).pipe(catchError(() => of(null)))),
        ).pipe(
          map((detalhes) => {
            const bruto: SlotDia[] = [];
            for (const d of detalhes) {
              if (!d || !janelaAplicaNoDia(d, data)) continue;
              if (d.modalidade !== m && d.modalidade !== 3) continue;
              bruto.push(...slotsFromJanelaDetalhe(d));
            }
            return agregarSlotsCapacidade(bruto);
          }),
        );
      }),
      catchError(() => of([] as SlotDia[])),
    );
  }

  // ─── Filtros / paginação ──────────────────────────────────────────────
  buscar(): void {
    this.filtroTexto.set(this.buscaDigitada());
    this.pageIndex.set(0);
  }

  setFiltroModalidade(v: Modalidade | 'todas'): void {
    this.filtroModalidade.set(v);
    this.pageIndex.set(0);
  }

  setFiltroStatus(v: FiltroStatus): void {
    this.filtroStatus.set(v);
    this.pageIndex.set(0);
  }

  limparFiltros(): void {
    this.buscaDigitada.set('');
    this.filtroTexto.set('');
    this.filtroModalidade.set('todas');
    this.filtroStatus.set('ativa');
    this.pageIndex.set(0);
  }

  onPage(e: PageEvent): void {
    this.pageIndex.set(e.pageIndex);
    this.pageSize.set(e.pageSize);
  }

  private ajustarPagina(): void {
    const ultima = Math.max(0, Math.ceil(this.grupos().length / this.pageSize()) - 1);
    if (this.pageIndex() > ultima) this.pageIndex.set(ultima);
  }

  alternarGrupo(id: string): void {
    this.abertos.update((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  expandirPagina(): void {
    this.abertos.set(new Set(this.gruposPagina().map((g) => g.id)));
  }

  recolherTodos(): void {
    this.abertos.set(new Set());
  }

  // ─── Modal ────────────────────────────────────────────────────────────
  async abrirFormulario(data: Omit<DestinacaoFormData, 'reservas'>): Promise<void> {
    if (!this.podeGerenciar()) return;
    const ref = this.dialog.open<
      DestinacaoFormDialogComponent,
      DestinacaoFormData,
      DestinacaoFormResult
    >(DestinacaoFormDialogComponent, {
      ...DESTINACAO_DIALOG_CONFIG,
      data: { ...data, reservas: this.reservas() },
    });
    const res = await firstValueFrom(ref.afterClosed());
    if (!res) return;

    if (res.gravadas) {
      const msg =
        data.modo === 'editar'
          ? 'Destinação atualizada.'
          : `${this.plural(res.gravadas, 'horário gravado', 'horários gravados')}.`;
      if (res.falhas) {
        this.toast.warning(
          `${msg} ${this.plural(res.falhas, 'horário falhou', 'horários falharam')} — confira a lista.`,
        );
      } else {
        this.toast.success(msg);
      }
    } else if (res.falhas) {
      this.toast.error('Nada foi gravado. Tente novamente.');
    }
    // Abre o grupo afetado para o usuário ver o resultado.
    this.abertos.update((s) => new Set([...s, ...res.grupos]));
    this.atualizar();
  }

  /** Chamado também pelo CTA "Nova destinação" do cabeçalho da página. */
  nova(g?: GrupoDestinacao): void {
    const transportadora =
      g && !g.avulso && g.transportadoraId ? { id: g.transportadoraId, nome: g.nome } : undefined;
    void this.abrirFormulario({ modo: 'criar', transportadora });
  }

  editar(d: Destinacao): void {
    void this.abrirFormulario({ modo: 'editar', destinacao: d });
  }

  duplicar(d: Destinacao): void {
    void this.abrirFormulario({ modo: 'duplicar', destinacao: d });
  }

  // ─── Ações dos menus ⋮ ────────────────────────────────────────────────
  async alternarPausa(d: Destinacao, item?: ItemDestinacao): Promise<void> {
    const atual = item ? item.status : d.status;
    const pausar = atual === 'ativa';
    const alvo = item
      ? `${d.transportadoraNome} · ${item.janela}`
      : `${d.transportadoraNome} · período inteiro`;
    if (pausar) {
      const ok = await this.confirmar({
        titulo: item ? 'Pausar horário?' : 'Pausar período?',
        mensagem: `${alvo}: as vagas voltam para o saldo livre até reativar.`,
        confirmLabel: 'Pausar',
        confirmColor: 'primary',
      });
      if (!ok) return;
    }
    const alvos = item
      ? [item]
      : d.itens.filter((i) => (pausar ? i.status === 'ativa' : i.status !== 'ativa'));
    await this.executarEmLote(
      alvos.map((i) => i.id),
      (id) => this.api.alterarStatusReserva(id, !pausar),
      pausar ? 'Pausado.' : 'Reativado.',
    );
  }

  async pausarGrupo(g: GrupoDestinacao): Promise<void> {
    const ok = await this.confirmar({
      titulo: 'Pausar todas as destinações?',
      mensagem: `${g.nome}: ${this.plural(g.destinacoes.length, 'período', 'períodos')} serão pausados. As vagas voltam para o saldo livre.`,
      confirmLabel: 'Pausar todas',
      confirmColor: 'primary',
    });
    if (!ok) return;
    const ids = g.destinacoes.flatMap((d) =>
      d.itens.filter((i) => i.status === 'ativa').map((i) => i.id),
    );
    await this.executarEmLote(
      ids,
      (id) => this.api.alterarStatusReserva(id, false),
      'Destinações pausadas.',
    );
  }

  async excluir(d: Destinacao, item?: ItemDestinacao): Promise<void> {
    const ok = await this.confirmar({
      titulo: item ? 'Excluir horário?' : 'Excluir período?',
      mensagem: item
        ? `${d.transportadoraNome} · ${item.janela} (${this.plural(item.vagas, 'vaga', 'vagas')}/dia). Agendamentos já feitos não são afetados.`
        : `${d.transportadoraNome} · ${this.plural(d.itens.length, 'horário', 'horários')}. Agendamentos já feitos não são afetados. Essa ação não pode ser desfeita.`,
      confirmLabel: 'Excluir',
      confirmColor: 'warn',
    });
    if (!ok) return;
    const ids = item ? [item.id] : d.itens.map((i) => i.id);
    await this.executarEmLote(ids, (id) => this.api.inativarReserva(id), 'Excluído.');
  }

  /** Aplica a ação em sequência e recarrega; avisa se algum horário falhou. */
  private async executarEmLote(
    ids: number[],
    acao: (id: number) => Observable<boolean>,
    sucesso: string,
  ): Promise<void> {
    if (!ids.length || this.ocupado()) return;
    this.ocupado.set(true);
    try {
      const resultados = await firstValueFrom(
        from(ids).pipe(
          concatMap((id) => acao(id).pipe(catchError(() => of(false)))),
          toArray(),
        ),
      );
      const falhas = resultados.filter((ok) => !ok).length;
      if (!falhas) this.toast.success(sucesso);
      else if (falhas < ids.length)
        this.toast.warning(
          `${this.plural(falhas, 'horário não foi atualizado', 'horários não foram atualizados')}.`,
        );
      else this.toast.error('Não foi possível concluir a ação.');
    } finally {
      this.ocupado.set(false);
      this.atualizar();
    }
  }

  private confirmar(data: CadastroConfirmDialogData): Promise<boolean> {
    const ref = this.dialog.open(CadastroConfirmDialogComponent, {
      data,
      width: '420px',
      maxWidth: '96vw',
      autoFocus: 'dialog',
      panelClass: 'cad-confirm-dialog-panel',
    });
    return firstValueFrom(ref.afterClosed()).then((r) => r === true);
  }
}
