import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { Observable, finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { ToastService } from '../../../api/services/toast.service';
import {
  EstacionamentoLookupService,
  LookupOption,
} from '../../../../features/cadastro/services/estacionamento-lookup.service';
import { formatCnpj } from '../../../../features/cadastro/directives/cnpj-format.directive';
import { formatTelefone } from '../../../../features/cadastro/directives/telefone-format.directive';
import { CampoBuscaComponent } from '../../../../shared/ui/campo-busca/campo-busca.component';

export interface PatioSwitcherData {
  /** A tela de destino precisa de pátio: mostra o aviso (entrar sem pátio não abre a tela). */
  obrigatorio?: boolean;
}

/** Resultado do diálogo. `undefined` = fechou sem mudar nada. */
export type PatioSwitcherResultado =
  | { tipo: 'selecionado'; id: number }
  | { tipo: 'sem-patio' }
  | { tipo: 'ecossistema' };

export const PATIO_SWITCHER_CONFIG: MatDialogConfig = {
  panelClass: 'gts-dialog-form',
  ariaLabelledBy: 'ps-title',
  width: '640px',
  maxWidth: 'calc(100vw - 32px)',
  autoFocus: '#ps-busca',
  restoreFocus: true,
};

const CHAVE_RECENTES = 'gts.patios.recentes';
const MAX_RECENTES = 4;

interface Secao {
  titulo: string;
  itens: LookupOption[];
}

/**
 * Escolher pátio (Admin: todos os pátios; Transportadora: os pátios onde o CNPJ dela está).
 * Busca por nome, CNPJ, cidade, bairro ou telefone; seções Atual / Recentes / Todos.
 * Um clique (ou Enter) já troca. Padrão combobox + listbox, navegação pelas setas.
 */
@Component({
  selector: 'app-patio-switcher',
  imports: [CampoBuscaComponent],
  standalone: true,
  templateUrl: './patio-switcher.dialog.html',
  styleUrl: './patio-switcher.dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatioSwitcherDialog {
  private readonly ref =
    inject<MatDialogRef<PatioSwitcherDialog, PatioSwitcherResultado>>(MatDialogRef);
  private readonly auth = inject(AuthService);
  private readonly lookup = inject(EstacionamentoLookupService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  readonly data = inject<PatioSwitcherData | null>(MAT_DIALOG_DATA, { optional: true }) ?? {};

  readonly isTransportadora = this.auth.isTransportadoraRole() && !this.auth.isAdmin();
  readonly isAdmin = this.auth.isAdmin();
  readonly atualId = this.auth.getSessionEstacionamento()?.id ?? null;

  readonly carregando = signal(true);
  readonly salvando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly patios = signal<LookupOption[]>([]);
  readonly busca = signal('');
  readonly ativoIdx = signal(0);
  private readonly recentes = signal<number[]>(this.lerRecentes());

  readonly atual = computed(() => this.patios().find((p) => p.id === this.atualId) ?? null);

  readonly secoes = computed<Secao[]>(() => {
    const todos = this.patios();
    const termo = this.norm(this.busca().trim());
    if (termo) {
      const digitos = termo.replace(/\D/g, '');
      const achados = todos.filter((p) => this.casa(p, termo, digitos));
      const n = achados.length;
      return n ? [{ titulo: `${n} ${n === 1 ? 'resultado' : 'resultados'}`, itens: achados }] : [];
    }
    const atual = this.atual();
    const rec = this.recentes()
      .filter((id) => id !== this.atualId)
      .map((id) => todos.find((p) => p.id === id))
      .filter((p): p is LookupOption => !!p);
    const usados = new Set([this.atualId, ...rec.map((p) => p.id)]);
    return [
      { titulo: 'Atual', itens: atual ? [atual] : [] },
      { titulo: 'Recentes', itens: rec },
      { titulo: 'Todos os pátios', itens: todos.filter((p) => !usados.has(p.id)) },
    ].filter((s) => s.itens.length);
  });

  /** Ordem plana para navegar com as setas. */
  readonly opcoes = computed(() => this.secoes().flatMap((s) => s.itens));
  readonly ativo = computed<LookupOption | null>(() => this.opcoes()[this.ativoIdx()] ?? null);

  constructor() {
    this.carregar();
  }

  carregar(): void {
    this.carregando.set(true);
    this.erro.set(null);
    const fonte$: Observable<LookupOption[]> = this.isTransportadora
      ? this.auth.listarMeusEstacionamentos()
      : this.lookup.list({ forceApi: true });

    fonte$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (rows) => {
        this.patios.set(rows);
        this.carregando.set(false);
        this.ativoIdx.set(0);
        if (!rows.length) {
          this.erro.set(
            this.isTransportadora
              ? 'Nenhum pátio encontrado com o CNPJ desta transportadora.'
              : 'Nenhum estacionamento disponível. Cadastre um pátio antes de continuar.',
          );
        }
      },
      error: (err: unknown) => {
        this.carregando.set(false);
        const status = Number((err as { status?: number })?.status);
        if (status === 0 || Number.isNaN(status)) {
          this.erro.set('Sem resposta do servidor. Confira a conexão e tente novamente.');
        } else if (status === 401 || status === 403) {
          this.erro.set('Sem permissão para listar estacionamentos. Faça login novamente.');
        } else {
          this.erro.set(`Não foi possível carregar os estacionamentos (HTTP ${status}).`);
        }
      },
    });
  }

  onBusca(v: string): void {
    this.busca.set(v);
    this.ativoIdx.set(0);
  }

  onKeydown(e: KeyboardEvent): void {
    const n = this.opcoes().length;
    if (!n) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.ativoIdx.update((i) => (i + 1) % n);
      this.rolarAtivo();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.ativoIdx.update((i) => (i - 1 + n) % n);
      this.rolarAtivo();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const p = this.ativo();
      if (p) this.escolher(p);
    }
  }

  /** Um clique troca de pátio. O atual só fecha (nada muda). */
  escolher(p: LookupOption): void {
    if (this.salvando()) return;
    if (p.id === this.atualId) {
      this.ref.close();
      return;
    }
    this.salvando.set(true);
    this.auth
      .selecionarEstacionamentoSessao({
        estacionamentoId: p.id,
        codExportacao: p.codExportacao?.trim() || null,
        nome: p.fantasia ?? p.nome ?? null,
        razaoSocial: p.razaoSocial ?? null,
        cnpj: p.cnpj ?? null,
      })
      .pipe(
        finalize(() => this.salvando.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (res) => {
          if (!res.success) {
            this.toast.error(res.message || 'Não foi possível trocar de pátio.');
            return;
          }
          this.guardarRecente(p.id);
          this.ref.close({ tipo: 'selecionado', id: p.id });
        },
        error: () => this.toast.error('Não foi possível trocar de pátio.'),
      });
  }

  /** Tira o pátio da sessão e segue sem pátio (telas que precisam de pátio não abrem). */
  continuarSemPatio(): void {
    if (this.salvando()) return;
    if (this.atualId == null) {
      this.ref.close({ tipo: 'sem-patio' });
      return;
    }
    this.salvando.set(true);
    this.auth
      .selecionarEstacionamentoSessao({ limpar: true })
      .pipe(
        finalize(() => this.salvando.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (res) => {
          if (!res.success) {
            this.toast.error(res.message || 'Não foi possível remover o pátio da sessão.');
            return;
          }
          this.ref.close({ tipo: 'sem-patio' });
        },
        error: () => this.toast.error('Não foi possível remover o pátio da sessão.'),
      });
  }

  abrirEcossistema(): void {
    this.ref.close({ tipo: 'ecossistema' });
  }

  fechar(): void {
    this.ref.close();
  }

  // ---- exibição ----

  nome(p: LookupOption): string {
    return p.fantasia?.trim() || p.razaoSocial?.trim() || p.nome?.trim() || `Pátio ${p.id}`;
  }

  /** Razão social só quando diferente do nome mostrado. */
  razao(p: LookupOption): string | null {
    const r = p.razaoSocial?.trim();
    return r && r !== this.nome(p) ? r : null;
  }

  cnpj(p: LookupOption): string | null {
    const c = p.cnpj?.trim();
    return c ? formatCnpj(c) || c : null;
  }

  telefone(p: LookupOption): string | null {
    const t = p.telefone?.trim();
    return t ? formatTelefone(t) || t : null;
  }

  local(p: LookupOption): string | null {
    const cidade = [p.cidade?.trim(), p.estado?.trim()].filter(Boolean).join('/');
    const partes = [p.bairro?.trim(), cidade].filter(Boolean);
    return partes.length ? partes.join(' · ') : null;
  }

  iniciais(p: LookupOption): string {
    const partes = this.nome(p)
      .split(/\s+/)
      .filter((x) => x.length > 2 || /^[A-Z0-9]/.test(x));
    return (
      partes
        .slice(0, 2)
        .map((x) => x[0])
        .join('')
        .toUpperCase() || 'P'
    );
  }

  ambienteTom(p: LookupOption): 'dev' | 'hot' | 'prod' | null {
    return p.ambiente === 1 ? 'dev' : p.ambiente === 2 ? 'hot' : p.ambiente === 3 ? 'prod' : null;
  }

  // ---- internos ----

  private casa(p: LookupOption, termo: string, digitos: string): boolean {
    const textos = [
      p.fantasia,
      p.razaoSocial,
      p.nome,
      p.cidade,
      p.bairro,
      p.estado,
      p.codExportacao,
      p.ambienteDescricao,
    ];
    if (textos.some((t) => t && this.norm(t).includes(termo))) return true;
    if (String(p.id) === termo) return true;
    if (digitos.length >= 3) {
      if ((p.cnpj ?? '').replace(/\D/g, '').includes(digitos)) return true;
      if ((p.telefone ?? '').replace(/\D/g, '').includes(digitos)) return true;
    }
    return false;
  }

  private norm(s: string): string {
    return s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }

  private rolarAtivo(): void {
    queueMicrotask(() =>
      document
        .getElementById(`ps-opt-${this.ativo()?.id}`)
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }

  private guardarRecente(id: number): void {
    const r = [id, ...(this.atualId != null ? [this.atualId] : []), ...this.recentes()]
      .filter((x, i, a) => a.indexOf(x) === i)
      .slice(0, MAX_RECENTES);
    this.recentes.set(r);
    try {
      localStorage.setItem(CHAVE_RECENTES, JSON.stringify(r));
    } catch {
      /* sem storage */
    }
  }

  private lerRecentes(): number[] {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(CHAVE_RECENTES) ?? '[]');
      return Array.isArray(v) ? v.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
    } catch {
      return [];
    }
  }
}
