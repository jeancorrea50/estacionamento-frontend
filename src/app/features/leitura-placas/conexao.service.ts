import { Injectable, signal } from '@angular/core';
import { Observable, Subject, defer, finalize, tap, timeout } from 'rxjs';

/** Tentativa sem resposta depois disto é cancelada; o registro continua guardado e é tentado de novo. */
export const LIMITE_ENVIO_MS = 15_000;
const LENTA_MS = 5_000;
/** Tentativas seguidas sem resposta: já não é só lentidão. */
const LENTAS_ATE_CAIR = 3;
const AVISO_VOLTOU_MS = 8_000;

export type EstadoConexao = 'ok' | 'lenta' | 'sem' | 'voltou';

/** Não chegou ao servidor, ou ele estava fora do ar. Qualquer outra resposta prova que há conexão. */
export function falhaDeConexao(e: unknown): boolean {
  const { name, status } = (e ?? {}) as { name?: string; status?: number };
  return name === 'TimeoutError' || (status !== undefined && [0, 502, 503, 504].includes(status));
}

/** Situação da internet na portaria, medida pelas próprias chamadas ao servidor. */
@Injectable({ providedIn: 'root' })
export class ConexaoService {
  readonly estado = signal<EstadoConexao>('ok');
  /** Última resposta do servidor. */
  readonly ultimoContato = signal<number | null>(null);
  /** Primeira falha da queda atual. */
  caiuEm: number | null = null;
  /** A rede do aparelho voltou: hora de tentar, sem esperar o próximo intervalo. */
  readonly redeVoltou = new Subject<void>();
  /** O aviso de conexão restabelecida fica enquanto isto for verdadeiro. */
  aindaEnviando: () => boolean = () => false;

  private semResposta = 0;
  private relogio: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    window.addEventListener('offline', () => this.falhou({ status: 0 }));
    window.addEventListener('online', () => this.redeVoltou.next());
  }

  /** Limita o tempo da chamada e atualiza a situação com o resultado dela. */
  medir<T>(chamada: Observable<T>): Observable<T> {
    return defer(() => {
      let demorou = false;
      const aviso = setTimeout(() => {
        demorou = true;
        if (this.estado() === 'ok') this.estado.set('lenta');
      }, LENTA_MS);
      return chamada.pipe(
        timeout(LIMITE_ENVIO_MS),
        tap({ next: () => this.respondeu(demorou), error: (e: unknown) => this.falhou(e) }),
        finalize(() => clearTimeout(aviso)),
      );
    });
  }

  private falhou(e: unknown): void {
    if (!falhaDeConexao(e)) return this.respondeu(false);
    this.caiuEm ??= Date.now();
    clearTimeout(this.relogio);
    const soDemorou = (e as { name?: string }).name === 'TimeoutError' && ++this.semResposta < LENTAS_ATE_CAIR;
    if (!soDemorou) this.estado.set('sem');
    else if (this.estado() !== 'sem') this.estado.set('lenta');
  }

  private respondeu(demorou: boolean): void {
    this.ultimoContato.set(Date.now());
    this.semResposta = 0;
    this.caiuEm = null;
    if (this.estado() === 'sem') {
      this.estado.set('voltou');
      this.encerrarAviso();
    } else if (this.estado() === 'lenta' && !demorou) this.estado.set('ok');
  }

  private encerrarAviso(): void {
    clearTimeout(this.relogio);
    this.relogio = setTimeout(() => {
      if (this.aindaEnviando()) this.encerrarAviso();
      else this.estado.set('ok');
    }, AVISO_VOLTOU_MS);
  }
}
