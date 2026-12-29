import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { InactivityWarningComponent } from '../../../core/layout/inactivity-warning/inactivity-warning.component';
import { NotificationBellComponent } from '../../../core/layout/notification-bell/notification-bell.component';
import { AuthService } from '../../../core/services/auth.service';
import { SignalrNotificationService } from '../../../core/services/signalr-notification.service';
import { ThemeService } from '../../../core/services/theme.service';
import { GravacaoBarraComponent } from '../../backlog/components/gravacao-barra.component';
import { ReportarService } from '../../backlog/services/reportar.service';
import { SUPORTE_CHAMADOS_ROUTE, SUPORTE_NOVO_ROUTE, SUPORTE_ROUTE } from '../suporte-rotas';

/** Moldura da Central de Suporte: separada do sistema, sem menu lateral. */
@Component({
  selector: 'app-suporte-layout',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    NotificationBellComponent,
    InactivityWarningComponent,
    GravacaoBarraComponent,
  ],
  templateUrl: './suporte-layout.component.html',
  styleUrl: './suporte-layout.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuporteLayoutComponent implements OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly avisos = inject(SignalrNotificationService);
  private readonly tema = inject(ThemeService);

  readonly inicio = SUPORTE_ROUTE;
  readonly novo = SUPORTE_NOVO_ROUTE;
  readonly chamados = SUPORTE_CHAMADOS_ROUTE;
  readonly usuario = this.auth.getLoggedUser()?.username?.trim() || 'Usuário';
  readonly voltar = inject(ReportarService).telaAnterior ?? this.auth.getDefaultAuthorizedRoute();

  private readonly temaAtual = toSignal(this.tema.theme$, {
    initialValue: this.tema.getCurrentTheme(),
  });
  readonly claro = computed(() => {
    const modo = this.temaAtual().mode;
    return modo === 'auto'
      ? window.matchMedia('(prefers-color-scheme: light)').matches
      : modo === 'light';
  });

  constructor() {
    void this.avisos.connect();
    // Quem abre a Central direto pelo endereço também leva o pátio da sessão no chamado.
    if (this.auth.canTrocarEstacionamentoSessao())
      this.auth.bootstrapEstacionamentoSessao().subscribe({ error: () => undefined });
  }

  ngOnDestroy(): void {
    void this.avisos.disconnect();
  }

  alternarTema(): void {
    this.tema.setThemeMode(this.claro() ? 'dark' : 'light');
  }

  sair(): void {
    this.auth.logout();
  }
}
