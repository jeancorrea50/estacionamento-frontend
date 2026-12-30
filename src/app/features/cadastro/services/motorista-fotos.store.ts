import { HttpClient } from '@angular/common/http';
import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom, map, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ToastService } from '../../../core/api/services/toast.service';
import { unwrapServiceResult } from '../../../core/api/utils/service-result.util';
import { PermissionCacheService } from '../../../core/services/permission-cache.service';
import { mensagemErroApi } from '../../../shared/utils/mensagem-erro-api';
import { abrirConfirmacaoCadastro } from '../components/cadastro-confirm-dialog/cadastro-confirm-dialog.component';

export type FotoMotorista = 'foto' | 'foto-cnh';

interface MotoristaFotos {
  fotoUrl: string | null;
  cnhUrl: string | null;
}

const MOTORISTA = `${environment.API_BASE_URL}/Motorista`;
const ENVIO_TIMEOUT_MS = 60000;
const VAZIAS: MotoristaFotos = { fotoUrl: null, cnhUrl: null };

/**
 * Fotos do modal de motorista (foto e CNH). Fornecer no componente da tela.
 * Cadastro salvo: envia na hora. Cadastro novo: guarda e envia depois de salvar.
 */
@Injectable()
export class MotoristaFotosStore implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly permissoes = inject(PermissionCacheService);

  private readonly motoristaId = signal<number | null>(null);
  private readonly salvas = signal<MotoristaFotos>(VAZIAS);
  private readonly pendentes = signal<Partial<Record<FotoMotorista, { arquivo: File; previa: string }>>>({});
  readonly ocupada = signal<FotoMotorista | null>(null);

  readonly fotoUrl = computed(() => this.pendentes().foto?.previa ?? this.salvas().fotoUrl);
  readonly cnhUrl = computed(() => this.pendentes()['foto-cnh']?.previa ?? this.salvas().cnhUrl);

  ngOnDestroy(): void {
    this.limpar();
  }

  /** Chamar ao abrir o modal; `null` = cadastro novo. */
  abrir(id: number | null): void {
    this.limpar();
    this.motoristaId.set(id);
    if (id == null) return;
    this.http
      .get<unknown>(`${MOTORISTA}/${id}/fotos`)
      .pipe(timeout(15000), map((b) => unwrapServiceResult<MotoristaFotos>(b)))
      .subscribe({
        next: (f) => {
          if (this.motoristaId() === id) this.salvas.set(f ?? VAZIAS);
        },
        error: (e) => {
          if (this.motoristaId() === id) {
            this.toast.error(mensagemErroApi(e, 'Não foi possível carregar as fotos do motorista.'));
          }
        },
      });
  }

  limpar(): void {
    Object.values(this.pendentes()).forEach((p) => URL.revokeObjectURL(p.previa));
    this.pendentes.set({});
    this.salvas.set(VAZIAS);
    this.motoristaId.set(null);
  }

  async escolher(qual: FotoMotorista, arquivo: File): Promise<void> {
    const id = this.motoristaId();
    if (id == null) {
      this.descartarPendente(qual);
      const previa = URL.createObjectURL(arquivo);
      this.pendentes.update((p) => ({ ...p, [qual]: { arquivo, previa } }));
      return;
    }
    await this.executar(qual, id, 'Foto salva.', () => this.enviar(id, qual, arquivo));
  }

  remover(qual: FotoMotorista): void {
    const id = this.motoristaId();
    if (id == null) {
      this.descartarPendente(qual);
      return;
    }
    abrirConfirmacaoCadastro(this.dialog, {
      titulo: 'Remover foto',
      mensagem: qual === 'foto' ? 'Remover a foto do motorista?' : 'Remover a foto da CNH?',
      confirmLabel: 'Remover',
    }).subscribe((ok) => {
      if (!ok) return;
      void this.executar(qual, id, 'Foto removida.', () =>
        firstValueFrom(
          this.http
            .delete<unknown>(`${MOTORISTA}/${id}/${qual}`)
            .pipe(timeout(ENVIO_TIMEOUT_MS), map((b) => unwrapServiceResult<MotoristaFotos>(b))),
        ),
      );
    });
  }

  /** Envia as fotos escolhidas antes de o cadastro existir. O motorista já está salvo: falha aqui só avisa. */
  async enviarPendentes(id: number | undefined): Promise<void> {
    const lista = Object.entries(this.pendentes()) as [FotoMotorista, { arquivo: File }][];
    this.limpar();
    for (const [qual, { arquivo }] of lista) {
      try {
        if (!id) throw new Error('Abra o cadastro e envie de novo.');
        await this.enviar(id, qual, arquivo);
      } catch (e) {
        const nome = qual === 'foto' ? 'a foto' : 'a foto da CNH';
        this.toast.error(`Motorista salvo, mas ${nome} não foi enviada. ${mensagemErroApi(e, 'Tente de novo pelo cadastro.')}`);
      }
    }
  }

  private async executar(
    qual: FotoMotorista,
    id: number,
    sucesso: string,
    acao: () => Promise<MotoristaFotos>,
  ): Promise<void> {
    if (this.ocupada()) return;
    this.ocupada.set(qual);
    try {
      const fotos = await acao();
      if (this.motoristaId() === id) this.salvas.set(fotos);
      this.toast.success(sucesso);
    } catch (e) {
      this.toast.error(mensagemErroApi(e, 'Não foi possível salvar a foto.'));
    } finally {
      this.ocupada.set(null);
    }
  }

  /** POST só inclui (permissão gravar); PUT inclui ou troca (permissão alterar). */
  private enviar(id: number, qual: FotoMotorista, arquivo: File): Promise<MotoristaFotos> {
    const form = new FormData();
    form.append('arquivo', arquivo, arquivo.name);
    const metodo = this.permissoes.allows('motorista', 'alterar') ? 'PUT' : 'POST';
    return firstValueFrom(
      this.http
        .request<unknown>(metodo, `${MOTORISTA}/${id}/${qual}`, { body: form })
        .pipe(timeout(ENVIO_TIMEOUT_MS), map((b) => unwrapServiceResult<MotoristaFotos>(b))),
    );
  }

  private descartarPendente(qual: FotoMotorista): void {
    const atual = this.pendentes()[qual];
    if (!atual) return;
    URL.revokeObjectURL(atual.previa);
    this.pendentes.update(({ [qual]: _, ...resto }) => resto);
  }
}
