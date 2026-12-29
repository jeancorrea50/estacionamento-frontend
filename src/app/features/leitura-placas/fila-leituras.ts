import { signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { VisionService } from '../configuracoes/services/vision.service';
import type { Passagem } from './passagem';

const ESPERA_MS = 10_000;
const MAXIMO = 200;
/** Envio da foto parado por mais que isto é cancelado e tentado de novo. */
const LIMITE_FOTO_MS = 60_000;
/** Espera depois de cada falha da foto; somadas, cerca de 25 minutos. */
const ESPERAS_FOTO_MS = [10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000, 300_000, 300_000];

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
}

interface Foto {
  item: Item;
  /** Endereço temporário; nulo = pedir outro. */
  uploadUrl: string | null;
  falhas: number;
  /** Quando pode tentar (ms). */
  quando: number;
}

/**
 * Envia as leituras uma a uma e tenta de novo se a internet cair. Reenviar não duplica: o servidor reconhece o evento.
 * A foto vai por uma fila à parte: nuvem lenta não segura a entrada do próximo veículo.
 * Fica só na memória: fechar a página descarta o que não foi enviado.
 */
export class FilaLeituras {
  readonly pendentes = signal(0);
  private itens: Item[] = [];
  private fotos: Foto[] = [];
  private enviando = false;
  private enviandoFoto = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private timerFoto: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly api: VisionService,
    private readonly aoAndar: (a: AndamentoLeitura) => void = () => undefined,
  ) {}

  adicionar(cameraId: number, passagem: Passagem<Blob>): void {
    this.itens.push({
      ...passagem,
      cameraId,
      eventoId: crypto.randomUUID(),
    });
    // Lotou sem internet: descarta a mais antiga.
    if (this.itens.length > MAXIMO) this.itens.shift();
    this.aoAndar({ cameraId, placa: passagem.placa, etapa: 'lida' });
    void this.enviar();
  }

  encerrar(): void {
    clearTimeout(this.timer);
    clearTimeout(this.timerFoto);
    this.itens = [];
    this.fotos = [];
  }

  private async enviar(): Promise<void> {
    if (this.enviando) return;
    this.enviando = true;
    clearTimeout(this.timer);
    try {
      while (this.itens.length) {
        this.pendentes.set(this.itens.length);
        const item = this.itens[0];
        await this.registrar(item);
        this.itens = this.itens.filter((i) => i !== item);
      }
    } catch {
      this.timer = setTimeout(() => void this.enviar(), ESPERA_MS);
    } finally {
      this.enviando = false;
      this.pendentes.set(this.itens.length);
    }
  }

  /** Termina = registrada ou não adianta insistir. Erro = tentar de novo mais tarde. */
  private async registrar(item: Item): Promise<void> {
    try {
      const uploadUrl = await this.pedirRegistro(item);
      this.avisar(item, 'registrada');
      if (!uploadUrl) return;
      this.fotos.push({ item, uploadUrl, falhas: 0, quando: 0 });
      if (this.fotos.length > MAXIMO) this.fotos.shift();
      void this.enviarFotos();
    } catch (e) {
      const recusada = definitivo(e);
      this.avisar(item, recusada ? 'recusada' : 'semInternet');
      if (!recusada) throw e;
    }
  }

  private async pedirRegistro(item: Item): Promise<string | null> {
    const { uploadUrl } = await firstValueFrom(
      this.api.registrarLeitura(item.cameraId, {
        eventoId: item.eventoId,
        placa: item.placa,
        confianca: Math.round(item.confianca * 1000) / 1000,
        dataHora: new Date(item.instante).toISOString(),
      }),
    );
    return uploadUrl;
  }

  private async enviarFotos(): Promise<void> {
    if (this.enviandoFoto) return;
    this.enviandoFoto = true;
    clearTimeout(this.timerFoto);
    try {
      let foto: Foto | undefined;
      while ((foto = this.fotos.find((f) => f.quando <= Date.now()))) {
        const atual = foto;
        try {
          await this.enviarFoto(atual);
          this.fotos = this.fotos.filter((f) => f !== atual);
        } catch (e) {
          const espera = ESPERAS_FOTO_MS[atual.falhas++];
          if (espera === undefined || definitivo(e)) this.fotos = this.fotos.filter((f) => f !== atual);
          else atual.quando = Date.now() + espera;
          atual.uploadUrl = null;
        }
      }
    } finally {
      this.enviandoFoto = false;
    }
    if (this.fotos.length) {
      const proxima = Math.min(...this.fotos.map((f) => f.quando));
      this.timerFoto = setTimeout(() => void this.enviarFotos(), Math.max(0, proxima - Date.now()));
    }
  }

  private async enviarFoto(foto: Foto): Promise<void> {
    // Repetir o registro devolve a mesma leitura com um endereço novo.
    const url = foto.uploadUrl ?? (await this.pedirRegistro(foto.item));
    if (!url) return;
    // fetch, e não HttpClient: o token do usuário não pode ir para o armazenamento.
    const r = await fetch(url, {
      method: 'PUT',
      body: foto.item.imagem,
      headers: { 'Content-Type': 'image/jpeg' },
      signal: AbortSignal.timeout(LIMITE_FOTO_MS),
    });
    if (!r.ok) throw new Error(`Foto recusada (${r.status}).`);
    await firstValueFrom(this.api.confirmarFoto(foto.item.cameraId, foto.item.eventoId));
  }

  private avisar({ cameraId, placa }: Item, etapa: EtapaLeitura): void {
    this.aoAndar({ cameraId, placa, etapa });
  }
}

/** O servidor respondeu que não aceita: repetir daria no mesmo. */
function definitivo(e: unknown): boolean {
  return [400, 403, 404].includes((e as { status?: number }).status ?? 0);
}
