import { interpretarPlaca } from './placa';

const certo = Array(7).fill(0.9) as number[];

describe('interpretarPlaca', () => {
  it('aceita os dois padrões e usa a confiança do pior caractere', () => {
    expect(interpretarPlaca('ABC1234', certo)).toEqual({ placa: 'ABC1234', confianca: 0.9 });
    expect(interpretarPlaca('ABC1D23', [1, 1, 1, 0.6, 1, 1, 1])).toEqual({
      placa: 'ABC1D23',
      confianca: 0.6,
    });
  });

  it('troca só onde o padrão não deixa dúvida, com menos confiança', () => {
    const r = interpretarPlaca('A8CI2O4', certo)!;
    expect(r.placa).toBe('ABC1204');
    expect(r.confianca).toBeCloseTo(0.9 * 0.95 ** 3);
    expect(interpretarPlaca('ABC1O23', certo)!.placa).toBe('ABC1O23');
  });

  it('recusa o que não é placa brasileira', () => {
    for (const texto of ['', 'ABC123', 'ABC12345', '9999999', 'ABCDEFG'])
      expect(interpretarPlaca(texto, certo)).toBeNull();
  });
});
