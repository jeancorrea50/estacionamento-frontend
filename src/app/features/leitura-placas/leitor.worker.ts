/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import type { PedidoLeitor, RespostaLeitor } from './leitor.models';
import { Consolidador } from './passagem';
import { interpretarPlaca } from './placa';

/** Lê as placas fora da thread da tela. Mesmos modelos do agente; o detector é a versão leve. */
const LADO = 384;
const OCR_LARGURA = 128;
const OCR_ALTURA = 64;
const OCR_POSICOES = 10;
const ALFABETO = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_';
const DETECCAO_MINIMA = 0.4;
/** Cena parada: procura placa só de tempos em tempos, para poupar bateria. */
const INTERVALO_PARADO_MS = 2000;
const MOVIMENTO_MS = 3000;

const tela = (largura: number, altura: number) =>
  new OffscreenCanvas(largura, altura).getContext('2d', { willReadFrequently: true })!;

let detector: ort.InferenceSession;
let leitor: ort.InferenceSession;
let entrada: OffscreenCanvasRenderingContext2D;
let recorte: OffscreenCanvasRenderingContext2D;
const consolidador = new Consolidador<Blob>();
let anterior: Uint8Array | null = null;
let movimentoAte = 0;
let ultimaBusca = 0;

addEventListener('message', async ({ data }: MessageEvent<PedidoLeitor>) => {
  let resposta: RespostaLeitor;
  try {
    if (data.tipo === 'iniciar') {
      await iniciar(data.base);
      resposta = { tipo: 'pronto' };
    } else {
      resposta = { tipo: 'quadro', passagens: await lerQuadro(data.imagem, data.confiancaMinima) };
    }
  } catch (e) {
    resposta = { tipo: 'erro', mensagem: e instanceof Error ? e.message : String(e) };
  } finally {
    if (data.tipo === 'quadro') data.imagem.close();
  }
  postMessage(resposta);
});

async function iniciar(base: string): Promise<void> {
  entrada = tela(LADO, LADO);
  recorte = tela(OCR_LARGURA, OCR_ALTURA);
  // Várias threads exigiriam cabeçalhos de isolamento no site inteiro.
  ort.env.wasm.numThreads = 1;
  // A pasta com a versão é gerada em angular.json: ao atualizar o pacote, atualize lá também.
  ort.env.wasm.wasmPaths = {
    wasm: `${base}ort-${ort.env.versions.web}/ort-wasm-simd-threaded.wasm`,
  };
  const abrir = (arquivo: string) =>
    ort.InferenceSession.create(base + arquivo, { executionProviders: ['wasm'] });
  detector = await abrir('detector-yolo-v9-t-384.onnx');
  leitor = await abrir('leitor-cct-s-v2.onnx');
}

async function lerQuadro(imagem: ImageBitmap, minima: number) {
  const agora = Date.now();
  const passagens = consolidador.avancar(agora, minima);
  for (const placa of await procurar(imagem, agora)) {
    if (consolidador.jaRegistrada(placa.placa)) {
      consolidador.adicionar(placa.placa, placa.confianca, new Blob(), agora, minima);
      continue;
    }
    const pronta = consolidador.adicionar(
      placa.placa,
      placa.confianca,
      await foto(imagem),
      agora,
      minima,
    );
    if (pronta) passagens.push(pronta);
  }
  return passagens;
}

async function procurar(imagem: ImageBitmap, agora: number) {
  // Reduz mantendo a proporção e completa com cinza, como no treino do detector.
  const escala = Math.min(LADO / imagem.width, LADO / imagem.height);
  const largura = Math.round(imagem.width * escala);
  const altura = Math.round(imagem.height * escala);
  const margemX = Math.floor((LADO - largura) / 2);
  const margemY = Math.floor((LADO - altura) / 2);
  entrada.fillStyle = 'rgb(114,114,114)';
  entrada.fillRect(0, 0, LADO, LADO);
  entrada.drawImage(imagem, margemX, margemY, largura, altura);
  const pixels = entrada.getImageData(0, 0, LADO, LADO).data;

  if (temMovimento(pixels)) movimentoAte = agora + MOVIMENTO_MS;
  if (agora > movimentoAte && agora - ultimaBusca < INTERVALO_PARADO_MS) return [];
  ultimaBusca = agora;

  const total = LADO * LADO;
  const canais = new Float32Array(total * 3);
  for (let i = 0; i < total; i++) {
    canais[i] = pixels[i * 4] / 255;
    canais[total + i] = pixels[i * 4 + 1] / 255;
    canais[2 * total + i] = pixels[i * 4 + 2] / 255;
  }
  const { output0 } = await detector.run({
    images: new ort.Tensor('float32', canais, [1, 3, LADO, LADO]),
  });
  const achados = output0.data as Float32Array;

  const placas = [];
  // Cada linha: lote, x1, y1, x2, y2, classe, confiança.
  for (let i = 0; i < achados.length; i += 7) {
    if (achados[i + 6] < DETECCAO_MINIMA) continue;
    const x1 = Math.max(0, (achados[i + 1] - margemX) / escala);
    const y1 = Math.max(0, (achados[i + 2] - margemY) / escala);
    const x2 = Math.min(imagem.width, (achados[i + 3] - margemX) / escala);
    const y2 = Math.min(imagem.height, (achados[i + 4] - margemY) / escala);
    if (x2 - x1 < 1 || y2 - y1 < 1) continue;
    const placa = await lerPlaca(imagem, x1, y1, x2 - x1, y2 - y1);
    if (placa) placas.push(placa);
  }
  return placas;
}

async function lerPlaca(
  imagem: ImageBitmap,
  x: number,
  y: number,
  largura: number,
  altura: number,
) {
  recorte.drawImage(imagem, x, y, largura, altura, 0, 0, OCR_LARGURA, OCR_ALTURA);
  const pixels = recorte.getImageData(0, 0, OCR_LARGURA, OCR_ALTURA).data;
  const rgb = new Uint8Array(OCR_LARGURA * OCR_ALTURA * 3);
  for (let i = 0, j = 0; i < pixels.length; i += 4) {
    rgb[j++] = pixels[i];
    rgb[j++] = pixels[i + 1];
    rgb[j++] = pixels[i + 2];
  }
  const { plate } = await leitor.run({
    input: new ort.Tensor('uint8', rgb, [1, OCR_ALTURA, OCR_LARGURA, 3]),
  });
  const notas = plate.data as Float32Array;

  let texto = '';
  const confiancas: number[] = [];
  for (let p = 0; p < OCR_POSICOES; p++) {
    const inicio = p * ALFABETO.length;
    let melhor = 0;
    for (let c = 1; c < ALFABETO.length; c++)
      if (notas[inicio + c] > notas[inicio + melhor]) melhor = c;
    if (ALFABETO[melhor] === '_') continue;
    texto += ALFABETO[melhor];
    confiancas.push(notas[inicio + melhor]);
  }
  return interpretarPlaca(texto, confiancas);
}

/** Compara uma amostra de pontos com o quadro anterior. */
function temMovimento(pixels: Uint8ClampedArray): boolean {
  const passo = 8;
  const lado = LADO / passo;
  const atual = new Uint8Array(lado * lado);
  let mudaram = 0;
  for (let i = 0; i < atual.length; i++) {
    const p = (Math.floor(i / lado) * passo * LADO + (i % lado) * passo) * 4;
    atual[i] = (pixels[p] * 77 + pixels[p + 1] * 150 + pixels[p + 2] * 29) >> 8;
    if (anterior && Math.abs(atual[i] - anterior[i]) > 20) mudaram++;
  }
  const primeiro = !anterior;
  anterior = atual;
  return primeiro || mudaram / atual.length > 0.005;
}

function foto(imagem: ImageBitmap): Promise<Blob> {
  const canvas = new OffscreenCanvas(imagem.width, imagem.height);
  canvas.getContext('2d')!.drawImage(imagem, 0, 0);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
}
