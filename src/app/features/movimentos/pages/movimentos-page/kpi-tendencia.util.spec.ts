import { tendenciaDaSerie, variacaoContraAnterior } from './kpi-tendencia.util';

describe('kpi-tendencia.util', () => {
  it('calcula a variação do último dia contra o anterior', () => {
    expect(variacaoContraAnterior([10, 12])).toBe(20);
    expect(variacaoContraAnterior([10, 8])).toBe(-20);
    expect(variacaoContraAnterior([0, 4])).toBeNull();
    expect(variacaoContraAnterior([0, 0])).toBe(0);
  });

  it('usa o último dia da série no card', () => {
    expect(tendenciaDaSerie([1, 2])).toEqual({ valor: 2, variacao: 100, serie: [1, 2] });
    expect(tendenciaDaSerie([]).valor).toBe(0);
  });
});
