import { SentidoCamera, SituacaoLeitura, type LeituraPlaca } from '../../../configuracoes/models/vision.models';
import type { CasoPlaca } from '../placa-lida-dialog/placa-lida.util';

export interface ProcessoLeitura {
  placa: string;
  titulo: string;
  detalhe: string;
  tom: 'info' | 'ok' | 'alerta';
  concluido: boolean;
  /** Leitura que o operador pode decidir pelo próprio painel. */
  leitura?: LeituraPlaca;
  /** Quando a leitura sozinha não diz a situação (permanência suspensa). */
  caso?: CasoPlaca;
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
      return { ...base, tom: 'info', titulo: 'Tem agendamento', detalhe: entrada ? 'Decida no aviso do início deste painel.' : 'O veículo ainda não deu entrada.', leitura: entrada ? undefined : l };
    case SituacaoLeitura.NoPatio:
      return { ...base, tom: 'ok', titulo: 'Já está no pátio', detalhe: entrada ? 'A entrada deste veículo já foi registrada.' : 'Escolha se ele vai sair ou suspender.', leitura: entrada ? undefined : l };
    default:
      if (!entrada)
        return { ...base, tom: 'alerta', titulo: 'Saída sem entrada', detalhe: 'Não há entrada registrada para esta placa.', leitura: l };
      return {
        ...base,
        tom: 'alerta',
        titulo: 'Sem agendamento',
        detalhe: l.situacao === SituacaoLeitura.VeiculoCadastrado ? 'Veículo cadastrado.' : 'Veículo sem cadastro.',
        leitura: l,
      };
  }
}
