import { CommonModule, DatePipe } from '@angular/common';
import { Component, HostListener, inject } from '@angular/core';
import { Router } from '@angular/router';

import { BACKLOG_ROUTE } from '../../../features/backlog/backlog-rotas';
import { chamadoIdDoAviso } from '../../../features/backlog/utils/aviso-chamado.util';
import { SUPORTE_CHAMADOS_ROUTE, SUPORTE_ROUTE } from '../../../features/suporte/suporte-rotas';
import type { NotificacaoDto } from '../../models/notificacao.models';
import { SignalrNotificationService } from '../../services/signalr-notification.service';

@Component({
  selector: 'app-notification-bell',
  standalone: true,
  imports: [CommonModule, DatePipe],
  templateUrl: './notification-bell.component.html',
  styleUrls: ['./notification-bell.component.scss'],
})
export class NotificationBellComponent {
  readonly notifications = inject(SignalrNotificationService);
  private readonly router = inject(Router);

  toggle(event: MouseEvent): void {
    event.stopPropagation();
    this.notifications.togglePanel();
  }

  onItemClick(n: NotificacaoDto): void {
    if (!n.lida) this.notifications.marcarLida(n.id);
    const chamado = chamadoIdDoAviso(n);
    if (chamado === null) return;
    this.notifications.closePanel();
    // Na Central, continua nela; no sistema, a guarda do backlog leva o cliente para a Central.
    if (this.router.url.startsWith(SUPORTE_ROUTE))
      void this.router.navigate([SUPORTE_CHAMADOS_ROUTE, chamado]);
    else void this.router.navigate([BACKLOG_ROUTE], { queryParams: { chamado } });
  }

  markAll(): void {
    this.notifications.marcarTodasLidas();
  }

  @HostListener('document:click')
  onDocClick(): void {
    if (this.notifications.panelOpen()) {
      this.notifications.closePanel();
    }
  }
}
