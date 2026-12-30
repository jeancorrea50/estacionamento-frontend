/** Contratos de `/api/vision` (leitura de placas). */
export const SentidoCamera = { Entrada: 1, Saida: 2, EntradaSaida: 3 } as const;
export const TipoFonteCamera = { Usb: 1, Rtsp: 2, Navegador: 3 } as const;
export const SituacaoLeitura = {
  SemCadastro: 1,
  VeiculoCadastrado: 2,
  Agendado: 3,
  NoPatio: 4,
  SaidaSemEntrada: 5,
  EntradaAutomatica: 6,
  /** Pátio só com agendamento e veículo sem agendamento. */
  Bloqueada: 7,
  /** O operador não deixou entrar. */
  Recusada: 8,
} as const;
/** O que o operador precisa decidir sobre a placa lida. */
export const DecisaoLeitura = { EntradaAgendada: 1, Saida: 2, Retorno: 3, EntradaSemAgendamento: 4 } as const;
/** O que foi registrado para o veículo depois da leitura. */
export const ResultadoLeitura = { Entrada: 1, Saida: 2 } as const;
/** Chegada em relação ao horário agendado. */
export const HorarioAgendamento = { NoHorario: 1, Antecipado: 2, Atrasado: 3 } as const;

export interface VisionFonteDetectada {
  tipo: number;
  /** USB: índice. Rede: IP da câmera. */
  endereco: string;
  nome: string;
}

export interface VisionAgente {
  id: number;
  descricao: string;
  online: boolean;
  ultimoContatoUtc: string | null;
  versao: string | null;
  filaPendente: number;
  fontesDetectadas: VisionFonteDetectada[];
  /** Vem só ao criar e ao gerar chave nova. */
  chave: string | null;
  codExportacao: string | null;
}

export interface LeituraPlaca {
  id: number;
  cameraId: number;
  cameraDescricao: string;
  placa: string;
  /** Placa do cadastro quando difere da lida (padrão antigo x Mercosul). */
  placaCadastro: string | null;
  confianca: number;
  sentido: number;
  dataHoraUtc: string;
  situacao: number;
  entradaSaidaId: number | null;
  resultado?: number | null;
  /** Por que a câmera não registrou a entrada sozinha. */
  motivo?: string | null;
  temFoto: boolean;
  /** A leitura já foi gravada e a foto ainda está subindo para a nuvem. */
  fotoSalvando?: boolean;
  /** Endereço temporário; só vem na consulta com `incluirFoto`. */
  fotoUrl?: string | null;
}

export interface VisionAreaPista {
  areaX: number | null;
  areaY: number | null;
  areaLargura: number | null;
  areaAltura: number | null;
}

export interface VisionCamera extends VisionAreaPista {
  id: number;
  descricao: string;
  /** `null` = câmera do navegador; aí `agenteOnline` diz se algum aparelho está lendo. */
  agenteId: number | null;
  agenteDescricao: string;
  agenteOnline: boolean;
  sentido: number;
  tipoFonte: number;
  /** Câmera do navegador: identificador do aparelho que lê por ela. */
  enderecoExibicao: string;
  ocrAtivo: boolean;
  /** Liberação automática: vale quando também está ligada em Parâmetros. */
  entradaAutomatica: boolean;
  confiancaMinima: number;
  conectada: boolean;
  /** Último sinal de vida do computador ou, na câmera do navegador, do aparelho. */
  ultimoContatoUtc?: string | null;
  ultimoErro: string | null;
  /** Abre só no computador onde o agente roda. */
  videoUrl: string | null;
  ultimaLeitura: LeituraPlaca | null;
  /** Veículos lidos há pouco que esperam o operador. */
  pendentes?: LeituraPendente[];
}

export interface LeituraPendente {
  leituraId: number;
  decisao: number;
  /** Sentido desta leitura: na câmera de entrada e saída, só Entrada ou Saída. */
  sentido: number;
  dataHoraUtc: string;
  temFoto: boolean;
  placaLida: string;
  /** Agendamento ou movimento; 0 = sem agendamento. */
  entradaSaidaId: number;
  /** Placa do cadastro; pode estar no outro padrão. */
  placa: string;
  motorista: string | null;
  transportadora: string | null;
  /** Hora do pátio, sem fuso. Na saída e no retorno, é a entrada. */
  dataHoraAgendada: string | null;
  horario: number;
  /** Por que a câmera não registrou a entrada sozinha. */
  motivo: string | null;
}

export interface VisionCameraInput extends VisionAreaPista {
  descricao: string;
  /** Ignorado para câmera do navegador. */
  agenteId: number;
  sentido: number;
  tipoFonte: number;
  /** Vazio ao alterar mantém o endereço gravado. */
  enderecoFonte: string;
  ocrAtivo: boolean;
  /** Registra sozinha a entrada de quem está agendado para o horário. */
  entradaAutomatica: boolean;
  confiancaMinima: number;
}

/** Leitura feita neste navegador. */
export interface LeituraPlacaInput {
  /** Gerado aqui; reenviar a mesma leitura não duplica. */
  eventoId: string;
  placa: string;
  confianca: number;
  dataHora: string;
}

/** Queda de internet (1) ou falta de espaço (2) no aparelho da portaria, para o monitor de erros. */
export interface OcorrenciaAparelhoInput {
  id: string;
  tipo: number;
  inicio: string;
  fim: string | null;
  semConexao: boolean;
  quedas: number;
  guardados: number;
  recebidos: number;
  naoAceitos: number;
  semGravar: number;
  cameraIds: number[];
}

export interface LeituraPlacaFiltro {
  cameraId?: number | null;
  placa?: string;
  sentido?: number | null;
  incluirFoto?: boolean;
  numeroPagina: number;
  tamanhoPagina: number;
}

export interface LeituraPlacaPagina {
  data: LeituraPlaca[];
  rowCount: number;
  pageCount: number;
}
