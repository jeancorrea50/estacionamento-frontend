import {
  PeriodoDataPickerComponent,
  type PeriodoDataSelecionado,
} from '../../../../shared/ui/periodo-data-picker/periodo-data-picker.component';
import { formatDate } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef } from 'ag-grid-community';
import { firstValueFrom } from 'rxjs';

import type { ApiError } from '../../../../core/api/models';
import { ToastService } from '../../../../core/api/services/toast.service';
import { SessionAccessService } from '../../../../core/services/session-access.service';
import {
  GTS_GRID_DEFAULT_COL_DEF,
  gtsDash,
  gtsGridOptions,
  gtsPillColumn,
  injectGtsGridTheme,
  type GtsPillTone,
} from '../../../../shared/grid';
import { BACKLOG_RELATORIO_ROUTE, BACKLOG_ROUTE } from '../../backlog-rotas';
import {
  AMBIENTES,
  PRIORIDADES,
  PrioridadeChamado,
  SITUACOES,
  StatusChamado,
  TIPOS,
  rotuloDe,
  type ChamadoCard,
  type ChamadoRelatorio,
  type ChamadoRelatorioFiltro,
} from '../../models/chamado.models';
import { ChamadoApiService } from '../../services/chamado-api.service';
import { contatoTexto } from '../../utils/contato.util';
import { telasDoSistema } from '../../utils/telas-sistema.util';
import { duracao } from '../../utils/tempo.util';
import { BARRA_FILTROS } from '../../../../shared/ui/barra-filtros';

/** Primeiro dia do mês até hoje, pela abertura do chamado. */
export function filtroDoMes(hoje = new Date()): ChamadoRelatorioFiltro {
  return {
    dataInicial: formatDate(
      new Date(hoje.getFullYear(), hoje.getMonth(), 1),
      'yyyy-MM-dd',
      'en-US',
    ),
    dataFinal: formatDate(hoje, 'yyyy-MM-dd', 'en-US'),
    status: null,
    tipo: null,
    ambiente: null,
    prioridade: null,
    telaRota: '',
    texto: '',
    somenteMeus: false,
  };
}

/** Relatório do backlog por período, com resumo, lista e Excel. */
@Component({
  selector: 'app-backlog-relatorio-page',
  standalone: true,
  imports: [BARRA_FILTROS, AgGridAngular, PeriodoDataPickerComponent, FormsModule, RouterLink],
  templateUrl: './backlog-relatorio-page.component.html',
  styleUrl: './backlog-relatorio-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BacklogRelatorioPageComponent {
  private readonly api = inject(ChamadoApiService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  readonly podeVer = inject(SessionAccessService).canAccessRoute(BACKLOG_RELATORIO_ROUTE);

  readonly tipos = TIPOS;
  readonly ambientes = AMBIENTES;
  readonly prioridades = PRIORIDADES;
  readonly situacoes = SITUACOES;
  readonly telas = telasDoSistema();
  readonly rotaQuadro = BACKLOG_ROUTE;
  readonly duracao = duracao;

  filtro = filtroDoMes();
  readonly dados = signal<ChamadoRelatorio | null>(null);
  readonly carregando = signal(false);
  readonly exportando = signal(false);
  readonly erro = signal('');

  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_DEFAULT_COL_DEF;
  readonly gridOptions = gtsGridOptions<ChamadoCard>(
    { emptyMessage: 'Nenhum chamado encontrado com os filtros informados.', pageSize: 20 },
    {
      getRowId: (p) => String(p.data.id),
      onRowDoubleClicked: (e) => {
        if (e.data) this.abrir(e.data.id);
      },
    },
  );
  readonly colunas: ColDef<ChamadoCard>[] = [
    { headerName: 'Nº', field: 'id', width: 90, minWidth: 80, cellClass: 'gts-grid__key' },
    {
      headerName: 'Tipo',
      width: 110,
      minWidth: 100,
      valueGetter: (p) => (p.data ? rotuloDe(TIPOS, p.data.tipo) : ''),
    },
    { headerName: 'Título', field: 'titulo', flex: 2, minWidth: 240, tooltipField: 'titulo' },
    gtsPillColumn<ChamadoCard>(
      'Situação',
      (c) => ({ label: rotuloDe(SITUACOES, c.status), tone: tomSituacao(c.status) }),
      { width: 150, minWidth: 140 },
    ),
    gtsPillColumn<ChamadoCard>(
      'Prioridade',
      (c) => ({ label: rotuloDe(PRIORIDADES, c.prioridade), tone: tomPrioridade(c.prioridade) }),
      { width: 125, minWidth: 115 },
    ),
    {
      headerName: 'Tela',
      field: 'telaNome',
      width: 190,
      minWidth: 140,
      tooltipField: 'telaNome',
      valueFormatter: (p) => gtsDash(p.value),
    },
    {
      headerName: 'Aberto por',
      field: 'usuarioNome',
      width: 150,
      minWidth: 120,
      valueFormatter: (p) => gtsDash(p.value),
    },
    {
      headerName: 'Contato',
      width: 260,
      minWidth: 180,
      valueGetter: (p) =>
        p.data
          ? contatoTexto(p.data.contatoEmail, p.data.contatoCelular) || 'Não informado'
          : '',
      tooltipValueGetter: (p) => p.value,
    },
    {
      headerName: 'Estacionamento',
      field: 'estacionamentoNome',
      width: 170,
      minWidth: 130,
      valueFormatter: (p) => gtsDash(p.value),
    },
    this.data('Aberto em', 'dataCriacao'),
    this.data('Prazo', 'prazo'),
    this.data('Encerrado em', 'dataEncerramento'),
  ];

  constructor() {
    if (this.podeVer) void this.buscar();
  }

  async buscar(): Promise<void> {
    if (this.carregando() || !this.periodoValido()) return;
    this.carregando.set(true);
    try {
      this.dados.set(await firstValueFrom(this.api.relatorio(this.filtro)));
      this.erro.set('');
    } catch (e) {
      this.dados.set(null);
      this.erro.set((e as ApiError).message || 'Não foi possível carregar o relatório.');
    } finally {
      this.carregando.set(false);
    }
  }

  async excel(): Promise<void> {
    if (this.exportando() || !this.periodoValido()) return;
    this.exportando.set(true);
    try {
      const blob = await firstValueFrom(this.api.relatorioExcel(this.filtro));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `relatorio-backlog-${formatDate(new Date(), 'yyyyMMdd-HHmm', 'en-US')}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      this.toast.error('Não foi possível gerar o Excel. Tente de novo.');
    } finally {
      this.exportando.set(false);
    }
  }

  onPeriodo(p: PeriodoDataSelecionado): void {
    this.filtro.dataInicial = p.dataInicial;
    this.filtro.dataFinal = p.dataFinal;
  }

  private abrir(id: number): void {
    void this.router.navigate([BACKLOG_ROUTE], { queryParams: { chamado: id } });
  }

  private periodoValido(): boolean {
    const { dataInicial, dataFinal } = this.filtro;
    if (!dataInicial || !dataFinal || dataInicial <= dataFinal) return true;
    this.toast.warning('A data inicial não pode ser maior que a final.');
    return false;
  }

  private data(
    headerName: string,
    field: 'dataCriacao' | 'prazo' | 'dataEncerramento',
  ): ColDef<ChamadoCard> {
    return {
      headerName,
      field,
      width: 130,
      minWidth: 115,
      valueFormatter: (p) => (p.value ? formatDate(String(p.value), 'dd/MM/yyyy', 'en-US') : '—'),
    };
  }
}

function tomSituacao(s: StatusChamado): GtsPillTone {
  if (s === StatusChamado.Concluido) return 'success';
  if (s === StatusChamado.Recusado) return 'danger';
  return s === StatusChamado.Novo ? 'neutral' : 'info';
}

function tomPrioridade(p: PrioridadeChamado): GtsPillTone {
  if (p === PrioridadeChamado.Critica) return 'danger';
  if (p === PrioridadeChamado.Alta) return 'warning';
  return p === PrioridadeChamado.Media ? 'info' : 'neutral';
}
