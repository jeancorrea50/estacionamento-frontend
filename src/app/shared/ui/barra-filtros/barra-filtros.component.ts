import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewEncapsulation,
  computed,
  contentChildren,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { BarraAcaoComponent } from './barra-acao.component';
import { FiltroComponent } from './filtro.component';

interface Etiqueta {
  filtro: FiltroComponent;
  texto: string;
  fixo: boolean;
}

/**
 * Padrão de busca e filtros das telas de lista: um campo de busca, os filtros atrás de um ícone,
 * etiquetas do que está filtrado e as ações à direita.
 *
 * Conteúdo: `[barraBusca]`, `app-filtro`, `app-barra-acao`, `[barraPrincipal]` e `[barraRapidos]`.
 * O painel é uma caixa sob o botão no PC, lateral no tablet e de baixo para cima no celular.
 */
@Component({
  selector: 'app-barra-filtros',
  standalone: true,
  imports: [MatMenuModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Os campos são projetados pelas telas; sem isto o estilo do padrão não chegaria neles.
  encapsulation: ViewEncapsulation.None,
  templateUrl: './barra-filtros.component.html',
  styleUrl: './barra-filtros.component.scss',
  host: {
    class: 'barra-filtros',
    '(document:keydown.escape)': 'aoEscape()',
    '(window:resize)': 'posicionar()',
    '(window:scroll)': 'posicionar()',
  },
})
export class BarraFiltrosComponent {
  /** Refazer a consulta com os filtros atuais. */
  readonly aplicar = output<void>();
  readonly abriu = output<void>();
  readonly fechou = output<void>();

  protected readonly filtros = contentChildren(FiltroComponent, { descendants: true });
  protected readonly acoes = contentChildren(BarraAcaoComponent, { descendants: true });
  private readonly botao = viewChild<ElementRef<HTMLButtonElement>>('botao');
  private readonly painel = viewChild.required<ElementRef<HTMLElement>>('painel');

  readonly aberto = signal(false);

  private readonly atuais = computed<Etiqueta[]>(() =>
    this.filtros()
      .filter((f) => !!f.valor()?.trim())
      .map((f) => ({ filtro: f, texto: `${f.rotulo()}: ${f.valor()}`, fixo: f.fixo() })),
  );
  /** Com o painel aberto as etiquetas ficam paradas: só mudam quando a escolha vale para a lista. */
  private readonly aoAbrir = signal<Etiqueta[]>([]);
  protected readonly etiquetas = computed(() => (this.aberto() ? this.aoAbrir() : this.atuais()));
  protected readonly quantidade = computed(() => this.etiquetas().filter((e) => !e.fixo).length);

  abrir(): void {
    this.aoAbrir.set(this.atuais());
    this.aberto.set(true);
    this.abriu.emit();
    setTimeout(() => {
      this.posicionar();
      this.painel().nativeElement.focus({ preventScroll: true });
    });
  }

  /** Fechar sem "Aplicar": se algo mudou, consulta mesmo assim, para lista e etiquetas baterem. */
  fechar(): void {
    if (!this.aberto()) return;
    const textos = (l: Etiqueta[]) => l.map((e) => e.texto).join('|');
    const mudou = textos(this.aoAbrir()) !== textos(this.atuais());
    this.encerrar();
    if (mudou) this.aplicar.emit();
  }

  protected confirmar(): void {
    this.aplicar.emit();
    this.encerrar();
  }

  protected remover(filtro: FiltroComponent): void {
    filtro.limpar.emit();
    this.aplicar.emit();
  }

  protected limparTudo(): void {
    for (const f of this.filtros()) if (!f.fixo()) f.limpar.emit();
    this.aplicar.emit();
    if (this.aberto()) this.encerrar();
  }

  protected aoEscape(): void {
    // Calendário ou busca de transportadora abertos por cima tratam o próprio Esc.
    if (this.painel().nativeElement.querySelector('.rec-data-picker__panel, .modal-overlay')) return;
    this.fechar();
  }

  /** Só o PC usa; no tablet e no celular o CSS ignora estas variáveis. */
  protected posicionar(): void {
    const botao = this.botao()?.nativeElement;
    if (!this.aberto() || !botao) return;
    const painel = this.painel().nativeElement;
    const r = botao.getBoundingClientRect();
    const margem = 8;
    const maxEsquerda = window.innerWidth - painel.offsetWidth - margem;
    painel.style.setProperty('--bf-left', `${Math.max(margem, Math.min(r.left, maxEsquerda))}px`);
    painel.style.setProperty('--bf-top', `${r.bottom + margem}px`);
  }

  private encerrar(): void {
    this.aberto.set(false);
    this.fechou.emit();
    this.botao()?.nativeElement.focus({ preventScroll: true });
  }
}
