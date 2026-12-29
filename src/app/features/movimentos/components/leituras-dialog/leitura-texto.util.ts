import { instanteUtc } from '../../../configuracoes/models/estado-camera.util';
import { ResultadoLeitura, SentidoCamera, SituacaoLeitura, type LeituraPlaca } from '../../../configuracoes/models/vision.models';

export function sentidoLeitura(s: number): string {
  if (s === SentidoCamera.EntradaSaida) return 'Entrada e saída';
  return s === SentidoCamera.Entrada ? 'Entrada' : 'Saída';
}

export function situacaoLeitura(l: LeituraPlaca): string {
  if (l.resultado === ResultadoLeitura.Entrada && l.situacao !== SituacaoLeitura.EntradaAutomatica)
    return 'Entrada pelo operador';
  if (l.resultado === ResultadoLeitura.Saida) return 'Saída registrada';
  switch (l.situacao) {
    case SituacaoLeitura.EntradaAutomatica:
      return 'Entrada registrada';
    case SituacaoLeitura.Agendado:
      return 'Agendado';
    case SituacaoLeitura.NoPatio:
      return 'No pátio';
    case SituacaoLeitura.SaidaSemEntrada:
      return 'Saída sem entrada';
    case SituacaoLeitura.VeiculoCadastrado:
      return 'Veículo cadastrado';
    case SituacaoLeitura.Bloqueada:
      return 'Bloqueada';
    case SituacaoLeitura.Recusada:
      return 'Recusada';
    default:
      return 'Sem cadastro';
  }
}

/** Diferente das datas de movimento, a leitura vem em UTC de verdade. */
export function horaLeitura(
  utc: string,
  timeZoneId: string | null,
  comSegundos = true
): string {
  const data = new Date(instanteUtc(utc));
  if (Number.isNaN(data.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: timeZoneId?.trim() || undefined,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(comSegundos ? { second: '2-digit' as const } : {}),
  }).format(data);
}
