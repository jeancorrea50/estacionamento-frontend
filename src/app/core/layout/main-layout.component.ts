import {
  Component,
  signal,
  computed,
  effect,
  OnInit,
  OnDestroy,
  HostListener,
  PLATFORM_ID,
  inject,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterOutlet, Router, RouterModule, NavigationEnd } from '@angular/router';
import { A11yModule } from '@angular/cdk/a11y';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { NavService } from './shell/nav.service';
import { ShellSidebarComponent } from './shell/sidebar/sidebar.component';
import { ShellTopbarComponent, TopbarContexto, TopbarPatio } from './shell/topbar/topbar.component';
import {
  AcaoPalette,
  COMMAND_PALETTE_CONFIG,
  CommandPaletteDialog,
} from './shell/command-palette/command-palette.dialog';
import { ThemeService, ThemeMode } from '../services/theme.service';
import { filter } from 'rxjs/operators';
import { AuthService } from '../services/auth.service';
import { SignalrDashboardService } from '../services/signalr-dashboard.service';
import { SignalrNotificationService } from '../services/signalr-notification.service';
import { PortariaAlertasStore } from '../../features/movimentos/services/portaria-alertas.store';
import { AdminEstacionamentoSelectModalComponent } from './admin-estacionamento-select-modal/admin-estacionamento-select-modal.component';
import { InactivityWarningComponent } from './inactivity-warning/inactivity-warning.component';
import { decodeJwtPayload } from '../auth/jwt.util';
import { formatCnpj as formatCnpjCanonical } from '../../features/cadastro/directives/cnpj-format.directive';

const MOBILE_BREAKPOINT = 768;
const SIDEBAR_COLLAPSED_KEY = 'sidebarCollapsed';
const ACTIVE_ACCESS_CONTEXT_KEY = 'activeAccessContext';

interface AccessContext {
  contextKey: string;
  tipoAcesso: string;
  cnpj: string | null;
}

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterOutlet,
    RouterModule,
    A11yModule,
    ShellSidebarComponent,
    ShellTopbarComponent,
    AdminEstacionamentoSelectModalComponent,
    InactivityWarningComponent,
  ],
  templateUrl: './main-layout.component.html',
  styleUrls: ['./main-layout.component.scss'],
  host: {
    '[class.is-rail]': 'nav.rail()',
  },
})
export class MainLayoutComponent implements OnInit, OnDestroy {
  readonly nav = inject(NavService);
  private readonly dialog = inject(MatDialog);

  /** Pátio da sessão no formato da barra do topo. */
  readonly patioTopbar = computed<TopbarPatio | null>(() => {
    const e = this.sessionEstacionamento();
    return e ? { nome: e.razaoSocial, cnpj: e.cnpj ? this.formatCnpj(e.cnpj) : '' } : null;
  });

  readonly contextosTopbar = computed<TopbarContexto[]>(() =>
    this.accessContexts().map((c) => ({
      key: c.contextKey,
      label: c.cnpj ? `${c.tipoAcesso} - ${this.formatCnpj(c.cnpj)}` : c.tipoAcesso,
    }))
  );

  /** Ctrl/⌘+K abre a busca de telas; Esc fecha a gaveta do celular. */
  @HostListener('document:keydown', ['$event'])
  onKeydown(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      void this.abrirBusca();
    } else if (e.key === 'Escape' && this.nav.gavetaAberta()) {
      this.nav.fecharGaveta();
    }
  }

  async abrirBusca(): Promise<void> {
    if (this.dialog.openDialogs.length) return;
    this.nav.fecharGaveta();
    const ref = this.dialog.open<CommandPaletteDialog, void, AcaoPalette>(
      CommandPaletteDialog,
      COMMAND_PALETTE_CONFIG
    );
    const acoes: AcaoPalette[] = ['alternar-tema'];
    if (this.canTrocarEstacionamentoSessao()) acoes.push('trocar-patio');
    if (this.nav.destinos().some((d) => d.item.id === 'agendar')) acoes.push('novo-agendamento');
    ref.componentInstance.permitirAcoes(acoes);
    const acao = await firstValueFrom(ref.afterClosed());
    if (acao === 'trocar-patio') this.onTrocarPatio();
    if (acao === 'alternar-tema') this.toggleTheme();
    if (acao === 'novo-agendamento') void this.router.navigateByUrl('/app/agendar');
  }

  /** Botão do pátio na barra do topo: troca (com pátio) ou escolhe (sem pátio). */
  onTrocarPatio(): void {
    this.nav.fecharGaveta();
    if (this.sessionEstacionamento()) this.trocarEstacionamento();
    else this.abrirSelecaoEstacionamento();
  }

  sair(): void {
    this.authService.logout();
    void this.router.navigate(['/']);
  }
  private themeService = inject(ThemeService);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);
  private authService = inject(AuthService);
  private dashboardHub = inject(SignalrDashboardService);
  private notificationHub = inject(SignalrNotificationService);
  private portariaAlertas = inject(PortariaAlertasStore);

  sidebarCollapsed = false;
  readonly showEstacionamentoModal = signal(false);
  readonly sessionEstacionamento = signal<{
    razaoSocial: string;
    cnpj: string;
  } | null>(null);
  private persistSidebarCollapsed(): void {
    if (isPlatformBrowser(this.platformId) && typeof localStorage !== 'undefined') {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(this.sidebarCollapsed));
    }
  }
  private loadSidebarCollapsed(): void {
    if (isPlatformBrowser(this.platformId) && typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      this.sidebarCollapsed = v === 'true';
    }
  }
  private themeMode = signal<ThemeMode>('dark');
  isMobile = signal(false);
  mobileMenuOpen = signal(false);

  currentMode = computed(() => this.themeMode());
  isFullWidthContent = signal(false);
  /** Rotas de Movimentos mantêm o cromado “card sobre card”; demais telas usam UI plana (styles.css). */
  readonly isMovimentosRoute = signal(false);
  private routerSub?: { unsubscribe: () => void };
  readonly loggedUsername = signal<string>('Usuário');
  readonly loggedTipoAcesso = signal<string>('Acesso não identificado');
  readonly accessContexts = signal<AccessContext[]>([]);
  readonly selectedContextKey = signal<string | null>(null);
  readonly selectedContext = computed(
    () => this.accessContexts().find((ctx) => ctx.contextKey === this.selectedContextKey()) ?? null
  );
  readonly selectedContextLabel = computed(() => {
    const selected = this.selectedContext();
    if (!selected) return this.loggedTipoAcesso();
    return selected.cnpj
      ? `${selected.tipoAcesso} - ${this.formatCnpj(selected.cnpj)}`
      : selected.tipoAcesso;
  });
  readonly hasMultipleContexts = computed(() => this.accessContexts().length > 1);

  constructor() {
    this.themeMode.set(this.themeService.getCurrentTheme().mode);
    this.themeService.theme$.subscribe((t) => this.themeMode.set(t.mode));

    // Navegou → fecha a gaveta do celular.
    effect(() => {
      this.nav.url();
      untracked(() => this.nav.fecharGaveta());
    });

    // Celular: barra inferior fixa. Botões fixos das telas (FAB) sobem acima dela.
    effect(() => {
      const celular = this.nav.celular();
      if (isPlatformBrowser(this.platformId)) {
        document.documentElement.classList.toggle('has-bottom-nav', celular);
      }
    });
  }

  /** Sino de notificações (migrations/infra) — somente Admin. */
  isAdminUser(): boolean {
    return this.authService.isAdmin();
  }

  canTrocarEstacionamentoSessao(): boolean {
    return this.authService.canTrocarEstacionamentoSessao();
  }

  ngOnInit(): void {
    this.loadLoggedUserContext();
    this.refreshSessionEstacionamentoLabel();
    this.loadSidebarCollapsed();
    this.checkMobile();
    this.updateFullWidthContent(this.router.url);
    this.bootstrapEstacionamentoSessao();
    if (this.isAdminUser()) {
      void this.notificationHub.connect();
    }
    this.routerSub = this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd)
    ).subscribe((e) => {
      this.mobileMenuOpen.set(false);
      this.updateFullWidthContent(e.urlAfterRedirects ?? e.url);
    });
  }

  /** Aplica pátio cadastrado silenciosamente; modal só via Trocar/Selecionar no topbar. */
  private bootstrapEstacionamentoSessao(): void {
    if (!this.authService.canTrocarEstacionamentoSessao()) {
      this.refreshSessionEstacionamentoLabel();
      return;
    }

    this.authService.bootstrapEstacionamentoSessao().subscribe({
      next: (res) => {
        this.refreshSessionEstacionamentoLabel();
        if (res.applied) {
          void this.dashboardHub.reconnectForSession();
        }
      },
      error: () => this.refreshSessionEstacionamentoLabel(),
    });
  }

  abrirSelecaoEstacionamento(): void {
    if (!this.authService.canTrocarEstacionamentoSessao()) return;
    this.showEstacionamentoModal.set(true);
  }

  onEstacionamentoSelected(): void {
    this.showEstacionamentoModal.set(false);
    this.refreshSessionEstacionamentoLabel();
    // Hub + HTTP devem usar o JWT do pátio novo (EmpresaId/CodExportacao).
    const url = this.router.url;
    this.portariaAlertas.clear();
    void this.dashboardHub.reconnectForSession().finally(() => {
      void this.router.navigateByUrl('/', { skipLocationChange: true }).then(() => {
        void this.router.navigateByUrl(url);
      });
    });
  }

  /** Atalho quando o lookup de pátios falha: abre o mapa sem sessão operacional. */
  abrirEcossistemaSemPatio(): void {
    this.showEstacionamentoModal.set(false);
    void this.router.navigateByUrl('/app/administracao/ecossistema');
  }

  trocarEstacionamento(): void {
    if (!this.authService.isAdmin() && !this.authService.isTransportadoraRole()) return;
    // Transportadora: abre a lista SEM limpar o pátio atual. A lista dos pátios dela depende de
    // achar o CNPJ no banco do pátio da sessão; a troca acontece ao escolher outro pátio
    // (ou "Continuar neste pátio" mantém o atual).
    if (this.authService.isTransportadoraRole() && !this.authService.isAdmin()) {
      this.showEstacionamentoModal.set(true);
      return;
    }
    this.authService.selecionarEstacionamentoSessao({ limpar: true }).subscribe({
      next: (res) => {
        if (!res.success) {
          // Mesmo com falha na API, limpa sessão local para reabrir o modal.
          this.authService.clearSessionEstacionamento();
        }
        this.dashboardHub.clearState();
        this.portariaAlertas.clear();
        void this.dashboardHub.disconnect();
        this.refreshSessionEstacionamentoLabel();
        this.showEstacionamentoModal.set(true);
      },
      error: () => {
        this.authService.clearSessionEstacionamento();
        this.dashboardHub.clearState();
        this.portariaAlertas.clear();
        void this.dashboardHub.disconnect();
        this.refreshSessionEstacionamentoLabel();
        this.showEstacionamentoModal.set(true);
      },
    });
  }

  private refreshSessionEstacionamentoLabel(): void {
    if (!this.authService.isAdmin() && !this.authService.isTransportadoraRole()) {
      this.sessionEstacionamento.set(null);
      return;
    }
    const session = this.authService.getSessionEstacionamento();
    if (!session?.id) {
      this.sessionEstacionamento.set(null);
      return;
    }
    const razaoSocial =
      session.razaoSocial?.trim() ||
      session.nome?.trim() ||
      `Pátio ${session.id}`;
    this.sessionEstacionamento.set({
      razaoSocial,
      cnpj: session.cnpj?.trim() || '',
    });
  }

  private updateFullWidthContent(url: string): void {
    const movimentos = url.includes('/movimentos') || url.includes('/patio');
    this.isMovimentosRoute.set(movimentos);
    const estacionamento = url.includes('/cadastro/estacionamento');
    const transportadora = url.includes('/cadastro/transportadora') || url.includes('/cadastro/veiculo') || url.includes('/cadastro/motorista');
    const financeiro = url.includes('/financeiro') || url.includes('/faturamento');
    const acessos = url.includes('/configuracoes/');
    const gerenciamento = url.includes('/gerenciamento');
    const redeCredenciada = url.includes('/rede-credenciada');
    const ecossistema = url.includes('/administracao/ecossistema');
    this.isFullWidthContent.set(
      movimentos ||
        estacionamento ||
        transportadora ||
        financeiro ||
        acessos ||
        gerenciamento ||
        redeCredenciada ||
        ecossistema
    );
  }

  ngOnDestroy(): void {
    this.routerSub?.unsubscribe();
    void this.notificationHub.disconnect();
  }

  @HostListener('window:resize')
  checkMobile(): void {
    if (isPlatformBrowser(this.platformId) && typeof window !== 'undefined') {
      this.isMobile.set(window.innerWidth <= MOBILE_BREAKPOINT);
      if (window.innerWidth > MOBILE_BREAKPOINT) {
        this.mobileMenuOpen.set(false);
      }
    }
  }

  onSidebarCollapsed(collapsed: boolean): void {
    this.sidebarCollapsed = collapsed;
    this.persistSidebarCollapsed();
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update((v) => !v);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  toggleTheme(): void {
    const next = this.currentMode() === 'dark' ? 'light' : 'dark';
    this.themeService.setThemeMode(next);
  }

  onAccessContextChange(rawValue: string): void {
    const contextKey = rawValue?.trim();
    if (!contextKey) return;
    this.selectedContextKey.set(contextKey);
    if (isPlatformBrowser(this.platformId) && typeof localStorage !== 'undefined') {
      localStorage.setItem(ACTIVE_ACCESS_CONTEXT_KEY, contextKey);
    }
    if (isPlatformBrowser(this.platformId) && typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(
        new CustomEvent('app:access-context-changed', {
          detail: { contextKey }
        })
      );
    }
  }

  private loadLoggedUserContext(): void {
    const loggedUser = this.authService.getLoggedUser();
    if (loggedUser?.username?.trim()) {
      this.loggedUsername.set(loggedUser.username.trim());
    }

    const token = this.authService.getAccessToken();
    const payload = token ? decodeJwtPayload(token) : null;
    const defaultTipo = this.resolveTipoAcesso(
      loggedUser?.perfil ?? null,
      Array.isArray(loggedUser?.permissionKeys) ? loggedUser!.permissionKeys : []
    );

    this.loggedTipoAcesso.set(defaultTipo);
    const contexts = this.extractAccessContexts(payload, loggedUser as unknown as Record<string, unknown> | null, defaultTipo);
    this.accessContexts.set(contexts);

    const preferred = this.loadPreferredContextKey();
    const selected = preferred && contexts.some((c) => c.contextKey === preferred)
      ? preferred
      : contexts[0]?.contextKey ?? null;

    this.selectedContextKey.set(selected);
    if (selected && isPlatformBrowser(this.platformId) && typeof localStorage !== 'undefined') {
      localStorage.setItem(ACTIVE_ACCESS_CONTEXT_KEY, selected);
    }
  }

  private loadPreferredContextKey(): string | null {
    if (!isPlatformBrowser(this.platformId) || typeof localStorage === 'undefined') return null;
    const saved = localStorage.getItem(ACTIVE_ACCESS_CONTEXT_KEY);
    return saved?.trim() ? saved.trim() : null;
  }

  private resolveTipoAcesso(perfil: string | null, permissionKeys: string[]): string {
    const role = (perfil ?? '').trim().toLowerCase();
    if (role === 'admin' || role === 'administrator') return 'Admin';
    if (role.includes('transportadora')) return 'Transportadora';
    if (role.includes('estacionamento')) return 'Estacionamento';

    const keys = permissionKeys.map((k) => k.toLowerCase());
    if (keys.some((k) => k.includes('transportadora'))) return 'Transportadora';
    if (keys.some((k) => k.includes('estacionamento'))) return 'Estacionamento';
    return perfil?.trim() || 'Operacional';
  }

  private extractAccessContexts(
    payload: Record<string, unknown> | null,
    loggedUser: Record<string, unknown> | null,
    fallbackTipo: string
  ): AccessContext[] {
    const seen = new Set<string>();
    const contexts: AccessContext[] = [];
    const sourceCandidates = [
      this.readCandidates(payload),
      this.readCandidates(loggedUser),
    ];

    for (const candidates of sourceCandidates) {
      for (const candidate of candidates) {
        const parsed = this.parseContextCandidate(candidate, fallbackTipo);
        for (const ctx of parsed) {
          if (seen.has(ctx.contextKey)) continue;
          seen.add(ctx.contextKey);
          contexts.push(ctx);
        }
      }
    }

    if (contexts.length === 0) {
      contexts.push({
        contextKey: this.buildContextKey(fallbackTipo, null),
        tipoAcesso: fallbackTipo,
        cnpj: null
      });
    }
    return contexts;
  }

  private readCandidates(source: Record<string, unknown> | null): unknown[] {
    if (!source) return [];
    const keys = ['acessos', 'vinculos', 'empresas', 'cnpjs', 'accesses', 'contexts', 'tenants', 'companies'];
    const out: unknown[] = [];
    for (const k of keys) {
      const value = source[k];
      if (Array.isArray(value)) out.push(...value);
      else if (value != null) out.push(value);
    }
    return out;
  }

  private parseContextCandidate(candidate: unknown, fallbackTipo: string): AccessContext[] {
    if (typeof candidate === 'string') {
      const cnpj = this.normalizeCnpj(candidate);
      if (!cnpj) return [];
      return [{
        contextKey: this.buildContextKey(fallbackTipo, cnpj),
        tipoAcesso: fallbackTipo,
        cnpj
      }];
    }

    if (!candidate || typeof candidate !== 'object') return [];
    const rec = candidate as Record<string, unknown>;

    if (Array.isArray(rec['cnpjs'])) {
      const nested = rec['cnpjs']
        .map((value) => this.normalizeCnpj(value))
        .filter((value): value is string => Boolean(value));
      if (nested.length > 0) {
        const tipo = this.normalizeTipoFromRecord(rec, fallbackTipo);
        return nested.map((cnpj) => ({
          contextKey: this.buildContextKey(tipo, cnpj),
          tipoAcesso: tipo,
          cnpj
        }));
      }
    }

    const tipo = this.normalizeTipoFromRecord(rec, fallbackTipo);
    const cnpjRaw =
      rec['cnpj'] ??
      rec['Cnpj'] ??
      rec['documento'] ??
      rec['Documento'] ??
      rec['cpfCnpj'] ??
      rec['doc'];
    const cnpj = this.normalizeCnpj(cnpjRaw);
    return [{
      contextKey: this.buildContextKey(tipo, cnpj),
      tipoAcesso: tipo,
      cnpj
    }];
  }

  private normalizeTipoFromRecord(rec: Record<string, unknown>, fallback: string): string {
    const rawTipo =
      rec['tipoAcesso'] ??
      rec['tipo'] ??
      rec['perfil'] ??
      rec['role'] ??
      rec['TipoAcesso'] ??
      rec['Perfil'] ??
      rec['Role'];
    if (typeof rawTipo !== 'string' || !rawTipo.trim()) return fallback;
    return this.resolveTipoAcesso(rawTipo.trim(), []);
  }

  private normalizeCnpj(value: unknown): string | null {
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    const digits = String(value).replace(/\D/g, '');
    return digits.length === 14 ? digits : null;
  }

  formatCnpjDisplay(value: string | null | undefined): string {
    const raw = String(value ?? '').trim();
    if (!raw) return 'CNPJ não informado';
    return this.formatCnpj(raw);
  }

  private formatCnpj(value: string): string {
    return formatCnpjCanonical(value);
  }

  private buildContextKey(tipoAcesso: string, cnpj: string | null): string {
    return `${tipoAcesso.toLowerCase()}::${cnpj ?? 'sem-cnpj'}`;
  }
}
