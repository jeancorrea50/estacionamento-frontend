/** Contratos de `api/Chamado` (enums numéricos, como no backend). */
export enum TipoChamado {
  Bug = 1,
  Melhoria = 2,
  Log = 3,
}

export enum AmbienteChamado {
  Producao = 1,
  Desenvolvimento = 2,
}

export enum PrioridadeChamado {
  Critica = 1,
  Alta = 2,
  Media = 3,
  Baixa = 4,
}

export enum StatusChamado {
  Novo = 1,
  EmAnalise = 2,
  Planejado = 3,
  EmAndamento = 4,
  EmTeste = 5,
  Concluido = 6,
  Recusado = 7,
}

export interface Opcao<T> {
  valor: T;
  rotulo: string;
}

export const TIPOS: (Opcao<TipoChamado> & { icone: string; dica: string })[] = [
  { valor: TipoChamado.Bug, rotulo: 'Bug', icone: 'bug_report', dica: 'Algo não funciona' },
  {
    valor: TipoChamado.Melhoria,
    rotulo: 'Melhoria',
    icone: 'lightbulb',
    dica: 'Algo pode ficar melhor',
  },
  {
    valor: TipoChamado.Log,
    rotulo: 'Log',
    icone: 'description',
    dica: 'Só registrar uma ocorrência',
  },
];

export const AMBIENTES: Opcao<AmbienteChamado>[] = [
  { valor: AmbienteChamado.Producao, rotulo: 'Produção' },
  { valor: AmbienteChamado.Desenvolvimento, rotulo: 'Desenvolvimento' },
];

export const PRIORIDADES: Opcao<PrioridadeChamado>[] = [
  { valor: PrioridadeChamado.Critica, rotulo: 'Crítica' },
  { valor: PrioridadeChamado.Alta, rotulo: 'Alta' },
  { valor: PrioridadeChamado.Media, rotulo: 'Média' },
  { valor: PrioridadeChamado.Baixa, rotulo: 'Baixa' },
];

export const SITUACOES: Opcao<StatusChamado>[] = [
  { valor: StatusChamado.Novo, rotulo: 'Novo' },
  { valor: StatusChamado.EmAnalise, rotulo: 'Em análise' },
  { valor: StatusChamado.Planejado, rotulo: 'Planejado' },
  { valor: StatusChamado.EmAndamento, rotulo: 'Em andamento' },
  { valor: StatusChamado.EmTeste, rotulo: 'Em teste' },
  { valor: StatusChamado.Concluido, rotulo: 'Concluído' },
  { valor: StatusChamado.Recusado, rotulo: 'Recusado' },
];

export function rotuloDe<T>(opcoes: Opcao<T>[], valor: T): string {
  return opcoes.find((o) => o.valor === valor)?.rotulo ?? '—';
}

export interface ChamadoCard {
  id: number;
  tipo: TipoChamado;
  ambiente: AmbienteChamado;
  titulo: string;
  telaNome: string | null;
  telaRota: string | null;
  impedeUso: boolean;
  prioridade: PrioridadeChamado;
  status: StatusChamado;
  situacaoDesde: string;
  horasNaSituacao: number;
  responsavel: string | null;
  estimativaHoras: number | null;
  prazo: string | null;
  atrasado: boolean;
  duplicadoDeId: number | null;
  usuarioNome: string;
  /** Null nos chamados abertos antes de o contato existir. */
  contatoEmail: string | null;
  /** Só dígitos, com DDD. */
  contatoCelular: string | null;
  estacionamentoNome: string | null;
  dataCriacao: string;
  dataEncerramento: string | null;
  qtdAnexos: number;
  qtdDuplicados: number;
  versao: string;
}

export interface ChamadoQuadro {
  podeGerenciar: boolean;
  podeVerTodos: boolean;
  cortado: boolean;
  itens: ChamadoCard[];
}

export interface ChamadoAnexo {
  id: number;
  nome: string;
  contentType: string;
  tamanhoBytes: number;
  url: string | null;
}

export interface ChamadoEvento {
  comentario: boolean;
  texto: string;
  usuarioNome: string;
  dataCriacao: string;
}

export interface ChamadoDetalhe extends ChamadoCard {
  descricao: string;
  contextoJson: string | null;
  payload: string | null;
  traceId: string | null;
  podeGerenciar: boolean;
  anexos: ChamadoAnexo[];
  eventos: ChamadoEvento[];
}

export interface ChamadoFiltro {
  tipo: TipoChamado | null;
  ambiente: AmbienteChamado | null;
  prioridade: PrioridadeChamado | null;
  telaRota: string;
  texto: string;
  somenteMeus: boolean;
}

/** Contagem e lista da Central de Suporte: só os da pessoa, inclusive os encerrados. */
export const MEUS_CHAMADOS = { somenteMeus: true, incluirEncerrados: true };

export interface ChamadoRelatorioFiltro extends ChamadoFiltro {
  dataInicial: string;
  dataFinal: string;
  status: StatusChamado | null;
}

export interface ChamadoRelatorio {
  resumo: {
    total: number;
    bugs: number;
    melhorias: number;
    logs: number;
    abertos: number;
    atrasados: number;
    concluidos: number;
    recusados: number;
    horasMediasConclusao: number | null;
  };
  truncado: boolean;
  limiteAplicado: number;
  itens: ChamadoCard[];
}

export interface ChamadoFalha {
  metodo: string;
  url: string;
  status: number;
  traceId: string | null;
  quando: string;
}

export interface ChamadoCriar {
  chaveEnvio: string;
  tipo: TipoChamado;
  ambiente: AmbienteChamado;
  titulo: string;
  descricao: string;
  telaNome: string;
  telaRota: string;
  impedeUso: boolean;
  contexto: {
    navegador: string;
    resolucao: string;
    versao: string;
    url: string;
    falhas: ChamadoFalha[];
  };
  payload: string | null;
  registrarDuplicado: boolean;
  contatoEmail: string | null;
  contatoCelular: string | null;
}

/** Contato do cadastro do usuário logado. */
export interface ChamadoContato {
  email: string | null;
  celular: string | null;
}

export interface ChamadoCriado {
  id: number;
  aceitaAnexos: boolean;
}

export interface ChamadoSimilar {
  id: number;
  titulo: string | null;
  status: StatusChamado;
  dataCriacao: string;
  visivel: boolean;
}

export interface ChamadoTriagem {
  prioridade: PrioridadeChamado;
  responsavel: string | null;
  estimativaHoras: number | null;
  prazo: string | null;
  versao: string;
}
