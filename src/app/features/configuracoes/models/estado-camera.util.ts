import { TipoFonteCamera, type VisionCamera } from './vision.models';

/** Acima disso sem placa, a câmera segue ativa mas a tela avisa que não há leitura. */
const LEITURA_RECENTE_MS = 30 * 60_000;

export interface EstadoCamera {
  texto: 'Ativa' | 'Sem leitura' | 'Leitura desligada' | 'Desconectada';
  tom: 'ok' | 'alerta' | 'erro' | 'off';
  /** O que está acontecendo, para quem opera a portaria. */
  detalhe: string;
}

/** Vision devolve UTC de verdade, às vezes sem o `Z`. */
export function instanteUtc(utc: string): number {
  return new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(utc) ? utc : `${utc}Z`).getTime();
}

/** Conexão e leitura são coisas diferentes: câmera ligada sem veículo passando não é falha. */
export function estadoCamera(c: VisionCamera, agora = Date.now()): EstadoCamera {
  if (!c.agenteOnline || !c.conectada) {
    return { texto: 'Desconectada', tom: 'erro', detalhe: motivoDesconexao(c) };
  }
  if (!c.ocrAtivo) {
    return { texto: 'Leitura desligada', tom: 'off', detalhe: 'Câmera conectada, com a leitura de placas desligada.' };
  }
  const ultima = c.ultimaLeitura ? instanteUtc(c.ultimaLeitura.dataHoraUtc) : NaN;
  return agora - ultima <= LEITURA_RECENTE_MS
    ? { texto: 'Ativa', tom: 'ok', detalhe: 'Câmera conectada e lendo placas.' }
    : { texto: 'Sem leitura', tom: 'alerta', detalhe: 'Câmera conectada. Nenhuma placa lida nos últimos 30 minutos.' };
}

function motivoDesconexao(c: VisionCamera): string {
  if (c.tipoFonte === TipoFonteCamera.Navegador) return 'Nenhum aparelho está lendo por esta câmera.';
  if (!c.agenteOnline) return 'O computador da leitura está desligado ou sem internet.';
  return c.ultimoErro || 'O computador está ligado, mas não recebe a imagem da câmera.';
}
