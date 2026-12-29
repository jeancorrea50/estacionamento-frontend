import { CommonModule, DatePipe, formatDate } from '@angular/common';
import { Component, HostListener, LOCALE_ID, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { MatDialog } from '@angular/material/dialog';
import { abrirConfirmacaoCadastro } from '../../components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';
import {
  ConviteTransportadoraApiService,
  ConviteTransportadoraDto,
} from '../../../convite/services/convite-transportadora-api.service';
import { CADASTRO_TRANSPORTADORAS_ROUTE } from '../../cadastro-rotas';
import { PermissionCacheService } from '../../../../core/services/permission-cache.service';
import { formatCnpj } from '../../directives/cnpj-format.directive';
import { formatTelefone } from '../../directives/telefone-format.directive';
import { formatCep } from '../../directives/cep-format.directive';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';
import {
  GTS_GRID_SERVER_COL_DEF,
  type GtsPill,
  gtsActionsColumn,
  gtsDash,
  gtsEscapeHtml,
  gtsPillColumn,
  gtsServerPagedGridOptions,
  injectGtsGridTheme,
} from '../../../../shared/grid';
import { CampoBuscaComponent } from '../../../../shared/ui/campo-busca/campo-busca.component';

type StepKey = 1 | 2 | 3 | 4;

@Component({
  selector: 'app-convites-transportadora-page',
  standalone: true,
  imports: [CampoBuscaComponent, CommonModule, DatePipe, FormsModule, MatSnackBarModule, RouterLink, AgGridAngular],
  templateUrl: './convites-transportadora-page.component.html',
  styleUrls: ['./convites-transportadora-page.component.scss'],
})
export class ConvitesTransportadoraPageComponent implements OnInit {
  private readonly api = inject(ConviteTransportadoraApiService);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly permissionCache = inject(PermissionCacheService);
  private readonly locale = inject(LOCALE_ID);

  /* ---------- Grade padrão (shared/grid) — paginação pela API (rodapé da tela) ---------- */
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_SERVER_COL_DEF;
  readonly gridOptions = gtsServerPagedGridOptions<ConviteTransportadoraDto>(
    { emptyMessage: 'Nenhum convite encontrado.' },
    { getRowId: (p) => String(p.data.id), rowHeight: 58 },
  );
  readonly columnDefs: ColDef<ConviteTransportadoraDto>[] = [
    {
      headerName: 'Responsável',
      colId: 'responsavel',
      flex: 1.5,
      minWidth: 190,
      valueGetter: (p) => gtsDash(p.data?.responsavelNome),
      cellRenderer: (p: ICellRendererParams<ConviteTransportadoraDto>) => {
        const c = p.data;
        if (!c) return '';
        const tel = c.responsavelTelefone?.trim()
          ? `<div class="cvl-grid__sub">${gtsEscapeHtml(this.formatTelefone(c.responsavelTelefone))}</div>`
          : '';
        return `<div class="cvl-grid__stack"><strong>${gtsEscapeHtml(gtsDash(c.responsavelNome))}</strong>${tel}</div>`;
      },
    },
    {
      headerName: 'E-mail',
      colId: 'emailConvidado',
      flex: 1.5,
      minWidth: 190,
      valueGetter: (p) => p.data?.emailConvidado || '—',
      tooltipValueGetter: (p) => p.data?.emailConvidado || null,
    },
    {
      headerName: 'Empresa',
      colId: 'empresa',
      flex: 1.5,
      minWidth: 190,
      valueGetter: (p) => (p.data ? this.nomeEmpresa(p.data) : ''),
      cellRenderer: (p: ICellRendererParams<ConviteTransportadoraDto>) => {
        const c = p.data;
        if (!c) return '';
        const cnpj = c.cnpj?.trim() ? `<div class="cvl-grid__sub">${gtsEscapeHtml(this.formatCnpj(c.cnpj))}</div>` : '';
        return `<div class="cvl-grid__stack"><span>${gtsEscapeHtml(this.nomeEmpresa(c))}</span>${cnpj}</div>`;
      },
    },
    gtsPillColumn<ConviteTransportadoraDto>('Status', (c) => this.pillStatus(c.status), { width: 190, minWidth: 170 }),
    {
      headerName: 'Etapa',
      colId: 'etapa',
      width: 200,
      minWidth: 180,
      valueGetter: (p) => (p.data ? this.labelEtapa(p.data.etapaAtual, p.data.status) : ''),
      cellRenderer: (p: ICellRendererParams<ConviteTransportadoraDto>) => {
        const c = p.data;
        if (!c) return '';
        const pct = this.progressoPercent(c);
        return (
          `<div class="cvl-grid__stack cvl-grid__etapa"><span>${gtsEscapeHtml(this.labelEtapa(c.etapaAtual, c.status))}</span>` +
          `<div class="cvl-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">` +
          `<span class="cvl-progress__bar" style="width:${pct}%"></span></div></div>`
        );
      },
    },
    {
      headerName: 'Criado',
      colId: 'dataCriacao',
      width: 150,
      valueGetter: (p) =>
        p.data?.dataCriacao ? formatDate(p.data.dataCriacao, 'dd/MM/yyyy HH:mm', this.locale) : '—',
    },
    gtsActionsColumn<ConviteTransportadoraDto>({
      rowLabel: (c) => 'do convite ' + c.id,
      actions: [
        {
          id: 'ver',
          icon: 'visibility',
          label: 'Ver progresso',
          display: 'text',
          variant: 'primary',
          run: (c) => this.abrirDetalhe(c),
        },
      ],
    }),
  ];

  formatCnpj(value: string | null | undefined): string {
    return formatCnpj(String(value ?? ''));
  }

  formatTelefone(value: string | null | undefined): string {
    return formatTelefone(String(value ?? ''));
  }

  formatCep(value: string | null | undefined): string {
    return formatCep(String(value ?? ''));
  }

  /** Convite usa as claims de transportadora: criar/reenviar = gravar, cancelar = alterar. */
  get canGravar(): boolean {
    return this.permissionCache.allows('transportadora', 'gravar');
  }

  get canAlterar(): boolean {
    return this.permissionCache.allows('transportadora', 'alterar');
  }

  readonly transportadorasRoute = CADASTRO_TRANSPORTADORAS_ROUTE;
  readonly loading = signal(false);
  readonly reenviandoId = signal<number | null>(null);
  readonly cancelandoId = signal<number | null>(null);
  readonly itens = signal<ConviteTransportadoraDto[]>([]);
  readonly totalCount = signal(0);
  readonly pageCount = signal(0);
  readonly detalhe = signal<ConviteTransportadoraDto | null>(null);

  numeroPagina = 1;
  tamanhoPagina = 10;
  readonly opcoesTamanhoPagina = [5, 10, 20, 50];
  busca = '';
  statusFiltro = '';

  readonly statusOpcoes = [
    { value: '', label: 'Todos' },
    { value: 'Pendente', label: 'Convite enviado' },
    { value: 'EmAndamento', label: 'Em andamento' },
    { value: 'Concluido', label: 'Concluído' },
    { value: 'Expirado', label: 'Expirado' },
    { value: 'Cancelado', label: 'Cancelado' },
  ];

  readonly steps: { key: StepKey; label: string; icon: string }[] = [
    { key: 1, label: 'Acesso', icon: 'person' },
    { key: 2, label: 'Responsável', icon: 'badge' },
    { key: 3, label: 'Empresa', icon: 'local_shipping' },
    { key: 4, label: 'Endereço', icon: 'home' },
  ];

  get totalPaginas(): number {
    return Math.max(1, this.pageCount() || Math.ceil(this.totalCount() / Math.max(this.tamanhoPagina, 1)));
  }

  get intervaloExibicao(): { de: number; ate: number } {
    const total = this.totalCount();
    if (total === 0) return { de: 0, ate: 0 };
    const de = (this.numeroPagina - 1) * this.tamanhoPagina + 1;
    const ate = Math.min(this.numeroPagina * this.tamanhoPagina, total);
    return { de, ate };
  }

  ngOnInit(): void {
    this.carregar();
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.detalhe()) this.fecharDetalhe();
  }

  carregar(resetPage = false): void {
    if (resetPage) this.numeroPagina = 1;
    this.loading.set(true);
    this.api
      .listar({
        NumeroPagina: this.numeroPagina,
        TamanhoPagina: this.tamanhoPagina,
        Status: this.statusFiltro || undefined,
        Busca: this.busca.trim() || undefined,
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (page) => {
          this.itens.set(page.results);
          this.totalCount.set(page.rowCount);
          this.pageCount.set(page.pageCount);
          this.numeroPagina = page.currentPage || this.numeroPagina;
          this.tamanhoPagina = page.pageSize || this.tamanhoPagina;
          const aberto = this.detalhe();
          if (aberto) {
            const atualizado = page.results.find((x) => x.id === aberto.id);
            if (atualizado) this.detalhe.set(atualizado);
          }
        },
        error: (err: { message?: string } | unknown) => {
          const msg =
            err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
              ? err.message
              : 'Não foi possível carregar os convites.';
          this.snack.open(msg, 'Fechar', { duration: 5000 });
        },
      });
  }

  buscar(): void {
    this.carregar(true);
  }

  limparFiltros(): void {
    this.busca = '';
    this.statusFiltro = '';
    this.carregar(true);
  }

  onTamanhoPaginaChange(value: number | string): void {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return;
    this.tamanhoPagina = n;
    this.carregar(true);
  }

  irParaPagina(pagina: number): void {
    const dest = Math.min(Math.max(1, pagina), this.totalPaginas);
    if (dest === this.numeroPagina) return;
    this.numeroPagina = dest;
    this.carregar();
  }

  abrirDetalhe(c: ConviteTransportadoraDto): void {
    this.detalhe.set(c);
  }

  fecharDetalhe(): void {
    this.detalhe.set(null);
  }

  isDone(etapaAtual: number, key: StepKey, status: string): boolean {
    if (this.isConcluido(status)) return true;
    return etapaAtual > key;
  }

  isActive(etapaAtual: number, key: StepKey, status: string): boolean {
    if (this.isConcluido(status) || this.isCancelado(status)) return false;
    return etapaAtual === key;
  }

  isConcluido(status: string): boolean {
    return /concluido|concluído/i.test(status ?? '');
  }

  isCancelado(status: string): boolean {
    return /cancelado/i.test(status ?? '');
  }

  isExpirado(status: string): boolean {
    return /expirado/i.test(status ?? '');
  }

  podeReenviar(c: ConviteTransportadoraDto): boolean {
    return !this.isConcluido(c.status) && !this.isCancelado(c.status);
  }

  labelStatus(status: string): string {
    const s = (status ?? '').trim();
    if (/pendente/i.test(s)) return 'Convite enviado';
    if (/emandamento|em_andamento|em andamento/i.test(s)) return 'Cadastro em andamento';
    if (/concluido|concluído/i.test(s)) return 'Concluído';
    if (/expirado/i.test(s)) return 'Expirado';
    if (/cancelado/i.test(s)) return 'Cancelado';
    return s || '—';
  }

  labelEtapa(etapaAtual: number, status: string): string {
    if (this.isConcluido(status)) return 'Todas as etapas';
    const step = this.steps.find((s) => s.key === etapaAtual);
    return step ? `Etapa ${etapaAtual}: ${step.label}` : `Etapa ${etapaAtual}`;
  }

  progressoPercent(c: ConviteTransportadoraDto): number {
    if (this.isConcluido(c.status)) return 100;
    const etapa = Math.min(Math.max(c.etapaAtual || 1, 1), 4);
    return Math.round(((etapa - 1) / 4) * 100);
  }

  reenviar(c: ConviteTransportadoraDto): void {
    if (!this.canGravar || !this.podeReenviar(c) || this.reenviandoId() != null) return;
    this.reenviandoId.set(c.id);
    this.api
      .reenviar(c.id)
      .pipe(finalize(() => this.reenviandoId.set(null)))
      .subscribe({
        next: (atualizado) => {
          this.patchItem(atualizado);
          const etapa = atualizado.etapaAtual ?? c.etapaAtual;
          const emailOk = atualizado.emailEnviado;
          this.snack.open(
            emailOk
              ? `Convite reenviado. O responsável continua na etapa ${etapa}.`
              : `Link pronto (etapa ${etapa}). E-mail não enviado — use WhatsApp.`,
            'Fechar',
            { duration: 5500 }
          );
        },
        error: (err: { message?: string } | unknown) => {
          const msg =
            err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
              ? err.message
              : 'Falha ao reenviar convite.';
          this.snack.open(msg, 'Fechar', { duration: 5000 });
        },
      });
  }

  cancelar(c: ConviteTransportadoraDto): void {
    if (!this.canAlterar) return;
    if (this.isConcluido(c.status) || this.isCancelado(c.status) || this.cancelandoId() != null) {
      return;
    }
    abrirConfirmacaoCadastro(this.dialog, {
      titulo: "Cancelar convite",
      mensagem: `Cancelar o convite de ${c.emailConvidado}? O link enviado deixará de ser válido.`,
      confirmLabel: "Cancelar convite",
    }).subscribe((ok) => {
      if (ok) this.cancelarConfirmado(c);
    });
  }

  private cancelarConfirmado(c: ConviteTransportadoraDto): void {
    this.cancelandoId.set(c.id);
    this.api
      .cancelar(c.id)
      .pipe(finalize(() => this.cancelandoId.set(null)))
      .subscribe({
        next: (atualizado) => {
          this.patchItem(atualizado);
          this.snack.open('Convite cancelado.', 'Fechar', { duration: 3500 });
        },
        error: (err: { message?: string } | unknown) => {
          const msg =
            err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
              ? err.message
              : 'Falha ao cancelar convite.';
          this.snack.open(msg, 'Fechar', { duration: 5000 });
        },
      });
  }

  async copiarLink(c: ConviteTransportadoraDto): Promise<void> {
    const link = (c.urlConvite ?? '').trim();
    if (!link) {
      this.snack.open('Link do convite indisponível.', 'Fechar', { duration: 3500 });
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      this.snack.open('Link copiado!', 'Fechar', { duration: 2500 });
    } catch {
      this.snack.open('Não foi possível copiar o link.', 'Fechar', { duration: 3500 });
    }
  }

  abrirWhatsApp(c: ConviteTransportadoraDto): void {
    const url = (c.urlWhatsApp ?? '').trim();
    if (!url) {
      this.snack.open('WhatsApp indisponível para este convite.', 'Fechar', { duration: 3500 });
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  trackById(_: number, c: ConviteTransportadoraDto): number {
    return c.id;
  }

  private nomeEmpresa(c: ConviteTransportadoraDto): string {
    return c.razaoSocial?.trim() || c.nomeFantasia?.trim() || '—';
  }

  /** Mesmas regras de cor do `cvl-pill` usado antes na tabela. */
  private pillStatus(status: string): GtsPill {
    const label = this.labelStatus(status);
    if (this.isConcluido(status)) return { label, tone: 'success' };
    if (this.isExpirado(status)) return { label, tone: 'warning' };
    if (this.isCancelado(status)) return { label, tone: 'neutral' };
    return { label, tone: 'info' };
  }

  private patchItem(atualizado: ConviteTransportadoraDto): void {
    this.itens.update((lista) =>
      lista.map((x) => (x.id === atualizado.id ? { ...x, ...atualizado } : x))
    );
    const aberto = this.detalhe();
    if (aberto?.id === atualizado.id) {
      this.detalhe.set({ ...aberto, ...atualizado });
    }
  }
}
