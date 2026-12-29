import { formatTelefone } from '../../../cadastro/directives/telefone-format.directive';
import { CampoDataComponent } from '../../../../shared/ui/campo-data/campo-data.component';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom, type Observable } from 'rxjs';

import type { ApiError } from '../../../../core/api/models';
import { ToastService } from '../../../../core/api/services/toast.service';
import {
  AMBIENTES,
  PRIORIDADES,
  SITUACOES,
  StatusChamado,
  TIPOS,
  rotuloDe,
  type ChamadoDetalhe,
  type PrioridadeChamado,
} from '../../models/chamado.models';
import { ChamadoApiService } from '../../services/chamado-api.service';
import { markdownParaHtml } from '../../utils/markdown.util';
import { ehVideo } from '../../utils/midia.util';
import { duracao } from '../../utils/tempo.util';

/** Detalhe do chamado: relato, anexos, linha do tempo e, para quem gerencia, triagem e situação. */
@Component({
  selector: 'app-chamado-dialog',
  standalone: true,
  imports: [CampoDataComponent, DatePipe, FormsModule],
  templateUrl: './chamado-dialog.component.html',
  styleUrl: './chamado-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChamadoDialogComponent {
  private readonly api = inject(ChamadoApiService);
  private readonly toast = inject(ToastService);
  private readonly ref = inject<MatDialogRef<ChamadoDialogComponent, boolean>>(MatDialogRef);
  readonly id = signal(inject<number>(MAT_DIALOG_DATA));

  readonly prioridades = PRIORIDADES;
  readonly situacoes = SITUACOES;
  readonly Recusado = StatusChamado.Recusado;
  readonly ehVideo = ehVideo;
  readonly duracao = duracao;
  readonly formatTelefone = formatTelefone;

  readonly c = signal<ChamadoDetalhe | null>(null);
  readonly carregando = signal(true);
  readonly falhou = signal(false);
  readonly salvando = signal(false);
  /** Texto pronto, quando o navegador não deixa copiar sozinho. */
  readonly markdown = signal('');
  private mudou = false;

  readonly html = computed(() => markdownParaHtml(this.c()?.descricao ?? ''));
  readonly rotulos = computed(() => {
    const c = this.c();
    return c
      ? {
          tipo: rotuloDe(TIPOS, c.tipo),
          ambiente: rotuloDe(AMBIENTES, c.ambiente),
          prioridade: rotuloDe(PRIORIDADES, c.prioridade),
          situacao: rotuloDe(SITUACOES, c.status),
        }
      : null;
  });

  status = StatusChamado.Novo;
  motivo = '';
  prioridade!: PrioridadeChamado;
  responsavel = '';
  estimativa: number | null = null;
  prazo = '';
  comentario = '';

  constructor() {
    void this.carregar();
  }

  async carregar(): Promise<void> {
    this.carregando.set(true);
    this.falhou.set(false);
    try {
      const c = await firstValueFrom(this.api.obter(this.id()));
      this.status = c.status;
      this.motivo = '';
      this.prioridade = c.prioridade;
      this.responsavel = c.responsavel ?? '';
      this.estimativa = c.estimativaHoras;
      this.prazo = c.prazo?.slice(0, 10) ?? '';
      this.c.set(c);
    } catch {
      this.falhou.set(true);
    } finally {
      this.carregando.set(false);
    }
  }

  abrirOriginal(id: number): void {
    this.id.set(id);
    this.c.set(null);
    void this.carregar();
  }

  fechar(): void {
    this.ref.close(this.mudou);
  }

  salvarTriagem(): void {
    const c = this.c();
    if (!c) return;
    void this.executar(
      () =>
        this.api.triar(c.id, {
          prioridade: this.prioridade,
          responsavel: this.responsavel.trim() || null,
          estimativaHoras: this.estimativa,
          prazo: this.prazo || null,
          versao: c.versao,
        }),
      'Triagem salva.',
    );
  }

  mover(): void {
    const c = this.c();
    if (!c || this.status === c.status) return;
    if (this.status === StatusChamado.Recusado && !this.motivo.trim()) {
      this.toast.warning('Informe o motivo da recusa.');
      return;
    }
    void this.executar(
      () => this.api.mover(c.id, this.status, c.versao, this.motivo.trim() || null),
      'Situação atualizada.',
    );
  }

  async comentar(): Promise<void> {
    const c = this.c();
    const texto = this.comentario.trim();
    if (!c || !texto) return;
    if (await this.executar(() => this.api.comentar(c.id, texto), 'Comentário enviado.'))
      this.comentario = '';
  }

  async copiar(): Promise<void> {
    if (this.salvando()) return;
    this.salvando.set(true);
    try {
      const texto = await firstValueFrom(this.api.markdown(this.id()));
      try {
        await navigator.clipboard.writeText(texto);
        this.toast.success('Copiado. É só colar no desenvolvimento.');
      } catch {
        this.markdown.set(texto);
      }
    } catch {
      /* o interceptor já mostrou o erro */
    } finally {
      this.salvando.set(false);
    }
  }

  /** Um pedido por vez; no conflito de versão recarrega para mostrar o que mudou. */
  private async executar(pedido: () => Observable<unknown>, ok: string): Promise<boolean> {
    if (this.salvando()) return false;
    this.salvando.set(true);
    try {
      await firstValueFrom(pedido());
      this.mudou = true;
      this.toast.success(ok);
      await this.carregar();
      return true;
    } catch (e) {
      if ((e as ApiError).status === 409) await this.carregar();
      return false;
    } finally {
      this.salvando.set(false);
    }
  }
}
