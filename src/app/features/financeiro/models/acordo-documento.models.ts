/** Período do acordo (registro `AcordoCobranca`) — dono do PDF e dos documentos assinados. */
export interface AcordoPeriodo {
  id: number;
  /** ISO `yyyy-MM-dd`. */
  dataInicio: string;
  /** ISO `yyyy-MM-dd`. */
  dataFim: string;
}

/** Documento anexado ao acordo (sem conteúdo; o download é por rota própria). */
export interface AcordoDocumento {
  id: number;
  acordoCobrancaId: number;
  nomeArquivo: string;
  contentType: string;
  tamanhoBytes: number;
  /** ISO date-time. */
  dataCriacao: string;
  usuarioCriacao: string | null;
}

/** Mesmas regras do backend (AcordoAnexoRegras): PDF, JPG ou PNG, até 10 MB. */
export const ACORDO_DOCUMENTO_EXTENSOES = ['.pdf', '.jpg', '.jpeg', '.png'] as const;
export const ACORDO_DOCUMENTO_TAMANHO_MAXIMO = 10 * 1024 * 1024;
