export type VeiculoDetalheSecao = 'caracteristicas' | 'documento' | 'capacidade';

export interface VeiculoDetalheCampo {
  /** Nome no contrato (`detalhe` no GET, `veiculoDetalhe` no POST/PUT). */
  campo: string;
  rotulo: string;
  secao: VeiculoDetalheSecao;
  /** Limite da coluna no banco. */
  max: number;
  /** Ocupa a linha inteira. */
  largo?: boolean;
}

/** Dados opcionais do veículo, digitados ou trazidos pela consulta por placa. */
export const VEICULO_DETALHE_CAMPOS: readonly VeiculoDetalheCampo[] = [
  { campo: 'combustivel', rotulo: 'Combustível', secao: 'caracteristicas', max: 60 },
  { campo: 'tipoVeiculo', rotulo: 'Tipo de veículo', secao: 'caracteristicas', max: 60 },
  { campo: 'especie', rotulo: 'Espécie', secao: 'caracteristicas', max: 60 },
  { campo: 'categoria', rotulo: 'Categoria', secao: 'caracteristicas', max: 60 },
  { campo: 'carroceria', rotulo: 'Carroceria', secao: 'caracteristicas', max: 60 },
  { campo: 'renavam', rotulo: 'RENAVAM', secao: 'documento', max: 20 },
  { campo: 'chassi', rotulo: 'Chassi', secao: 'documento', max: 30 },
  { campo: 'numeroMotor', rotulo: 'Número do motor', secao: 'documento', max: 40 },
  { campo: 'municipio', rotulo: 'Município', secao: 'documento', max: 100 },
  { campo: 'uf', rotulo: 'UF', secao: 'documento', max: 2 },
  { campo: 'situacao', rotulo: 'Situação', secao: 'documento', max: 100 },
  { campo: 'restricoes', rotulo: 'Restrições', secao: 'documento', max: 1000, largo: true },
  { campo: 'quantidadeEixos', rotulo: 'Eixos', secao: 'capacidade', max: 20 },
  { campo: 'pesoBrutoTotal', rotulo: 'Peso bruto total', secao: 'capacidade', max: 20 },
  { campo: 'capacidadeTracao', rotulo: 'Capacidade de tração', secao: 'capacidade', max: 20 },
  { campo: 'capacidadeCarga', rotulo: 'Capacidade de carga', secao: 'capacidade', max: 20 },
];

/** Valores do formulário a partir do `detalhe` gravado. */
export function detalheParaFormulario(gravado: Record<string, unknown> | undefined): Record<string, string> {
  return Object.fromEntries(VEICULO_DETALHE_CAMPOS.map(({ campo }) => [campo, String(gravado?.[campo] ?? '')]));
}

/**
 * `veiculoDetalhe` do POST/PUT, ou `undefined` se nada mudou. Dos campos daqui vai só o que foi alterado: a API
 * mantém o que não vem, e assim uma tela aberta antes da consulta por placa não apaga o que ela trouxe.
 * Os demais dados do detalhe (km, proprietário...) a API substitui, por isso voltam como estavam.
 */
export function montarVeiculoDetalhe(
  gravado: Record<string, unknown> | undefined,
  alterados: Record<string, string | number>,
): Record<string, unknown> | undefined {
  if (!Object.keys(alterados).length) return undefined;
  const daTela = new Set(['anoModelo', 'dataConsulta', ...VEICULO_DETALHE_CAMPOS.map((c) => c.campo)]);
  const demais = Object.entries(gravado ?? {}).filter(([campo, valor]) => !daTela.has(campo) && valor != null);
  return { ...Object.fromEntries(demais), ...alterados };
}
