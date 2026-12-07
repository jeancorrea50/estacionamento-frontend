import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import { MeuPerfilApiService } from '../../../perfil/meu-perfil-api.service';

type Status = 'loading' | 'ok' | 'error';

const MSG_LINK_INVALIDO = 'Link inválido. Solicite novamente a troca de e-mail em Meu perfil.';

/**
 * Página pública do link enviado ao novo e-mail (troca feita em "Meu perfil").
 * Fica fora do guard que redireciona usuários logados: quem abre o link costuma estar logado.
 */
@Component({
  selector: 'app-confirmar-troca-email-page',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './confirmar-troca-email-page.component.html',
  styleUrl: './confirmar-troca-email-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmarTrocaEmailPageComponent implements OnInit {
  private readonly api = inject(MeuPerfilApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);

  readonly status = signal<Status>('loading');
  readonly message = signal('');
  /** A raiz manda o usuário logado para o sistema e o deslogado para o login. */
  readonly linkSistema = signal('/');
  readonly textoLink = signal('Ir para o sistema');

  ngOnInit(): void {
    const codigo = this.route.snapshot.queryParamMap.get('c')?.trim();
    if (!codigo) {
      this.falhar(MSG_LINK_INVALIDO);
      return;
    }

    this.api
      .confirmarTrocaEmail(codigo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.status.set('ok');
          this.message.set(`E-mail alterado e confirmado: ${r.email}. Use-o para recuperar a senha.`);
          // Mesmo usuário logado neste navegador: atualiza a sessão salva e volta ao perfil.
          if (this.auth.atualizarEmailDaSessao(r.usuarioId, r.email) && this.auth.hasValidSession()) {
            this.linkSistema.set('/app/perfil');
            this.textoLink.set('Voltar ao meu perfil');
          }
        },
        error: (err: unknown) => {
          const msg = (err as { message?: unknown } | null)?.message;
          this.falhar(
            typeof msg === 'string' && msg.trim()
              ? msg.trim()
              : 'Não foi possível confirmar a troca de e-mail. Tente novamente ou contate o suporte.',
          );
        },
      });
  }

  private falhar(mensagem: string): void {
    this.status.set('error');
    this.message.set(mensagem);
  }
}
