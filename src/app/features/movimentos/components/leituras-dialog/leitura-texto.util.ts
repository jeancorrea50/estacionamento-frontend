import { SentidoCamera, SituacaoLeitura, type LeituraPlaca } from '../../../configuracoes/models/vision.models';

export function sentidoLeitura(s: number): string {
  return s === SentidoCamera.Entrada ? 'Entrada' : 'Saída';
}

export function situacaoLeitura(l: LeituraPlaca): string {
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
    default:
      return 'Sem cadastro';
  }
}

/** Diferente das datas de movimento, a leitura vem em UTC de verdade. */
export function horaLeitura(utc: string, timeZoneId: string | null): string {
  const data = new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(utc) ? utc : `${utc}Z`);
  if (Number.isNaN(data.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: timeZoneId?.trim() || undefined,
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(data);
}
