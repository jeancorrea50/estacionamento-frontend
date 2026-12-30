import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  CdkMenu,
  CdkMenuGroup,
  CdkMenuItem,
  CdkMenuItemRadio,
  CdkMenuTrigger,
} from '@angular/cdk/menu';
import { MatTooltip } from '@angular/material/tooltip';
import { Router } from '@angular/router';

import { ReportarService } from '../../../../features/backlog/services/reportar.service';
import { SUPORTE_ROUTE } from '../../../../features/suporte/suporte-rotas';
import { MinhaFotoService } from '../../../services/minha-foto.service';
import { ThemeService } from '../../../services/theme.service';
import { NotificationBellComponent } from '../../notification-bell/notification-bell.component';
import { NavService } from '../nav.service';
import { NomePalavrasInteirasDirective } from './nome-palavras-inteiras.directive';

export interface TopbarPatio {
  nome: string;
  cnpj: string;
}

export interface TopbarContexto {
  key: string;
  label: string;
}

/**
 * Barra superior: [menu] · pátio atual (troca) · onde estou (trilha) ··· tema · avisos · usuário.
 * A busca de telas fica no menu lateral; "Sair" fica no menu do usuário.
 */
@Component({
  selector: 'app-shell-topbar',
  standalone: true,
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuItemRadio,
    CdkMenuGroup,
    CdkMenuTrigger,
    MatTooltip,
    NomePalavrasInteirasDirective,
    NotificationBellComponent,
  ],
  templateUrl: './topbar.component.html',
  styleUrl: './topbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellTopbarComponent {
  readonly nav = inject(NavService);
  readonly reportar = inject(ReportarService);
  readonly foto = inject(MinhaFotoService);
  private readonly tema = inject(ThemeService);
  private readonly router = inject(Router);

  /** Pátio da sessão (null = nenhum selecionado). */
  readonly patio = input<TopbarPatio | null>(null);
  /** Usuário pode trocar de pátio (Admin/Transportadora com mais de um). */
  readonly podeTrocarPatio = input(false);
  readonly usuario = input('Usuário');
  readonly perfil = input('');
  readonly contextos = input<TopbarContexto[]>([]);
  readonly contextoAtual = input<string | null>(null);

  readonly trocarPatio = output<void>();
  readonly trocarContexto = output<string>();
  readonly sair = output<void>();

  private readonly temaAtual = toSignal(this.tema.theme$, {
    initialValue: this.tema.getCurrentTheme(),
  });
  readonly claro = computed(() => {
    const m = this.temaAtual().mode;
    if (m === 'auto') {
      return (
        typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: light)').matches
      );
    }
    return m === 'light';
  });

  readonly iniciais = computed(() => {
    const partes = this.usuario()
      .replace(/[._-]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return (
      partes.length > 1 ? partes[0][0] + partes[1][0] : (partes[0] ?? 'U').slice(0, 2)
    ).toUpperCase();
  });

  /** Trilha a partir do menu (não da URL): Grupo › Seção › Subseção › Tela. */
  readonly trilha = computed(() => {
    const a = this.nav.ativo();
    if (!a) return [];
    return [a.group.label, a.parent?.label, a.section?.label, a.item.label].filter(
      (x): x is string => !!x,
    );
  });

  constructor() {
    this.foto.carregar();
  }

  abrirMeuPerfil(): void {
    void this.router.navigateByUrl('/app/perfil');
  }

  abrirSuporte(): void {
    void this.router.navigateByUrl(SUPORTE_ROUTE);
  }

  alternarTema(): void {
    this.tema.setThemeMode(this.claro() ? 'dark' : 'light');
  }
}
