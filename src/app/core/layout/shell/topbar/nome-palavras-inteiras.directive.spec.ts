import { cortarEmPalavras } from './nome-palavras-inteiras.directive';

const ate = (max: number) => (t: string) => t.length <= max;

describe('cortarEmPalavras', () => {
  const nome = 'Estacionamento e Logística Rodoviária Central Norte Ltda';

  it('mantém o nome inteiro quando cabe', () => {
    expect(cortarEmPalavras(nome, ate(100))).toBe(nome);
  });

  it('corta só entre palavras', () => {
    for (let max = 16; max < nome.length; max++) {
      const r = cortarEmPalavras(nome, ate(max));
      expect(r.length).toBeLessThanOrEqual(max);
      const palavras = r.replace('…', '').split(' ');
      expect(nome.split(' ').slice(0, palavras.length)).toEqual(palavras);
    }
  });

  it('não deixa ligação nem pontuação solta antes das reticências', () => {
    expect(cortarEmPalavras('Pátio de Cargas - Unidade Sul', ate(20))).toBe('Pátio de Cargas…');
    expect(cortarEmPalavras('Terminal de Cargas', ate(13))).toBe('Terminal…');
  });

  it('palavra única maior que o espaço fica inteira para o CSS tratar', () => {
    expect(cortarEmPalavras('Superestacionamentos', ate(5))).toBe('Superestacionamentos');
  });
});
