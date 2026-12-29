import { DatePipe, formatDate } from '@angular/common';
import { Component, LOCALE_ID, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';
import { NgApexchartsModule } from 'ng-apexcharts';
import type {
  ApexAxisChartSeries,
  ApexChart,
  ApexNonAxisChartSeries,
  ApexPlotOptions,
  ApexXAxis,
} from 'ng-apexcharts';
import { Subject, catchError, forkJoin, of, switchMap, tap } from 'rxjs';

import {
  GTS_GRID_DEFAULT_COL_DEF,
  gtsEscapeHtml,
  gtsGridOptions,
  injectGtsGridTheme,
} from '../../../../../shared/grid';
import {
  AMBIENTE_LABEL,
  type AbaBancoDados,
  type BancoDadosConexao,
  type BancoServidor,
  type PainelMigracoes,
  type ServidorBancoDados,
} from '../../../models/banco-dados-conexao.models';
import { BancoDadosConexaoService } from '../../../services/banco-dados-conexao.service';
import {
  conexoesPorAmbiente,
  formatarBytes,
  formatarMb,
  nivelUso,
  percentual,
  resumirMigracoes,
  resumirServidores,
  rotuloServidor,
} from '../../../services/banco-dados-painel.util';
import { BD_CORES, corNivel, criarTemaGraficos } from './bd-grafico-tema';

interface CartaoServidor {
  servidor: ServidorBancoDados;
  rotulo: string;
  discoTotal: number;
  discoLivre: number;
  discoPct: number;
  memoriaPct: number;
  totalMb: number;
}

/** Aba "Visão geral": indicadores, capacidade de cada servidor e tamanho dos bancos. */
@Component({
  selector: 'app-bd-visao-geral',
  standalone: true,
  imports: [DatePipe, NgApexchartsModule, AgGridAngular],
  templateUrl: './bd-visao-geral.component.html',
  styleUrls: ['./bd-abas.scss', './bd-visao-geral.component.scss'],
})
export class BdVisaoGeralComponent {
  private readonly api = inject(BancoDadosConexaoService);
  private readonly locale = inject(LOCALE_ID);
  readonly tema = criarTemaGraficos();

  readonly conexoes = input<BancoDadosConexao[]>([]);
  readonly irPara = output<AbaBancoDados>();

  readonly carregando = signal(true);
  readonly servidores = signal<ServidorBancoDados[]>([]);
  readonly migracoes = signal<PainelMigracoes | null>(null);
  readonly erro = signal<string | null>(null);
  readonly atualizadoEm = signal<Date | null>(null);

  private readonly recarregar$ = new Subject<void>();

  readonly formatarBytes = formatarBytes;
  readonly formatarMb = formatarMb;
  readonly nivelUso = nivelUso;

  readonly resumo = computed(() => resumirServidores(this.servidores()));
  readonly resumoMig = computed(() => resumirMigracoes(this.migracoes()));
  readonly porAmbiente = computed(() => conexoesPorAmbiente(this.conexoes()));
  readonly estacionamentos = computed(() =>
    this.conexoes().reduce((t, c) => t + (c.quantidadeEstacionamentos ?? c.estacionamentos?.length ?? 0), 0)
  );
  readonly conexoesAtivas = computed(() => this.conexoes().filter((c) => c.ativo).length);
  readonly discoPct = computed(() => {
    const r = this.resumo();
    return percentual(r.discoTotalBytes - r.discoLivreBytes, r.discoTotalBytes);
  });
  readonly ambientes = [1, 2, 3] as const;
  readonly ambienteLabel = AMBIENTE_LABEL;

  readonly cartoes = computed<CartaoServidor[]>(() =>
    this.servidores().map((s) => {
      const discoTotal = s.volumes.reduce((t, v) => t + v.totalBytes, 0);
      const discoLivre = s.volumes.reduce((t, v) => t + v.livreBytes, 0);
      const memTotal = Number(s.memoriaTotalMb ?? 0);
      const memLivre = Number(s.memoriaDisponivelMb ?? 0);
      return {
        servidor: s,
        rotulo: rotuloServidor(s),
        discoTotal,
        discoLivre,
        discoPct: percentual(discoTotal - discoLivre, discoTotal),
        memoriaPct: percentual(memTotal - memLivre, memTotal),
        totalMb: s.bancos.reduce((t, b) => t + Number(b.dadosMb) + Number(b.logMb), 0),
      };
    })
  );

  /* ---------- gráficos ---------- */

  readonly chartGauge = computed<ApexChart>(() => ({
    type: 'radialBar',
    height: 190,
    fontFamily: 'inherit',
    foreColor: this.tema.eixo(),
    background: 'transparent',
    sparkline: { enabled: true },
  }));

  readonly gaugeOptions = computed<ApexPlotOptions>(() => ({
    radialBar: {
      startAngle: -120,
      endAngle: 120,
      hollow: { size: '62%' },
      track: { background: this.tema.grade(), strokeWidth: '100%' },
      dataLabels: {
        name: { offsetY: 22, fontSize: '12px', color: this.tema.eixo() },
        value: { offsetY: -12, fontSize: '22px', fontWeight: 700, formatter: (v: number) => `${Math.round(v)}%` },
      },
    },
  }));

  gaugeSeries(pct: number): ApexNonAxisChartSeries {
    return [pct];
  }

  gaugeCor(pct: number): string[] {
    return [corNivel(nivelUso(pct))];
  }

  /** Top 15 bancos por tamanho (dados + log), de todos os servidores. */
  private readonly topBancos = computed(() => {
    const varios = this.servidores().length > 1;
    return this.servidores()
      .flatMap((s) =>
        s.bancos.map((b) => ({
          rotulo: varios ? `${b.nome} · ${s.host}` : b.nome,
          dados: Number(b.dadosMb) || 0,
          log: Number(b.logMb) || 0,
        }))
      )
      .sort((a, b) => b.dados + b.log - (a.dados + a.log))
      .slice(0, 15);
  });

  readonly chartBancos = computed<ApexChart>(() => ({
    type: 'bar',
    height: Math.max(220, this.topBancos().length * 30 + 70),
    stacked: true,
    toolbar: { show: false },
    fontFamily: 'inherit',
    foreColor: this.tema.eixo(),
    background: 'transparent',
  }));

  readonly bancosSeries = computed<ApexAxisChartSeries>(() => [
    { name: 'Dados', data: this.topBancos().map((b) => Math.round(b.dados * 10) / 10), color: BD_CORES.dados },
    { name: 'Log', data: this.topBancos().map((b) => Math.round(b.log * 10) / 10), color: BD_CORES.log },
  ]);

  readonly bancosXaxis = computed<ApexXAxis>(() => ({
    categories: this.topBancos().map((b) => b.rotulo),
    labels: { formatter: (v: string) => formatarMb(Number(v)) },
  }));

  readonly barrasHorizontais: ApexPlotOptions = { bar: { horizontal: true, borderRadius: 3, barHeight: '65%' } };

  readonly chartDisco = computed<ApexChart>(() => ({
    type: 'bar',
    height: 260,
    stacked: true,
    toolbar: { show: false },
    fontFamily: 'inherit',
    foreColor: this.tema.eixo(),
    background: 'transparent',
  }));

  private readonly comDisco = computed(() => this.cartoes().filter((c) => c.discoTotal > 0));

  readonly discoSeries = computed<ApexAxisChartSeries>(() => [
    { name: 'Usado', data: this.comDisco().map((c) => this.gb(c.discoTotal - c.discoLivre)), color: BD_CORES.atencao },
    { name: 'Livre', data: this.comDisco().map((c) => this.gb(c.discoLivre)), color: BD_CORES.ok },
  ]);

  readonly discoXaxis = computed<ApexXAxis>(() => ({ categories: this.comDisco().map((c) => c.rotulo) }));

  readonly barrasVerticais: ApexPlotOptions = { bar: { borderRadius: 4, columnWidth: '45%' } };

  readonly tooltipMb = computed(() => ({
    theme: this.tema.tooltip(),
    y: { formatter: (v: number) => formatarMb(v) },
  }));

  readonly tooltipGb = computed(() => ({
    theme: this.tema.tooltip(),
    y: { formatter: (v: number) => `${v.toLocaleString('pt-BR')} GB` },
  }));

  readonly legenda = computed(() => ({ position: 'top' as const, labels: { colors: this.tema.eixo() } }));
  readonly semRotulos = { enabled: false };

  /* ---------- Grade padrão (shared/grid): bancos de cada servidor ---------- */
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_DEFAULT_COL_DEF;

  readonly bancosColumnDefs: ColDef<BancoServidor>[] = [
    {
      headerName: 'Banco',
      field: 'nome',
      flex: 2,
      minWidth: 200,
      wrapText: true,
      autoHeight: true,
      tooltipValueGetter: (p) =>
        p.data ? [p.data.nome, p.data.perfilNome, p.data.estado].filter(Boolean).join(' · ') : null,
      cellRenderer: (p: ICellRendererParams<BancoServidor>) => {
        const b = p.data;
        if (!b) return '';
        const pill = (texto: string, tom: string) =>
          `<span class="gts-pill" data-tone="${tom}"><span class="gts-pill__dot"></span>${gtsEscapeHtml(texto)}</span>`;
        const extra = b.central
          ? pill('central', 'info')
          : b.perfilNome
            ? `<span class="gts-grid__muted">${gtsEscapeHtml(b.perfilNome)}</span>`
            : '';
        const estado = b.estado && b.estado !== 'ONLINE' ? pill(b.estado, 'danger') : '';
        return `<span class="gts-grid__icon-list"><span class="gts-grid__mono gts-grid__strong">${gtsEscapeHtml(b.nome)}</span>${extra}${estado}</span>`;
      },
    },
    {
      headerName: 'Tamanho',
      colId: 'tamanho',
      width: 120,
      minWidth: 110,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueGetter: (p) => (p.data ? p.data.dadosMb + p.data.logMb : null),
      valueFormatter: (p) => (p.value == null ? '—' : this.formatarMb(p.value as number)),
    },
    {
      headerName: 'Último backup',
      field: 'ultimoBackup',
      width: 140,
      minWidth: 130,
      valueFormatter: (p) =>
        p.value ? formatDate(p.value as string, 'dd/MM/yyyy HH:mm', this.locale) : 'nunca',
      cellClassRules: { 'gts-grid__muted': (p) => !p.value },
    },
  ];

  readonly bancosGridOptions = gtsGridOptions<BancoServidor>(
    { emptyMessage: 'Nenhum banco de usuário.' },
    { domLayout: 'autoHeight', getRowId: (p) => p.data.nome },
  );

  constructor() {
    this.recarregar$
      .pipe(
        tap(() => {
          this.carregando.set(true);
          this.erro.set(null);
        }),
        switchMap(() =>
          forkJoin({
            servidores: this.api.painelServidores(),
            migracoes: this.api.painelMigracoes().pipe(catchError(() => of(null))),
          }).pipe(
            catchError((err: { message?: string }) => {
              this.erro.set(err?.message || 'Não foi possível ler a capacidade dos servidores.');
              return of(null);
            })
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((r) => {
        this.carregando.set(false);
        if (!r) return;
        this.servidores.set(r.servidores);
        this.migracoes.set(r.migracoes);
        this.atualizadoEm.set(new Date());
      });
    this.recarregar$.next();
  }

  recarregar(): void {
    this.recarregar$.next();
  }

  private gb(bytes: number): number {
    return Math.round((bytes / 1024 ** 3) * 10) / 10;
  }
}
