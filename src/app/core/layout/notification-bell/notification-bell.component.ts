import { CommonModule, DatePipe } from '@angular/common';
import { Component, HostListener, inject } from '@angular/core';
import { Router } from '@angular/router';

import { BACKLOG_ROUTE } from '../../../features/backlog/backlog-rotas';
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
    const chamado = n.tipo === 'Chamado' ? chamadoIdDe(n.dadosJson) : null;
    if (chamado === null) return;
    this.notifications.closePanel();
    void this.router.navigate([BACKLOG_ROUTE], { queryParams: { chamado } });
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

function chamadoIdDe(dadosJson: string | null | undefined): number | null {
  try {
    const id = Number((JSON.parse(dadosJson ?? '{}') as { chamadoId?: unknown }).chamadoId);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}
