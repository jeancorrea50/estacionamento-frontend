import {
  ResultadoLeitura,
  SentidoCamera,
  SituacaoLeitura,
  type LeituraPlaca,
} from '../../../configuracoes/models/vision.models';

export interface PassagemTexto {
  titulo: string;
  selo: string;
  tom: 'ok' | 'info' | 'alerta' | 'erro';
}

/** O que aconteceu com o veículo que passou, para a lista "Últimas passagens". */
export function textoPassagem(l: LeituraPlaca): PassagemTexto {
  if (l.resultado === ResultadoLeitura.Saida)
    return { titulo: 'Saída registrada pelo operador', selo: 'Saída', tom: 'info' };
  if (l.situacao === SituacaoLeitura.EntradaAutomatica)
    return { titulo: 'Entrada registrada pela câmera', selo: 'Automática', tom: 'ok' };
  if (l.resultado === ResultadoLeitura.Entrada)
    return { titulo: 'Entrada registrada pelo operador', selo: 'Entrada', tom: 'ok' };

  const saindo = l.sentido === SentidoCamera.Saida;
  switch (l.situacao) {
    case SituacaoLeitura.Bloqueada:
      return { titulo: 'Sem agendamento, entrada bloqueada', selo: 'Bloqueada', tom: 'erro' };
    case SituacaoLeitura.Recusada:
      return { titulo: 'Entrada recusada pelo operador', selo: 'Recusada', tom: 'erro' };
    case SituacaoLeitura.NoPatio:
      return saindo
        ? { titulo: 'Passou na saída, sem saída registrada', selo: 'No pátio', tom: 'alerta' }
        : { titulo: 'Já estava no pátio', selo: 'No pátio', tom: 'info' };
    case SituacaoLeitura.Agendado:
      return { titulo: 'Agendado, sem entrada registrada', selo: 'Agendado', tom: 'alerta' };
    default:
      return saindo
        ? { titulo: 'Passou na saída, sem entrada registrada', selo: 'Sem entrada', tom: 'alerta' }
        : { titulo: 'Sem agendamento, sem entrada registrada', selo: 'Sem agendamento', tom: 'alerta' };
  }
}
