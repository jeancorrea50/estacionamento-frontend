import { Injectable } from '@angular/core';

export interface ApiRegistro {
  id: number;
  quando: string;
  metodo: string;
  url: string;
  /** 0 = sem resposta (rede/CORS). */
  status: number;
  duracaoMs: number;
  traceId: string | null;
  requisicao: string | null;
  /** Só das chamadas que falharam. */
  resposta: string | null;
}

const LIMITE = 20;
const MAX_CORPO = 20_000;
const SENSIVEL =
  /senha|password|pwd|token|secret|segredo|authorization|api_?key|access_?key|connection_?string|cookie|cpf|cnpj|documento|cnh|cartao|e-?mail|telefone|celular|whatsapp|pix|placa/i;

/** Mascara pelo nome do campo. O backend repete e completa a limpeza antes de gravar. */
export function mascararCorpo(corpo: unknown): string | null {
  if (corpo === null || corpo === undefined || corpo === '') return null;
  if (typeof FormData !== 'undefined' && corpo instanceof FormData)
    return '(formulário com arquivo)';
  if (typeof Blob !== 'undefined' && corpo instanceof Blob) return '(arquivo)';
  let valor = corpo;
  if (typeof corpo === 'string') {
    try {
      valor = JSON.parse(corpo);
    } catch {
      return corpo.slice(0, MAX_CORPO);
    }
  }
  try {
    const texto = JSON.stringify(
      valor,
      (chave, v) => (chave && v !== null && SENSIVEL.test(chave) ? '***' : v),
      2,
    );
    return texto && texto.length > MAX_CORPO
      ? `${texto.slice(0, MAX_CORPO)}\n… (cortado)`
      : (texto ?? null);
  } catch {
    return null;
  }
}

/**
 * Últimas chamadas à API, só na memória desta aba, para anexar o payload ao reportar um problema.
 * Nada sai daqui sem o usuário escolher e enviar.
 */
@Injectable({ providedIn: 'root' })
export class ApiRegistroService {
  private itens: ApiRegistro[] = [];
  private sequencia = 0;

  adicionar(item: Omit<ApiRegistro, 'id'>): void {
    this.itens = [{ ...item, id: ++this.sequencia }, ...this.itens].slice(0, LIMITE);
  }

  /** Mais recente primeiro. */
  listar(): ApiRegistro[] {
    return this.itens;
  }

  limpar(): void {
    this.itens = [];
  }
}
