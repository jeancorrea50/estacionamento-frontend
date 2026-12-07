import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
  AMBIENTE_LABEL,
  type AbaBancoDados,
  type BancoDadosConexao,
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
  imports: [DatePipe, NgApexchartsModule],
  templateUrl: './bd-visao-geral.component.html',
  styleUrls: ['./bd-abas.scss', './bd-visao-geral.component.scss'],
})
export class BdVisaoGeralComponent {
  private readonly api = inject(BancoDadosConexaoService);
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
