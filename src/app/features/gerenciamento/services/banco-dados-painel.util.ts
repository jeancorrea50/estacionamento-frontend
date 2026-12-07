import type {
  BancoDadosConexao,
  BancoDadosConexaoMigration,
  MigracoesBanco,
  PainelMigracoes,
  ServidorBancoDados,
} from '../models/banco-dados-conexao.models';

/** Regras puras das abas da tela Banco de Dados (sem Angular, testáveis com vitest). */

export type NivelUso = 'ok' | 'atencao' | 'critico';
export type SituacaoMigracao = 'em-dia' | 'pendente' | 'erro' | 'inativo';

export function formatarBytes(bytes: number | null | undefined): string {
  const b = Number(bytes ?? 0);
  if (!Number.isFinite(b) || b <= 0) return '0 B';
  const unidades = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(unidades.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  const valor = b / Math.pow(1024, i);
  const casas = valor >= 100 || i === 0 ? 0 : 1;
  return `${valor.toFixed(casas).replace('.', ',')} ${unidades[i]}`;
}

export function formatarMb(mb: number | null | undefined): string {
  return formatarBytes(Number(mb ?? 0) * 1024 * 1024);
}

/** Percentual 0–100 (inteiro); total zero ⇒ 0. */
export function percentual(parte: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((parte / total) * 100)));
}

export function nivelUso(pct: number): NivelUso {
  if (pct >= 90) return 'critico';
  if (pct >= 75) return 'atencao';
  return 'ok';
}

export interface ResumoServidores {
  servidores: number;
  online: number;
  bancos: number;
  dadosMb: number;
  logMb: number;
  discoTotalBytes: number;
  discoLivreBytes: number;
  memoriaTotalMb: number;
  memoriaDisponivelMb: number;
}

export function resumirServidores(servidores: ServidorBancoDados[]): ResumoServidores {
  const r: ResumoServidores = {
    servidores: servidores.length,
    online: 0,
    bancos: 0,
    dadosMb: 0,
    logMb: 0,
    discoTotalBytes: 0,
    discoLivreBytes: 0,
    memoriaTotalMb: 0,
    memoriaDisponivelMb: 0,
  };
  for (const s of servidores) {
    if (s.online) r.online++;
    r.bancos += s.bancos.length;
    for (const b of s.bancos) {
      r.dadosMb += Number(b.dadosMb) || 0;
      r.logMb += Number(b.logMb) || 0;
    }
    for (const v of s.volumes) {
      r.discoTotalBytes += Number(v.totalBytes) || 0;
      r.discoLivreBytes += Number(v.livreBytes) || 0;
    }
    r.memoriaTotalMb += Number(s.memoriaTotalMb) || 0;
    r.memoriaDisponivelMb += Number(s.memoriaDisponivelMb) || 0;
  }
  return r;
}

/** Rótulo curto do servidor para gráficos: "db (central)" / "10.0.0.5:14330". */
export function rotuloServidor(s: Pick<ServidorBancoDados, 'host' | 'porta' | 'central'>): string {
  const base = s.porta && s.porta !== 1433 ? `${s.host}:${s.porta}` : s.host;
  return s.central ? `${base} (central)` : base;
}

export function situacaoMigracao(item: MigracoesBanco): SituacaoMigracao {
  if (!item.ativo) return 'inativo';
  if (item.erro) return 'erro';
  return item.pendentes.length ? 'pendente' : 'em-dia';
}

export interface ResumoMigracoes {
  emDia: number;
  pendentes: number;
  erro: number;
  inativos: number;
  totalPendencias: number;
}

/** Conta perfis por situação (o GtCentral entra na conta quando informado). */
export function resumirMigracoes(painel: PainelMigracoes | null): ResumoMigracoes {
  const r: ResumoMigracoes = { emDia: 0, pendentes: 0, erro: 0, inativos: 0, totalPendencias: 0 };
  if (!painel) return r;
  const itens = painel.central ? [painel.central, ...painel.perfis] : painel.perfis;
  for (const i of itens) {
    const s = situacaoMigracao(i);
    if (s === 'em-dia') r.emDia++;
    else if (s === 'pendente') r.pendentes++;
    else if (s === 'erro') r.erro++;
    else r.inativos++;
    if (s === 'pendente') r.totalPendencias += i.pendentes.length;
  }
  return r;
}

/**
 * Nome legível de uma migration: "20261206150000_AcordoCobrancaTerceiro" →
 * { data: '06/12/2026 15:00', nome: 'AcordoCobrancaTerceiro' }.
 */
export function descreverMigration(id: string | null | undefined): { data: string | null; nome: string } {
  const texto = String(id ?? '').trim();
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})\d{2}_(.+)$/.exec(texto);
  if (!m) return { data: null, nome: texto };
  return { data: `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`, nome: m[6] };
}

export interface HistoricoMigracao extends BancoDadosConexaoMigration {
  perfilNome: string;
}

/** Histórico de migrations de todos os perfis, mais recentes primeiro. */
export function historicoMigracoes(conexoes: BancoDadosConexao[], limite = 50): HistoricoMigracao[] {
  const todos: HistoricoMigracao[] = [];
  for (const c of conexoes) {
    for (const m of c.migration ?? []) todos.push({ ...m, perfilNome: c.nome });
  }
  const chave = (m: BancoDadosConexaoMigration) => String(m.dataUltimaAtualizacao || m.dataCriacao || '');
  return todos.sort((a, b) => chave(b).localeCompare(chave(a)) || b.id - a.id).slice(0, limite);
}

/** Quantidade de perfis por ambiente (1 Dev, 2 Homolog, 3 Prod). */
export function conexoesPorAmbiente(conexoes: BancoDadosConexao[]): Record<1 | 2 | 3, number> {
  const r: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
  for (const c of conexoes) {
    if (c.ambiente === 1 || c.ambiente === 2 || c.ambiente === 3) r[c.ambiente]++;
  }
  return r;
}

/** Sugestão de banco destino para um .bak: o banco de origem do cabeçalho, senão o prefixo do arquivo. */
export function sugerirBancoDestino(arquivo: string, bancoOrigem?: string | null): string {
  if (bancoOrigem?.trim()) return bancoOrigem.trim();
  const semExt = arquivo.replace(/\.bak$/i, '');
  const m = /^(.+?)(?:_prod|_dev|_hot)?_\d{8}_\d{6}$/.exec(semExt);
  return m ? m[1] : semExt;
}
