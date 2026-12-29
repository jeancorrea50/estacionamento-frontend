import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { ToastService } from '../../../../core/api/services/toast.service';
import { mensagemErroApi } from '../../../../shared/utils/mensagem-erro-api';
import {
  DadosObrigatoriosEntrada,
  RegraSemAgendamento,
  type ParametrosEntrada,
} from '../../models/parametros-entrada.models';
import { ParametrosEntradaService } from '../../services/parametros-entrada.service';

/** Configurações → Parâmetros: regras do pátio, uma aba por tela. */
@Component({
  selector: 'app-parametros-page',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './parametros-page.component.html',
  styleUrl: './parametros-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParametrosPageComponent implements OnInit {
  private readonly api = inject(ParametrosEntradaService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly Regra = RegraSemAgendamento;
  readonly Dados = DadosObrigatoriosEntrada;

  readonly aba = signal<'entrada' | 'agendamento'>('entrada');
  private readonly gravados = signal<ParametrosEntrada | null>(null);
  readonly p = signal<ParametrosEntrada | null>(null);
  readonly erro = signal('');
  readonly salvando = signal(false);
  readonly alterado = computed(() => JSON.stringify(this.p()) !== JSON.stringify(this.gravados()));

  ngOnInit(): void {
    this.carregar();
  }

  carregar(): void {
    this.erro.set('');
    this.api
      .obter()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => this.aplicar(p),
        error: (err: unknown) => this.erro.set(mensagemErroApi(err, 'Não foi possível carregar os parâmetros.')),
      });
  }

  mudar(campos: Partial<ParametrosEntrada>): void {
    this.p.update((p) => p && { ...p, ...campos });
  }

  cancelar(): void {
    this.p.set(this.gravados());
  }

  salvar(): void {
    const p = this.p();
    if (!p?.configurado || this.salvando() || !this.alterado()) return;
    const { configurado: _, ...input } = p;
    this.salvando.set(true);
    this.api
      .salvar(input)
      .pipe(finalize(() => this.salvando.set(false)))
      .subscribe({
        next: (salvo) => {
          this.aplicar(salvo);
          this.toast.success('Parâmetros salvos.');
        },
        error: (err: unknown) => this.toast.error(mensagemErroApi(err, 'Não foi possível salvar os parâmetros.')),
      });
  }

  private aplicar(p: ParametrosEntrada): void {
    this.gravados.set(p);
    this.p.set(p);
  }
}
