import type { OcorrenciaAparelhoInput } from '../configuracoes/models/vision.models';

export const TIPO_CONEXAO = 1;
export const TIPO_SEM_ESPACO = 2;

/** Uma queda (ou falta de espaço), com os registros que ela segurou. Fecha quando todos têm resposta do servidor. */
export interface Ocorrencia {
  id: string;
  patio: string;
  tipo: number;
  inicio: number;
  fim: number | null;
  semConexao: boolean;
  quedas: number;
  guardados: number;
  recebidos: number;
  naoAceitos: number;
  semGravar: number;
  cameraIds: number[];
  /** Registros ainda sem resposta. */
  faltam: string[];
}

interface Registro {
  eventoId: string;
  cameraId: number;
  patio: string;
}

/** Anota o que aconteceu na queda para o monitor de erros. Sem placas. */
export class DiarioConexao {
  private lista: Ocorrencia[] = [];

  constructor(private readonly aoMudar: (o: Ocorrencia) => void) {}

  /** Ocorrências de antes de a página ser fechada. As do que não ficou guardado já podem ser enviadas. */
  retomar(salvas: Ocorrencia[], guardados: ReadonlySet<string>): void {
    for (const o of salvas) {
      if (this.lista.some((x) => x.id === o.id)) continue;
      o.faltam = o.faltam.filter((id) => guardados.has(id));
      this.lista.push(o);
    }
  }

  caiu(patio: string, inicio: number, semConexao: boolean, registros: Registro[]): void {
    let o = this.aberta(patio, TIPO_CONEXAO);
    if (!o) {
      if (!registros.length) return;
      o = this.nova(patio, TIPO_CONEXAO, inicio);
      o.quedas = 1;
    } else if (o.fim !== null) {
      o.quedas++;
      o.fim = null;
    }
    o.semConexao ||= semConexao;
    registros.forEach((r) => this.incluir(o, r));
    this.aoMudar(o);
  }

  voltou(patio: string): void {
    const o = this.aberta(patio, TIPO_CONEXAO);
    if (!o || o.fim !== null) return;
    o.fim = Date.now();
    this.aoMudar(o);
  }

  semEspaco(registro: Registro): void {
    const o = this.aberta(registro.patio, TIPO_SEM_ESPACO) ?? this.nova(registro.patio, TIPO_SEM_ESPACO, Date.now());
    this.incluir(o, registro);
    o.semGravar++;
    o.fim = Date.now();
    this.aoMudar(o);
    const queda = this.aberta(registro.patio, TIPO_CONEXAO);
    if (queda) queda.semGravar++;
  }

  resolvido(eventoId: string, recebido: boolean): void {
    for (const o of this.lista) {
      if (!o.faltam.includes(eventoId)) continue;
      o.faltam = o.faltam.filter((id) => id !== eventoId);
      if (recebido) o.recebidos++;
      else o.naoAceitos++;
      this.aoMudar(o);
    }
  }

  prontas(patio: string): Ocorrencia[] {
    return this.lista.filter((o) => o.patio === patio && !o.faltam.length);
  }

  retirar(o: Ocorrencia): void {
    this.lista = this.lista.filter((x) => x !== o);
  }

  private aberta(patio: string, tipo: number): Ocorrencia | undefined {
    return this.lista.find((o) => o.patio === patio && o.tipo === tipo && o.faltam.length);
  }

  private nova(patio: string, tipo: number, inicio: number): Ocorrencia {
    const o: Ocorrencia = {
      id: crypto.randomUUID(), patio, tipo, inicio, fim: null, semConexao: false, quedas: 0,
      guardados: 0, recebidos: 0, naoAceitos: 0, semGravar: 0, cameraIds: [], faltam: [],
    };
    this.lista.push(o);
    return o;
  }

  private incluir(o: Ocorrencia, { eventoId, cameraId }: Registro): void {
    if (o.faltam.includes(eventoId)) return;
    o.faltam.push(eventoId);
    o.guardados++;
    if (!o.cameraIds.includes(cameraId)) o.cameraIds.push(cameraId);
  }
}

export function paraEnvio(o: Ocorrencia): OcorrenciaAparelhoInput {
  const { id, tipo, semConexao, quedas, guardados, recebidos, naoAceitos, semGravar, cameraIds } = o;
  return {
    id, tipo, semConexao, quedas, guardados, recebidos, naoAceitos, semGravar, cameraIds,
    inicio: new Date(o.inicio).toISOString(),
    fim: o.fim === null ? null : new Date(o.fim).toISOString(),
  };
}
