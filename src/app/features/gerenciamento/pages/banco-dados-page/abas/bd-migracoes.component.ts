import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NgApexchartsModule } from 'ng-apexcharts';
import type { ApexChart, ApexNonAxisChartSeries } from 'ng-apexcharts';
import { Subject, catchError, finalize, of, switchMap, tap } from 'rxjs';

import { ToastService } from '../../../../../core/api/services/toast.service';
import {
  AMBIENTE_LABEL,
  STATUS_MIGRATION_LABEL,
  type AmbienteBancoDados,
  type BancoDadosConexao,
  type MigracoesBanco,
  type PainelMigracoes,
} from '../../../models/banco-dados-conexao.models';
import { BancoDadosConexaoService } from '../../../services/banco-dados-conexao.service';
import {
  descreverMigration,
  historicoMigracoes,
  percentual,
  resumirMigracoes,
  situacaoMigracao,
  type SituacaoMigracao,
} from '../../../services/banco-dados-painel.util';
import { BD_CORES, criarTemaGraficos } from './bd-grafico-tema';

const SITUACAO_LABEL: Record<SituacaoMigracao, string> = {
  'em-dia': 'Em dia',
  pendente: 'Pendente',
  erro: 'Com erro',
  inativo: 'Inativo',
};

const SITUACAO_BADGE: Record<SituacaoMigracao, string> = {
  'em-dia': 'ok',
  pendente: 'atencao',
  erro: 'critico',
  inativo: 'neutro',
};

/** Aba "Migrations": situação de cada banco, aplicação e histórico. */
@Component({
  selector: 'app-bd-migracoes',
  standalone: true,
  imports: [DatePipe, FormsModule, NgApexchartsModule],
  templateUrl: './bd-migracoes.component.html',
  styleUrls: ['./bd-abas.scss', './bd-migracoes.component.scss'],
})
export class BdMigracoesComponent {
  private readonly api = inject(BancoDadosConexaoService);
  private readonly toast = inject(ToastService);
  readonly tema = criarTemaGraficos();

  readonly conexoes = input<BancoDadosConexao[]>([]);
  /** Avisa a página para recarregar a lista de conexões (histórico vem dela). */
  readonly alterado = output<void>();

  readonly carregando = signal(true);
  readonly erro = signal<string | null>(null);
  readonly painel = signal<PainelMigracoes | null>(null);
  readonly migrandoId = signal<number | null>(null);
  readonly migrandoTodos = signal(false);
  readonly expandidoId = signal<number | null>(null);

  readonly filtroAmbiente = signal<AmbienteBancoDados | 0>(0);
  readonly filtroTexto = signal('');
  readonly somenteProblemas = signal(false);

  private readonly recarregar$ = new Subject<void>();

  readonly ambienteLabel = AMBIENTE_LABEL;
  readonly statusLabel = STATUS_MIGRATION_LABEL;
  readonly situacaoLabel = SITUACAO_LABEL;
  readonly descrever = descreverMigration;

  readonly resumo = computed(() => resumirMigracoes(this.painel()));
  readonly total = computed(() => this.painel()?.totalMigrationsGts ?? 0);

  readonly perfis = computed(() => {
    const texto = this.filtroTexto().trim().toLowerCase();
    const amb = this.filtroAmbiente();
    return (this.painel()?.perfis ?? []).filter((p) => {
      if (amb && p.ambiente !== amb) return false;
      if (this.somenteProblemas() && situacaoMigracao(p) === 'em-dia') return false;
      if (!texto) return true;
      return [p.nome, p.host, p.nomeBanco].some((v) => String(v ?? '').toLowerCase().includes(texto));
    });
  });

  readonly historico = computed(() => historicoMigracoes(this.conexoes(), 40));

  /* ---------- gráfico ---------- */
  readonly chartDonut = computed<ApexChart>(() => ({
    type: 'donut',
    height: 230,
    fontFamily: 'inherit',
    foreColor: this.tema.eixo(),
    background: 'transparent',
  }));

  readonly donutSeries = computed<ApexNonAxisChartSeries>(() => {
    const r = this.resumo();
    return [r.emDia, r.pendentes, r.erro, r.inativos];
  });

  readonly donutLabels = ['Em dia', 'Pendentes', 'Com erro', 'Inativos'];
  readonly donutCores = [BD_CORES.ok, BD_CORES.atencao, BD_CORES.critico, BD_CORES.livre];
  readonly legenda = computed(() => ({ position: 'bottom' as const, labels: { colors: this.tema.eixo() } }));

  constructor() {
    this.recarregar$
      .pipe(
        tap(() => {
          this.carregando.set(true);
          this.erro.set(null);
        }),
        switchMap(() =>
          this.api.painelMigracoes().pipe(
            catchError((err: { message?: string }) => {
              this.erro.set(err?.message || 'Não foi possível ler as migrations.');
              return of(null);
            })
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((p) => {
        this.carregando.set(false);
        if (p) this.painel.set(p);
      });
    this.recarregar$.next();
  }

  recarregar(): void {
    this.recarregar$.next();
  }

  situacao(item: MigracoesBanco): SituacaoMigracao {
    return situacaoMigracao(item);
  }

  badge(item: MigracoesBanco): string {
    return `bd-badge bd-badge--${SITUACAO_BADGE[situacaoMigracao(item)]}`;
  }

  progresso(item: MigracoesBanco): number {
    return percentual(item.aplicadas, item.aplicadas + item.pendentes.length);
  }

  alternar(item: MigracoesBanco): void {
    const id = item.bancoDadosConexaoId ?? -1;
    this.expandidoId.update((atual) => (atual === id ? null : id));
  }

  migrar(item: MigracoesBanco): void {
    const id = item.bancoDadosConexaoId;
    if (!id || this.migrandoId() !== null || this.migrandoTodos()) return;
    this.migrandoId.set(id);
    this.api
      .migrar(id)
      .pipe(finalize(() => this.migrandoId.set(null)))
      .subscribe({
        next: (r) => {
          if (r.sucesso) this.toast.success(r.mensagem || `Migrations aplicadas em ${item.nome}.`);
          else this.toast.error(r.mensagem || `Falha ao migrar ${item.nome}.`);
          this.recarregar();
          this.alterado.emit();
        },
        error: (err: { message?: string }) => this.toast.error(err?.message || `Falha ao migrar ${item.nome}.`),
      });
  }

  migrarTodos(): void {
    if (this.migrandoTodos() || this.migrandoId() !== null) return;
    const amb = this.filtroAmbiente() || null;
    this.migrandoTodos.set(true);
    this.api
      .migrarTodos(amb)
      .pipe(finalize(() => this.migrandoTodos.set(false)))
      .subscribe({
        next: (r) => {
          const d = (r.data ?? {}) as { sucesso?: number; falha?: number; total?: number };
          const resumo = d.total != null ? ` ${d.sucesso ?? 0}/${d.total} com sucesso, ${d.falha ?? 0} falha(s).` : '';
          if (r.sucesso && !d.falha) this.toast.success(`Migrations aplicadas.${resumo}`);
          else this.toast.warning(`Lote terminou com falhas.${resumo}`);
          this.recarregar();
          this.alterado.emit();
        },
        error: (err: { message?: string }) => this.toast.error(err?.message || 'Falha ao aplicar as migrations.'),
      });
  }

  onAmbiente(valor: string): void {
    this.filtroAmbiente.set((Number(valor) || 0) as AmbienteBancoDados | 0);
  }
}
