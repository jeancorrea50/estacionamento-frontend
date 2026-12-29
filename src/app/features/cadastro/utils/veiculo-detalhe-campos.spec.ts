import { detalheParaFormulario, montarVeiculoDetalhe } from './veiculo-detalhe-campos';

describe('dados opcionais do veículo', () => {
  const gravado = { chassi: '9BV', renavam: null, kmAtual: 10, observacoes: null, dataConsulta: '2026-12-29' };

  it('preenche o formulário com o que está gravado', () => {
    expect(detalheParaFormulario(gravado)).toMatchObject({ chassi: '9BV', renavam: '', uf: '' });
    expect(detalheParaFormulario(undefined)['chassi']).toBe('');
  });

  it('envia só o alterado e devolve os outros dados do detalhe como estavam', () => {
    expect(montarVeiculoDetalhe(gravado, { renavam: '123', chassi: '' })).toEqual({ kmAtual: 10, renavam: '123', chassi: '' });
  });

  it('sem alteração não envia detalhe', () => {
    expect(montarVeiculoDetalhe(gravado, {})).toBeUndefined();
  });
});
