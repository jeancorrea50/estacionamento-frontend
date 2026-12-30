import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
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

type Aba = 'entrada' | 'camera';
type Campo = 'dados' | 'agendados' | 'camera' | 'regra';

/** Configurações → Parâmetros: regras do pátio, uma aba por assunto. */
@Component({
  selector: 'app-parametros-page',
  standalone: true,
  imports: [FormsModule, NgTemplateOutlet, RouterLink],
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

  /** Explicações do ícone "!" de cada opção. */
  private readonly ajudas: Record<Campo, { nome: string; texto: string }> = {
    dados: {
      nome: 'Dados obrigatórios',
      texto:
        'Define o que é preciso para registrar a entrada. Em "Placa e motorista", nome e CPF são obrigatórios. A transportadora é sempre opcional.',
    },
    agendados: {
      nome: 'Somente veículos agendados',
      texto: 'Ligado: o veículo sem agendamento é recusado na entrada manual e na câmera.',
    },
    camera: {
      nome: 'Entrada automática',
      texto:
        'A câmera registra a entrada sem o operador, nas câmeras com a opção marcada em Configurações → Câmeras. A cancela não abre sozinha.',
    },
    regra: {
      nome: 'Sem agendamento',
      texto:
        'Define o que a câmera faz com o veículo sem agendamento: registrar a entrada ou esperar o operador.',
    },
  };
  readonly situacoesOperador = [
    'Fora do horário',
    'Já está no pátio',
    'Sem vaga',
    'Leitura duvidosa',
  ];

  readonly aba = signal<Aba>('entrada');
  readonly ajuda = signal<Campo | null>(null);
  private readonly gravados = signal<ParametrosEntrada | null>(null);
  readonly p = signal<ParametrosEntrada | null>(null);
  readonly erro = signal('');
  readonly salvando = signal(false);
  readonly alterado = computed(() => JSON.stringify(this.p()) !== JSON.stringify(this.gravados()));
  readonly travado = computed(() => !this.p()?.configurado || this.salvando());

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
        error: (err: unknown) =>
          this.erro.set(mensagemErroApi(err, 'Não foi possível carregar os parâmetros.')),
      });
  }

  abrirAba(aba: Aba): void {
    this.aba.set(aba);
    this.ajuda.set(null);
  }

  /** O campo chega sem tipo do ng-template. */
  ajudaDe(campo: Campo): { nome: string; texto: string } {
    return this.ajudas[campo];
  }

  alternarAjuda(campo: Campo): void {
    this.ajuda.update((aberta) => (aberta === campo ? null : campo));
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
        error: (err: unknown) =>
          this.toast.error(mensagemErroApi(err, 'Não foi possível salvar os parâmetros.')),
      });
  }

  private aplicar(p: ParametrosEntrada): void {
    this.gravados.set(p);
    this.p.set(p);
  }
}
