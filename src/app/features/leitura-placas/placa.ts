/** Regras de placa do Brasil: ABC1234 (antiga) e ABC1D23 (Mercosul). Mesmas do agente (gtvision/placa.py). */
const FORMATO = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;
const PARA_NUMERO: Record<string, string> = {
  O: '0',
  Q: '0',
  D: '0',
  I: '1',
  L: '1',
  Z: '2',
  S: '5',
  G: '6',
  B: '8',
};
const PARA_LETRA: Record<string, string> = {
  '0': 'O',
  '1': 'I',
  '2': 'Z',
  '4': 'A',
  '5': 'S',
  '6': 'G',
  '8': 'B',
};
/** Cada troca feita pela posição derruba um pouco a confiança. */
const PENALIDADE = 0.95;

export interface PlacaLida {
  placa: string;
  confianca: number;
}

/**
 * Troca letra/número só onde o padrão não deixa dúvida; a 5ª posição aceita os dois e nunca é trocada.
 * A confiança é a do pior caractere. Devolve null quando não é placa brasileira.
 */
export function interpretarPlaca(
  caracteres: string,
  confiancas: readonly number[],
): PlacaLida | null {
  if (!/^[A-Z0-9]{7}$/.test(caracteres)) return null;
  let confianca = Math.min(...confiancas.slice(0, 7));
  const placa = [...caracteres]
    .map((c, i) => {
      const troca =
        i < 3 && /\d/.test(c)
          ? PARA_LETRA[c]
          : [3, 5, 6].includes(i) && /[A-Z]/.test(c)
            ? PARA_NUMERO[c]
            : undefined;
      if (troca === undefined) return c;
      confianca *= PENALIDADE;
      return troca;
    })
    .join('');
  return FORMATO.test(placa) ? { placa, confianca: Math.max(0, Math.min(1, confianca)) } : null;
}

export function diferencaPlaca(a: string, b: string): number {
  return [...a].filter((c, i) => c !== b[i]).length;
}
