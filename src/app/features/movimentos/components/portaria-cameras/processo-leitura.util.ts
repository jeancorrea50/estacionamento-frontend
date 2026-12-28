import { SentidoCamera, SituacaoLeitura, type LeituraPlaca } from '../../../configuracoes/models/vision.models';

export interface ProcessoLeitura {
  placa: string;
  titulo: string;
  detalhe: string;
  tom: 'info' | 'ok' | 'alerta';
  concluido: boolean;
  /** Sem agendamento na entrada: placa para abrir a janela de Entrada. */
  placaEntrada?: string;
}

type Texto = Pick<ProcessoLeitura, 'titulo' | 'detalhe' | 'tom'>;

/** Enquanto o servidor não respondeu. */
export const ANDAMENTO: Record<'lida' | 'semInternet' | 'recusada', Texto> = {
  lida: { titulo: 'Placa lida', detalhe: 'Consultando o agendamento...', tom: 'info' },
  semInternet: { titulo: 'Aguardando a internet', detalhe: 'A placa será enviada assim que a conexão voltar.', tom: 'alerta' },
  recusada: { titulo: 'Leitura não aceita', detalhe: 'O servidor recusou esta leitura. Registre pelo botão Entrada.', tom: 'alerta' },
};

export function resultadoLeitura(l: LeituraPlaca): ProcessoLeitura {
  const base = { placa: l.placa, concluido: true };
  const entrada = l.sentido === SentidoCamera.Entrada;
  switch (l.situacao) {
    case SituacaoLeitura.EntradaAutomatica:
      return { ...base, tom: 'ok', titulo: 'Entrada registrada', detalhe: 'Agendado para este horário. A câmera registrou a entrada.' };
    case SituacaoLeitura.Agendado:
      return { ...base, tom: 'info', titulo: 'Tem agendamento', detalhe: entrada ? 'Confira o aviso no início deste painel para dar a entrada.' : 'O veículo ainda não deu entrada.' };
    case SituacaoLeitura.NoPatio:
      return { ...base, tom: 'ok', titulo: 'Já está no pátio', detalhe: entrada ? 'A entrada deste veículo já foi registrada.' : 'Registre a saída pelo botão Saída.' };
    default:
      if (!entrada)
        return { ...base, tom: 'alerta', titulo: 'Saída sem entrada', detalhe: 'Não há entrada registrada para esta placa.' };
      return {
        ...base,
        tom: 'alerta',
        titulo: 'Sem agendamento',
        detalhe: l.situacao === SituacaoLeitura.VeiculoCadastrado ? 'Veículo cadastrado. Registre a entrada.' : 'Veículo sem cadastro. Registre a entrada.',
        // O cadastro pode estar no padrão antigo da mesma placa.
        placaEntrada: l.placaCadastro ?? l.placa,
      };
  }
}
