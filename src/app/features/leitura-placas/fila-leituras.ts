import { signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { VisionService } from '../configuracoes/services/vision.service';
import type { Passagem } from './passagem';

const ESPERA_MS = 10_000;
const MAXIMO = 200;
const TENTATIVAS_FOTO = 3;

/** Andamento de cada placa lida neste aparelho, para a tela mostrar. */
export type EtapaLeitura = 'lida' | 'semInternet' | 'registrada' | 'recusada';

export interface AndamentoLeitura {
  cameraId: number;
  placa: string;
  etapa: EtapaLeitura;
}

interface Item extends Passagem<Blob> {
  eventoId: string;
  cameraId: number;
  registrada: boolean;
  tentativasFoto: number;
}

/**
 * Envia as leituras uma a uma e tenta de novo se a internet cair. Reenviar não duplica: o servidor reconhece o evento.
 * Fica só na memória: fechar a página descarta o que não foi enviado.
 */
export class FilaLeituras {
  readonly pendentes = signal(0);
  private itens: Item[] = [];
  private enviando = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly api: VisionService,
    private readonly aoAndar: (a: AndamentoLeitura) => void = () => undefined,
  ) {}

  adicionar(cameraId: number, passagem: Passagem<Blob>): void {
    this.itens.push({
      ...passagem,
      cameraId,
      eventoId: crypto.randomUUID(),
      registrada: false,
      tentativasFoto: 0,
    });
    // Lotou sem internet: descarta a mais antiga.
    if (this.itens.length > MAXIMO) this.itens.shift();
    this.aoAndar({ cameraId, placa: passagem.placa, etapa: 'lida' });
    void this.enviar();
  }

  encerrar(): void {
    clearTimeout(this.timer);
    this.itens = [];
  }

  private async enviar(): Promise<void> {
    if (this.enviando) return;
    this.enviando = true;
    clearTimeout(this.timer);
    try {
      while (this.itens.length) {
        this.pendentes.set(this.itens.length);
        // Primeiro as placas: falha no envio de uma foto não pode segurar a próxima leitura.
        const item = this.itens.find((i) => !i.registrada) ?? this.itens[0];
        if (await this.registrar(item)) this.itens = this.itens.filter((i) => i !== item);
      }
    } catch {
      this.timer = setTimeout(() => void this.enviar(), ESPERA_MS);
    } finally {
      this.enviando = false;
      this.pendentes.set(this.itens.length);
    }
  }

  /** `true` = concluída ou não adianta insistir. `false` = falta a foto. Erro = tentar de novo mais tarde. */
  private async registrar(item: Item): Promise<boolean> {
    try {
      // Repetir o registro também renova o endereço temporário da foto.
      const { uploadUrl } = await firstValueFrom(
        this.api.registrarLeitura(item.cameraId, {
          eventoId: item.eventoId,
          placa: item.placa,
          confianca: Math.round(item.confianca * 1000) / 1000,
          dataHora: new Date(item.instante).toISOString(),
        }),
      );
      if (!item.registrada) this.avisar(item, 'registrada');
      if (!uploadUrl) return true;
      if (!item.registrada) {
        item.registrada = true;
        if (this.itens.some((i) => !i.registrada)) return false;
      }
      if (item.tentativasFoto++ >= TENTATIVAS_FOTO) return true;
      // fetch, e não HttpClient: o token do usuário não pode ir para o armazenamento.
      const r = await fetch(uploadUrl, {
        method: 'PUT',
        body: item.imagem,
        headers: { 'Content-Type': 'image/jpeg' },
      });
      if (!r.ok) throw new Error(`Foto recusada (${r.status}).`);
      await firstValueFrom(this.api.confirmarFoto(item.cameraId, item.eventoId));
      return true;
    } catch (e) {
      const recusada = [400, 403, 404].includes((e as { status?: number }).status ?? 0);
      // Depois de registrada só falta a foto, e isso não muda o resultado da leitura.
      if (!item.registrada) this.avisar(item, recusada ? 'recusada' : 'semInternet');
      if (recusada) return true;
      throw e;
    }
  }

  private avisar({ cameraId, placa }: Item, etapa: EtapaLeitura): void {
    this.aoAndar({ cameraId, placa, etapa });
  }
}
