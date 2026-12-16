/** Status do erro no monitor (enum numérico do backend: StatusErroSistema). */
export enum StatusErroSistema {
  Novo = 1,
  Analisando = 2,
  Resolvido = 3,
  Ignorado = 4,
}

export const STATUS_ERRO_OPCOES: { valor: StatusErroSistema; rotulo: string }[] = [
  { valor: StatusErroSistema.Novo, rotulo: 'Novo' },
  { valor: StatusErroSistema.Analisando, rotulo: 'Analisando' },
  { valor: StatusErroSistema.Resolvido, rotulo: 'Resolvido' },
  { valor: StatusErroSistema.Ignorado, rotulo: 'Ignorado' },
];

export function rotuloStatusErro(status: StatusErroSistema | string | null | undefined): string {
  const opcao = STATUS_ERRO_OPCOES.find((o) => o.valor === status || StatusErroSistema[o.valor] === status);
  return opcao?.rotulo ?? String(status ?? '—');
}

/** Filtro de GET /api/ErroSistema, /dashboard e /relatorio/pdf (datas yyyy-MM-dd). */
export interface ErroSistemaFiltro {
  dataInicio?: string | null;
  dataFim?: string | null;
  status?: StatusErroSistema | null;
  codExportacao?: string | null;
  origem?: string | null;
  texto?: string | null;
  pagina?: number;
  tamanho?: number;
}

export interface ErroSistema {
  id: number;
  origem: string;
  tipoExcecao: string;
  mensagem: string;
  rota?: string | null;
  metodo?: string | null;
  ocorrencias: number;
  ocorrenciasPeriodo: number;
  primeiraOcorrencia: string;
  ultimaOcorrencia: string;
  status: StatusErroSistema;
  observacao?: string | null;
}

export interface ErroSistemaOcorrencia {
  dataOcorrencia: string;
  codExportacao?: string | null;
  empresaId?: number | null;
  usuarioId?: number | null;
  traceId?: string | null;
}

export interface ErroSistemaDetalhe extends ErroSistema {
  stackTrace?: string | null;
  alteradoEm?: string | null;
  alteradoPorNome?: string | null;
  ultimasOcorrencias: ErroSistemaOcorrencia[];
}

export interface ErroSistemaPagina {
  pagina: number;
  tamanho: number;
  total: number;
  itens: ErroSistema[];
}

export interface ErroSistemaAgrupamento {
  chave: string;
  quantidade: number;
}

export interface ErroSistemaDashboard {
  dataInicio: string;
  dataFim: string;
  totalOcorrencias: number;
  errosDistintos: number;
  errosNovosNoPeriodo: number;
  errosEmAberto: number;
  errosResolvidos: number;
  ocorrenciasPorDia: { dia: string; quantidade: number }[];
  topErros: ErroSistema[];
  porEstacionamento: ErroSistemaAgrupamento[];
  porRota: ErroSistemaAgrupamento[];
  porStatus: ErroSistemaAgrupamento[];
}

export interface ErroSistemaStatusInput {
  status: StatusErroSistema;
  observacao?: string | null;
}
