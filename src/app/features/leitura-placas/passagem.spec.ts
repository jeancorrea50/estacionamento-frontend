import { Consolidador } from './passagem';

describe('Consolidador', () => {
  const novo = () => new Consolidador<string>();

  it('confirma com três votos, usa o melhor quadro e não repete o veículo parado', () => {
    const c = novo();
    expect(c.adicionar('ABC1D23', 0.9, 'a', 0, 0.85)).toBeNull();
    expect(c.adicionar('ABC1D23', 0.97, 'b', 300, 0.85)).toBeNull();
    expect(c.adicionar('ABC1D23', 0.92, 'c', 600, 0.85)).toEqual({
      placa: 'ABC1D23',
      confianca: 0.97,
      imagem: 'b',
      instante: 300,
    });
    for (let t = 1000; t < 200_000; t += 1000) {
      expect(c.avancar(t, 0.85)).toEqual([]);
      expect(c.adicionar('ABC1D23', 0.99, 'd', t, 0.85)).toBeNull();
    }
  });

  it('a mesma placa volta a valer depois de um minuto fora da imagem', () => {
    const c = novo();
    [0, 1, 2].forEach((t) => c.adicionar('ABC1D23', 0.9, '', t, 0.85));
    c.avancar(61_000, 0.85);
    expect(c.jaRegistrada('ABC1D23')).toBe(false);
  });

  it('com dois votos fecha quando o veículo sai; com um, descarta', () => {
    const c = novo();
    c.adicionar('ABC1D23', 0.9, '', 0, 0.85);
    c.adicionar('ABC1D23', 0.9, '', 1000, 0.85);
    c.adicionar('XYZ9999', 0.9, '', 1000, 0.85);
    expect(c.avancar(2000, 0.85)).toEqual([]);
    expect(c.avancar(6000, 0.85).map((p) => p.placa)).toEqual(['ABC1D23']);
  });

  it('erro de um caractere conta para o mesmo veículo e confiança baixa não passa', () => {
    const c = novo();
    c.adicionar('ABC1D28', 0.9, '', 0, 0.85);
    [1, 2].forEach((t) => c.adicionar('ABC1D23', 0.9, '', t, 0.85));
    expect(c.adicionar('ABC1D23', 0.9, '', 3, 0.85)?.placa).toBe('ABC1D23');

    const baixa = novo();
    for (let t = 0; t < 10; t++) expect(baixa.adicionar('XYZ9999', 0.7, '', t, 0.85)).toBeNull();
  });
});
