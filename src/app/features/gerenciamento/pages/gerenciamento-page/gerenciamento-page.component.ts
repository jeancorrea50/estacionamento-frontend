import { CabecalhoPaginaComponent } from '../../../../shared/ui/cabecalho-pagina/cabecalho-pagina.component';
import {
  Component,
  inject,
  ChangeDetectorRef,
  signal,
  OnInit,
  OnDestroy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';
import { Subscription, firstValueFrom } from 'rxjs';
import { filter, finalize, take } from 'rxjs/operators';
import { GerenciamentoService } from '../../services/gerenciamento.service';
import {
  GerenciamentoFiltros,
  UsuarioGerenciamentoForm,
  UsuarioGerenciamentoItem
} from '../../models/gerenciamento.types';
import { ApplicationRole } from '../../../cadastro/services/acessos-perfis.service';
import {
  EstacionamentoLookupService,
  LookupOption as EstacionamentoOption
} from '../../../cadastro/services/estacionamento-lookup.service';
import {
  TransportadoraLookupService,
  LookupOption as TransportadoraOption,
  TransportadoraCentralOption
} from '../../../cadastro/services/transportadora-lookup.service';
import { ProfilePermissionsStoreService } from '../../../cadastro/services/profile-permissions-store.service';
import { PermissionCacheService } from '../../../../core/services/permission-cache.service';
import { ToastService } from '../../../../core/api/services/toast.service';
import {
  GTS_GRID_SERVER_COL_DEF,
  gtsActionsColumn,
  gtsDash,
  gtsEscapeHtml,
  gtsPillColumn,
  gtsServerPagedGridOptions,
  injectGtsGridTheme,
  type GtsPill,
} from '../../../../shared/grid';
import {
  CadastroConfirmDialogComponent,
  abrirConfirmacaoCadastro,
  type CadastroConfirmDialogData
} from '../../../cadastro/components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';
import type {
  RegistroResult,
  UsuarioDetalheOutput,
  UsuarioCadastroOpcoes,
  UsuarioPapelOpcao
} from '../../../../core/api/types/usuario-api.types';
import { ApiError } from '../../../../core/api/models';
import { UsuarioApiService } from '../../../../core/api/services/usuario-api.service';
import { CampoFotoComponent } from '../../../../shared/ui/foto/campo-foto.component';
import { mensagemErroApi } from '../../../../shared/utils/mensagem-erro-api';
import { CampoBuscaComponent } from '../../../../shared/ui/campo-busca/campo-busca.component';

@Component({
  selector: 'app-gerenciamento-page',
  standalone: true,
  imports: [CampoFotoComponent, CampoBuscaComponent, CommonModule, FormsModule, MatDialogModule, AgGridAngular, CabecalhoPaginaComponent],
  templateUrl: './gerenciamento-page.component.html',
  styleUrls: ['./gerenciamento-page.component.scss']
})
export class GerenciamentoPageComponent implements OnInit, OnDestroy {
  private gerenciamentoService = inject(GerenciamentoService);
  private usuarioApi = inject(UsuarioApiService);
  private EstacionamentoLookup = inject(EstacionamentoLookupService);
  private transportadoraLookup = inject(TransportadoraLookupService);
  private profileStore = inject(ProfilePermissionsStoreService);
  private permissionCache = inject(PermissionCacheService);
  private toast = inject(ToastService);
  private dialog = inject(MatDialog);
  private cdr = inject(ChangeDetectorRef);

  /** Permissões alinhadas ao back ([PermissionAuthorize]). Lidas do cache a cada checagem. */
  get canVisualizar(): boolean {
    return this.permissionCache.has('usuario.visualizar') || this.permissionCache.hasAny(['*']);
  }

  get canGravar(): boolean {
    return this.permissionCache.has('usuario.gravar') || this.permissionCache.hasAny(['*']);
  }

  get canAlterar(): boolean {
    return this.permissionCache.has('usuario.alterar') || this.permissionCache.hasAny(['*']);
  }

  get canExcluir(): boolean {
    return this.permissionCache.has('usuario.excluir') || this.permissionCache.hasAny(['*']);
  }

  get podeCadastrarUsuario(): boolean {
    return this.canGravar && this.opcoesCadastro?.podeCadastrar === true;
  }

  get papeisPermitidos(): UsuarioPapelOpcao[] {
    return this.opcoesCadastro?.tiposPapel ?? [];
  }

  /** Admin (TipoPapel.Administrador = 4) pode atribuir qualquer perfil, inclusive Admin. */
  get podeAtribuirPerfilAdmin(): boolean {
    return this.opcoesCadastro?.papelLogado === 4;
  }

  /** Papel Administrador (4) é global: não exige vínculo com estacionamento/transportadora. */
  get ehPapelAdministrador(): boolean {
    return this.form.tipoPapel === 4;
  }

  /** Perfis listáveis/atribuíveis conforme o nível do usuário logado. */
  get perfisDisponiveis(): ApplicationRole[] {
    if (this.podeAtribuirPerfilAdmin) {
      return this.perfisList;
    }
    return this.perfisList.filter((p) => !this.ehPerfilAdmin(p));
  }

  /** Cadastro de usuário: somente pessoa física. */
  get tiposPessoaDoPapel(): { value: 1 | 2; label: string }[] {
    return [{ value: 1, label: 'Física' }];
  }

  get papelSelecionado(): UsuarioPapelOpcao | undefined {
    if (this.form.tipoPapel == null) return undefined;
    return this.papeisPermitidos.find((p) => p.value === this.form.tipoPapel);
  }

  get documentoLabel(): string {
    return 'CPF';
  }

  get documentoMaxLength(): number {
    return 14;
  }

  get documentoPlaceholder(): string {
    return '000.000.000-00';
  }

  filtros: GerenciamentoFiltros = { nomeOuEmail: '', perfilNome: '', statusFiltro: '' };

  /** Paginação apenas na UI (lista já carregada pelo mesmo fluxo `buscar`). */
  readonly itensPorPagina = 10;
  paginaAtual = 1;

  loading = false;
  erro: string | null = null;
  itens: UsuarioGerenciamentoItem[] = [];
  buscaRealizada = false;
  perfisList: ApplicationRole[] = [];

  modalFormOpen = signal(false);
  modalVerOpen = signal(false);
  isEdit = signal(false);
  fotoUrl = signal<string | null>(null);
  enviandoFoto = signal(false);
  /** Foto escolhida no cadastro novo; vai para a API depois que o usuário é criado. */
  private fotoPendente: File | null = null;
  editItem = signal<UsuarioGerenciamentoItem | null>(null);
  itemVer = signal<UsuarioGerenciamentoItem | null>(null);
  saveError = signal<string | null>(null);
  saving = signal(false);
  carregandoDetalhe = signal(false);
  reenviandoId = signal<string | null>(null);
  usuarioSomenteLeitura = false;
  mostrarSenha = false;
  mostrarConfirmarSenha = false;

  form: UsuarioGerenciamentoForm = this.getEmptyForm();

  EstacionamentoOptions = signal<EstacionamentoOption[]>([]);
  EstacionamentoCarregando = signal(false);
  transportadoraOptions = signal<TransportadoraOption[]>([]);
  transportadoraCarregando = signal(false);
  estacionamentoBuscaTermo = '';
  transportadoraBuscaTermo = '';
  perfilBuscaTermo = '';
  vinculoBuscaErro: string | null = null;
  vinculoDropdownOpen = signal(false);
  perfilDropdownOpen = signal(false);
  opcoesCadastro: UsuarioCadastroOpcoes | null = null;

  /** Filtros da lista (Admin): mesmo padrão de busca do vínculo (campo + lupa + lista). */
  filtroEstacionamentoTermo = '';
  filtroEstacionamentoOptions = signal<EstacionamentoOption[]>([]);
  filtroEstacionamentoCarregando = signal(false);
  filtroEstacionamentoDropdownOpen = signal(false);
  filtroTransportadoraTermo = '';
  filtroTransportadoraOptions = signal<TransportadoraCentralOption[]>([]);
  filtroTransportadoraCarregando = signal(false);
  filtroTransportadoraDropdownOpen = signal(false);
  filtroBuscaErro: string | null = null;
  private subs = new Subscription();
  private buscaSub?: Subscription;

  ngOnInit(): void {
    this.carregarPerfis();
    this.carregarOpcoesCadastro();
    this.buscar();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    this.buscaSub?.unsubscribe();
  }

  get totalRegistros(): number {
    return this.itens.length;
  }

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.totalRegistros / this.itensPorPagina));
  }

  /** Memoizado: a grade recebe a mesma referência enquanto lista e página não mudam. */
  private paginaCache: {
    itens: UsuarioGerenciamentoItem[];
    pagina: number;
    linhas: UsuarioGerenciamentoItem[];
  } | null = null;

  get itensPagina(): UsuarioGerenciamentoItem[] {
    const c = this.paginaCache;
    if (c && c.itens === this.itens && c.pagina === this.paginaAtual) return c.linhas;
    const start = (this.paginaAtual - 1) * this.itensPorPagina;
    const linhas = this.itens.slice(start, start + this.itensPorPagina);
    this.paginaCache = { itens: this.itens, pagina: this.paginaAtual, linhas };
    return linhas;
  }

  /* ---------- Grade padrão (shared/grid) — paginação pelo rodapé da tela ---------- */
  readonly gridTheme = injectGtsGridTheme();
  readonly defaultColDef = GTS_GRID_SERVER_COL_DEF;
  readonly gridOptions = gtsServerPagedGridOptions<UsuarioGerenciamentoItem>({
    emptyMessage: 'Nenhum registro encontrado.',
  });

  readonly columnDefs: ColDef<UsuarioGerenciamentoItem>[] = [
    {
      headerName: 'Nome',
      field: 'nome',
      flex: 1.4,
      minWidth: 170,
      cellClass: 'gts-grid__key',
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'nome',
    },
    {
      headerName: 'CPF',
      field: 'cpf',
      width: 140,
      minWidth: 130,
      cellClass: 'gts-grid__mono',
      valueFormatter: (p) => gtsDash(p.value),
    },
    {
      headerName: 'E-mail',
      field: 'email',
      flex: 1.4,
      minWidth: 180,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'email',
    },
    gtsPillColumn<UsuarioGerenciamentoItem>('E-mail conf.', (u) => this.emailConfirmadoPill(u), {
      colId: 'emailConfirmado',
      width: 140,
      minWidth: 130,
    }),
    {
      headerName: 'Login',
      field: 'userName',
      flex: 1,
      minWidth: 130,
      valueFormatter: (p) => gtsDash(p.value),
      tooltipField: 'userName',
    },
    gtsPillColumn<UsuarioGerenciamentoItem>('Perfil', (u) => this.perfilPill(u.perfil), {
      colId: 'perfil',
      width: 150,
      minWidth: 130,
      tooltipField: 'perfil',
    }),
    {
      headerName: 'Vínculo',
      colId: 'vinculo',
      flex: 1.3,
      minWidth: 170,
      autoHeight: true,
      valueGetter: (p) =>
        p.data
          ? [this.textoVinculoEstacionamento(p.data), this.textoVinculoTransportadora(p.data)]
              .filter(Boolean)
              .join(' · ') || '—'
          : '',
      tooltipValueGetter: (p) => (p.value as string) || null,
      cellRenderer: (p: ICellRendererParams<UsuarioGerenciamentoItem>) => {
        const u = p.data;
        if (!u) return '';
        const linhas: string[] = [];
        if (this.temVinculoEstacionamento(u)) {
          linhas.push(this.vinculoHtml('apartment', this.textoVinculoEstacionamento(u)));
        }
        if (this.temVinculoTransportadora(u)) {
          linhas.push(this.vinculoHtml('local_shipping', this.textoVinculoTransportadora(u)));
        }
        return linhas.length
          ? `<span class="gts-grid__icon-list">${linhas.join('')}</span>`
          : '<span class="gts-grid__muted">—</span>';
      },
    },
    gtsActionsColumn<UsuarioGerenciamentoItem>({
      rowLabel: (u) => 'do usuário ' + (u.nome ?? u.userName ?? ''),
      actions: [
        {
          id: 'visualizar',
          icon: 'visibility',
          label: 'Visualizar',
          display: 'text',
          variant: 'primary',
          disabled: () => !this.canVisualizar,
          run: (u) => this.abrirVisualizar(u),
        },
        {
          id: 'editar',
          icon: 'edit',
          label: 'Editar',
          display: 'text',
          hidden: () => !this.canAlterar,
          disabled: (u) => !this.podeEditarUsuario(u),
          run: (u) => this.abrirEditar(u),
        },
        {
          id: 'reenviar',
          icon: 'forward_to_inbox',
          label: 'Reenviar e-mail de confirmação',
          overflow: true,
          hidden: () => !this.canAlterar,
          // Só para e-mail ainda não confirmado.
          disabled: (u) => u.emailConfirmed !== false || this.reenviandoId() === u.id,
          run: (u) => this.reenviarConfirmacaoEmail(u),
        },
        {
          id: 'excluir',
          icon: 'delete',
          label: 'Excluir',
          variant: 'danger',
          overflow: true,
          hidden: () => !this.canExcluir,
          run: (u) => this.excluir(u),
        },
      ],
    }),
  ];

  private emailConfirmadoPill(u: UsuarioGerenciamentoItem): GtsPill | null {
    if (u.emailConfirmed === true) return { label: 'Confirmado', tone: 'success', icon: 'mark_email_read' };
    if (u.emailConfirmed === false) return { label: 'Pendente', tone: 'warning', icon: 'mark_email_unread' };
    return null;
  }

  private perfilPill(perfil: string | null | undefined): GtsPill | null {
    if (!perfil) return null;
    const p = perfil.toLowerCase();
    if (p.includes('admin')) return { label: perfil, tone: 'info' };
    if (p.includes('transport')) return { label: perfil, tone: 'success' };
    return { label: perfil, tone: 'neutral' };
  }

  private vinculoHtml(icone: string, texto: string): string {
    return `<span class="gts-grid__icon-text"><span class="material-symbols-outlined" aria-hidden="true">${icone}</span>${gtsEscapeHtml(texto)}</span>`;
  }

  get intervaloExibicao(): { de: number; ate: number } {
    if (this.totalRegistros === 0) return { de: 0, ate: 0 };
    const de = (this.paginaAtual - 1) * this.itensPorPagina + 1;
    const ate = Math.min(this.paginaAtual * this.itensPorPagina, this.totalRegistros);
    return { de, ate };
  }

  paginaAnterior(): void {
    if (this.paginaAtual > 1) {
      this.paginaAtual--;
      this.cdr.markForCheck();
    }
  }

  paginaProxima(): void {
    if (this.paginaAtual < this.totalPaginas) {
      this.paginaAtual++;
      this.cdr.markForCheck();
    }
  }

  temVinculoEstacionamento(item: UsuarioGerenciamentoItem): boolean {
    return !!(
      (item.EstacionamentoNome?.trim() ?? '') !== '' ||
      (item.EstacionamentoId != null && item.EstacionamentoId !== 0)
    );
  }

  temVinculoTransportadora(item: UsuarioGerenciamentoItem): boolean {
    return !!(
      (item.transportadoraNome?.trim() ?? '') !== '' ||
      (item.transportadoraId != null && item.transportadoraId !== 0)
    );
  }

  textoVinculoEstacionamento(item: UsuarioGerenciamentoItem): string {
    const n = item.EstacionamentoNome?.trim();
    if (n) return n;
    if (item.EstacionamentoId != null && item.EstacionamentoId !== 0) {
      return `ID ${item.EstacionamentoId}`;
    }
    return '';
  }

  textoVinculoTransportadora(item: UsuarioGerenciamentoItem): string {
    const n = item.transportadoraNome?.trim();
    if (n) return n;
    if (item.transportadoraId != null && item.transportadoraId !== 0) {
      return `ID ${item.transportadoraId}`;
    }
    return '';
  }

  get profilePermissions(): string[] {
    const id = this.form.perfilId;
    if (!id) return [];
    const role = this.findPerfilBySelectedValue(id);
    const key = String(
      role?.name ?? role?.perfil ?? role?.nome ?? role?.normalizedName ?? role?.id ?? id
    );
    return this.profileStore.getProfilePermissions(key);
  }

  onPerfilFormChange(): void {
    this.profilePermissions;
    this.cdr.markForCheck();
  }

  onCpfInput(value: string): void {
    this.form.cpf = this.aplicarMascaraDocumento(value);
  }

  onTipoPapelChange(raw: string | number): void {
    const value = Number(raw);
    this.form.tipoPapel = Number.isFinite(value) ? (value as 0 | 1 | 2 | 3 | 4) : null;
    this.form.tipoPessoa = 1;
    this.form.cpf = this.aplicarMascaraDocumento(this.form.cpf);
    this.cdr.markForCheck();
  }

  onTipoPessoaChange(_raw: string | number): void {
    this.form.tipoPessoa = 1;
    this.form.cpf = this.aplicarMascaraDocumento(this.form.cpf);
    this.cdr.markForCheck();
  }

  private aplicarMascaraDocumento(value: string | null | undefined): string {
    return this.aplicarMascaraCpf(value);
  }

  private aplicarMascaraCpf(value: string | null | undefined): string {
    const digits = String(value ?? '')
      .replace(/\D/g, '')
      .slice(0, 11);
    if (!digits) return '';
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }

  get perfisFiltrados(): ApplicationRole[] {
    const base = this.perfisDisponiveis;
    const termo = this.perfilBuscaTermo.trim().toLowerCase();
    if (!termo) return base;
    return base.filter((p) => {
      const candidatos = [p.name, p.permissao, p.perfil, p.nome, p.normalizedName, p.id]
        .filter((v): v is string | number => v != null)
        .map((v) => String(v).toLowerCase());
      return candidatos.some((v) => v.includes(termo));
    });
  }

  private ehPerfilAdmin(p: ApplicationRole | null | undefined): boolean {
    const nomes = [p?.name, p?.perfil, p?.nome, p?.normalizedName, p?.permissao]
      .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
      .map((v) => v.trim().toLowerCase());
    return nomes.some((n) => n === 'admin' || n === 'administrador');
  }

  /** Lookup sempre na lista completa; a atribuição usa `perfisDisponiveis`. */
  private findPerfilBySelectedValue(value: string | number): ApplicationRole | undefined {
    const selected = String(value ?? '').trim().toLowerCase();
    if (!selected) return undefined;
    return this.perfisList.find((p) => {
      const candidates = [p.name, p.permissao, p.perfil, p.nome, p.normalizedName, p.id]
        .filter((v) => v != null)
        .map((v) => String(v).trim().toLowerCase());
      return candidates.includes(selected);
    });
  }

  /** Não-admin não edita usuário com perfil Admin. */
  podeEditarUsuario(item: UsuarioGerenciamentoItem | null | undefined): boolean {
    if (!item) return false;
    if (this.podeAtribuirPerfilAdmin) return true;
    const nome = String(item.perfil ?? '').trim().toLowerCase();
    return nome !== 'admin' && nome !== 'administrador';
  }

  private resolvePerfilNomeForPayload(selectedValue: string): string | undefined {
    const role = this.findPerfilBySelectedValue(selectedValue);
    const nome = String(
      role?.name ?? role?.permissao ?? role?.perfil ?? role?.nome ?? role?.normalizedName ?? selectedValue ?? ''
    ).trim();
    return nome || undefined;
  }

  private getPerfilDetalheNome(perfil: UsuarioDetalheOutput['perfil']): string | undefined {
    if (typeof perfil === 'string') {
      const nome = perfil.trim();
      return nome || undefined;
    }
    if (perfil && typeof perfil === 'object') {
      const nome = typeof perfil.name === 'string' ? perfil.name.trim() : '';
      return nome || undefined;
    }
    return undefined;
  }

  private getPerfilDetalheId(perfil: UsuarioDetalheOutput['perfil']): string | undefined {
    if (!perfil || typeof perfil !== 'object') {
      return undefined;
    }
    if (perfil.id == null) {
      return undefined;
    }
    const id = String(perfil.id).trim();
    return id || undefined;
  }

  private getEmptyForm(): UsuarioGerenciamentoForm {
    return {
      nome: '',
      email: '',
      login: '',
      senha: '',
      confirmarSenha: '',
      EstacionamentoId: 0,
      EstacionamentoLabel: '',
      vinculoTipo: 'estacionamento',
      transportadoraId: 0,
      transportadoraLabel: '',
      cpf: '',
      tipoPessoa: 1,
      tipoPapel: null,
      pessoaId: null,
      perfilId: '',
      ativo: true
    };
  }

  private carregarOpcoesCadastro(): void {
    this.gerenciamentoService.obterOpcoesCadastro().subscribe({
      next: (op) => {
        this.opcoesCadastro = this.normalizarOpcoesCadastro(op);
        this.cdr.markForCheck();
      },
      error: () => {
        this.opcoesCadastro = {
          podeCadastrar: false,
          mensagem: 'Não foi possível carregar as opções de cadastro.',
          tiposPapel: [],
          tiposPessoa: [{ value: 1, label: 'Física' }]
        };
        this.cdr.markForCheck();
      }
    });
  }

  private normalizarOpcoesCadastro(raw: UsuarioCadastroOpcoes | Record<string, unknown> | null): UsuarioCadastroOpcoes {
    const r = (raw ?? {}) as Record<string, unknown>;
    const papeisRaw = (r['tiposPapel'] ?? r['TiposPapel'] ?? []) as unknown[];
    return {
      podeCadastrar: Boolean(r['podeCadastrar'] ?? r['PodeCadastrar']),
      papelLogado: (r['papelLogado'] ?? r['PapelLogado']) as UsuarioCadastroOpcoes['papelLogado'],
      papelLogadoLabel: String(r['papelLogadoLabel'] ?? r['PapelLogadoLabel'] ?? '') || null,
      mensagem: String(r['mensagem'] ?? r['Mensagem'] ?? '') || null,
      tiposPapel: (Array.isArray(papeisRaw) ? papeisRaw : []).map((item) => {
        const p = item as Record<string, unknown>;
        return {
          value: Number(p['value'] ?? p['Value']) as UsuarioPapelOpcao['value'],
          label: String(p['label'] ?? p['Label'] ?? ''),
          // Cadastro de usuário: somente pessoa física
          tipoPessoaPadrao: 1 as 1 | 2,
          tiposPessoaPermitidos: [1] as (1 | 2)[]
        };
      }),
      tiposPessoa: [{ value: 1 as 1 | 2, label: 'Física' }]
    };
  }

  private carregarPerfis(): void {
    this.gerenciamentoService.getPerfis().subscribe({
      next: (list) => {
        this.perfisList = list;
        this.cdr.markForCheck();
      }
    });
  }

  private carregarEstacionamentosParaModal(): void {
    if (this.EstacionamentoOptions().length > 0 || this.EstacionamentoCarregando()) {
      return;
    }
    this.EstacionamentoCarregando.set(true);
    this.cdr.markForCheck();
    this.EstacionamentoLookup.list().subscribe({
      next: (opts) => {
        this.EstacionamentoCarregando.set(false);
        this.EstacionamentoOptions.set(opts);
        this.cdr.markForCheck();
      },
      error: () => {
        this.EstacionamentoCarregando.set(false);
        this.toast.error('Não foi possível carregar Estacionamentos.');
        this.cdr.markForCheck();
      }
    });
  }

  private carregarTransportadorasParaModal(): void {
    if (this.transportadoraOptions().length > 0 || this.transportadoraCarregando()) {
      return;
    }
    this.transportadoraCarregando.set(true);
    this.cdr.markForCheck();
    this.transportadoraLookup.list().subscribe({
      next: (opts) => {
        this.transportadoraCarregando.set(false);
        this.transportadoraOptions.set(opts);
        this.cdr.markForCheck();
      },
      error: () => {
        this.transportadoraCarregando.set(false);
        this.toast.error('Não foi possível carregar Transportadoras.');
        this.cdr.markForCheck();
      }
    });
  }

  buscar(): void {
    this.buscaSub?.unsubscribe();
    this.buscaRealizada = true;
    this.loading = true;
    this.erro = null;
    this.cdr.markForCheck();
    this.buscaSub = this.gerenciamentoService.buscar(this.filtros).subscribe({
      next: (list) => {
        this.loading = false;
        this.erro = null;
        this.itens = list;
        this.paginaAtual = 1;
        this.cdr.markForCheck();
      },
      error: (err: ApiError) => {
        this.loading = false;
        this.erro = err?.message ?? 'Erro ao carregar a lista de usuários.';
        this.itens = [];
        this.cdr.markForCheck();
      }
    });
  }

  /** Admin vê todos os usuários (todos os bancos) e filtra por estacionamento/transportadora. */
  get exibeFiltrosGlobais(): boolean {
    return this.podeAtribuirPerfilAdmin;
  }

  onFiltroEstacionamentoKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.buscarFiltroEstacionamento();
    }
  }

  onFiltroEstacionamentoInput(): void {
    this.filtros.estacionamentoId = null;
    this.filtroBuscaErro = null;
    this.filtroEstacionamentoDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  buscarFiltroEstacionamento(): void {
    const termo = this.filtroEstacionamentoTermo.trim();
    this.filtroBuscaErro = null;
    if (!termo) {
      this.filtroBuscaErro = 'Informe um termo para buscar Estacionamentos.';
      this.filtroEstacionamentoOptions.set([]);
      this.cdr.markForCheck();
      return;
    }
    this.filtroEstacionamentoCarregando.set(true);
    this.EstacionamentoLookup.search(termo).subscribe({
      next: (opts) => {
        this.filtroEstacionamentoCarregando.set(false);
        this.filtroEstacionamentoOptions.set(opts);
        if (opts.length === 0) {
          this.filtroBuscaErro = 'Nenhum estacionamento encontrado para o termo informado.';
        }
        this.filtroEstacionamentoDropdownOpen.set(opts.length > 0);
        this.cdr.markForCheck();
      },
      error: () => {
        this.filtroEstacionamentoCarregando.set(false);
        this.filtroEstacionamentoOptions.set([]);
        this.filtroBuscaErro = 'Não foi possível buscar Estacionamentos.';
        this.filtroEstacionamentoDropdownOpen.set(false);
        this.cdr.markForCheck();
      }
    });
  }

  selecionarFiltroEstacionamento(opt: EstacionamentoOption): void {
    this.filtros.estacionamentoId = opt.id;
    this.filtroEstacionamentoTermo = opt.label;
    this.filtroBuscaErro = null;
    this.filtroEstacionamentoDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  limparFiltroEstacionamento(): void {
    this.filtros.estacionamentoId = null;
    this.filtroEstacionamentoTermo = '';
    this.filtroEstacionamentoOptions.set([]);
    this.filtroBuscaErro = null;
    this.filtroEstacionamentoDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  onFiltroTransportadoraKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.buscarFiltroTransportadora();
    }
  }

  onFiltroTransportadoraInput(): void {
    this.filtros.transportadoraCodExportacao = null;
    this.filtroBuscaErro = null;
    this.filtroTransportadoraDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  buscarFiltroTransportadora(): void {
    const termo = this.filtroTransportadoraTermo.trim();
    this.filtroBuscaErro = null;
    if (!termo) {
      this.filtroBuscaErro = 'Informe um termo para buscar Transportadoras.';
      this.filtroTransportadoraOptions.set([]);
      this.cdr.markForCheck();
      return;
    }
    this.filtroTransportadoraCarregando.set(true);
    this.transportadoraLookup.searchCentral(termo).subscribe({
      next: (opts) => {
        this.filtroTransportadoraCarregando.set(false);
        this.filtroTransportadoraOptions.set(opts);
        if (opts.length === 0) {
          this.filtroBuscaErro = 'Nenhuma transportadora encontrada para o termo informado.';
        }
        this.filtroTransportadoraDropdownOpen.set(opts.length > 0);
        this.cdr.markForCheck();
      },
      error: () => {
        this.filtroTransportadoraCarregando.set(false);
        this.filtroTransportadoraOptions.set([]);
        this.filtroBuscaErro = 'Não foi possível buscar Transportadoras.';
        this.filtroTransportadoraDropdownOpen.set(false);
        this.cdr.markForCheck();
      }
    });
  }

  selecionarFiltroTransportadora(opt: TransportadoraCentralOption): void {
    this.filtros.transportadoraCodExportacao = opt.codExportacao;
    this.filtroTransportadoraTermo = opt.label;
    this.filtroBuscaErro = null;
    this.filtroTransportadoraDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  limparFiltroTransportadora(): void {
    this.filtros.transportadoraCodExportacao = null;
    this.filtroTransportadoraTermo = '';
    this.filtroTransportadoraOptions.set([]);
    this.filtroBuscaErro = null;
    this.filtroTransportadoraDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  fecharFiltroDropdownsComDelay(): void {
    setTimeout(() => {
      this.filtroEstacionamentoDropdownOpen.set(false);
      this.filtroTransportadoraDropdownOpen.set(false);
      this.cdr.markForCheck();
    }, 180);
  }

  limparFiltros(): void {
    this.limparFiltroEstacionamento();
    this.limparFiltroTransportadora();
    this.filtros = { nomeOuEmail: '', perfilNome: '', statusFiltro: '' };
    this.buscaRealizada = false;
    this.itens = [];
    this.erro = null;
    this.loading = false;
    this.cdr.markForCheck();
  }

  abrirNovo(): void {
    if (!this.canGravar) {
      this.toast.error('Você não possui permissão para cadastrar usuários (usuario.gravar).');
      return;
    }
    if (this.opcoesCadastro?.podeCadastrar !== true) {
      this.toast.error(this.opcoesCadastro?.mensagem || 'Seu tipo de papel não permite cadastrar usuários.');
      return;
    }
    this.saveError.set(null);
    this.form = this.getEmptyForm();
    this.definirFoto(null);
    this.isEdit.set(false);
    this.mostrarSenha = false;
    this.mostrarConfirmarSenha = false;
    this.editItem.set(null);
    this.estacionamentoBuscaTermo = '';
    this.transportadoraBuscaTermo = '';
    this.perfilBuscaTermo = '';
    this.EstacionamentoOptions.set([]);
    this.transportadoraOptions.set([]);
    this.vinculoBuscaErro = null;
    this.vinculoDropdownOpen.set(false);
    this.perfilDropdownOpen.set(false);
    this.modalFormOpen.set(true);
    this.cdr.markForCheck();
  }

  abrirMaisInformacoes(item: UsuarioGerenciamentoItem): void {
    const somenteLeitura = !this.canAlterar || !this.podeEditarUsuario(item);
    this.abrirEditar(item, somenteLeitura);
  }

  abrirEditar(item: UsuarioGerenciamentoItem, somenteLeitura = false): void {
    if (!somenteLeitura && !this.canAlterar) {
      this.toast.error('Você não possui permissão para editar usuários (usuario.alterar).');
      return;
    }
    if (!somenteLeitura && !this.podeEditarUsuario(item)) {
      this.toast.error('Somente Administrador pode editar usuário com perfil Admin.');
      return;
    }
    this.usuarioSomenteLeitura = somenteLeitura;
    if (!item.id) {
      return;
    }
    this.saveError.set(null);
    this.editItem.set(item);
    this.definirFoto(null);
    this.isEdit.set(true);
    this.mostrarSenha = false;
    this.mostrarConfirmarSenha = false;
    this.form = this.getEmptyForm();
    this.estacionamentoBuscaTermo = '';
    this.transportadoraBuscaTermo = '';
    this.perfilBuscaTermo = '';
    this.EstacionamentoOptions.set([]);
    this.transportadoraOptions.set([]);
    this.vinculoBuscaErro = null;
    this.vinculoDropdownOpen.set(false);
    this.perfilDropdownOpen.set(false);
    this.carregandoDetalhe.set(true);
    this.modalFormOpen.set(true);
    this.cdr.markForCheck();
    this.gerenciamentoService.obterDetalhe(item.id).subscribe({
      next: (d) => {
        this.preencherFormDoDetalhe(d);
        if (this.editItem()?.id === item.id) this.definirFoto(d.fotoUrl ?? null);
        this.carregandoDetalhe.set(false);
        this.cdr.markForCheck();
      },
      error: (err: ApiError) => {
        this.carregandoDetalhe.set(false);
        this.saveError.set(err?.message ?? 'Não foi possível carregar o usuário.');
        this.cdr.markForCheck();
      }
    });
  }

  private preencherFormDoDetalhe(
    d: UsuarioDetalheOutput & { nome?: string; emailOuLogin?: string; cpf?: string }
  ): void {
    const p = d.pessoa;
    const pessoaIdDetalhe =
      typeof p?.id === 'number' && Number.isFinite(p.id)
        ? p.id
        : typeof d.pessoaId === 'number' && Number.isFinite(d.pessoaId)
          ? d.pessoaId
          : null;
    const perf = d.perfil;
    const estacionamentoId =
      typeof d.estacionamentoId === 'number'
        ? d.estacionamentoId
        : typeof d.EstacionamentoId === 'number'
          ? d.EstacionamentoId
          : 0;
    const estacionamentoNome = typeof d.estacionamento === 'string' ? d.estacionamento.trim() : '';
    const transportadoraId = typeof d.transportadoraId === 'number' ? d.transportadoraId : 0;
    const transportadoraNome = typeof d.transportadora === 'string' ? d.transportadora.trim() : '';
    const tipoPapelRaw = typeof d.tipoPapel === 'number' ? d.tipoPapel : null;
    const perfNome = this.getPerfilDetalheNome(perf);
    const perfId = this.getPerfilDetalheId(perf);
    const matchPerfil = this.perfisList.find(
      (r) =>
        (r.name && perfNome && r.name.toLowerCase() === perfNome.toLowerCase()) ||
        (r.id && perfId && String(r.id) === perfId) ||
        (r.name && perfNome && r.name === perfNome)
    );
    this.form = {
      nome: p?.nome ?? d.nome ?? '',
      email: String(d.email ?? '').trim(),
      login: String(d.userName ?? '').trim(),
      senha: '',
      confirmarSenha: '',
      EstacionamentoId: estacionamentoId,
      EstacionamentoLabel: estacionamentoNome,
      vinculoTipo: estacionamentoId > 0 ? 'estacionamento' : 'transportadora',
      transportadoraId: transportadoraId,
      transportadoraLabel: transportadoraNome,
      cpf: this.aplicarMascaraDocumento(p?.cpf ?? d.cpf ?? ''),
      tipoPessoa: 1,
      tipoPapel: tipoPapelRaw != null && tipoPapelRaw >= 0 && tipoPapelRaw <= 4
        ? (tipoPapelRaw as 0 | 1 | 2 | 3 | 4)
        : null,
      pessoaId: pessoaIdDetalhe,
      perfilId: (matchPerfil?.id ?? matchPerfil?.name ?? perfId ?? perfNome ?? '') as string,
      ativo: this.form.ativo
    };
    const perfilSelecionado = this.findPerfilBySelectedValue(this.form.perfilId);
    this.perfilBuscaTermo = String(
      perfilSelecionado?.name ??
        perfilSelecionado?.perfil ??
        perfilSelecionado?.nome ??
        this.form.perfilId ??
        ''
    );
    if (this.form.EstacionamentoId != null && !this.form.EstacionamentoLabel) {
      const fromList = this.EstacionamentoOptions().find(
        (o) => o.id === this.form.EstacionamentoId
      );
      if (fromList) {
        this.form.EstacionamentoLabel = fromList.label;
      }
    }
    if (
      this.form.vinculoTipo === 'estacionamento' &&
      this.form.EstacionamentoLabel &&
      !this.estacionamentoBuscaTermo
    ) {
      this.estacionamentoBuscaTermo = this.form.EstacionamentoLabel;
    }
    if (
      this.form.vinculoTipo === 'transportadora' &&
      this.form.transportadoraLabel &&
      !this.transportadoraBuscaTermo
    ) {
      this.transportadoraBuscaTermo = this.form.transportadoraLabel;
    }
  }

  abrirVisualizar(item: UsuarioGerenciamentoItem): void {
    this.itemVer.set(item);
    this.modalVerOpen.set(true);
    this.cdr.markForCheck();
  }

  /** Cadastro salvo: envia na hora. Cadastro novo: guarda até o usuário existir. */
  async escolherFoto(arquivo: File): Promise<void> {
    const id = this.isEdit() ? this.editItem()?.id : null;
    if (!id) {
      this.definirFoto(URL.createObjectURL(arquivo), arquivo);
      return;
    }
    await this.executarFoto(id, 'Foto salva.', () =>
      firstValueFrom(this.usuarioApi.gravarFoto(id, arquivo, true)),
    );
  }

  removerFoto(): void {
    const id = this.isEdit() ? this.editItem()?.id : null;
    if (!id) {
      this.definirFoto(null);
      return;
    }
    abrirConfirmacaoCadastro(this.dialog, {
      titulo: 'Remover foto',
      mensagem: 'Remover a foto deste usuário?',
      confirmLabel: 'Remover',
    }).subscribe((ok) => {
      if (!ok) return;
      void this.executarFoto(id, 'Foto removida.', async () => {
        await firstValueFrom(this.usuarioApi.removerFoto(id));
        return null;
      });
    });
  }

  private async executarFoto(
    id: string,
    sucesso: string,
    acao: () => Promise<string | null>,
  ): Promise<void> {
    if (this.enviandoFoto()) return;
    this.enviandoFoto.set(true);
    try {
      const url = await acao();
      if (this.editItem()?.id === id) this.definirFoto(url);
      this.toast.success(sucesso);
    } catch (e) {
      this.toast.error(mensagemErroApi(e, 'Não foi possível salvar a foto.'));
    } finally {
      this.enviandoFoto.set(false);
    }
  }

  private definirFoto(url: string | null, pendente: File | null = null): void {
    if (this.fotoPendente) URL.revokeObjectURL(this.fotoUrl() ?? '');
    this.fotoPendente = pendente;
    this.fotoUrl.set(url);
  }

  /** O usuário já foi criado: uma falha aqui só avisa. */
  private async enviarFotoPendente(res: unknown, arquivo: File | null): Promise<void> {
    if (!arquivo) return;
    try {
      const id = (res as RegistroResult | null)?.usuarioId;
      if (!id) throw new Error('Abra o cadastro e envie de novo.');
      await firstValueFrom(this.usuarioApi.gravarFoto(id, arquivo, false));
    } catch (e) {
      this.toast.error(
        `Usuário cadastrado, mas a foto não foi enviada. ${mensagemErroApi(e, 'Tente de novo pelo cadastro.')}`,
      );
    }
  }

  fecharModalForm(): void {
    this.definirFoto(null);
    this.usuarioSomenteLeitura = false;
    this.modalFormOpen.set(false);
    this.saveError.set(null);
    this.mostrarSenha = false;
    this.mostrarConfirmarSenha = false;
    this.perfilDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  toggleMostrarSenha(): void {
    this.mostrarSenha = !this.mostrarSenha;
    this.cdr.markForCheck();
  }

  toggleMostrarConfirmarSenha(): void {
    this.mostrarConfirmarSenha = !this.mostrarConfirmarSenha;
    this.cdr.markForCheck();
  }

  fecharModalVer(): void {
    this.modalVerOpen.set(false);
    this.itemVer.set(null);
    this.cdr.markForCheck();
  }

  limparEstacionamento(): void {
    this.form.EstacionamentoId = 0;
    this.form.EstacionamentoLabel = '';
    this.cdr.markForCheck();
  }

  onEstacionamentoIdChange(v: number | null | undefined): void {
    if (v == null || v === 0) {
      this.form.EstacionamentoId = 0;
      this.form.EstacionamentoLabel = '';
    } else {
      this.form.EstacionamentoId = v;
      const o = this.EstacionamentoOptions().find((e) => e.id === v);
      this.form.EstacionamentoLabel = o?.label ?? '';
    }
    this.cdr.markForCheck();
  }

  onEstacionamentoFieldFocus(): void {
    // Busca sob demanda via lupa.
  }

  onTransportadoraFieldFocus(): void {
    // Busca sob demanda via lupa.
  }

  onVinculoTipoChange(tipo: 'estacionamento' | 'transportadora'): void {
    this.form.vinculoTipo = tipo;
    this.vinculoBuscaErro = null;
    this.vinculoDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  limparBuscaEstacionamento(): void {
    this.estacionamentoBuscaTermo = '';
    this.form.EstacionamentoId = 0;
    this.form.EstacionamentoLabel = '';
    this.EstacionamentoOptions.set([]);
    this.vinculoBuscaErro = null;
    this.vinculoDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  onTransportadoraIdChange(v: number | null | undefined): void {
    if (v == null || v === 0) {
      this.form.transportadoraId = 0;
      this.form.transportadoraLabel = '';
    } else {
      this.form.transportadoraId = v;
      const o = this.transportadoraOptions().find((e) => e.id === v);
      this.form.transportadoraLabel = o?.label ?? '';
    }
    this.cdr.markForCheck();
  }

  limparTransportadora(): void {
    this.form.transportadoraId = 0;
    this.form.transportadoraLabel = '';
    this.transportadoraBuscaTermo = '';
    this.transportadoraOptions.set([]);
    this.vinculoBuscaErro = null;
    this.vinculoDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  onVinculoBuscaKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.buscarVinculo();
    }
  }

  onVinculoBuscaInput(): void {
    this.vinculoBuscaErro = null;
    this.vinculoDropdownOpen.set(false);
    if (this.form.vinculoTipo === 'estacionamento') {
      this.form.EstacionamentoId = 0;
      this.form.EstacionamentoLabel = '';
    } else {
      this.form.transportadoraId = 0;
      this.form.transportadoraLabel = '';
    }
    this.cdr.markForCheck();
  }

  selecionarEstacionamentoBusca(opt: EstacionamentoOption): void {
    this.form.EstacionamentoId = opt.id;
    this.form.EstacionamentoLabel = opt.label;
    this.estacionamentoBuscaTermo = opt.label;
    this.vinculoBuscaErro = null;
    this.vinculoDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  selecionarTransportadoraBusca(opt: TransportadoraOption): void {
    this.form.transportadoraId = opt.id;
    this.form.transportadoraLabel = opt.label;
    this.transportadoraBuscaTermo = opt.label;
    this.vinculoBuscaErro = null;
    this.vinculoDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  fecharVinculoDropdownComDelay(): void {
    setTimeout(() => {
      this.vinculoDropdownOpen.set(false);
      this.cdr.markForCheck();
    }, 180);
  }

  onPerfilBuscaInput(): void {
    this.perfilDropdownOpen.set(true);
    this.cdr.markForCheck();
  }

  limparPerfilBusca(): void {
    this.perfilBuscaTermo = '';
    this.form.perfilId = '';
    this.perfilDropdownOpen.set(false);
    this.onPerfilFormChange();
    this.cdr.markForCheck();
  }

  onPerfilBuscaKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.perfilDropdownOpen.set(true);
      this.cdr.markForCheck();
    }
  }

  abrirPerfilDropdown(): void {
    this.perfilDropdownOpen.set(true);
    this.cdr.markForCheck();
  }

  fecharPerfilDropdownComDelay(): void {
    setTimeout(() => {
      this.perfilDropdownOpen.set(false);
      this.cdr.markForCheck();
    }, 180);
  }

  selecionarPerfilBusca(perfil: ApplicationRole): void {
    const valor = String(perfil.name ?? perfil.perfil ?? perfil.nome ?? perfil.id ?? '').trim();
    this.form.perfilId = valor;
    this.perfilBuscaTermo = valor;
    this.onPerfilFormChange();
    this.perfilDropdownOpen.set(false);
    this.cdr.markForCheck();
  }

  buscarVinculo(): void {
    this.vinculoBuscaErro = null;
    if (this.form.vinculoTipo === 'estacionamento') {
      this.buscarEstacionamentosPorTermo();
    } else {
      this.buscarTransportadorasPorTermo();
    }
  }

  private buscarEstacionamentosPorTermo(): void {
    const termo = this.estacionamentoBuscaTermo.trim();
    if (!termo) {
      this.vinculoBuscaErro = 'Informe um termo para buscar Estacionamentos.';
      this.EstacionamentoOptions.set([]);
      this.cdr.markForCheck();
      return;
    }
    this.EstacionamentoCarregando.set(true);
    this.EstacionamentoLookup.search(termo).subscribe({
      next: (opts) => {
        this.EstacionamentoCarregando.set(false);
        this.EstacionamentoOptions.set(opts);
        if (opts.length === 0) {
          this.vinculoBuscaErro = 'Nenhum estacionamento encontrado para o termo informado.';
          this.vinculoDropdownOpen.set(false);
        } else {
          this.vinculoDropdownOpen.set(true);
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.EstacionamentoCarregando.set(false);
        this.EstacionamentoOptions.set([]);
        this.vinculoBuscaErro = 'Não foi possível buscar Estacionamentos.';
        this.vinculoDropdownOpen.set(false);
        this.cdr.markForCheck();
      }
    });
  }

  private buscarTransportadorasPorTermo(): void {
    const termo = this.transportadoraBuscaTermo.trim();
    if (!termo) {
      this.vinculoBuscaErro = 'Informe um termo para buscar Transportadoras.';
      this.transportadoraOptions.set([]);
      this.cdr.markForCheck();
      return;
    }
    this.transportadoraCarregando.set(true);
    this.transportadoraLookup.search(termo).subscribe({
      next: (opts) => {
        this.transportadoraCarregando.set(false);
        this.transportadoraOptions.set(opts);
        if (opts.length === 0) {
          this.vinculoBuscaErro = 'Nenhuma transportadora encontrada para o termo informado.';
          this.vinculoDropdownOpen.set(false);
        } else {
          this.vinculoDropdownOpen.set(true);
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.transportadoraCarregando.set(false);
        this.transportadoraOptions.set([]);
        this.vinculoBuscaErro = 'Não foi possível buscar Transportadoras.';
        this.vinculoDropdownOpen.set(false);
        this.cdr.markForCheck();
      }
    });
  }

  salvar(): void {
    if (this.usuarioSomenteLeitura) return;
    if (this.isEdit() && !this.canAlterar) return;
    if (!this.isEdit() && !this.podeCadastrarUsuario) return;
    this.saveError.set(null);
    if (!this.form.nome?.trim() || !this.form.email?.trim()) {
      this.saveError.set('Preencha nome e e-mail.');
      this.cdr.markForCheck();
      return;
    }
    const emailNorm = this.form.email.trim();
    if (!this.isEmailFormatoValido(emailNorm)) {
      this.saveError.set('Informe um e-mail válido (ex.: nome@dominio.com).');
      this.cdr.markForCheck();
      return;
    }
    if (!this.form.perfilId?.toString().trim()) {
      this.saveError.set('Selecione o perfil do usuário.');
      this.cdr.markForCheck();
      return;
    }
    const perfilSelecionado = this.findPerfilBySelectedValue(this.form.perfilId);
    const perfilNomeCheck = (this.resolvePerfilNomeForPayload(this.form.perfilId) ?? '').toLowerCase();
    if (
      !this.podeAtribuirPerfilAdmin &&
      (this.ehPerfilAdmin(perfilSelecionado) ||
        perfilNomeCheck === 'admin' ||
        perfilNomeCheck === 'administrador')
    ) {
      this.saveError.set('Você não pode atribuir o perfil Admin. Apenas Administrador pode usar esse perfil.');
      this.cdr.markForCheck();
      return;
    }
    const exigeVinculo = !this.ehPapelAdministrador;
    if (exigeVinculo && this.form.vinculoTipo === 'estacionamento' && (!this.form.EstacionamentoId || this.form.EstacionamentoId <= 0)) {
      this.saveError.set('Selecione o estacionamento para o vínculo.');
      this.cdr.markForCheck();
      return;
    }
    if (exigeVinculo && this.form.vinculoTipo === 'transportadora' && (!this.form.transportadoraId || this.form.transportadoraId <= 0)) {
      this.saveError.set('Selecione a transportadora para o vínculo.');
      this.cdr.markForCheck();
      return;
    }
    if (this.form.tipoPapel == null) {
      this.saveError.set('Selecione o tipo de papel do usuário.');
      this.cdr.markForCheck();
      return;
    }
    this.form.tipoPessoa = 1;
    const docDigits = String(this.form.cpf ?? '').replace(/\D/g, '');
    if (docDigits.length !== 11) {
      this.saveError.set('Informe o CPF com 11 dígitos (obrigatório no cadastro).');
      this.cdr.markForCheck();
      return;
    }
    if (!this.form.login?.trim() && !this.form.email?.trim()) {
      this.saveError.set('Informe o login (userName) ou e-mail para credenciais.');
      this.cdr.markForCheck();
      return;
    }
    if (!this.isEdit()) {
      if (!this.form.senha || this.form.senha !== this.form.confirmarSenha) {
        this.saveError.set('Senha e confirmar senha devem ser iguais no cadastro.');
        this.cdr.markForCheck();
        return;
      }
    } else {
      if (this.form.senha || this.form.confirmarSenha) {
        if (this.form.senha !== this.form.confirmarSenha) {
          this.saveError.set('Se alterar a senha, confirmação deve coincidir.');
          this.cdr.markForCheck();
          return;
        }
      }
    }
    if (!this.canGravar && !this.isEdit()) {
      this.toast.error('Sem permissão para cadastrar.');
      return;
    }
    if (this.isEdit() && !this.canAlterar) {
      this.toast.error('Sem permissão para alterar.');
      return;
    }
    this.saving.set(true);
    this.cdr.markForCheck();
    const pessoaId =
      this.form.pessoaId != null && Number.isFinite(this.form.pessoaId) ? this.form.pessoaId : 0;
    const perfilNome = this.resolvePerfilNomeForPayload(this.form.perfilId);
    const payload: Record<string, unknown> = {
      nome: this.form.nome.trim(),
      email: this.form.email.trim(),
      login: (this.form.login || this.form.email).trim(),
      senha: this.form.senha || undefined,
      confirmarSenha: this.form.confirmarSenha || undefined,
      cpf: this.form.cpf?.trim() || undefined,
      tipoPessoa: 1,
      tipoPapel: this.form.tipoPapel,
      pessoaId,
      ativo: this.form.ativo,
      perfilId: this.form.perfilId || undefined,
      perfilNome,
      EstacionamentoId:
        exigeVinculo && this.form.vinculoTipo === 'estacionamento' && typeof this.form.EstacionamentoId === 'number'
          ? this.form.EstacionamentoId
          : 0,
      transportadoraId:
        exigeVinculo && this.form.vinculoTipo === 'transportadora' && typeof this.form.transportadoraId === 'number'
          ? this.form.transportadoraId
          : 0,
      ...(this.editItem()?.id ? { id: this.editItem()!.id } : {})
    };
    const req = this.isEdit()
      ? this.gerenciamentoService.alterar(payload)
      : this.gerenciamentoService.gravar(payload);
    req.subscribe({
      next: (res) => {
        this.saving.set(false);
        if (this.isEdit()) {
          this.toast.success('Usuário atualizado.');
        } else {
          this.toastCadastroComEmail(res);
          void this.enviarFotoPendente(res, this.fotoPendente);
        }
        this.fecharModalForm();
        this.buscar();
        this.cdr.markForCheck();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.saveError.set(this.mensagemErroSalvar(err));
        this.cdr.markForCheck();
      }
    });
  }

  /** Toast alinhado ao resultado real do SMTP (não mascara falha de envio). */
  private toastCadastroComEmail(res: unknown): void {
    const r = (res ?? {}) as RegistroResult & Record<string, unknown>;
    const enviado = Boolean(r.emailDeConfirmacaoEnviado ?? r.EmailDeConfirmacaoEnviado);
    const msgApi = String(r.mensagem ?? r.message ?? '').trim();
    if (enviado) {
      this.toast.success(
        msgApi || 'Cadastro realizado. Enviamos um e-mail de confirmação.'
      );
      return;
    }
    this.toast.error(
      msgApi ||
        'Cadastro realizado, mas o e-mail de confirmação não foi enviado. Use "Reenviar e-mail de confirmação" nas ações.'
    );
  }

  /** Valida formato mínimo de e-mail (evita envio que gera 400 na API). */
  private isEmailFormatoValido(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  }

  /** ApiError do interceptor usa `message` na raiz; erros legados podem ser instância de Error. */
  private mensagemErroSalvar(err: unknown): string {
    const api = err as ApiError;
    let msg =
      (typeof api?.message === 'string' && api.message.trim() ? api.message.trim() : '') ||
      (err instanceof Error ? err.message : '');
    const fe = api?.fieldErrors;
    if (fe && typeof fe === 'object') {
      const detalhes = Object.entries(fe)
        .flatMap(([campo, msgs]) =>
          (Array.isArray(msgs) ? msgs : [String(msgs)]).map((m) =>
            m ? `${campo}: ${m}` : ''
          )
        )
        .filter(Boolean);
      if (detalhes.length > 0) {
        msg = [msg || 'Corrija os campos indicados.', ...detalhes].join(' ');
      }
    }
    return msg || 'Erro ao salvar.';
  }

  reenviarConfirmacaoEmail(item: UsuarioGerenciamentoItem): void {
    if (!this.canAlterar || !item.id) {
      this.toast.error('Sem permissão para reenviar (usuario.alterar).');
      return;
    }
    if (item.emailConfirmed === true) {
      this.toast.error('Este e-mail já está confirmado.');
      return;
    }

    this.confirmar({
      titulo: 'Reenviar confirmação',
      mensagem: `Reenviar e-mail de confirmação para ${item.email || 'este usuário'}?`,
      confirmLabel: 'Reenviar',
      confirmColor: 'primary'
    }).subscribe(() => {
      this.reenviandoId.set(item.id!);
      this.gerenciamentoService
        .reenviarConfirmacaoEmail(item.id!)
        .pipe(finalize(() => this.reenviandoId.set(null)))
        .subscribe({
          next: (res) => {
            const r = (res ?? {}) as RegistroResult & Record<string, unknown>;
            const msg = String(r.mensagem ?? r.message ?? '').trim();
            this.toast.success(msg || 'E-mail de confirmação reenviado.');
            this.cdr.markForCheck();
          },
          error: (err: ApiError) => {
            if (!err?.toastShown) {
              this.toast.error(err?.message ?? 'Falha ao reenviar e-mail de confirmação.');
            }
            this.cdr.markForCheck();
          }
        });
    });
  }

  excluir(item: UsuarioGerenciamentoItem): void {
    if (!this.canExcluir || !item.id) {
      this.toast.error('Sem permissão para excluir (usuario.excluir) ou dado inválido.');
      return;
    }
    this.confirmar({
      titulo: 'Excluir usuário',
      mensagem: 'Excluir este usuário? Esta ação não pode ser desfeita.',
      confirmLabel: 'Excluir',
      confirmColor: 'warn'
    }).subscribe(() => {
      this.gerenciamentoService.excluir(item.id!).subscribe({
        next: () => {
          this.toast.success('Usuário excluído.');
          this.buscar();
          this.cdr.markForCheck();
        },
        error: (err: ApiError) => {
          if (!err?.toastShown) {
            this.toast.error(err?.message ?? 'Falha ao excluir.');
          }
          this.cdr.markForCheck();
        }
      });
    });
  }

  /** Confirmação do sistema (Material) + feedback via Toast — evita window.confirm nativo. */
  private confirmar(data: CadastroConfirmDialogData) {
    return this.dialog
      .open(CadastroConfirmDialogComponent, {
        width: '420px',
        maxWidth: '96vw',
        autoFocus: 'dialog',
        panelClass: 'cad-confirm-dialog-panel',
        data
      })
      .afterClosed()
      .pipe(
        take(1),
        filter((ok): ok is true => ok === true)
      );
  }
}
