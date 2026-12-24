/** Contratos de `/api/vision` (leitura de placas). */
export const SentidoCamera = { Entrada: 1, Saida: 2 } as const;
export const TipoFonteCamera = { Usb: 1, Rtsp: 2 } as const;
export const SituacaoLeitura = {
  SemCadastro: 1,
  VeiculoCadastrado: 2,
  Agendado: 3,
  NoPatio: 4,
  SaidaSemEntrada: 5,
} as const;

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
  agenteId: number;
  agenteDescricao: string;
  agenteOnline: boolean;
  sentido: number;
  tipoFonte: number;
  enderecoExibicao: string;
  ocrAtivo: boolean;
  confiancaMinima: number;
  conectada: boolean;
  ultimoErro: string | null;
  /** Abre só no computador onde o agente roda. */
  videoUrl: string | null;
  ultimaLeitura: LeituraPlaca | null;
}

export interface VisionCameraInput extends VisionAreaPista {
  descricao: string;
  agenteId: number;
  sentido: number;
  tipoFonte: number;
  /** Vazio ao alterar mantém o endereço gravado. */
  enderecoFonte: string;
  ocrAtivo: boolean;
  confiancaMinima: number;
}

export interface LeituraPlacaFiltro {
  cameraId?: number | null;
  placa?: string;
  sentido?: number | null;
  numeroPagina: number;
  tamanhoPagina: number;
}

export interface LeituraPlacaPagina {
  data: LeituraPlaca[];
  rowCount: number;
  pageCount: number;
}
