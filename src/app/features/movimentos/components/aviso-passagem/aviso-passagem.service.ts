import { Injectable, signal } from '@angular/core';

export type TipoPassagem = 'entrada' | 'saida' | 'retorno' | 'guardado';

export interface AvisoPassagem {
  tipo: TipoPassagem;
  placa: string;
  /** De onde veio: "pista 1 · automática". */
  detalhe?: string;
}

const DURACAO_MS = 2_500;
/** O mesmo registro chega pela ação do operador e de novo pela consulta das câmeras. */
const REPETIR_MS = 60_000;

/** A mesma placa nos dois padrões: na Mercosul, o quinto caractere é letra (A = 0 ... J = 9). */
function chavePlaca(placa: string): string {
  const p = placa.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const i = /^[A-Z]{3}\d[A-J]\d{2}$/.test(p) ? 'ABCDEFGHIJ'.indexOf(p[4]) : -1;
  return i < 0 ? p : p.slice(0, 4) + i + p.slice(5);
}

/** Aviso grande no centro da tela quando um veículo entra ou sai. Mostra um por vez. */
@Injectable({ providedIn: 'root' })
export class AvisoPassagemService {
  readonly atual = signal<AvisoPassagem | null>(null);
  private readonly fila: { aviso: AvisoPassagem; fim: () => void }[] = [];
  private readonly recentes = new Map<string, number>();
  private relogio: ReturnType<typeof setTimeout> | undefined;

  /** Termina quando o aviso some; na hora, se ele já foi mostrado há pouco. */
  mostrar(aviso: AvisoPassagem): Promise<void> {
    const chave = `${aviso.tipo}:${chavePlaca(aviso.placa)}`;
    const antes = this.recentes.get(chave);
    const agora = performance.now();
    if (antes !== undefined && agora - antes < REPETIR_MS) return Promise.resolve();
    this.recentes.set(chave, agora);
    return new Promise((fim) => {
      this.fila.push({ aviso, fim });
      if (this.fila.length === 1) this.exibir();
    });
  }

  fechar(): void {
    clearTimeout(this.relogio);
    const encerrado = this.fila.shift();
    this.exibir();
    encerrado?.fim();
  }

  private exibir(): void {
    const proximo = this.fila[0];
    this.atual.set(proximo?.aviso ?? null);
    if (proximo) this.relogio = setTimeout(() => this.fechar(), DURACAO_MS);
  }
}
