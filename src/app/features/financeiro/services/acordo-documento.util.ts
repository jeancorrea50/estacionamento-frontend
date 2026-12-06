import { pickNumber, pickString, pickStringOrNull } from '../mappers/configuracao-cobranca.mapper';
import {
  ACORDO_DOCUMENTO_EXTENSOES,
  ACORDO_DOCUMENTO_TAMANHO_MAXIMO,
  type AcordoDocumento,
  type AcordoPeriodo,
} from '../models/acordo-documento.models';

export function mapAcordoDocumento(row: Record<string, unknown>): AcordoDocumento {
  return {
    id: pickNumber(row, 'id', 'Id'),
    acordoCobrancaId: pickNumber(row, 'acordoCobrancaId', 'AcordoCobrancaId'),
    nomeArquivo: pickString(row, 'nomeArquivo', 'NomeArquivo'),
    contentType: pickString(row, 'contentType', 'ContentType'),
    tamanhoBytes: pickNumber(row, 'tamanhoBytes', 'TamanhoBytes'),
    dataCriacao: pickString(row, 'dataCriacao', 'DataCriacao'),
    usuarioCriacao: pickStringOrNull(row, 'usuarioCriacao', 'UsuarioCriacao'),
  };
}

export function mapAcordoPeriodo(row: Record<string, unknown>): AcordoPeriodo {
  return {
    id: pickNumber(row, 'id', 'Id'),
    dataInicio: pickString(row, 'dataInicio', 'DataInicio').slice(0, 10),
    dataFim: pickString(row, 'dataFim', 'DataFim').slice(0, 10),
  };
}

/**
 * Mesma escolha do backend (AcordoCobrancaFactory.PreencherOutput): o período vigente hoje;
 * sem vigente, o mais recente.
 */
export function escolherPeriodoVigente(periodos: AcordoPeriodo[], hojeIso: string): AcordoPeriodo | null {
  const ordenados = [...periodos].sort(
    (a, b) => b.dataInicio.localeCompare(a.dataInicio) || b.id - a.id,
  );
  return ordenados.find((p) => p.dataInicio <= hojeIso && p.dataFim >= hojeIso) ?? ordenados[0] ?? null;
}

/** Erro de validação local (antes de enviar), ou null quando o arquivo pode ir para a API. */
export function validarArquivoAcordo(arquivo: Pick<File, 'name' | 'size'>): string | null {
  const nome = (arquivo.name || '').toLowerCase();
  if (!ACORDO_DOCUMENTO_EXTENSOES.some((ext) => nome.endsWith(ext))) {
    return 'Formato não aceito. Envie PDF, JPG ou PNG.';
  }
  if (!arquivo.size) return 'O arquivo está vazio.';
  if (arquivo.size > ACORDO_DOCUMENTO_TAMANHO_MAXIMO) return 'O arquivo passa de 10 MB.';
  return null;
}
