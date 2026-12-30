import { DatePipe, DecimalPipe, formatDate, formatNumber } from '@angular/common';
import { Component, LOCALE_ID, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef } from 'ag-grid-community';
import {
  NgApexchartsModule,
  type ApexAxisChartSeries,
  type ApexChart,
  type ApexNonAxisChartSeries,
  type ApexPlotOptions,
  type ApexXAxis,
} from 'ng-apexcharts';
import { forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import type { ApiError } from '../../../../core/api/models';
import {
  GTS_GRID_DEFAULT_COL_DEF,
  GTS_GRID_SERVER_COL_DEF,
  gtsDash,
  gtsGridOptions,
  gtsPillColumn,
  gtsServerPagedGridOptions,
  injectGtsGridTheme,
  type GtsPillTone,
} from '../../../../shared/grid';
import {
  STATUS_ERRO_OPCOES,
  StatusErroSistema,
  rotuloStatusErro,
  type ErroSistema,
  type ErroSistemaDashboard,
  type ErroSistemaDetalhe,
  type ErroSistemaFiltro,
  type ErroSistemaOcorrencia,
} from '../../models/erro-sistema.models';
import { ErroSistemaApiService } from '../../services/erro-sistema-api.service';
import { criarTemaGraficos } from '../banco-dados-page/abas/bd-grafico-tema';
import {
  PeriodoDataPickerComponent,
  type PeriodoDataSelecionado,
} from '../../../../shared/ui/periodo-data-picker/periodo-data-picker.component';
import { BARRA_FILTROS } from '../../../../shared/ui/barra-filtros';

const TAMANHO_PAGINA = 25;
const DIAS_PADRAO = 30;

const CORES_STATUS: Record<string, string> = {
  Novo: '#ef4444',
  Analisando: '#f59e0b',
  Resolvido: '#22c55e',
  Ignorado: '#94a3b8',
};

const TOM_STATUS: Record<StatusErroSistema, GtsPillTone> = {
  [StatusErroSistema.Novo]: 'danger',
  [StatusErroSistema.Analisando]: 'warning',
  [StatusErroSistema.Resolvido]: 'success',
  [StatusErroSistema.Ignorado]: 'neutral',
};

/** Gerenciamento → Monitor de erros: dashboard, lista, detalhe e relatório PDF. */
@Component({
  selector: 'app-erros-page',
  standalone: true,
  imports: [BARRA_FILTROS, PeriodoDataPickerComponent, DatePipe, DecimalPipe, FormsModule, MatSnackBarModule, NgApexchartsModule, AgGridAngular],
  templateUrl: './erros-page.component.html',
  styleUrls: ['./erros-page.component.scss'],
})
export class ErrosPageComponent implements OnInit {
  private readonly api = inject(ErroSistemaApiService);
  private readonly snack = inject(MatSnackBar);
  private readonly locale = inject(LOCALE_ID);
  readonly tema = criarTemaGraficos();

  readonly statusOpcoes = STATUS_ERRO_OPCOES;
  readonly rotuloStatus = rotuloStatusErro;

  // Filtro
  dataInicio = isoData(diasAtras(DIAS_PADRAO - 1));
  dataFim = isoData(new Date());
  status: StatusErroSistema | null = null;
  codExportacao = '';
  texto = '';

  readonly loading = signal(true);
  readonly exportando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly dashboard = signal<ErroSistemaDashboard | null>(null);
  readonly itens = signal<ErroSistema[]>([]);
  readonly total = signal(0);
  readonly pagina = signal(1);

  // Detalhe
  readonly detalhe = signal<ErroSistemaDetalhe | null>(null);
  readonly carregandoDetalhe = signal(false);
  readonly salvandoStatus = signal(false);
  novoStatus: StatusErroSistema = StatusErroSistema.Analisando;
  observacao = '';

  /* ---------- Grades padrão (shared/grid) ---------- */
  readonly gridTheme = injectGtsGridTheme();
  /** Lista paginada pela API (rodapé Anterior/Próxima continua no controle). */
  readonly defaultColDef = GTS_GRID_SERVER_COL_DEF;
  readonly ocorrenciasColDef = GTS_GRID_DEFAULT_COL_DEF;

  readonly columnDefs: ColDef<ErroSistema>[] = [
    gtsPillColumn<ErroSistema>(
      'Status',
      (e) => ({ label: rotuloStatusErro(e.status), tone: TOM_STATUS[e.status] ?? 'neutral' }),
      { colId: 'status', width: 125, minWidth: 115 },
    ),
    {
      headerName: 'Tipo',
      field: 'tipoExcecao',
      flex: 1,
      minWidth: 150,
      cellClass: 'gts-grid__key',
      valueFormatter: (p) => gtsDash(this.nomeCurto(p.value as string)),
      tooltipField: 'tipoExcecao',
    },
    {
      headerName: 'Mensagem',
      field: 'mensagem',
      flex: 2.2,
      minWidth: 240,
      cellClass: ['gts-grid__mono', 'gts-grid__muted'],
      valueFormatter: (p) => this.resumir(p.value as string, 110),
      tooltipField: 'mensagem',
    },
    {
      headerName: 'Rota',
      colId: 'rota',
      flex: 1.4,
      minWidth: 180,
      cellClass: ['gts-grid__mono', 'gts-grid__muted'],
      valueGetter: (p) =>
        p.data ? [p.data.metodo, this.resumir(p.data.rota, 50)].filter(Boolean).join(' ') : '',
      tooltipValueGetter: (p) => p.data?.rota || null,
    },
    {
      headerName: 'No período',
      field: 'ocorrenciasPeriodo',
      width: 115,
      minWidth: 105,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueFormatter: (p) => this.numero(p.value as number),
    },
    {
      headerName: 'Total',
      field: 'ocorrencias',
      width: 100,
      minWidth: 90,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueFormatter: (p) => this.numero(p.value as number),
    },
    {
      headerName: 'Última',
      field: 'ultimaOcorrencia',
      width: 145,
      minWidth: 135,
      valueFormatter: (p) => this.dataHora(p.value as string, 'dd/MM/yyyy HH:mm'),
    },
  ];

  readonly gridOptions = gtsServerPagedGridOptions<ErroSistema>(
    { emptyMessage: 'Nenhum erro registrado no período.' },
    {
      getRowId: (p) => String(p.data.id),
      rowClass: 'erros-linha',
      // Linha clicável abre o painel de detalhe; Enter faz o mesmo com a célula focada.
      suppressCellFocus: false,
      onRowClicked: (e) => {
        if (e.data) this.abrirDetalhe(e.data);
      },
      onCellKeyDown: (e) => {
        if ((e.event as KeyboardEvent | null)?.key === 'Enter' && e.data) this.abrirDetalhe(e.data);
      },
    },
  );

  readonly ocorrenciasColumnDefs: ColDef<ErroSistemaOcorrencia>[] = [
    {
      headerName: 'Data',
      field: 'dataOcorrencia',
      width: 160,
      minWidth: 150,
      valueFormatter: (p) => this.dataHora(p.value as string, 'dd/MM/yyyy HH:mm:ss'),
    },
    {
      headerName: 'Estacionamento',
      field: 'codExportacao',
      flex: 1,
      minWidth: 130,
      cellClass: 'gts-grid__key',
      valueFormatter: (p) => gtsDash(p.value),
    },
    {
      headerName: 'Usuário',
      field: 'usuarioId',
      width: 100,
      minWidth: 90,
      valueFormatter: (p) => (p.value ? '#' + p.value : '—'),
    },
    {
      headerName: 'TraceId',
      field: 'traceId',
      flex: 1.4,
      minWidth: 160,
      cellClass: 'gts-grid__mono',
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'traceId',
    },
  ];

  readonly ocorrenciasGridOptions = gtsGridOptions<ErroSistemaOcorrencia>(
    { emptyMessage: 'Nenhuma ocorrência registrada.' },
    { pagination: false, domLayout: 'autoHeight' },
  );

  readonly totalPaginas = computed(() => Math.max(1, Math.ceil(this.total() / TAMANHO_PAGINA)));

  // Gráfico: ocorrências por dia
  readonly chartDia = computed<ApexChart>(() => ({
    type: 'area',
    height: 240,
    toolbar: { show: false },
    zoom: { enabled: false },
    fontFamily: 'inherit',
    foreColor: this.tema.eixo(),
    background: 'transparent',
  }));
  readonly serieDia = computed<ApexAxisChartSeries>(() => [
    { name: 'Ocorrências', data: (this.dashboard()?.ocorrenciasPorDia ?? []).map((d) => d.quantidade), color: '#ef4444' },
  ]);
  readonly eixoDia = computed<ApexXAxis>(() => ({
    categories: (this.dashboard()?.ocorrenciasPorDia ?? []).map((d) => formatarDiaMes(d.dia)),
    tickAmount: 10,
  }));

  // Gráfico: por status (rosca)
  readonly chartStatus = computed<ApexChart>(() => ({
    type: 'donut',
    height: 240,
    fontFamily: 'inherit',
    foreColor: this.tema.eixo(),
    background: 'transparent',
  }));
  readonly rotulosStatus = computed(() => (this.dashboard()?.porStatus ?? []).map((s) => rotuloStatusErro(s.chave)));
  readonly serieStatus = computed<ApexNonAxisChartSeries>(() => (this.dashboard()?.porStatus ?? []).map((s) => s.quantidade));
  readonly coresStatus = computed(() => this.rotulosStatus().map((r) => CORES_STATUS[r] ?? '#3b82f6'));

  // Gráfico: por estacionamento / rota (barras horizontais)
  readonly barrasHorizontais: ApexPlotOptions = { bar: { horizontal: true, borderRadius: 3, barHeight: '65%' } };
  readonly chartBarras = computed<ApexChart>(() => ({
    type: 'bar',
    height: 260,
    toolbar: { show: false },
    fontFamily: 'inherit',
    foreColor: this.tema.eixo(),
    background: 'transparent',
  }));
  readonly serieEstacionamento = computed<ApexAxisChartSeries>(() => [
    { name: 'Ocorrências', data: (this.dashboard()?.porEstacionamento ?? []).map((x) => x.quantidade), color: '#3b82f6' },
  ]);
  readonly eixoEstacionamento = computed<ApexXAxis>(() => ({
    categories: (this.dashboard()?.porEstacionamento ?? []).map((x) => x.chave),
  }));
  readonly serieRota = computed<ApexAxisChartSeries>(() => [
    { name: 'Ocorrências', data: (this.dashboard()?.porRota ?? []).map((x) => x.quantidade), color: '#a855f7' },
  ]);
  readonly eixoRota = computed<ApexXAxis>(() => ({
    categories: (this.dashboard()?.porRota ?? []).map((x) => resumir(x.chave, 40)),
  }));

  ngOnInit(): void {
    this.carregar();
  }

  aplicarFiltro(): void {
    this.pagina.set(1);
    this.carregar();
  }

  onPeriodo(p: PeriodoDataSelecionado): void {
    this.dataInicio = p.dataInicial;
    this.dataFim = p.dataFinal;
  }

  carregar(): void {
    this.loading.set(true);
    this.erro.set(null);
    const filtro = this.montarFiltro();

    forkJoin({
      dashboard: this.api.dashboard(filtro),
      lista: this.api.listar({ ...filtro, pagina: this.pagina(), tamanho: TAMANHO_PAGINA }),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ dashboard, lista }) => {
          this.dashboard.set(dashboard);
          this.itens.set(lista.itens ?? []);
          this.total.set(lista.total ?? 0);
        },
        error: (err: ApiError) => {
          this.erro.set(err?.message ?? 'Não foi possível carregar o monitor de erros.');
          this.dashboard.set(null);
          this.itens.set([]);
          this.total.set(0);
        },
      });
  }

  carregarPagina(pagina: number): void {
    if (pagina < 1 || pagina > this.totalPaginas() || this.loading()) return;
    this.pagina.set(pagina);
    this.api.listar({ ...this.montarFiltro(), pagina, tamanho: TAMANHO_PAGINA }).subscribe({
      next: (lista) => {
        this.itens.set(lista.itens ?? []);
        this.total.set(lista.total ?? 0);
      },
      error: (err: ApiError) => this.snack.open(err?.message ?? 'Falha ao carregar a página.', 'Fechar', { duration: 5000 }),
    });
  }

  abrirDetalhe(item: ErroSistema): void {
    this.carregandoDetalhe.set(true);
    this.detalhe.set(null);
    this.api
      .obter(item.id)
      .pipe(finalize(() => this.carregandoDetalhe.set(false)))
      .subscribe({
        next: (d) => {
          this.detalhe.set(d);
          this.novoStatus = d?.status ?? StatusErroSistema.Analisando;
          this.observacao = d?.observacao ?? '';
        },
        error: (err: ApiError) => this.snack.open(err?.message ?? 'Falha ao abrir o erro.', 'Fechar', { duration: 5000 }),
      });
  }

  fecharDetalhe(): void {
    this.detalhe.set(null);
  }

  salvarStatus(): void {
    const d = this.detalhe();
    if (!d || this.salvandoStatus()) return;
    this.salvandoStatus.set(true);
    this.api
      .atualizarStatus(d.id, { status: Number(this.novoStatus), observacao: this.observacao.trim() || null })
      .pipe(finalize(() => this.salvandoStatus.set(false)))
      .subscribe({
        next: () => {
          this.snack.open('Status atualizado.', 'Fechar', { duration: 3000 });
          this.detalhe.set(null);
          this.carregar();
        },
        error: (err: ApiError) => this.snack.open(err?.message ?? 'Falha ao atualizar o status.', 'Fechar', { duration: 5000 }),
      });
  }

  baixarPdf(): void {
    if (this.exportando()) return;
    this.exportando.set(true);
    this.api
      .baixarPdf(this.montarFiltro())
      .pipe(finalize(() => this.exportando.set(false)))
      .subscribe({
        next: (blob) => baixarArquivo(blob, `relatorio-erros-${this.dataInicio}_${this.dataFim}.pdf`),
        error: () => this.snack.open('Falha ao gerar o PDF.', 'Fechar', { duration: 5000 }),
      });
  }

  copiar(texto: string | null | undefined): void {
    if (!texto) return;
    navigator.clipboard?.writeText(texto).then(
      () => this.snack.open('Copiado.', 'Fechar', { duration: 2000 }),
      () => this.snack.open('Não foi possível copiar.', 'Fechar', { duration: 3000 })
    );
  }

  classeStatus(status: StatusErroSistema): string {
    return `status-chip status-chip--${rotuloStatusErro(status).toLowerCase()}`;
  }

  resumir(texto: string | null | undefined, max = 120): string {
    return resumir(texto, max);
  }

  private numero(v: number | null | undefined): string {
    return v == null ? '—' : formatNumber(v, this.locale);
  }

  private dataHora(v: string | null | undefined, formato: string): string {
    return v ? formatDate(v, formato, this.locale) : '—';
  }

  nomeCurto(tipo: string | null | undefined): string {
    const t = String(tipo ?? '');
    const i = t.lastIndexOf('.');
    return i >= 0 ? t.slice(i + 1) : t;
  }

  private montarFiltro(): ErroSistemaFiltro {
    return {
      dataInicio: this.dataInicio || null,
      dataFim: this.dataFim || null,
      status: this.status ?? null,
      codExportacao: this.codExportacao.trim() || null,
      texto: this.texto.trim() || null,
    };
  }
}

function diasAtras(dias: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return d;
}

function isoData(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function formatarDiaMes(iso: string): string {
  const [, mes, dia] = String(iso).slice(0, 10).split('-');
  return dia && mes ? `${dia}/${mes}` : iso;
}

function resumir(texto: string | null | undefined, max: number): string {
  const t = String(texto ?? '').trim();
  if (!t) return '—';
  return t.length <= max ? t : `${t.slice(0, max)}…`;
}

function baixarArquivo(blob: Blob, nome: string): void {
  const arquivo = blob.type ? blob : new Blob([blob], { type: 'application/pdf' });
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}
