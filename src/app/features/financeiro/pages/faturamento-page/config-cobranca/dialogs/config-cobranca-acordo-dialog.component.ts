import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';

import {
  ResponsavelFaturamentoFormDialogComponent,
  type ResponsavelFaturamentoFormDialogResult
} from '../../../../../cadastro/components/responsavel-faturamento-form-dialog/responsavel-faturamento-form-dialog.component';
import { ResponsavelFaturamentoLookupFieldComponent } from '../../../../../cadastro/components/responsavel-faturamento-lookup-field/responsavel-faturamento-lookup-field.component';
import {
  PeriodoDataPickerComponent,
  type PeriodoDataSelecionado
} from '../../../../../../shared/ui/periodo-data-picker/periodo-data-picker.component';
import {
  cloneAcordo,
  MESES_ACORDO,
  mensagensValidacaoAcordo,
  mesesNoPeriodoAcordo,
  mesesOcupados,
  novaListagemAcordo,
  podarMesesForaDoPeriodoAcordo,
  sincronizarVagasDoAcordo
} from '../config-cobranca-acordo.util';
import type {
  ConfigCobrancaAcordo,
  ConfigCobrancaAcordoListagem,
  ConfigCobrancaMesAcordo
} from '../faturamento-config-cobranca.types';

export interface ConfigCobrancaAcordoDialogData {
  acordo: ConfigCobrancaAcordo;
  /** true = edição de acordo já existente */
  editando: boolean;
}

@Component({
  selector: 'app-config-cobranca-acordo-dialog',
  standalone: true,
  imports: [
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
    PeriodoDataPickerComponent,
    ResponsavelFaturamentoLookupFieldComponent
  ],
  templateUrl: './config-cobranca-acordo-dialog.component.html',
  styleUrl: './config-cobranca-acordo-dialog.component.scss'
})
export class ConfigCobrancaAcordoDialogComponent {
  readonly ref = inject(MatDialogRef<ConfigCobrancaAcordoDialogComponent, ConfigCobrancaAcordo | undefined>);
  readonly data = inject<ConfigCobrancaAcordoDialogData>(MAT_DIALOG_DATA);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  /** Abas do diálogo: vagas do acordo e terceiro (pagador sugerido nas destinações). */
  aba: 'vagas' | 'terceiro' = 'vagas';

  readonly mesesAcordo = MESES_ACORDO;
  /** Sentinela só do UI; nunca entra nas vagas/API (meses válidos: 1–12). */
  readonly todosMesesSentinel = 0;

  acordo: ConfigCobrancaAcordo = (() => {
    const rascunho = cloneAcordo(this.data.acordo);
    if (!rascunho.listagens.length) rascunho.listagens = [novaListagemAcordo()];
    podarMesesForaDoPeriodoAcordo(rascunho);
    return rascunho;
  })();

  erros: string[] = [];

  get titulo(): string {
    return this.data.editando ? 'Editar acordo' : 'Criar acordo';
  }

  /** Opções do select: só meses que caem no período do acordo. */
  get mesesDoPeriodo(): typeof MESES_ACORDO {
    const permitidos = new Set(mesesNoPeriodoAcordo(this.acordo.dataInicio, this.acordo.dataFim));
    return this.mesesAcordo.filter((m) => permitidos.has(m.mes));
  }

  adicionarListagem(): void {
    this.acordo.listagens = [...this.acordo.listagens, novaListagemAcordo()];
  }

  removerListagem(id: string): void {
    if (this.acordo.listagens.length <= 1) return;
    this.acordo.listagens = this.acordo.listagens.filter((l) => l.id !== id);
  }

  mesOcupado(listagem: ConfigCobrancaAcordoListagem, mes: ConfigCobrancaMesAcordo): boolean {
    return mesesOcupados(this.acordo, listagem.id).has(mes);
  }

  mesesDisponiveis(listagem: ConfigCobrancaAcordoListagem): ConfigCobrancaMesAcordo[] {
    const ocupados = mesesOcupados(this.acordo, listagem.id);
    const doPeriodo = mesesNoPeriodoAcordo(this.acordo.dataInicio, this.acordo.dataFim);
    return doPeriodo.filter((mes) => !ocupados.has(mes));
  }

  todosMesesSelecionados(listagem: ConfigCobrancaAcordoListagem): boolean {
    const disponiveis = this.mesesDisponiveis(listagem);
    return disponiveis.length > 0 && disponiveis.every((mes) => listagem.meses.includes(mes));
  }

  onMesesChange(listagem: ConfigCobrancaAcordoListagem, meses: Array<ConfigCobrancaMesAcordo | number>): void {
    const ocupados = mesesOcupados(this.acordo, listagem.id);
    const doPeriodo = new Set(mesesNoPeriodoAcordo(this.acordo.dataInicio, this.acordo.dataFim));
    const raw = meses ?? [];
    const pediuTodos = raw.some((mes) => Number(mes) === this.todosMesesSentinel);
    if (pediuTodos) {
      listagem.meses = this.todosMesesSelecionados(listagem) ? [] : [...this.mesesDisponiveis(listagem)];
      return;
    }
    listagem.meses = raw
      .map((mes) => Number(mes))
      .filter(
        (mes): mes is ConfigCobrancaMesAcordo =>
          mes >= 1 && mes <= 12 && doPeriodo.has(mes as ConfigCobrancaMesAcordo) && !ocupados.has(mes)
      )
      .sort((a, b) => a - b);
  }

  /** Mantém `dataInicio`/`dataFim` em ISO `yyyy-MM-dd` (contrato `dataInicioAcordo`/`dataFimAcordo`). */
  onPeriodoChange(periodo: PeriodoDataSelecionado): void {
    if (!periodo.ativo || !periodo.dataInicial || !periodo.dataFinal) {
      this.acordo.dataInicio = null;
      this.acordo.dataFim = null;
      for (const listagem of this.acordo.listagens) listagem.meses = [];
      return;
    }
    this.acordo.dataInicio = periodo.dataInicial;
    this.acordo.dataFim = periodo.dataFinal;
    podarMesesForaDoPeriodoAcordo(this.acordo);
  }

  onTerceiroId(id: number | null): void {
    this.acordo.terceiroId = id && id > 0 ? id : null;
    if (!this.acordo.terceiroId) this.acordo.terceiroNome = '';
  }

  onTerceiroNome(nome: string): void {
    this.acordo.terceiroNome = (nome || '').trim();
  }

  /** Cadastra um terceiro novo (mesmo cadastro de responsáveis) e já o seleciona no acordo. */
  abrirNovoTerceiro(): void {
    this.dialog
      .open(ResponsavelFaturamentoFormDialogComponent, {
        width: '720px',
        maxWidth: '96vw',
        autoFocus: false,
        panelClass: 'cfg-form-dialog-panel',
        data: {}
      })
      .afterClosed()
      .subscribe((res: ResponsavelFaturamentoFormDialogResult | undefined) => {
        if (!res?.saved || !res.dto?.id) return;
        this.acordo.terceiroId = res.dto.id;
        this.acordo.terceiroNome =
          (res.dto.nomeFantasia || res.dto.razaoSocial || '').trim() || `Terceiro #${res.dto.id}`;
      });
  }

  cancelar(): void {
    this.ref.close(undefined);
  }

  concluir(): void {
    this.acordo.listagens = this.acordo.listagens.filter((l) => l.meses.length > 0);
    sincronizarVagasDoAcordo(this.acordo);
    const erros = mensagensValidacaoAcordo(this.acordo, { validarExcedente: false });
    if (erros.length) {
      this.erros = erros;
      this.snack.open(erros[0], 'Fechar', { duration: 4500 });
      this.aba = 'vagas';
      if (!this.acordo.listagens.length) this.acordo.listagens = [novaListagemAcordo()];
      return;
    }
    this.ref.close(cloneAcordo(this.acordo));
  }
}
