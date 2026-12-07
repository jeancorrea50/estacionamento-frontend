/** Tipos alinhados ao backend BancoDadosConexao / EstacionamentoTenant. */

export type TipoBancoDados = 1 | 2 | 3 | 4; // SqlServer, Oracle, PostgreSql, MySql
export type AmbienteBancoDados = 1 | 2 | 3; // Desenvolvimento, Homologacao, Producao
export type IsolationModeEstacionamento = 1 | 2; // Shared, Dedicated

export interface SelectItem {
  value: string;
  label: string;
}

export interface BancoDadosConexaoEstacionamento {
  codExportacao: string;
  estacionamentoId: number;
  descricao: string;
  nomeRazaoSocial?: string | null;
  fantasia?: string | null;
  cidade?: string | null;
  estado?: string | null;
  bairro?: string | null;
  isolationMode: IsolationModeEstacionamento;
  ativo: boolean;
}

/** Status alinhado ao enum backend StatusBancoDadosConexaoMigration. */
export type StatusBancoDadosConexaoMigration = 1 | 2 | 3 | 4;

export const STATUS_MIGRATION_LABEL: Record<number, string> = {
  1: 'Pendente',
  2: 'Em andamento',
  3: 'Sucesso',
  4: 'Falhou',
};

export interface BancoDadosConexaoMigration {
  id: number;
  bancoDadosConexaoId: number;
  ambiente: AmbienteBancoDados;
  host: string;
  porta: number;
  nomeBanco: string;
  migrationName: string;
  status: StatusBancoDadosConexaoMigration;
  statusDescricao?: string;
  detalheFalhaJson?: string | null;
  dataCriacao: string;
  dataUltimaAtualizacao: string;
  dataAplicacao?: string | null;
}

export interface BancoDadosConexao {
  id: number;
  nome: string;
  descricao?: string | null;
  tipoBanco: TipoBancoDados;
  ambiente: AmbienteBancoDados;
  host: string;
  porta: number;
  nomeBanco: string;
  usuario: string;
  senhaMascarada?: string;
  trustServerCertificate: boolean;
  encrypt: boolean;
  parametrosExtras?: string | null;
  ativo: boolean;
  connectionStringMascarada?: string | null;
  quantidadeEstacionamentos?: number;
  estacionamentos?: BancoDadosConexaoEstacionamento[];
  /** Histórico GtCentral.BancoDadosConexaoMigration */
  migration?: BancoDadosConexaoMigration[];
  dataCriacao?: string | null;
  dataAtualizacao?: string | null;
  criadoPorNome?: string | null;
  alteradoPorNome?: string | null;
  criadoPorUsuarioId?: number | null;
  alteradoPorUsuarioId?: number | null;
}

export interface AuditoriaEvento {
  id: number;
  entidade: string;
  entidadeId: number;
  acao: string;
  usuarioId?: number | null;
  usuarioNome?: string | null;
  detalheJson?: string | null;
  dataEvento: string;
}

export interface AuditoriaListaResult {
  itens: AuditoriaEvento[];
  total: number;
  pagina: number;
  tamanho: number;
}

/** POST `/api/BancoDadosConexao/{id}/limpar` */
export interface LimparDadosBancoResult {
  sucesso?: boolean;
  mensagem?: string;
  hangfireJobId?: string;
  limpezaEnfileirada?: boolean;
}

/** POST `/api/BancoDadosConexao/estacionamentos/{estacionamentoId}/excluir-tudo` — body. */
export interface ExcluirTudoEstacionamentoPayload {
  /** Descrição do estacionamento (ou o Id, quando a descrição é vazia), digitada pelo usuário. */
  confirmacao: string;
}

/** POST `/api/BancoDadosConexao/estacionamentos/{estacionamentoId}/excluir-tudo` — 200. */
export interface ExcluirTudoEstacionamentoResult {
  estacionamentoId: number;
  descricao: string;
  codExportacao: string;
  /** Chave "Banco|schema.tabela" → quantidade de linhas removidas. */
  linhasRemovidas: Record<string, number>;
  usuariosRemovidos: number;
  avisos: string[];
}

/** GET `/api/BancoDadosConexao/estacionamentos/{estacionamentoId}/tenant-status` */
export interface EstacionamentoTenantStatus {
  estacionamentoId: number;
  codExportacao: string;
  bancoAcessivel: boolean;
  existeNoTenant: boolean;
  estacionamentoIdNoTenant: number | null;
  mensagem: string;
}

/** POST `/api/BancoDadosConexao/estacionamentos/{estacionamentoId}/sincronizar-tenant` (sem body) */
export interface SincronizarTenantResult {
  estacionamentoId: number;
  codExportacao: string;
  criado: boolean;
  estacionamentoIdNoTenant: number;
  mensagem: string;
}

export interface BancoDadosConexaoSelect {
  id: number;
  nome: string;
  host: string;
  porta: number;
  nomeBanco: string;
  tipoBanco: number;
  ambiente: number;
  ativo: boolean;
  label: string;
}

export interface BancoDadosNomeSelect {
  host: string;
  nomeBanco: string;
  label: string;
}

export interface EstacionamentoSelect {
  codExportacao: string;
  estacionamentoId: number;
  descricao: string;
  fantasia?: string | null;
  nomeRazaoSocial?: string | null;
  cidade?: string | null;
  estado?: string | null;
  bancoDadosConexaoId?: number | null;
  ativo: boolean;
  label: string;
}

export interface BancoDadosConexaoOpcoes {
  tiposBanco: SelectItem[];
  ambientes: SelectItem[];
  isolationModes: SelectItem[];
  hosts: SelectItem[];
  bancos: BancoDadosNomeSelect[];
  conexoes: BancoDadosConexaoSelect[];
  estacionamentos: EstacionamentoSelect[];
}

/** Resultado unificado de POST (202 enfileirado) / PUT da conexão. */
export interface BancoDadosConexaoSalvarResult {
  perfil: BancoDadosConexao;
  mensagem?: string;
  hangfireJobId?: string;
  migracaoEnfileirada?: boolean;
}

export interface BancoDadosConexaoFormPayload {
  id?: number;
  nome: string;
  descricao?: string | null;
  tipoBanco: TipoBancoDados;
  ambiente: AmbienteBancoDados;
  host: string;
  porta: number;
  nomeBanco: string;
  usuario: string;
  senha?: string | null;
  trustServerCertificate: boolean;
  encrypt: boolean;
  parametrosExtras?: string | null;
  ativo: boolean;
}

export interface BancoDadosConexaoTestarResult {
  valido: boolean;
  mensagem: string;
  tempoMs: number;
  connectionStringMascarada?: string | null;
  detalheErro?: string | null;
}

/** GET `/api/BancoDadosConexao/sugerir-nome` */
export interface BancoDadosNomeSugerido {
  nomeBanco: string;
  descricaoSlug: string;
  ambienteCodigo: string;
  maxLength: number;
  padrao?: string;
}

/** Limites oficiais usados na UI (alinhados ao backend). */
export const NOME_BANCO_MAX_LENGTH: Record<number, number> = {
  1: 128, // SQL Server
  2: 30, // Oracle
  3: 63, // PostgreSQL
  4: 64, // MySQL
};

/** Status alinhado ao enum backend StatusTransferenciaBanco. */
export type StatusTransferenciaBanco = 1 | 2 | 3 | 4 | 5;

export const STATUS_TRANSFERENCIA_LABEL: Record<number, string> = {
  1: 'Pendente',
  2: 'Em andamento',
  3: 'Concluída',
  4: 'Falhou',
  5: 'Cancelada',
};

export interface BancoDadosConexaoTransferirPayload {
  bancoDadosConexaoId: number;
  hostFuturo: string;
  portaFuturo: number;
  nomeBancoFuturo?: string | null;
  usuarioFuturo: string;
  senhaFuturo: string;
  trustServerCertificate?: boolean;
  encrypt?: boolean;
  sobrescreverDestinoSeExistir?: boolean;
}

export interface TransferenciaBancoDados {
  id: number;
  codExportacao: string;
  estacionamentoId: number;
  bancoDadosConexaoId: number;
  hostAnterior: string;
  portaAnterior: number;
  nomeBancoAnterior: string;
  hostFuturo: string;
  portaFuturo: number;
  nomeBancoFuturo: string;
  status: StatusTransferenciaBanco;
  statusDescricao?: string;
  mensagemErro?: string | null;
  etapaAtual?: string | null;
  solicitadoPorUsuarioId?: number | null;
  dataCriacao: string;
  dataInicio?: string | null;
  dataFim?: string | null;
}

export interface TransferenciaEnfileiradaResult {
  sucesso?: boolean;
  mensagem?: string;
  hangfireJobId?: string;
  data?: TransferenciaBancoDados;
}

/** POST `/api/BancoDadosConexao/{id}/excluir` — 202 enfileirado. */
export interface ExcluirBancoEnfileiradoResult {
  sucesso?: boolean;
  mensagem?: string;
  hangfireJobId?: string;
  exclusaoEnfileirada?: boolean;
}

/** PUT `/api/Estacionamento/conexao` */
export interface EstacionamentoConexaoPutPayload {
  codExportacao: string;
  estacionamentoId?: number | null;
  isolationMode: IsolationModeEstacionamento;
  bancoDadosConexaoId?: number | null;
  ativo: boolean;
}

export const TIPO_BANCO_LABEL: Record<number, string> = {
  1: 'SQL Server',
  2: 'Oracle',
  3: 'PostgreSQL',
  4: 'MySQL',
};

export const AMBIENTE_LABEL: Record<number, string> = {
  1: 'Desenvolvimento',
  2: 'Homologação',
  3: 'Produção',
};

export const ISOLATION_LABEL: Record<number, string> = {
  1: 'Shared',
  2: 'Dedicated',
};

/* ------------------------------------------------------------------ painel (abas da tela) */

/** GET `/api/BancoDadosConexao/painel/servidores` */
export interface ServidorBancoDados {
  host: string;
  porta: number;
  /** Servidor do GtCentral (a própria API). */
  central: boolean;
  online: boolean;
  erro?: string | null;
  versao?: string | null;
  edicao?: string | null;
  cpus?: number | null;
  memoriaTotalMb?: number | null;
  memoriaDisponivelMb?: number | null;
  memoriaSqlMb?: number | null;
  volumes: VolumeServidor[];
  bancos: BancoServidor[];
  quantidadePerfis: number;
}

export interface VolumeServidor {
  ponto: string;
  totalBytes: number;
  livreBytes: number;
}

export interface BancoServidor {
  nome: string;
  estado?: string | null;
  dadosMb: number;
  logMb: number;
  ultimoBackup?: string | null;
  bancoDadosConexaoId?: number | null;
  perfilNome?: string | null;
  ambiente?: AmbienteBancoDados | null;
  central: boolean;
}

/** GET `/api/BancoDadosConexao/painel/migracoes` */
export interface PainelMigracoes {
  central: MigracoesBanco | null;
  perfis: MigracoesBanco[];
  totalMigrationsGts: number;
}

export interface MigracoesBanco {
  bancoDadosConexaoId?: number | null;
  nome: string;
  ambiente?: AmbienteBancoDados | null;
  host: string;
  nomeBanco: string;
  ativo: boolean;
  aplicadas: number;
  pendentes: string[];
  ultimaAplicada?: string | null;
  erro?: string | null;
}

/** GET `/api/BancoDadosConexao/painel/backups` */
export interface PainelBackups {
  restauracaoHabilitada: boolean;
  motivoRestauracaoDesabilitada?: string | null;
  pastaBackup: string;
  bancoCentral: string;
  hostCentral: string;
  erro?: string | null;
  arquivos: BackupArquivo[];
  bancosDisponiveis: string[];
}

export interface BackupArquivo {
  arquivo: string;
  tamanhoBytes: number;
  dataArquivo?: string | null;
  bancoOrigem?: string | null;
  servidorOrigem?: string | null;
  dataBackup?: string | null;
  erro?: string | null;
}

/** POST `/api/BancoDadosConexao/painel/backups` */
export interface BackupRealizado {
  banco: string;
  arquivo: string;
  duracaoMs: number;
}

/** POST `/api/BancoDadosConexao/painel/restaurar` */
export interface RestaurarPayload {
  arquivo: string;
  bancoDestino: string;
  /** Repete o nome do banco destino (confirmação da sobrescrita). */
  confirmacao: string;
}

export interface RestauracaoRealizada {
  banco: string;
  arquivo: string;
  duracaoMs: number;
  bancoCentral: boolean;
  migrationsCentralAplicadas: string[];
  perfisRepontados: number;
  aviso?: string | null;
}

export type AbaBancoDados = 'visao' | 'conexoes' | 'migracoes' | 'backups' | 'atividade';
