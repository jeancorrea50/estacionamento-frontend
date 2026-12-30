import { Injectable } from '@angular/core';

const NOME = 'gts-portaria';
const VERSAO = 1;
const FOTOS = 'fotos';

export type Loja = 'registros' | 'ocorrencias';

/** IndexedDB deste navegador: o que a portaria guarda enquanto o servidor não confirma. Sobrevive a fechar a página. */
@Injectable({ providedIn: 'root' })
export class BancoAparelho {
  private aberto: Promise<IDBDatabase> | null = null;

  listar<T>(loja: Loja): Promise<T[]> {
    return this.executar(loja, 'readonly', (t) => t.objectStore(loja).getAll()) as Promise<T[]>;
  }

  /** Só termina depois de gravado no disco. Falta de espaço chega como erro. */
  async gravar(loja: Loja, id: string, dados: object, foto?: Blob): Promise<void> {
    await this.executar(foto ? [loja, FOTOS] : loja, 'readwrite', (t) => {
      t.objectStore(loja).put(dados, id);
      if (foto) t.objectStore(FOTOS).put(foto, id);
    });
  }

  async apagar(loja: Loja, id: string): Promise<void> {
    await this.executar([loja, FOTOS], 'readwrite', (t) => {
      t.objectStore(loja).delete(id);
      t.objectStore(FOTOS).delete(id);
    });
  }

  lerFoto(id: string): Promise<Blob | undefined> {
    return this.executar(FOTOS, 'readonly', (t) => t.objectStore(FOTOS).get(id)) as Promise<Blob | undefined>;
  }

  /** Bytes que o navegador ainda deixa usar. É uma estimativa: a falha ao gravar é o que vale. */
  async espacoLivre(): Promise<number | null> {
    try {
      const { quota, usage } = await navigator.storage.estimate();
      return quota === undefined ? null : quota - (usage ?? 0);
    } catch {
      return null;
    }
  }

  /** Pede ao navegador para não apagar estes dados quando o aparelho ficar cheio. */
  async proteger(): Promise<void> {
    try {
      await navigator.storage.persist();
    } catch {
      // Navegador sem suporte: os dados continuam gravados, só sem essa garantia.
    }
  }

  private async executar(
    lojas: string | string[],
    modo: IDBTransactionMode,
    acao: (t: IDBTransaction) => IDBRequest | void,
  ): Promise<unknown> {
    const banco = await this.abrir();
    return new Promise((resolve, reject) => {
      const t = banco.transaction(lojas, modo, { durability: 'strict' });
      const pedido = acao(t);
      t.oncomplete = () => resolve(pedido?.result);
      t.onabort = () => reject(t.error ?? new Error('Gravação interrompida.'));
    });
  }

  private abrir(): Promise<IDBDatabase> {
    this.aberto ??= new Promise<IDBDatabase>((resolve, reject) => {
      const pedido = indexedDB.open(NOME, VERSAO);
      pedido.onupgradeneeded = () => {
        for (const loja of ['registros', 'ocorrencias', FOTOS]) pedido.result.createObjectStore(loja);
      };
      pedido.onsuccess = () => {
        // O navegador pode fechar o banco sozinho; a próxima operação abre de novo.
        pedido.result.onclose = () => (this.aberto = null);
        resolve(pedido.result);
      };
      pedido.onerror = () => reject(pedido.error);
    }).catch((e: unknown) => {
      this.aberto = null;
      throw e;
    });
    return this.aberto;
  }
}
