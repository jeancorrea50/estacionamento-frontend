import { Injectable, computed, inject, signal } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { VisionService } from '../configuracoes/services/vision.service';
import { BancoAparelho } from './banco-aparelho';
import { ConexaoService, falhaDeConexao } from './conexao.service';
import { DiarioConexao, paraEnvio, type Ocorrencia } from './diario-conexao';
import type { Passagem } from './passagem';

const ESPERA_MS = 10_000;
/** Vale só para o que não coube no aparelho e está na memória da página. */
const MAXIMO_MEMORIA = 200;
/** Envio da foto parado por mais que isto é cancelado e tentado de novo. */
const LIMITE_FOTO_MS = 60_000;
/** Espera depois de cada falha da foto; a última se repete. */
const ESPERAS_FOTO_MS = [10_000, 20_000, 40_000, 80_000, 160_000, 300_000];
/** Depois disso a foto não vem mais. O job do servidor avisa no monitor de erros. */
const VALIDADE_FOTO_MS = 7 * 24 * 60 * 60_000;
const POUCO_ESPACO = 100 * 1024 * 1024;
/** Aparelho travado ao gravar não pode segurar o envio da placa. */
const LIMITE_GRAVACAO_MS = 1_000;
const RECEBIDOS = 20;

/** Andamento de cada placa lida neste aparelho, para a tela mostrar. */
export type EtapaLeitura = 'lida' | 'semInternet' | 'registrada' | 'recusada';

export interface AndamentoLeitura {
  cameraId: number;
  placa: string;
  etapa: EtapaLeitura;
}

export interface RegistroAparelho {
  eventoId: string;
  /** Pátio em que foi lido: outro login neste aparelho não envia nem vê. */
  patio: string;
  cameraId: number;
  camera: string;
  placa: string;
  confianca: number;
  instante: number;
  /** `foto` = a placa já está no servidor, falta só a imagem. */
  etapa: 'enviar' | 'foto' | 'recusada';
  motivo?: string;
}

/** `cheio` = não conseguiu gravar: o registro está só na memória da página. */
export type EspacoAparelho = 'ok' | 'pouco' | 'cheio';

interface EnvioFoto {
  /** Endereço temporário; nulo = pedir outro. */
  uploadUrl: string | null;
  falhas: number;
  /** Quando pode tentar (ms). */
  quando: number;
}

/**
 * Registros da portaria neste aparelho. Cada leitura é gravada no disco antes do envio e só sai de lá quando o
 * servidor confirma: a placa, gravada no banco; a foto, conferida na nuvem. Fechar a página não perde nada.
 * Reenviar não duplica: o servidor reconhece o evento. A foto vai por uma fila à parte, para não segurar a próxima placa.
 */
@Injectable({ providedIn: 'root' })
export class FilaLeituras {
  private readonly api = inject(VisionService);
  private readonly auth = inject(AuthService);
  private readonly banco = inject(BancoAparelho);
  private readonly conexao = inject(ConexaoService);

  private readonly patio = signal<string | null>(null);
  private readonly todos = signal<RegistroAparelho[]>([]);
  /** Do pátio da sessão. */
  readonly registros = computed(() => this.todos().filter((r) => r.patio === this.patio()));
  /** Placas que o servidor ainda não recebeu. */
  readonly pendentes = computed(() => this.registros().filter((r) => r.etapa === 'enviar').length);
  readonly recusados = computed(() => this.registros().filter((r) => r.etapa === 'recusada').length);
  /** Recebidos desde que a página abriu, do mais recente ao mais antigo. */
  readonly recebidos = signal<RegistroAparelho[]>([]);
  readonly espaco = signal<EspacoAparelho>('ok');
  readonly andamento = new Subject<AndamentoLeitura>();

  private readonly diario = new DiarioConexao((o) => void this.salvarOcorrencia(o));
  /** Fotos que ainda não estão no disco. */
  private readonly fotosNaMemoria = new Map<string, Blob>();
  private readonly foraDoDisco = new Set<string>();
  private readonly gravacoes = new Map<string, Promise<void>>();
  private readonly envios = new Map<string, EnvioFoto>();
  private readonly avisados = new Set<string>();
  private iniciada = false;
  private enviando = false;
  private enviandoFoto = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private timerFoto: ReturnType<typeof setTimeout> | undefined;

  /** Retoma o que ficou guardado. Pode ser chamado de novo: também serve para perceber a troca de pátio. */
  iniciar(): void {
    this.atualizarPatio();
    if (this.iniciada) return this.tentarAgora();
    this.iniciada = true;
    this.conexao.aindaEnviando = () => this.pendentes() > 0;
    this.conexao.redeVoltou.subscribe(() => this.tentarAgora());
    window.addEventListener('beforeunload', (e) => {
      if (this.todos().some((r) => r.etapa === 'enviar' && this.foraDoDisco.has(r.eventoId))) e.preventDefault();
    });
    void this.banco.proteger();
    void this.conferirEspaco();
    // Uma aba retoma por vez; as outras assumem quando ela fechar.
    if (navigator.locks)
      void navigator.locks.request('gts-portaria-registros', async () => {
        await this.retomar();
        return new Promise<void>(() => undefined);
      });
    else void this.retomar();
  }

  adicionar(camera: { id: number; descricao: string }, passagem: Passagem<Blob>): void {
    this.atualizarPatio();
    const patio = this.patio();
    if (!patio) return;
    const { imagem, placa, confianca, instante } = passagem;
    const registro: RegistroAparelho = {
      eventoId: crypto.randomUUID(), patio, cameraId: camera.id, camera: camera.descricao,
      placa, confianca, instante, etapa: 'enviar',
    };
    this.fotosNaMemoria.set(registro.eventoId, imagem);
    this.todos.update((l) => [...l, registro]);
    this.avisar(registro, 'lida');
    void this.guardarEEnviar(registro);
  }

  /** Botão "Enviar agora" e volta da rede. */
  tentarAgora(incluirRecusados = false): void {
    if (incluirRecusados) {
      for (const r of this.registros()) if (r.etapa === 'recusada') this.mudar(r, { etapa: 'enviar', motivo: undefined });
    }
    this.envios.forEach((e) => (e.quando = 0));
    void this.enviar();
    void this.enviarFotos();
  }

  /** O operador já conferiu um registro que o servidor não aceitou. */
  descartar(eventoId: string): void {
    void this.remover(eventoId);
  }

  private atualizarPatio(): void {
    const id = this.auth.resolveEstacionamentoId();
    this.patio.set(id ? `${this.auth.resolveCodExportacao() ?? ''}|${id}` : null);
  }

  private async retomar(): Promise<void> {
    try {
      const salvos = await this.banco.listar<RegistroAparelho>('registros');
      const presentes = new Set(this.todos().map((r) => r.eventoId));
      this.todos.update((l) =>
        [...salvos.filter((r) => !presentes.has(r.eventoId)), ...l].sort((a, b) => a.instante - b.instante),
      );
      const aEnviar = new Set(this.todos().filter((r) => r.etapa === 'enviar').map((r) => r.eventoId));
      this.diario.retomar(await this.banco.listar<Ocorrencia>('ocorrencias'), aEnviar);
    } catch {
      // Navegador sem banco local: segue com o que está na memória.
    }
    this.tentarAgora();
  }

  private async guardarEEnviar(registro: RegistroAparelho): Promise<void> {
    const gravacao = this.guardar(registro);
    this.gravacoes.set(registro.eventoId, gravacao);
    await Promise.race([gravacao, new Promise((r) => setTimeout(r, LIMITE_GRAVACAO_MS))]);
    if (this.conexao.estado() === 'sem') {
      this.diario.caiu(registro.patio, this.conexao.caiuEm ?? Date.now(), true, [registro]);
      this.avisarGuardada(registro);
    }
    void this.enviar();
  }

  private async guardar(registro: RegistroAparelho): Promise<void> {
    const { eventoId } = registro;
    const foto = this.fotosNaMemoria.get(eventoId);
    try {
      await this.banco.gravar('registros', eventoId, registro, foto);
      this.fotosNaMemoria.delete(eventoId);
      void this.conferirEspaco();
    } catch {
      this.espaco.set('cheio');
      this.diario.semEspaco(registro);
      try {
        // A placa ocupa quase nada e vale mais que a foto, que fica na memória.
        await this.banco.gravar('registros', eventoId, registro);
      } catch {
        this.foraDoDisco.add(eventoId);
        this.limitarMemoria();
      }
    }
  }

  private limitarMemoria(): void {
    const soNaMemoria = this.todos().filter((r) => this.foraDoDisco.has(r.eventoId));
    if (soNaMemoria.length <= MAXIMO_MEMORIA) return;
    this.diario.resolvido(soNaMemoria[0].eventoId, false);
    void this.remover(soNaMemoria[0].eventoId);
  }

  private async conferirEspaco(): Promise<void> {
    const livre = await this.banco.espacoLivre();
    // Enquanto houver registro só na memória, o aviso continua.
    if (this.foraDoDisco.size) return;
    this.espaco.set(livre !== null && livre < POUCO_ESPACO ? 'pouco' : 'ok');
  }

  private async enviar(): Promise<void> {
    if (this.enviando) return;
    this.enviando = true;
    clearTimeout(this.timer);
    try {
      this.atualizarPatio();
      const tentados = new Set<string>();
      let r: RegistroAparelho | undefined;
      while ((r = this.registros().find((x) => x.etapa === 'enviar' && !tentados.has(x.eventoId)))) {
        tentados.add(r.eventoId);
        // Sem conexão, os próximos também não vão. Outro erro é só deste registro.
        if (!(await this.registrar(r))) break;
      }
      if (this.pendentes() === 0) await this.enviarOcorrencias();
    } finally {
      this.enviando = false;
      if (this.pendentes()) this.timer = setTimeout(() => void this.enviar(), ESPERA_MS);
    }
  }

  /** Falso = sem conexão ou sem login: não adianta tentar os próximos agora. */
  private async registrar(r: RegistroAparelho): Promise<boolean> {
    try {
      const uploadUrl = await this.pedirRegistro(r);
      this.diario.voltou(r.patio);
      this.diario.resolvido(r.eventoId, true);
      this.avisar(r, 'registrada');
      this.recebidos.update((l) => [r, ...l].slice(0, RECEBIDOS));
      if (!uploadUrl) {
        await this.remover(r.eventoId);
        return true;
      }
      this.envios.set(r.eventoId, { uploadUrl, falhas: 0, quando: 0 });
      this.mudar(r, { etapa: 'foto' });
      void this.enviarFotos();
      return true;
    } catch (e) {
      if (definitivo(e)) {
        this.diario.voltou(r.patio);
        this.diario.resolvido(r.eventoId, false);
        this.mudar(r, { etapa: 'recusada', motivo: (e as { message?: string }).message });
        this.avisar(r, 'recusada');
        return true;
      }
      const caiu = falhaDeConexao(e);
      if (caiu) {
        const aEnviar = this.registros().filter((x) => x.etapa === 'enviar');
        this.diario.caiu(r.patio, this.conexao.caiuEm ?? Date.now(), this.conexao.estado() === 'sem', aEnviar);
      }
      this.avisarGuardada(r);
      return !caiu && (e as { status?: number }).status !== 401;
    }
  }

  private async pedirRegistro(r: RegistroAparelho): Promise<string | null> {
    const { uploadUrl } = await firstValueFrom(
      this.conexao.medir(
        this.api.registrarLeitura(r.cameraId, {
          eventoId: r.eventoId,
          placa: r.placa,
          confianca: Math.round(r.confianca * 1000) / 1000,
          dataHora: new Date(r.instante).toISOString(),
        }),
      ),
    );
    return uploadUrl;
  }

  private async enviarFotos(): Promise<void> {
    if (this.enviandoFoto) return;
    this.enviandoFoto = true;
    clearTimeout(this.timerFoto);
    const aEnviar = () => this.registros().filter((r) => r.etapa === 'foto');
    try {
      let r: RegistroAparelho | undefined;
      while ((r = aEnviar().find((x) => this.envio(x).quando <= Date.now()))) {
        const envio = this.envio(r);
        try {
          await this.enviarFoto(r, envio);
          await this.remover(r.eventoId);
        } catch (e) {
          if (definitivo(e) || Date.now() - r.instante > VALIDADE_FOTO_MS) await this.remover(r.eventoId);
          envio.quando = Date.now() + ESPERAS_FOTO_MS[Math.min(envio.falhas++, ESPERAS_FOTO_MS.length - 1)];
          envio.uploadUrl = null;
        }
      }
    } finally {
      this.enviandoFoto = false;
    }
    const restantes = aEnviar();
    if (restantes.length) {
      const proxima = Math.min(...restantes.map((x) => this.envio(x).quando));
      this.timerFoto = setTimeout(() => void this.enviarFotos(), Math.max(0, proxima - Date.now()));
    }
  }

  private envio({ eventoId }: RegistroAparelho): EnvioFoto {
    let e = this.envios.get(eventoId);
    if (!e) this.envios.set(eventoId, (e = { uploadUrl: null, falhas: 0, quando: 0 }));
    return e;
  }

  private async enviarFoto(r: RegistroAparelho, envio: EnvioFoto): Promise<void> {
    const foto = this.fotosNaMemoria.get(r.eventoId) ?? (await this.banco.lerFoto(r.eventoId));
    if (!foto) return;
    // Repetir o registro devolve a mesma leitura com um endereço novo.
    const url = envio.uploadUrl ?? (await this.pedirRegistro(r));
    if (!url) return;
    // fetch, e não HttpClient: o token do usuário não pode ir para o armazenamento.
    const resposta = await fetch(url, {
      method: 'PUT',
      body: foto,
      headers: { 'Content-Type': 'image/jpeg' },
      signal: AbortSignal.timeout(LIMITE_FOTO_MS),
    });
    if (!resposta.ok) throw new Error(`Foto recusada (${resposta.status}).`);
    await firstValueFrom(this.conexao.medir(this.api.confirmarFoto(r.cameraId, r.eventoId)));
  }

  private mudar(r: RegistroAparelho, mudanca: Partial<RegistroAparelho>): void {
    if (!this.todos().some((x) => x.eventoId === r.eventoId)) return;
    const novo = { ...r, ...mudanca };
    this.todos.update((l) => l.map((x) => (x.eventoId === r.eventoId ? novo : x)));
    // Sem gravar a mudança, o pior caso é reenviar depois, e reenviar não duplica.
    void this.banco.gravar('registros', r.eventoId, novo).catch(() => undefined);
  }

  /** Tira da tela e do disco. */
  private async remover(eventoId: string): Promise<void> {
    this.todos.update((l) => l.filter((x) => x.eventoId !== eventoId));
    await this.gravacoes.get(eventoId);
    this.gravacoes.delete(eventoId);
    this.fotosNaMemoria.delete(eventoId);
    this.foraDoDisco.delete(eventoId);
    this.envios.delete(eventoId);
    this.avisados.delete(eventoId);
    await this.banco.apagar('registros', eventoId).catch(() => undefined);
    if (this.espaco() === 'cheio' && !this.fotosNaMemoria.size) await this.conferirEspaco();
  }

  private salvarOcorrencia(o: Ocorrencia): Promise<void> {
    return this.banco.gravar('ocorrencias', o.id, o).catch(() => undefined);
  }

  private async enviarOcorrencias(): Promise<void> {
    const patio = this.patio();
    if (!patio) return;
    for (const o of this.diario.prontas(patio)) {
      try {
        await firstValueFrom(this.conexao.medir(this.api.registrarOcorrencia(paraEnvio(o))));
      } catch (e) {
        // Continua guardada; vai junto com o próximo envio ou quando a página abrir de novo.
        if (!definitivo(e)) return;
      }
      this.diario.retirar(o);
      await this.banco.apagar('ocorrencias', o.id).catch(() => undefined);
    }
  }

  private avisarGuardada(r: RegistroAparelho): void {
    if (this.avisados.has(r.eventoId)) return;
    this.avisados.add(r.eventoId);
    this.avisar(r, 'semInternet');
  }

  private avisar({ cameraId, placa }: RegistroAparelho, etapa: EtapaLeitura): void {
    this.andamento.next({ cameraId, placa, etapa });
  }
}

/** O servidor respondeu que não aceita: repetir daria no mesmo. */
function definitivo(e: unknown): boolean {
  return [400, 403, 404].includes((e as { status?: number }).status ?? 0);
}
