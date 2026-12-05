import type {
  JanelaAgendamentoDetalhe,
  JanelaPeriodicidade,
} from '../../../models/janela-agendamento.models';
import { janelaCobreDia, normHoraLab } from './cota-acordo.util';

export interface SlotCapacidadeDia {
  horaInicio: string;
  horaFim: string;
  capacidade: number;
}

function isoDia(value: string | null | undefined): string {
  return (value || '').trim().slice(0, 10);
}

/** Dia da semana JS (0=domingo … 6=sábado) a partir de `yyyy-MM-dd` local. */
export function diaSemanaIso(dataIso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDia(dataIso));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d.getDay();
}

function periodicidadeCobreDia(p: JanelaPeriodicidade, dataIso: string): boolean {
  if (p.ativo === false) return false;
  const dia = isoDia(dataIso);
  const ini = isoDia(p.dataInicio);
  if (/^\d{4}-\d{2}-\d{2}$/.test(ini) && ini > dia) return false;
  const fim = isoDia(p.dataFim);
  if (/^\d{4}-\d{2}-\d{2}$/.test(fim) && fim < dia) return false;

  const dow = diaSemanaIso(dia);
  if (dow == null) return false;

  // 1 = Diário
  if (p.tipo === 1) return true;

  // 2 = Dias da semana, 3 = Semanal (CSV 0..6)
  if (p.tipo === 2 || p.tipo === 3) {
    const dias = String(p.diasSemana ?? '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    return dias.length === 0 ? false : dias.includes(dow);
  }

  // 4 = Mensal (dia do mês)
  if (p.tipo === 4) {
    const diaMes = Number(p.diaMes);
    if (!Number.isInteger(diaMes) || diaMes < 1 || diaMes > 31) return false;
    return Number(dia.slice(8, 10)) === diaMes;
  }

  // 5 = Anual (dia + mês)
  if (p.tipo === 5) {
    const diaMes = Number(p.diaMes);
    const mes = Number(p.mes);
    if (!Number.isInteger(diaMes) || !Number.isInteger(mes)) return false;
    return Number(dia.slice(5, 7)) === mes && Number(dia.slice(8, 10)) === diaMes;
  }

  return false;
}

/**
 * A janela materializa horários no dia se a vigência cobre e ao menos uma
 * periodicidade ativa cobre (sem periodicidade → todos os dias da vigência).
 * Exceções de bloqueio não são aplicadas aqui (fonte de verdade = API).
 */
export function janelaAplicaNoDia(
  janela: Pick<
    JanelaAgendamentoDetalhe,
    'ativo' | 'dataVigenciaInicio' | 'dataVigenciaFim' | 'periodicidades'
  >,
  dataIso: string,
): boolean {
  if (!janelaCobreDia(janela, dataIso)) return false;
  const periods = (janela.periodicidades ?? []).filter((p) => p.ativo !== false);
  if (!periods.length) return true;
  return periods.some((p) => periodicidadeCobreDia(p, dataIso));
}

/** Une slots iguais somando capacidade (overlap de janelas no mesmo horário). */
export function agregarSlotsCapacidade(
  slots: ReadonlyArray<SlotCapacidadeDia>,
): SlotCapacidadeDia[] {
  const map = new Map<string, SlotCapacidadeDia>();
  for (const s of slots) {
    const horaInicio = normHoraLab(s.horaInicio);
    const horaFim = normHoraLab(s.horaFim);
    if (!horaInicio || !horaFim) continue;
    const key = `${horaInicio}|${horaFim}`;
    const cap = Math.max(0, Math.trunc(Number(s.capacidade) || 0));
    const atual = map.get(key);
    if (atual) atual.capacidade += cap;
    else map.set(key, { horaInicio, horaFim, capacidade: cap });
  }
  return [...map.values()].sort(
    (a, b) => a.horaInicio.localeCompare(b.horaInicio) || a.horaFim.localeCompare(b.horaFim),
  );
}

/** Faixas do cadastro × vagasPorSlot → slots do dia. */
export function slotsFromJanelaDetalhe(
  janela: Pick<JanelaAgendamentoDetalhe, 'faixas' | 'vagasPorSlot'>,
): SlotCapacidadeDia[] {
  const vagas = Math.max(0, Math.trunc(Number(janela.vagasPorSlot) || 0));
  const out: SlotCapacidadeDia[] = [];
  for (const f of janela.faixas ?? []) {
    const horaInicio = normHoraLab(f.horaInicio);
    const horaFim = normHoraLab(f.horaFim);
    if (!horaInicio || !horaFim) continue;
    out.push({ horaInicio, horaFim, capacidade: vagas });
  }
  return out;
}
