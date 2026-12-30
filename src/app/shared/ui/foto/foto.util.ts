/** Mesmos tipos e limites de `FotoRegras` no backend. */
export type TipoFoto = 'Usuario' | 'Motorista' | 'Cnh' | 'Estacionamento';

export interface FotoLimite {
  ladoMaximo: number;
  bytesMaximos: number;
  /** Recorte quadrado (avatar). Nos demais a proporção da foto é mantida. */
  quadrada: boolean;
}

export const FOTO_LIMITES: Record<TipoFoto, FotoLimite> = {
  Usuario: { ladoMaximo: 512, bytesMaximos: 150 * 1024, quadrada: true },
  Motorista: { ladoMaximo: 512, bytesMaximos: 150 * 1024, quadrada: true },
  Cnh: { ladoMaximo: 1600, bytesMaximos: 500 * 1024, quadrada: false },
  Estacionamento: { ladoMaximo: 1600, bytesMaximos: 400 * 1024, quadrada: false },
};

export const FOTO_TIPOS_ACEITOS = 'image/jpeg,image/png,image/webp';
const ORIGINAL_MAXIMO_BYTES = 30 * 1024 * 1024;
const QUALIDADES = [0.8, 0.7, 0.6, 0.5];
const TENTATIVAS_DE_TAMANHO = 5;

export interface Dimensao {
  largura: number;
  altura: number;
}

export interface Recorte extends Dimensao {
  x: number;
  y: number;
}

export interface Enquadramento {
  /** Quartos de volta no sentido horário (0 a 3). */
  giros: number;
  /** 1 = maior recorte possível. */
  zoom: number;
  /** Centro do recorte na foto já girada, de 0 a 1. */
  centroX: number;
  centroY: number;
}

export interface FotoPronta extends Dimensao {
  arquivo: File;
}

export const ENQUADRAMENTO_INICIAL: Enquadramento = { giros: 0, zoom: 1, centroX: 0.5, centroY: 0.5 };

export function tamanhoLegivel(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export const dimensaoDe = (foto: ImageBitmap): Dimensao => ({ largura: foto.width, altura: foto.height });

export function girada(d: Dimensao, giros: number): Dimensao {
  return giros % 2 === 0
    ? { largura: d.largura, altura: d.altura }
    : { largura: d.altura, altura: d.largura };
}

/** Área da foto (já girada) que será salva, sempre dentro dos limites da imagem. */
export function calcularRecorte(foto: Dimensao, e: Enquadramento, quadrada: boolean): Recorte {
  const { largura: w, altura: h } = girada(foto, e.giros);
  const zoom = Math.max(1, e.zoom);
  const largura = (quadrada ? Math.min(w, h) : w) / zoom;
  const altura = (quadrada ? Math.min(w, h) : h) / zoom;
  const limitar = (v: number, max: number) => Math.min(Math.max(0, v), max);
  return {
    x: limitar(e.centroX * w - largura / 2, w - largura),
    y: limitar(e.centroY * h - altura / 2, h - altura),
    largura,
    altura,
  };
}

/** Reduz para caber no lado máximo; nunca amplia. */
export function dimensaoFinal(d: Dimensao, ladoMaximo: number): Dimensao {
  const fator = Math.min(1, ladoMaximo / Math.max(d.largura, d.altura));
  return {
    largura: Math.max(1, Math.round(d.largura * fator)),
    altura: Math.max(1, Math.round(d.altura * fator)),
  };
}

/** A orientação gravada pelo celular (EXIF) já vem aplicada. */
export async function abrirFoto(arquivo: File): Promise<ImageBitmap> {
  if (arquivo.size > ORIGINAL_MAXIMO_BYTES) {
    throw new Error(`"${arquivo.name}" passa de 30 MB. Escolha uma foto menor.`);
  }
  try {
    return await createImageBitmap(arquivo);
  } catch {
    throw new Error(`Não foi possível abrir "${arquivo.name}". Use uma foto JPG, PNG ou WebP.`);
  }
}

export function desenharRecorte(
  canvas: HTMLCanvasElement,
  foto: ImageBitmap,
  giros: number,
  r: Recorte,
  destino: Dimensao,
): void {
  canvas.width = destino.largura;
  canvas.height = destino.altura;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Este navegador não conseguiu tratar a foto.');
  ctx.imageSmoothingQuality = 'high';
  // Fundo branco: PNG transparente viraria preto no JPEG.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, destino.largura, destino.altura);
  ctx.scale(destino.largura / r.largura, destino.altura / r.altura);
  ctx.translate(-r.x, -r.y);
  if (giros === 1) ctx.translate(foto.height, 0);
  if (giros === 2) ctx.translate(foto.width, foto.height);
  if (giros === 3) ctx.translate(0, foto.width);
  ctx.rotate((giros * Math.PI) / 2);
  ctx.drawImage(foto, 0, 0);
}

const paraBlob = (canvas: HTMLCanvasElement, tipo: string, qualidade: number) =>
  new Promise<Blob | null>((ok) => canvas.toBlob(ok, tipo, qualidade));

async function codificar(canvas: HTMLCanvasElement, qualidade: number): Promise<Blob> {
  const webp = await paraBlob(canvas, 'image/webp', qualidade);
  // Navegador sem WebP ignora o pedido e devolve PNG.
  const blob =
    webp?.type === 'image/webp' ? webp : await paraBlob(canvas, 'image/jpeg', qualidade);
  if (!blob) throw new Error('Este navegador não conseguiu tratar a foto.');
  return blob;
}

/** Recorta, reduz e recomprime até caber no limite. Também descarta a localização gravada na foto. */
export async function gerarFoto(
  foto: ImageBitmap,
  tipo: TipoFoto,
  enquadramento: Enquadramento = ENQUADRAMENTO_INICIAL,
): Promise<FotoPronta> {
  const limite = FOTO_LIMITES[tipo];
  const recorte = calcularRecorte(dimensaoDe(foto), enquadramento, limite.quadrada);
  const canvas = document.createElement('canvas');
  let lado = limite.ladoMaximo;

  for (let i = 0; i < TENTATIVAS_DE_TAMANHO; i++) {
    const destino = dimensaoFinal(recorte, lado);
    desenharRecorte(canvas, foto, enquadramento.giros, recorte, destino);
    for (const qualidade of QUALIDADES) {
      const blob = await codificar(canvas, qualidade);
      if (blob.size <= limite.bytesMaximos) {
        const nome = blob.type === 'image/webp' ? 'foto.webp' : 'foto.jpg';
        return { arquivo: new File([blob], nome, { type: blob.type }), ...destino };
      }
    }
    lado = Math.round(Math.max(destino.largura, destino.altura) * 0.8);
  }
  throw new Error('Não foi possível reduzir esta foto. Escolha outra.');
}

/** Redução direta, sem tela de ajuste (fotos do estacionamento). */
export async function reduzirFoto(arquivo: File, tipo: TipoFoto): Promise<File> {
  const foto = await abrirFoto(arquivo);
  try {
    return (await gerarFoto(foto, tipo)).arquivo;
  } finally {
    foto.close();
  }
}
