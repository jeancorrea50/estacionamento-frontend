import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogRef, type MatDialogConfig } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { catchError, finalize, map, of, repeat, takeWhile, type Observable } from 'rxjs';

import { mensagemErroApi } from '../../../../shared/utils/mensagem-erro-api';
import { JANELAS_ROUTE } from '../../../agendamento/agendamento-rotas';
import { formatPlacaDisplay } from '../../../cadastro/utils/placa-br';
import { VisionService } from '../../../configuracoes/services/vision.service';
import { EntradaSaidaService } from '../../entrada-saida/entrada-saida.service';
import {
  telaAgendado,
  telaMovimento,
  telaSemAgendamento,
  telaSemEntrada,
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
    width: 'min(460px, calc(100vw - 32px))',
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

  readonly placa = formatPlacaDisplay(this.data.placa);
  readonly placaCadastro = this.data.placaCadastro ? formatPlacaDisplay(this.data.placaCadastro) : null;

  /** Null enquanto consulta o servidor. */
  readonly tela = signal<TelaPlaca | null>(null);
  readonly falha = signal<string | null>(null);
  readonly erro = signal<string | null>(null);
  readonly registrando = signal(false);
  readonly foto = signal<string | null>(null);
  readonly buscandoFoto = signal(true);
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

  tituloOpcao(o: OpcaoPlaca): string {
    if (o.acao !== 'darEntrada') return o.titulo;
    if (this.registrando()) return 'Registrando...';
    const n = this.faltam();
    if (!n) return o.titulo;
    return n === 1 ? 'Falta 1 aviso' : `Faltam ${n} avisos`;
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
      default:
        this.concluir(acao);
    }
  }

  fechar(): void {
    if (!this.registrando()) this.ref.close();
  }

  private darEntrada(): void {
    if (this.faltam() > 0) {
      this.erro.set('Toque nos avisos que faltam para dar a entrada.');
      return;
    }
    this.erro.set(null);
    this.registrando.set(true);
    // Fechar no meio esconderia o resultado do operador.
    this.ref.disableClose = true;
    this.movimentos
      .entrarPeloAgendamento(this.data.entradaSaidaId!)
      .pipe(
        finalize(() => {
          this.registrando.set(false);
          this.ref.disableClose = false;
        })
      )
      .subscribe({
        next: () => this.concluir('darEntrada'),
        error: (err: unknown) => this.erro.set(mensagemErroApi(err, 'Não foi possível registrar a entrada.')),
      });
  }

  private concluir(acao: DecisaoPlaca['acao']): void {
    this.ref.close({
      acao,
      placa: this.data.placaCadastro ?? this.data.placa,
      entradaSaidaId: this.data.entradaSaidaId,
      suspenso: this.suspenso,
    });
  }

  private consultar(): Observable<TelaPlaca> {
    const { caso, agendado, entradaSaidaId } = this.data;
    switch (caso) {
      case 'agendado':
        return this.movimentos
          .previaEntradaAgendada(entradaSaidaId!)
          .pipe(map((previa) => telaAgendado(agendado!, previa, this.data.podeMudarJanela)));
      case 'semAgendamento':
        return of(telaSemAgendamento(this.data.veiculoCadastrado));
      case 'semEntrada':
        return of(telaSemEntrada(this.data.soAgendado));
      default:
        return this.movimentos.getById(entradaSaidaId!).pipe(
          map((d) => {
            if (!d) throw { message: 'Movimento não localizado.' };
            this.suspenso = d.permanenciaSuspensa;
            return telaMovimento(caso, d);
          })
        );
    }
  }

  private buscarFoto(): void {
    const { cameraId, placa, leituraId } = this.data;
    this.vision
      .listarLeituras({ cameraId, placa, incluirFoto: true, numeroPagina: 1, tamanhoPagina: 5 })
      .pipe(
        map(({ data }) => (leituraId === null ? data[0] : data.find((l) => l.id === leituraId))?.fotoUrl ?? null),
        repeat({ count: FOTO_TENTATIVAS, delay: FOTO_INTERVALO_MS }),
        takeWhile((url) => !url, true),
        catchError(() => of(null)),
        finalize(() => this.buscandoFoto.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((url) => this.foto.set(url));
  }
}
