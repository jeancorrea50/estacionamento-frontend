import { diferencaPlaca } from './placa';

/** Junta as leituras de vários quadros em uma única passagem de veículo. Mesma regra do agente (gtvision/passagem.py). */
const VOTOS_PARA_CONFIRMAR = 3;
const VOTOS_MINIMOS_NO_FIM = 2;
const MAIORIA = 0.6;
/** Maior que no agente (2 s): um celular lento lê perto de um quadro por segundo. */
const SILENCIO_MS = 4000;
/** A mesma placa só gera outra passagem depois disto. */
const REPETICAO_MS = 60_000;
/** Leituras com até 2 caracteres diferentes são o mesmo veículo. */
const MAX_DIFERENCA = 2;

export interface Passagem<T> {
  placa: string;
  confianca: number;
  imagem: T;
  instante: number;
}

interface EmAndamento<T> {
  votos: Map<string, number[]>;
  melhor: Map<string, Passagem<T>>;
  ultimo: number;
  emitida: string | null;
}

export class Consolidador<T> {
  private passagens: EmAndamento<T>[] = [];

  /** Já virou leitura: não precisa de foto nem de mais votos. */
  jaRegistrada(placa: string): boolean {
    return !!this.achar(placa)?.emitida;
  }

  adicionar(
    placa: string,
    confianca: number,
    imagem: T,
    agora: number,
    minima: number,
  ): Passagem<T> | null {
    let p = this.achar(placa);
    if (!p) {
      p = { votos: new Map(), melhor: new Map(), ultimo: agora, emitida: null };
      this.passagens.push(p);
    }
    p.ultimo = agora;
    if (p.emitida) return null;
    p.votos.set(placa, [...(p.votos.get(placa) ?? []), confianca]);
    if (confianca > (p.melhor.get(placa)?.confianca ?? -1)) {
      p.melhor.set(placa, { placa, confianca, imagem, instante: agora });
    }
    return this.tentar(p, VOTOS_PARA_CONFIRMAR, minima);
  }

  /** Fecha as passagens paradas. Chamar mesmo sem leitura nova. */
  avancar(agora: number, minima: number): Passagem<T>[] {
    const prontas: Passagem<T>[] = [];
    this.passagens = this.passagens.filter((p) => {
      const parado = agora - p.ultimo;
      if (!p.emitida && parado >= SILENCIO_MS) {
        const r = this.tentar(p, VOTOS_MINIMOS_NO_FIM, minima);
        if (!r) return false;
        prontas.push(r);
      }
      return !p.emitida || parado < REPETICAO_MS;
    });
    return prontas;
  }

  private achar(placa: string): EmAndamento<T> | undefined {
    return this.passagens.find(
      (p) => diferencaPlaca(p.emitida ?? this.lider(p), placa) <= MAX_DIFERENCA,
    );
  }

  private lider(p: EmAndamento<T>): string {
    const soma = (v: number[]) => v.reduce((a, b) => a + b, 0);
    return [...p.votos].sort(([, a], [, b]) => b.length - a.length || soma(b) - soma(a))[0][0];
  }

  private tentar(p: EmAndamento<T>, minimo: number, confiancaMinima: number): Passagem<T> | null {
    const lider = this.lider(p);
    const votos = p.votos.get(lider)!.length;
    const total = [...p.votos.values()].reduce((n, v) => n + v.length, 0);
    const melhor = p.melhor.get(lider)!;
    if (votos < minimo || votos / total < MAIORIA || melhor.confianca < confiancaMinima)
      return null;
    p.emitida = lider;
    p.votos.clear();
    p.melhor.clear();
    return melhor;
  }
}
