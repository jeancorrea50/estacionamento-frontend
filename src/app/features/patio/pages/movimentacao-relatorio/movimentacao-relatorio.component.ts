import { CommonModule, formatDate } from '@angular/common';
import { Component, LOCALE_ID, OnInit, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, GridApi, GridReadyEvent } from 'ag-grid-community';
import { finalize } from 'rxjs/operators';

import {
  GTS_GRID_DEFAULT_COL_DEF,
  gtsDash,
  gtsGridOptions,
  gtsPillColumn,
  injectGtsGridTheme,
  type GtsPill,
} from '../../../../shared/grid';

import { AuthService } from '../../../../core/services/auth.service';
import {
  PeriodoDataPickerComponent,
  type PeriodoDataSelecionado,
} from '../../../../shared/ui/periodo-data-picker/periodo-data-picker.component';
import { TransportadoraService } from '../../../cadastro/services/transportadora.service';
import { formatPlacaDisplay } from '../../../cadastro/utils/placa-br';
import { EstacionamentoConfiguracaoService } from '../../../configuracoes/services/estacionamento-configuracao.service';
import {
  EntradaSaidaStatus,
  ENTRADA_SAIDA_STATUS_LABEL,
  parseEntradaSaidaStatus,
} from '../../../movimentos/models/entrada-saida.models';
import { MovimentacaoRelatorioPdfService } from '../../services/movimentacao-relatorio-pdf.service';
import { MovimentacaoRelatorioService } from '../../services/movimentacao-relatorio.service';
import type {
  MovimentacaoRelatorioFiltro,
  MovimentacaoRelatorioItem,
  MovimentacaoRelatorioResumo,
} from './movimentacao-relatorio.types';
import { modalidadeRecebimentoLabel } from '../../../financeiro/mappers/fatura.mapper';
import {
  formatarValorRelatorio,
  minutosPermanenciaRelatorio,
  rotuloPermanenciaRelatorio,
} from './movimentacao-relatorio-pdf.helpers';
import { RELATORIO_BOOL_OPCOES, RELATORIO_MOV_STATUS_OPCOES } from './movimentacao-relatorio.types';
import { gtsPlacaRenderer } from '../../../../shared/grid/gts-grid-placa.renderer';
import { BARRA_FILTROS } from '../../../../shared/ui/barra-filtros';

@Component({
  selector: 'app-movimentacao-relatorio',
  standalone: true,
  imports: [BARRA_FILTROS, CommonModule, FormsModule, MatSnackBarModule, AgGridAngular, PeriodoDataPickerComponent],
  templateUrl: './movimentacao-relatorio.component.html',
  styleUrls: ['./movimentacao-relatorio.component.scss'],
})
export class MovimentacaoRelatorioComponent implements OnInit {
  private readonly api = inject(MovimentacaoRelatorioService);
  private readonly pdfApi = inject(MovimentacaoRelatorioPdfService);
  private readonly configApi = inject(EstacionamentoConfiguracaoService);
  private readonly transportadoraApi = inject(TransportadoraService);
  private readonly auth = inject(AuthService);
  private readonly snack = inject(MatSnackBar);
  private readonly locale = inject(LOCALE_ID);

  readonly statusOpcoes = RELATORIO_MOV_STATUS_OPCOES;
  readonly boolOpcoes = RELATORIO_BOOL_OPCOES;

  readonly loading = signal(false);
  readonly exportando = signal(false);
  readonly jaBuscou = signal(false);
  readonly itens = signal<MovimentacaoRelatorioItem[]>([]);
  readonly resumo = signal<MovimentacaoRelatorioResumo>({
    quantidade: 0,
    qtdEntrada: 0,
    qtdSaida: 0,
    qtdSuspenso: 0,
    qtdAgendado: 0,
    qtdCancelado: 0,
    qtdFaturado: 0,
    qtdExcedente: 0,
  });
  readonly truncado = signal(false);
  readonly limiteAplicado = signal(0);
  /** Fuso do pátio (`EstacionamentoConfiguracao.timeZoneId`). Vazio usa o fuso do navegador. */
  readonly timeZoneId = signal<string | null>(null);
  /** UI: painel de filtros avançados (não altera contrato/API). */
  readonly filtrosAvancadosAbertos = signal(false);

  transportadoras: Array<{ id: number; label: string }> = [];

  /* ---------- Grade padrão (shared/grid) — lista inteira no cliente ---------- */
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_DEFAULT_COL_DEF;
  private gridApi: GridApi<MovimentacaoRelatorioItem> | null = null;
  readonly gridOptions = gtsGridOptions<MovimentacaoRelatorioItem>(
    { emptyMessage: 'Nenhuma movimentação encontrada com os filtros informados.', pageSize: 50 },
    {
      getRowId: (p) => String(p.data.id),
      onGridReady: (e: GridReadyEvent<MovimentacaoRelatorioItem>) => (this.gridApi = e.api),
    },
  );
  readonly columnDefs: ColDef<MovimentacaoRelatorioItem>[] = [
    {
      headerName: 'Placa',
      cellRenderer: gtsPlacaRenderer,
      colId: 'placa',
      width: 130,
      minWidth: 124,
      cellClass: 'gts-grid__key',
      cellClassRules: { 'rel-placa--excedente': (p) => !!p.data?.ehExcedente },
      valueGetter: (p) => (p.data ? this.formatarPlaca(p.data.placaVeiculo) : ''),
    },
    {
      headerName: 'Motorista',
      field: 'nomeMotorista',
      flex: 1.2,
      minWidth: 140,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'nomeMotorista',
    },
    {
      headerName: 'Transportadora',
      field: 'nomeTransportadora',
      flex: 1.2,
      minWidth: 140,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'nomeTransportadora',
    },
    gtsPillColumn<MovimentacaoRelatorioItem>('Status', (r) => this.pillStatus(r), { minWidth: 115 }),
    {
      headerName: 'Entrada',
      colId: 'entrada',
      width: 140,
      minWidth: 130,
      // Ordena pelo ISO (cronológico); exibe no fuso do pátio.
      valueGetter: (p) => p.data?.dataHoraEntrada ?? '',
      valueFormatter: (p) => gtsDash(this.formatarDataHora(p.value as string)),
    },
    {
      headerName: 'Saída',
      colId: 'saida',
      width: 140,
      minWidth: 130,
      valueGetter: (p) => p.data?.dataHoraSaida ?? '',
      valueFormatter: (p) => gtsDash(this.formatarDataHora(p.value as string)),
    },
    {
      headerName: 'Permanência',
      colId: 'permanencia',
      width: 125,
      minWidth: 115,
      cellClass: 'gts-grid__strong',
      // Ordena pelos minutos; exibe o rótulo formatado.
      valueGetter: (p) => (p.data ? minutosPermanenciaRelatorio(p.data) : null),
      valueFormatter: (p) => (p.data ? this.rotuloPermanencia(p.data) : '—'),
      tooltipValueGetter: (p) => (p.data ? this.rotuloPermanencia(p.data) : null),
    },
    gtsPillColumn<MovimentacaoRelatorioItem>('Faturado', (r) => this.pillSimNao(r.faturado, 'info'), {
      width: 110,
      minWidth: 100,
    }),
    gtsPillColumn<MovimentacaoRelatorioItem>('Avulso', (r) => this.pillSimNao(r.avulso, 'info'), {
      width: 105,
      minWidth: 95,
    }),
    gtsPillColumn<MovimentacaoRelatorioItem>('Excedente', (r) => this.pillSimNao(r.ehExcedente, 'warning'), {
      width: 115,
      minWidth: 105,
    }),
    {
      headerName: 'Pagamento',
      colId: 'pagamento',
      flex: 1,
      minWidth: 120,
      valueGetter: (p) => (p.data ? this.rotuloPagamento(p.data) : ''),
      valueFormatter: (p) => gtsDash(p.value),
      tooltipValueGetter: (p) => (p.value as string) || null,
    },
    {
      headerName: 'Valor',
      field: 'valor',
      width: 120,
      minWidth: 105,
      cellClass: 'gts-grid__num',
      headerClass: 'gts-grid__th-right',
      valueFormatter: (p) => this.formatarValor(p.value as number | null),
    },
  ];

  /** Datas da grade seguem o fuso do pátio, que chega depois da primeira renderização. */
  private readonly fusoGridEffect = effect(() => {
    this.timeZoneId();
    const api = this.gridApi;
    if (api && !api.isDestroyed()) api.refreshCells({ columns: ['entrada', 'saida'], force: true });
  });

  dataInicial = '';
  dataFinal = '';
  placa = '';
  transportadoraId: number | null = null;
  status: number | null = null;
  faturado: boolean | null = null;
  ehExcedente: boolean | null = null;
  avulso: boolean | null = null;
  descricao = '';

  ngOnInit(): void {
    this.definirPeriodoMesAtual();
    this.carregarTransportadoras();
    this.carregarFuso();
  }

  formatarPlaca(placa: string | null | undefined): string {
    return formatPlacaDisplay(placa) || '—';
  }

  formatarValor(valor: number | null | undefined): string {
    return formatarValorRelatorio(valor);
  }

  rotuloPagamento(item: MovimentacaoRelatorioItem): string {
    const desc = item.modalidadeRecebimentoDescricao?.trim();
    if (desc) return desc;
    return modalidadeRecebimentoLabel(item.modalidadeRecebimento);
  }

  /** Agendado/Cancelado → "—"; demais usam API ou entrada→saída/agora. */
  rotuloPermanencia(item: MovimentacaoRelatorioItem): string {
    return rotuloPermanenciaRelatorio(item);
  }

  rotuloStatus(item: MovimentacaoRelatorioItem): string {
    if (item.statusDescricao?.trim()) {
      const desc = item.statusDescricao.trim();
      return desc === 'Saida' ? 'Saída' : desc;
    }
    const parsed = parseEntradaSaidaStatus(item.status);
    if (parsed == null) return '—';
    const label = ENTRADA_SAIDA_STATUS_LABEL[parsed];
    return label === 'Saida' ? 'Saída' : label;
  }

  /** Mesmas cores semânticas da tela: Entrada verde, Suspenso âmbar, Agendado azul, Cancelado vermelho, Saída neutra. */
  pillStatus(item: MovimentacaoRelatorioItem): GtsPill | null {
    const label = this.rotuloStatus(item);
    if (label === '—') return null;
    const status = parseEntradaSaidaStatus(item.status);
    if (status === EntradaSaidaStatus.Entrada) return { label, tone: 'success' };
    if (status === EntradaSaidaStatus.Suspenso) return { label, tone: 'warning' };
    if (status === EntradaSaidaStatus.Agendado) return { label, tone: 'info' };
    if (status === EntradaSaidaStatus.Cancelado) return { label, tone: 'danger' };
    return { label, tone: 'neutral' };
  }

  private pillSimNao(valor: boolean, toneSim: GtsPill['tone']): GtsPill {
    return valor ? { label: 'Sim', tone: toneSim } : { label: 'Não', tone: 'neutral' };
  }

  /** Mesmo formato/fuso do `date` pipe usado antes na tabela. */
  private formatarDataHora(raw: string | null | undefined): string {
    if (!raw) return '';
    try {
      return formatDate(raw, 'dd/MM/yyyy HH:mm', this.locale, this.timeZoneId() || undefined);
    } catch {
      return '';
    }
  }

  onPeriodo(periodo: PeriodoDataSelecionado): void {
    this.dataInicial = periodo.ativo ? periodo.dataInicial : '';
    this.dataFinal = periodo.ativo ? periodo.dataFinal : '';
  }

  toggleFiltrosAvancados(): void {
    this.filtrosAvancadosAbertos.update((v) => !v);
  }

  /** Quantidade de filtros avançados preenchidos (badge do botão). */
  filtrosAvancadosAtivosCount(): number {
    let c = 0;
    if (this.status != null) c += 1;
    if (this.faturado != null) c += 1;
    if (this.ehExcedente != null) c += 1;
    if (this.avulso != null) c += 1;
    if (this.descricao.trim()) c += 1;
    return c;
  }

  limparFiltros(): void {
    this.definirPeriodoMesAtual();
    this.placa = '';
    this.transportadoraId = null;
    this.status = null;
    this.faturado = null;
    this.ehExcedente = null;
    this.avulso = null;
    this.descricao = '';
  }

  buscar(): void {
    if (this.auth.needsEstacionamentoSelection()) {
      this.snack.open('Selecione o estacionamento da sessão antes de consultar.', 'Fechar', { duration: 4000 });
      return;
    }

    this.loading.set(true);
    this.api
      .buscar(this.montarFiltro())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.itens.set(res.itens);
          this.resumo.set(res.resumo);
          this.truncado.set(res.truncado);
          this.limiteAplicado.set(res.limiteAplicado);
          this.jaBuscou.set(true);
        },
        error: (err: { message?: string } | unknown) => {
          const msg =
            err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
              ? err.message
              : 'Não foi possível carregar o relatório.';
          this.snack.open(msg, 'Fechar', { duration: 5000 });
        },
      });
  }

  imprimirPdf(): void {
    this.exportar('pdf');
  }

  exportarExcel(): void {
    this.exportar('excel');
  }

  private exportar(tipo: 'pdf' | 'excel'): void {
    if (this.auth.needsEstacionamentoSelection()) {
      this.snack.open('Selecione o estacionamento da sessão antes de exportar.', 'Fechar', { duration: 4000 });
      return;
    }

    this.exportando.set(true);
    const filtro = this.montarFiltro();
    if (tipo === 'pdf') {
      this.pdfApi
        .gerar(filtro, this.rotulosFiltros(), this.timeZoneId())
        .pipe(finalize(() => this.exportando.set(false)))
        .subscribe({
          next: (resultado) => {
            this.downloadBlob(resultado.blob, 'relatorio-movimentacoes.pdf', 'application/pdf');
            if (resultado.truncado) {
              this.snack.open(
                `PDF limitado a ${resultado.limiteAplicado} registros. Refine os filtros para exportar tudo.`,
                'Fechar',
                { duration: 6000 }
              );
            }
          },
          error: () => this.snack.open('Falha ao gerar PDF.', 'Fechar', { duration: 5000 }),
        });
      return;
    }
    this.api
      .baixarExcel(filtro)
      .pipe(finalize(() => this.exportando.set(false)))
      .subscribe({
        next: (blob) =>
          this.downloadBlob(
            blob,
            'relatorio-movimentacoes.xlsx',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          ),
        error: () => this.snack.open('Falha ao gerar EXCEL.', 'Fechar', { duration: 5000 }),
      });
  }

  private carregarFuso(): void {
    const id = this.auth.resolveEstacionamentoId();
    const req$ =
      id != null && id > 0 ? this.configApi.obterPorEstacionamentoId(id) : this.configApi.obterAtual();
    req$.subscribe({
      next: (config) => this.timeZoneId.set(config?.timeZoneId?.trim() || null),
      error: () => this.timeZoneId.set(null),
    });
  }

  private rotulosFiltros(): string[] {
    const rotulos: string[] = [];
    if (this.placa.trim()) rotulos.push(`Placa ${this.placa.trim()}`);
    if (this.transportadoraId != null) {
      const nome = this.transportadoras.find((t) => t.id === this.transportadoraId)?.label;
      rotulos.push(nome ? `Transportadora ${nome}` : `Transportadora #${this.transportadoraId}`);
    }
    if (this.status != null) {
      const status = this.statusOpcoes.find((s) => s.value === this.status)?.label;
      if (status) rotulos.push(`Status ${status}`);
    }
    if (this.faturado != null) rotulos.push(`Faturado: ${this.faturado ? 'Sim' : 'Não'}`);
    if (this.ehExcedente != null) rotulos.push(`Excedente: ${this.ehExcedente ? 'Sim' : 'Não'}`);
    if (this.avulso != null) rotulos.push(`Avulso: ${this.avulso ? 'Sim' : 'Não'}`);
    if (this.descricao.trim()) rotulos.push(`Busca: ${this.descricao.trim()}`);
    return rotulos;
  }

  private montarFiltro(): MovimentacaoRelatorioFiltro {
    return {
      dataInicial: this.dataInicial || null,
      dataFinal: this.dataFinal || null,
      placa: this.placa.trim() || null,
      transportadoraId: this.transportadoraId,
      status: this.status,
      faturado: this.faturado,
      ehExcedente: this.ehExcedente,
      avulso: this.avulso,
      descricao: this.descricao.trim() || null,
      estacionamentoId: this.auth.resolveEstacionamentoId(),
    };
  }

  private carregarTransportadoras(): void {
    this.transportadoraApi.listarTransportadoras({ NumeroPagina: 1, TamanhoPagina: 200 }).subscribe({
      next: (res) => {
        this.transportadoras = (res.items ?? []).map((t) => ({
          id: t.id,
          label: t.nomeFantasia || t.razaoSocial || `Transportadora #${t.id}`,
        }));
      },
      error: () => {
        this.transportadoras = [];
      },
    });
  }

  private definirPeriodoMesAtual(): void {
    const agora = new Date();
    const ini = new Date(agora.getFullYear(), agora.getMonth(), 1);
    const fim = new Date(agora.getFullYear(), agora.getMonth() + 1, 0);
    this.dataInicial = this.toInputDate(ini);
    this.dataFinal = this.toInputDate(fim);
  }

  private toInputDate(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private downloadBlob(blob: Blob, fileName: string, mimeType: string): void {
    const file = blob.type ? blob : new Blob([blob], { type: mimeType });
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }
}
