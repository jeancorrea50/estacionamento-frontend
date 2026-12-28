export interface KpiTendencia {
  valor: number;
  /** Variação percentual do último dia contra o anterior. `null` quando não há base. */
  variacao: number | null;
  serie: number[];
}

export const KPI_TENDENCIA_VAZIA: KpiTendencia = { valor: 0, variacao: null, serie: [] };

export function variacaoContraAnterior(serie: number[]): number | null {
  if (serie.length < 2) return null;
  const anterior = serie[serie.length - 2] ?? 0;
  const atual = serie[serie.length - 1] ?? 0;
  if (anterior <= 0) return atual === 0 ? 0 : null;
  return Math.round(((atual - anterior) / anterior) * 100);
}

/** O valor do card é o último dia da série (hoje). */
export function tendenciaDaSerie(serie: number[]): KpiTendencia {
  return { valor: serie[serie.length - 1] ?? 0, variacao: variacaoContraAnterior(serie), serie };
}

/** Pontos `x,y` no viewBox 0–100 × 0–32. */
export function sparklineLinha(serie: number[]): string {
  if (serie.length === 0) return '';
  const max = Math.max(...serie, 0);
  const min = Math.min(...serie, 0);
  const span = Math.max(max - min, 1);
  const altura = 32;
  return serie
    .map((valor, indice) => {
      const x = serie.length === 1 ? 100 : (indice / (serie.length - 1)) * 100;
      const y = altura - 2 - ((valor - min) / span) * (altura - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function sparklineArea(serie: number[]): string {
  const linha = sparklineLinha(serie);
  if (!linha) return '';
  return `0,32 ${linha} 100,32`;
}
