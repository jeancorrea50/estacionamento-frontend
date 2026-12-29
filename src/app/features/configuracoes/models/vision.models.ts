/** Contratos de `/api/vision` (leitura de placas). */
export const SentidoCamera = { Entrada: 1, Saida: 2 } as const;
export const TipoFonteCamera = { Usb: 1, Rtsp: 2, Navegador: 3 } as const;
export const SituacaoLeitura = {
  SemCadastro: 1,
  VeiculoCadastrado: 2,
  Agendado: 3,
  NoPatio: 4,
  SaidaSemEntrada: 5,
  EntradaAutomatica: 6,
} as const;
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
  temFoto: boolean;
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
  /** Registra sozinha a entrada de quem está agendado para o horário. */
  entradaAutomatica: boolean;
  confiancaMinima: number;
  conectada: boolean;
  /** Último sinal de vida do computador ou, na câmera do navegador, do aparelho. */
  ultimoContatoUtc?: string | null;
  ultimoErro: string | null;
  /** Abre só no computador onde o agente roda. */
  videoUrl: string | null;
  ultimaLeitura: LeituraPlaca | null;
  /** Agendados que passaram há pouco pela câmera e ainda não entraram. */
  pendentes?: LeituraAgendada[];
}

export interface LeituraAgendada {
  /** Id do agendamento. */
  entradaSaidaId: number;
  placa: string;
  motorista: string | null;
  transportadora: string | null;
  /** Hora do pátio, sem fuso. */
  dataHoraAgendada: string;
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
