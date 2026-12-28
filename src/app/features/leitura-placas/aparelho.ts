/** Câmeras do GTSistemas lidas por este navegador: identificador gravado na câmera → dispositivo de vídeo. */
const CHAVE = 'gtv.cameras-aparelho';

/** `null` = câmera principal (a traseira, no celular). */
export type Dispositivo = string | null;

export function camerasDoAparelho(): Record<string, Dispositivo> {
  try {
    return (JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Record<string, Dispositivo>) ?? {};
  } catch {
    return {};
  }
}

/** Identificador novo: gravado na câmera, garante que só um aparelho leia por ela. */
export function novoIdentificador(): string {
  return crypto.randomUUID();
}

export function vincularCamera(identificador: string, dispositivo: Dispositivo): void {
  localStorage.setItem(
    CHAVE,
    JSON.stringify({ ...camerasDoAparelho(), [identificador]: dispositivo }),
  );
}

/** 1280×720 basta para a leitura e poupa bateria. */
export function abrirCamera(dispositivo: Dispositivo): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(
      new Error(
        'Este navegador não dá acesso à câmera. Use o Chrome, o Edge ou o Safari atualizado.',
      ),
    );
  }
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      ...(dispositivo ? { deviceId: { exact: dispositivo } } : { facingMode: 'environment' }),
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
  });
}

export function mensagemErroCamera(erro: unknown): string {
  switch ((erro as Error)?.name) {
    case 'NotAllowedError':
      return 'O navegador bloqueou a câmera. Libere o acesso no cadeado ao lado do endereço e tente de novo.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Câmera não encontrada. Confira se ela está conectada.';
    case 'NotReadableError':
    case 'AbortError':
      return 'A câmera está em uso por outro programa. Feche-o e tente de novo.';
    default:
      return (erro as Error)?.message || 'Não foi possível abrir a câmera.';
  }
}

export function pararCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}
