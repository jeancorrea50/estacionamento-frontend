import { Injectable, computed, inject, signal } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { NavigationEnd, Router } from '@angular/router';
import { Subject, filter, firstValueFrom } from 'rxjs';

import { ToastService } from '../../../core/api/services/toast.service';
import { ApiRegistroService, type ApiRegistro } from '../../../core/services/api-registro.service';
import { AmbienteChamado, TipoChamado } from '../models/chamado.models';
import {
  DURACAO_MAXIMA_S,
  fotografar,
  gravar,
  liberar,
  pararTela,
  pedirTela,
  type ArquivoMidia,
} from '../utils/midia.util';
import { telaDaUrl, telasDoSistema } from '../utils/telas-sistema.util';

export const MODELO_BUG =
  '**O que eu fiz:**\n1. \n\n**O que aconteceu:**\n\n**O que eu esperava:**\n';
export const MODELO_MELHORIA =
  '**Hoje funciona assim:**\n\n**Eu gostaria que:**\n\n**Isso ajuda porque:**\n';
/** Falha mais antiga que isso não é tratada como a causa do relato. */
const FALHA_RECENTE_MS = 3 * 60 * 1000;

export const modeloDe = (tipo: TipoChamado): string =>
  tipo === TipoChamado.Bug ? MODELO_BUG : tipo === TipoChamado.Melhoria ? MODELO_MELHORIA : '';

export type OrigemPayload = number | 'nenhum' | 'manual';

export interface Rascunho {
  /** Uma por formulário aberto: reenviar não cria outro chamado. */
  chaveEnvio: string;
  tipo: TipoChamado;
  ambiente: AmbienteChamado;
  titulo: string;
  descricao: string;
  telaRota: string;
  impedeUso: boolean;
  origemPayload: OrigemPayload;
  payloadManual: string;
  contatoEmail: string;
  contatoCelular: string;
  arquivos: ArquivoMidia[];
  url: string;
  chamadas: ApiRegistro[];
}

export function ambienteDoHost(host: string): AmbienteChamado {
  return /^(www\.)?gtsistema\.com$/i.test(host)
    ? AmbienteChamado.Producao
    : AmbienteChamado.Desenvolvimento;
}

export function novoRascunho(
  url: string,
  host: string,
  chamadas: ApiRegistro[],
  agora = Date.now(),
): Rascunho {
  const tela = telaDaUrl(url, telasDoSistema());
  const falha = chamadas.find(
    (c) => (c.status === 0 || c.status >= 400) && agora - Date.parse(c.quando) <= FALHA_RECENTE_MS,
  );
  return {
    chaveEnvio: crypto.randomUUID(),
    tipo: TipoChamado.Bug,
    ambiente: ambienteDoHost(host),
    titulo: falha
      ? `Erro ${falha.status || 'de conexão'} em ${tela?.nome ?? 'tela do sistema'}`
      : '',
    descricao: MODELO_BUG,
    telaRota: tela?.rota ?? '',
    impedeUso: false,
    origemPayload: falha?.id ?? 'nenhum',
    payloadManual: '',
    contatoEmail: '',
    contatoCelular: '',
    arquivos: [],
    url,
    chamadas,
  };
}

/**
 * Botão "Reportar": abre o formulário já preenchido e cuida da captura da tela. O rascunho mora aqui
 * porque o formulário fecha durante a captura e reabre com tudo no lugar.
 */
@Injectable({ providedIn: 'root' })
export class ReportarService {
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly registro = inject(ApiRegistroService);

  readonly rascunho = signal<Rascunho | null>(null);
  readonly gravando = signal(false);
  /** Emite o número do chamado assim que a API grava. */
  readonly registrado$ = new Subject<number>();
  readonly segundos = signal(0);
  readonly restante = computed(() => Math.max(0, DURACAO_MAXIMA_S - this.segundos()));

  private ref: MatDialogRef<unknown> | null = null;
  private abrindo = false;
  private pararGravacao: (() => void) | null = null;
  /** Formulário aberto como página (Central de Suporte): não há diálogo para fechar nem reabrir. */
  private emPagina = false;
  private ultimaTela: string | null = null;

  constructor() {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        if (e.urlAfterRedirects.startsWith('/app')) this.ultimaTela = e.urlAfterRedirects;
      });
  }

  /** Última tela do sistema antes de entrar na Central: é dela que o chamado costuma tratar. */
  get telaAnterior(): string | null {
    return this.ultimaTela;
  }

  abrirNaPagina(tipo: TipoChamado): void {
    this.concluir();
    this.emPagina = true;
    const r = novoRascunho(
      this.ultimaTela ?? this.router.url,
      location.hostname,
      this.registro.listar(),
    );
    this.rascunho.set({
      ...r,
      tipo,
      descricao: '',
      // O erro recente da API só explica um problema, não uma sugestão.
      ...(tipo === TipoChamado.Bug ? {} : { titulo: '', origemPayload: 'nenhum' as const }),
    });
  }

  sairDaPagina(): void {
    this.descartar();
    this.emPagina = false;
  }

  async abrir(): Promise<void> {
    if (this.gravando()) return;
    if (!this.rascunho()) {
      this.rascunho.set(novoRascunho(this.router.url, location.hostname, this.registro.listar()));
    }
    await this.mostrar();
  }

  alterar(parte: Partial<Rascunho>): void {
    this.rascunho.update((r) => (r ? { ...r, ...parte } : r));
  }

  adicionar(arquivo: ArquivoMidia): void {
    const atual = this.rascunho();
    if (!atual || atual.arquivos.some((a) => a.hash === arquivo.hash)) {
      if (atual) this.toast.warning(`"${arquivo.nome}" já está anexado.`);
      liberar(arquivo);
      return;
    }
    this.alterar({ arquivos: [...atual.arquivos, arquivo] });
  }

  remover(id: string): void {
    const atual = this.rascunho();
    const alvo = atual?.arquivos.find((a) => a.id === id);
    if (!atual || !alvo) return;
    liberar(alvo);
    this.alterar({ arquivos: atual.arquivos.filter((a) => a !== alvo) });
  }

  /** Enviado ou descartado. */
  concluir(): void {
    this.rascunho()?.arquivos.forEach(liberar);
    this.rascunho.set(null);
    this.ref?.close();
  }

  async capturar(modo: 'foto' | 'video'): Promise<void> {
    let stream: MediaStream;
    try {
      stream = await pedirTela(!this.emPagina);
    } catch {
      this.toast.warning('A captura foi cancelada ou não foi permitida pelo navegador.');
      return;
    }

    try {
      await this.esconder();
      if (modo === 'foto') {
        this.adicionar(await fotografar(stream));
      } else {
        const gravacao = gravar(stream);
        this.pararGravacao = gravacao.parar;
        this.segundos.set(0);
        this.gravando.set(true);
        const relogio = setInterval(() => this.segundos.update((s) => s + 1), 1000);
        try {
          this.adicionar(await gravacao.fim);
        } finally {
          clearInterval(relogio);
          this.gravando.set(false);
          this.pararGravacao = null;
        }
      }
    } catch (e) {
      pararTela(stream);
      this.toast.error(e instanceof Error ? e.message : 'Não foi possível capturar a tela.');
    }
    if (this.rascunho()) await this.mostrar();
  }

  parar(): void {
    this.pararGravacao?.();
  }

  /** Saiu do sistema: para a gravação e não reabre o formulário para o próximo usuário. */
  descartar(): void {
    this.concluir();
    this.parar();
  }

  private async mostrar(): Promise<void> {
    if (this.emPagina || this.ref || this.abrindo) return;
    this.abrindo = true;
    try {
      const { ReportarDialogComponent } =
        await import('../components/reportar-dialog/reportar-dialog.component');
      this.ref = this.dialog.open(ReportarDialogComponent, {
        panelClass: 'gts-dialog-form',
        // O padrão global do app não traz o role; sem ele o leitor de tela não anuncia o diálogo.
        role: 'dialog',
        ariaModal: true,
        ariaLabelledBy: 'reportarTitulo',
        width: 'min(860px, calc(100vw - 32px))',
        maxWidth: '100vw',
        maxHeight: 'calc(100dvh - 32px)',
        autoFocus: '#reportarTituloCampo',
        restoreFocus: true,
      });
      this.ref.afterClosed().subscribe(() => (this.ref = null));
    } catch {
      this.toast.error('Não foi possível abrir o formulário. Atualize a página e tente de novo.');
    } finally {
      this.abrindo = false;
    }
  }

  /** Fecha o formulário e espera a animação, para ele não aparecer na captura. */
  private async esconder(): Promise<void> {
    if (this.ref) {
      const fechou = firstValueFrom(this.ref.afterClosed(), { defaultValue: undefined });
      this.ref.close();
      await fechou;
    }
    await new Promise((ok) => setTimeout(ok, 300));
  }
}
