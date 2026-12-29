/** Foto e vídeo leves, tratados no navegador: nada disso passa pelo servidor. */
export const MAX_IMAGEM_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 30 * 1024 * 1024;
export const MAX_ARQUIVOS = 10;
export const DURACAO_MAXIMA_S = 90;
const LADO_MAXIMO = 1600;
const QUALIDADE = 0.8;
const VIDEOS_ACEITOS = ['video/webm', 'video/mp4', 'video/quicktime'];

export interface ArquivoMidia {
  id: string;
  nome: string;
  blob: Blob;
  contentType: string;
  hash: string;
  /** Endereço local para a miniatura; liberar com `liberar`. */
  previa: string;
}

export const tipoLimpo = (tipo: string): string => tipo.split(';')[0].trim().toLowerCase();
export const ehVideo = (contentType: string): boolean => contentType.startsWith('video/');

export function tamanhoReduzido(
  largura: number,
  altura: number,
): { largura: number; altura: number } {
  const fator = Math.min(1, LADO_MAXIMO / Math.max(largura, altura));
  return { largura: Math.round(largura * fator), altura: Math.round(altura * fator) };
}

export function tamanhoLegivel(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

async function sha256(blob: Blob): Promise<string> {
  const resumo = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(resumo)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function montar(blob: Blob, nome: string): Promise<ArquivoMidia> {
  return {
    id: crypto.randomUUID(),
    nome,
    blob,
    contentType: tipoLimpo(blob.type),
    hash: await sha256(blob),
    previa: URL.createObjectURL(blob),
  };
}

export const liberar = (arquivo: ArquivoMidia): void => URL.revokeObjectURL(arquivo.previa);

function paraBlob(canvas: HTMLCanvasElement, tipo: string): Promise<Blob | null> {
  return new Promise((ok) => canvas.toBlob(ok, tipo, QUALIDADE));
}

async function comprimir(
  fonte: CanvasImageSource,
  larguraOrig: number,
  alturaOrig: number,
): Promise<Blob> {
  const { largura, altura } = tamanhoReduzido(larguraOrig, alturaOrig);
  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext('2d')!;
  // Fundo branco: PNG transparente viraria preto no JPEG.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, largura, altura);
  ctx.drawImage(fonte, 0, 0, largura, altura);
  const webp = await paraBlob(canvas, 'image/webp');
  // Safari antigo ignora o pedido e devolve PNG.
  const blob = webp?.type === 'image/webp' ? webp : await paraBlob(canvas, 'image/jpeg');
  if (!blob) throw new Error('Não foi possível tratar a imagem.');
  return blob;
}

const semExtensao = (nome: string): string => nome.replace(/\.[^.]+$/, '') || 'arquivo';

/** Foto: reduz e recomprime (também remove a localização gravada pelo celular). Vídeo: só confere o limite. */
export async function prepararArquivo(arquivo: File): Promise<ArquivoMidia> {
  const tipo = tipoLimpo(arquivo.type);
  if (tipo.startsWith('image/')) {
    const imagem = await createImageBitmap(arquivo).catch(() => {
      throw new Error(`Não consegui abrir "${arquivo.name}". Use JPG, PNG ou WebP.`);
    });
    try {
      const blob = await comprimir(imagem, imagem.width, imagem.height);
      if (blob.size > MAX_IMAGEM_BYTES) throw new Error(`"${arquivo.name}" passa de 5 MB.`);
      return await montar(
        blob,
        `${semExtensao(arquivo.name)}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`,
      );
    } finally {
      imagem.close();
    }
  }
  if (!VIDEOS_ACEITOS.includes(tipo))
    throw new Error(`"${arquivo.name}" não é foto nem vídeo aceito.`);
  if (arquivo.size > MAX_VIDEO_BYTES) {
    throw new Error(
      `"${arquivo.name}" passa de 30 MB. Grave a tela por aqui, que já sai reduzido.`,
    );
  }
  return montar(arquivo, arquivo.name);
}

export function podeCapturarTela(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
}

/** Tem que ser chamado direto no clique: o navegador exige o gesto do usuário. */
export function pedirTela(sugerirAbaAtual = true): Promise<MediaStream> {
  return navigator.mediaDevices.getDisplayMedia({
    video: { width: { max: 1280 }, height: { max: 720 }, frameRate: { max: 12 } },
    audio: false,
    // Sugere a aba atual, para não expor outras janelas sem querer (Chrome/Edge).
    preferCurrentTab: sugerirAbaAtual,
  } as DisplayMediaStreamOptions);
}

export const pararTela = (stream: MediaStream): void => stream.getTracks().forEach((t) => t.stop());

const carimbo = (): string => new Date().toLocaleTimeString('pt-BR').replace(/:/g, '-');

export async function fotografar(stream: MediaStream): Promise<ArquivoMidia> {
  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = stream;
  try {
    await video.play();
    const blob = await comprimir(video, video.videoWidth, video.videoHeight);
    return await montar(blob, `tela ${carimbo()}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`);
  } finally {
    video.srcObject = null;
    pararTela(stream);
  }
}

/** Grava até `parar`, o fim do compartilhamento ou o limite de tempo. ~1 Mbps: 90 s ≈ 11 MB. */
export function gravar(stream: MediaStream): { parar: () => void; fim: Promise<ArquivoMidia> } {
  const mimeType = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ].find((t) => MediaRecorder.isTypeSupported(t));
  const gravador = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_000_000 });
  const partes: Blob[] = [];
  const parar = () => {
    if (gravador.state !== 'inactive') gravador.stop();
  };
  const limite = setTimeout(parar, DURACAO_MAXIMA_S * 1000);

  const fim = new Promise<ArquivoMidia>((ok, erro) => {
    gravador.ondataavailable = (e) => e.data.size && partes.push(e.data);
    gravador.onerror = () => erro(new Error('A gravação falhou.'));
    gravador.onstop = () => {
      const tipo = tipoLimpo(gravador.mimeType || mimeType || 'video/webm');
      const blob = new Blob(partes, { type: tipo });
      if (!blob.size) return erro(new Error('A gravação ficou vazia.'));
      if (blob.size > MAX_VIDEO_BYTES)
        return erro(new Error('A gravação passou de 30 MB. Grave um trecho menor.'));
      montar(blob, `gravação ${carimbo()}.${tipo === 'video/mp4' ? 'mp4' : 'webm'}`).then(ok, erro);
    };
  }).finally(() => {
    clearTimeout(limite);
    pararTela(stream);
  });

  stream.getVideoTracks()[0]?.addEventListener('ended', parar);
  gravador.start(1000);
  return { parar, fim };
}
