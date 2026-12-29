import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogRef, type MatDialogConfig } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { catchError, finalize, map, of, repeat, takeWhile, type Observable } from 'rxjs';

import { mensagemErroApi } from '../../../../shared/utils/mensagem-erro-api';
import { JANELAS_ROUTE } from '../../../agendamento/agendamento-rotas';
import { PlacaComponent } from '../../../../shared/ui/placa/placa.component';
import { DecisaoLeitura } from '../../../configuracoes/models/vision.models';
import { VisionService } from '../../../configuracoes/services/vision.service';
import { EntradaSaidaService } from '../../entrada-saida/entrada-saida.service';
import { horaLeitura, sentidoLeitura } from '../leituras-dialog/leitura-texto.util';
import {
  telaAgendado,
  telaMovimento,
  telaSemAgendamento,
  type DecisaoPlaca,
  type OpcaoPlaca,
  type PlacaLidaDialogData,
  type TelaPlaca,
} from './placa-lida.util';

/** A foto sobe depois da leitura: espera um pouco antes de dizer que não tem. */
const FOTO_TENTATIVAS = 4;
const FOTO_INTERVALO_MS = 2_500;

export function placaLidaDialogConfig(data: PlacaLidaDialogData): MatDialogConfig<PlacaLidaDialogData> {
  return {
    data,
    panelClass: 'gts-dialog-main',
    ariaLabelledBy: 'placaLidaTitulo',
    // Fechar equivale a "Decidir depois": nada é registrado.
    disableClose: false,
    width: 'min(680px, calc(100vw - 32px))',
    maxWidth: '100vw',
    maxHeight: '100dvh',
    // Abre sozinho: um Enter ou espaço que já estava sendo digitado não pode escolher uma opção.
    autoFocus: 'dialog',
    restoreFocus: true,
  };
}

/** Placa lida pela câmera: o operador vê a situação e escolhe o que fazer, sabendo o que cada opção causa. */
@Component({
  selector: 'app-placa-lida-dialog',
  standalone: true,
  imports: [PlacaComponent],
  templateUrl: './placa-lida-dialog.component.html',
  styleUrl: './placa-lida-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlacaLidaDialogComponent implements OnInit {
  private readonly vision = inject(VisionService);
  private readonly movimentos = inject(EntradaSaidaService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ref = inject<MatDialogRef<PlacaLidaDialogComponent, DecisaoPlaca>>(MatDialogRef);
  readonly data = inject<PlacaLidaDialogData>(MAT_DIALOG_DATA);

  readonly p = this.data.pendente;
  readonly hora = horaLeitura(this.p.dataHoraUtc, this.data.timeZoneId, false);
  readonly sentido = sentidoLeitura(this.p.sentido);
  /** O cadastro está no outro padrão da mesma placa. */
  readonly outraPlaca = this.p.placa !== this.p.placaLida ? this.p.placa : null;

  /** Null enquanto consulta o servidor. */
  readonly tela = signal<TelaPlaca | null>(null);
  readonly falha = signal<string | null>(null);
  readonly erro = signal<string | null>(null);
  readonly registrando = signal(false);
  /** O operador pediu para recusar; falta confirmar. */
  readonly recusando = signal(false);
  readonly agendado = this.p.decisao === DecisaoLeitura.EntradaAgendada;
  readonly foto = signal<string | null>(null);
  readonly buscandoFoto = signal(true);
  /** A leitura já está gravada; a decisão não depende da foto. */
  readonly fotoSalvando = signal(false);
  readonly cientes = signal<ReadonlySet<number>>(new Set());
  readonly faltam = computed(() => (this.tela()?.avisos.length ?? 0) - this.cientes().size);
  private suspenso = false;

  ngOnInit(): void {
    this.carregar();
    this.buscarFoto();
  }

  carregar(): void {
    this.falha.set(null);
    this.tela.set(null);
    this.cientes.set(new Set());
    this.consultar()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tela) => this.tela.set(tela),
        error: (err: unknown) => this.falha.set(mensagemErroApi(err, 'Não foi possível consultar esta placa.')),
      });
  }

  alternarCiente(i: number): void {
    this.erro.set(null);
    this.cientes.update((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(i)) novo.add(i);
      return novo;
    });
  }

  escolher({ acao }: OpcaoPlaca): void {
    if (this.registrando()) return;
    switch (acao) {
      case 'depois':
        this.ref.close();
        return;
      case 'mudarJanela':
        this.ref.close();
        void this.router.navigateByUrl(JANELAS_ROUTE);
        return;
      case 'darEntrada':
        this.darEntrada();
        return;
      case 'recusar':
        this.erro.set(null);
        this.recusando.set(true);
        return;
      default:
        this.concluir(acao);
    }
  }

  fechar(): void {
    if (!this.registrando()) this.ref.close();
  }

  private darEntrada(): void {
    if (this.faltam() > 0) {
      this.erro.set('Marque os avisos para dar a entrada.');
      return;
    }
    this.registrar(this.movimentos.entrarPeloAgendamento(this.p.entradaSaidaId), 'darEntrada', 'Não foi possível registrar a entrada.');
  }

  confirmarRecusa(): void {
    if (this.registrando()) return;
    this.registrar(this.vision.recusarEntrada(this.p.leituraId), 'recusar', 'Não foi possível recusar a entrada.');
  }

  private registrar(pedido: Observable<unknown>, acao: DecisaoPlaca['acao'], falha: string): void {
    this.erro.set(null);
    this.registrando.set(true);
    // Fechar no meio esconderia o resultado do operador.
    this.ref.disableClose = true;
    pedido
      .pipe(
        finalize(() => {
          this.registrando.set(false);
          this.ref.disableClose = false;
        })
      )
      .subscribe({
        next: () => this.concluir(acao),
        error: (err: unknown) => this.erro.set(mensagemErroApi(err, falha)),
      });
  }

  private concluir(acao: DecisaoPlaca['acao']): void {
    this.ref.close({
      acao,
      placa: this.p.placa,
      entradaSaidaId: this.p.entradaSaidaId || null,
      suspenso: this.suspenso,
    });
  }

  private consultar(): Observable<TelaPlaca> {
    const { decisao, entradaSaidaId } = this.p;
    if (decisao === DecisaoLeitura.EntradaSemAgendamento) return of(telaSemAgendamento(this.p));
    if (decisao === DecisaoLeitura.EntradaAgendada)
      return this.movimentos
        .previaEntradaAgendada(entradaSaidaId)
        .pipe(map((previa) => telaAgendado(this.p, previa, this.data.podeMudarJanela)));
    return this.movimentos.getById(entradaSaidaId).pipe(
      map((d) => {
        if (!d) throw { message: 'Movimento não localizado.' };
        this.suspenso = d.permanenciaSuspensa;
        return telaMovimento(d, decisao === DecisaoLeitura.Retorno);
      })
    );
  }

  private buscarFoto(): void {
    const { cameraId, placaLida: placa, leituraId } = this.p;
    this.vision
      .listarLeituras({ cameraId, placa, incluirFoto: true, numeroPagina: 1, tamanhoPagina: 5 })
      .pipe(
        map(({ data }) => {
          const leitura = data.find((l) => l.id === leituraId);
          this.fotoSalvando.set(leitura?.fotoSalvando ?? false);
          return leitura?.fotoUrl ?? null;
        }),
        repeat({ count: FOTO_TENTATIVAS, delay: FOTO_INTERVALO_MS }),
        takeWhile((url) => !url, true),
        catchError(() => of(null)),
        finalize(() => this.buscandoFoto.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((url) => this.foto.set(url));
  }
}
