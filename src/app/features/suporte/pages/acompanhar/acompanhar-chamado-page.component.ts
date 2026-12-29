import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';

import { ToastService } from '../../../../core/api/services/toast.service';
import { SignalrNotificationService } from '../../../../core/services/signalr-notification.service';
import { StatusChamado, type ChamadoDetalhe } from '../../../backlog/models/chamado.models';
import { ChamadoApiService } from '../../../backlog/services/chamado-api.service';
import { chamadoIdDoAviso } from '../../../backlog/utils/aviso-chamado.util';
import { contatoTexto } from '../../../backlog/utils/contato.util';
import { markdownParaHtml } from '../../../backlog/utils/markdown.util';
import { ehVideo } from '../../../backlog/utils/midia.util';
import { SUPORTE_CHAMADOS_ROUTE } from '../../suporte-rotas';
import {
  ASSUNTOS,
  ETAPAS,
  eventoCliente,
  situacaoCliente,
} from '../../utils/situacao-cliente.util';

/** Andamento do chamado e conversa com o suporte, sem os detalhes internos do backlog. */
@Component({
  selector: 'app-acompanhar-chamado-page',
  standalone: true,
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './acompanhar-chamado-page.component.html',
  styleUrl: './acompanhar-chamado-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AcompanharChamadoPageComponent {
  private readonly api = inject(ChamadoApiService);
  private readonly toast = inject(ToastService);
  private readonly avisos = inject(SignalrNotificationService);

  readonly lista = SUPORTE_CHAMADOS_ROUTE;
  readonly etapas = ETAPAS;
  readonly ehVideo = ehVideo;
  readonly contatoTexto = contatoTexto;
  readonly id = signal(0);
  readonly c = signal<ChamadoDetalhe | null>(null);
  readonly falhou = signal(false);
  readonly enviando = signal(false);
  readonly mensagem = signal('');

  readonly situacao = computed(() => situacaoCliente(this.c()?.status ?? StatusChamado.Novo));
  readonly encerrado = computed(() => (this.c()?.status ?? 0) >= StatusChamado.Concluido);
  readonly assunto = computed(() => ASSUNTOS.find((a) => a.tipo === this.c()?.tipo)?.titulo ?? '');
  readonly html = computed(() => markdownParaHtml(this.c()?.descricao ?? ''));
  readonly eventos = computed(() => {
    const c = this.c();
    return (c?.eventos ?? []).flatMap((e) => {
      const texto = e.comentario ? e.texto : eventoCliente(e.texto);
      return texto ? [{ ...e, texto, suporte: e.usuarioNome !== c!.usuarioNome }] : [];
    });
  });

  /** Aviso mais novo deste chamado: chegou outro (mensagem, situação) → atualiza sozinho. */
  private readonly ultimoAviso = computed(() =>
    Math.max(
      0,
      ...this.avisos
        .itens()
        .filter((n) => chamadoIdDoAviso(n) === this.id())
        .map((n) => n.id),
    ),
  );
  private pedido = 0;

  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(
        map((p) => Number(p.get('id'))),
        takeUntilDestroyed(),
      )
      .subscribe((id) => {
        this.id.set(id);
        this.c.set(null);
        this.mensagem.set('');
        void this.carregar();
      });

    effect(() => {
      if (this.ultimoAviso() && untracked(this.c)) void untracked(() => this.carregar());
    });
  }

  async carregar(): Promise<void> {
    const pedido = ++this.pedido;
    this.falhou.set(false);
    try {
      const c = await firstValueFrom(this.api.obter(this.id()));
      if (pedido === this.pedido) this.c.set(c);
    } catch {
      // Falhou só a atualização: mantém na tela o que já tinha carregado.
      if (pedido === this.pedido && !this.c()) this.falhou.set(true);
    }
  }

  async enviar(): Promise<void> {
    const texto = this.mensagem().trim();
    if (!texto || this.enviando()) return;
    this.enviando.set(true);
    try {
      await firstValueFrom(this.api.comentar(this.id(), texto));
      this.mensagem.set('');
      this.toast.success('Mensagem enviada.');
      await this.carregar();
    } catch {
      /* o interceptor já mostrou o erro; o texto continua no campo */
    } finally {
      this.enviando.set(false);
    }
  }
}
