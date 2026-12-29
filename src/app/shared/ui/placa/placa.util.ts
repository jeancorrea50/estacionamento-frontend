export interface PlacaDesenho {
  modelo: 'mercosul' | 'antiga' | 'outra';
  texto: string;
}

/** Mercosul não tem hífen; a antiga tem. Fora dos dois padrões, mostra o que veio, sem desenho de placa. */
export function desenharPlaca(valor: string | null | undefined): PlacaDesenho {
  const bruto = String(valor ?? '').trim();
  const placa = bruto.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^[A-Z]{3}\d[A-Z]\d{2}$/.test(placa)) return { modelo: 'mercosul', texto: placa };
  if (/^[A-Z]{3}\d{4}$/.test(placa)) return { modelo: 'antiga', texto: `${placa.slice(0, 3)}-${placa.slice(3)}` };
  return { modelo: 'outra', texto: bruto || '—' };
}
