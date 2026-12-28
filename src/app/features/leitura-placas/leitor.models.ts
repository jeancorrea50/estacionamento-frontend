import type { Passagem } from './passagem';

export type PedidoLeitor =
  | { tipo: 'iniciar'; base: string }
  | { tipo: 'quadro'; imagem: ImageBitmap; confiancaMinima: number };

export type RespostaLeitor =
  | { tipo: 'pronto' }
  | { tipo: 'quadro'; passagens: Passagem<Blob>[] }
  | { tipo: 'erro'; mensagem: string };
