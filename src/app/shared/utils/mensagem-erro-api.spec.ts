import { mensagemErroApi } from './mensagem-erro-api';

describe('mensagemErroApi', () => {
  it('mostra o motivo da recusa devolvido pela API', () => {
    expect(mensagemErroApi({ status: 400, message: 'Existem veículos vinculados.' }, 'Erro')).toBe(
      'Existem veículos vinculados.'
    );
    expect(mensagemErroApi({ message: 'x', notifications: ['Motivo A.', 'Motivo B.'] }, 'Erro')).toBe(
      'Motivo A. Motivo B.'
    );
  });

  it('usa o texto padrão quando não há motivo', () => {
    expect(mensagemErroApi(null, 'Erro')).toBe('Erro');
    expect(mensagemErroApi({ message: '  ', notifications: [] }, 'Erro')).toBe('Erro');
  });
});
