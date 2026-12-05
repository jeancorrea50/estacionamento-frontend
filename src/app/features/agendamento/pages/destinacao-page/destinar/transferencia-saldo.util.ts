/** Slot de destinação para cálculo de transferência automática no mesmo dia. */
export interface SlotTransferenciaInput {
  horaInicio: string;
  horaFim: string;
  vagas: number;
  usadas: number;
}

export interface SlotTransferenciaResultado extends SlotTransferenciaInput {
  /** Livre próprio do horário (vagas − usadas), sem receber carry. */
  livresProprios: number;
  /** Saldo recebido do horário anterior (já encerrado). */
  recebido: number;
  /** Livre efetivo no horário (= vagas + recebido − usadas, mínimo 0). */
  saldoEfetivo: number;
  /** Quanto deste saldo efetivo foi passado adiante (horário já encerrou). */
  transferido: number;
  /** Horário já encerrou em relação a `agoraHHmm`. */
  encerrado: boolean;
}

function normHora(raw: string | null | undefined): string {
  const m = String(raw ?? '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '';
  return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
}

/**
 * Aplica a regra: saldo não usado de um horário passa para o próximo do mesmo dia
 * quando o horário encerra. Sem próximo horário, o saldo expira.
 *
 * `agoraHHmm` null = simula fim do dia (todos encerrados, carry até o último).
 */
export function aplicarTransferenciaSaldo(
  slots: ReadonlyArray<SlotTransferenciaInput>,
  agoraHHmm: string | null = null,
): SlotTransferenciaResultado[] {
  const agora = agoraHHmm ? normHora(agoraHHmm) : '99:99';
  const ordenados = [...slots].sort(
    (a, b) =>
      normHora(a.horaInicio).localeCompare(normHora(b.horaInicio)) ||
      normHora(a.horaFim).localeCompare(normHora(b.horaFim)),
  );

  let carry = 0;
  const out: SlotTransferenciaResultado[] = [];

  for (const s of ordenados) {
    const inicio = normHora(s.horaInicio);
    const fim = normHora(s.horaFim);
    const vagas = Math.max(0, Math.trunc(Number(s.vagas) || 0));
    const usadas = Math.max(0, Math.trunc(Number(s.usadas) || 0));
    const livresProprios = Math.max(0, vagas - usadas);
    const recebido = carry;
    // Usos acima do destinado consomem o saldo recebido (mesma regra do backend:
    // TransferenciaSaldoCalculator).
    const saldoEfetivo = Math.max(0, vagas + recebido - usadas);
    const encerrado = !fim || agora >= fim;
    const transferido = encerrado ? saldoEfetivo : 0;
    carry = transferido;

    out.push({
      horaInicio: inicio || s.horaInicio,
      horaFim: fim || s.horaFim,
      vagas,
      usadas,
      livresProprios,
      recebido,
      saldoEfetivo,
      transferido,
      encerrado,
    });
  }

  return out;
}

/** Soma o saldo efetivo ainda utilizável (horários não encerrados). */
export function saldoTransferenciaUtilizavel(
  slots: ReadonlyArray<SlotTransferenciaInput>,
  agoraHHmm: string,
): number {
  return aplicarTransferenciaSaldo(slots, agoraHHmm)
    .filter((s) => !s.encerrado)
    .reduce((acc, s) => acc + s.saldoEfetivo, 0);
}
