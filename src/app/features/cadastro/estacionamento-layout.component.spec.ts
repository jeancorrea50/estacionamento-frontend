import { modoFormularioEstacionamento } from './estacionamento-layout.component';

describe('modoFormularioEstacionamento', () => {
  it('reconhece a rota canônica (plural): sem isso o botão Salvar some do cadastro', () => {
    expect(modoFormularioEstacionamento('/app/cadastro/estacionamentos/novo')).toBe('novo');
    expect(modoFormularioEstacionamento('/app/cadastro/estacionamentos/editar/1?codExportacao=abc')).toBe('editar');
  });

  it('reconhece a rota legada (singular)', () => {
    expect(modoFormularioEstacionamento('/app/cadastro/estacionamento/novo')).toBe('novo');
    expect(modoFormularioEstacionamento('/app/cadastro/estacionamento/editar/1')).toBe('editar');
  });

  it('na listagem não há formulário', () => {
    expect(modoFormularioEstacionamento('/app/cadastro/estacionamentos')).toBeNull();
    expect(modoFormularioEstacionamento('/app/cadastro/estacionamentos?busca=novo')).toBeNull();
  });
});
