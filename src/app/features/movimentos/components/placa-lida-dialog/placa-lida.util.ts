import { DecisaoLeitura, HorarioAgendamento, type LeituraPendente } from '../../../configuracoes/models/vision.models';
import type { EntradaAgendadaPrevia, EntradaSaidaOutput } from '../../models/entrada-saida.models';

export type AcaoPlaca =
  | 'darEntrada'
  | 'mudarJanela'
  | 'registrarEntrada'
  | 'corrigirPlaca'
  | 'retornar'
  | 'registrarSaida'
  | 'suspender'
  | 'recusar'
  | 'depois';

/** Veículo na fila, com a câmera que o leu. */
export interface PendenteCamera extends LeituraPendente {
  cameraId: number;
  camera: string;
}

export interface PlacaLidaDialogData {
  pendente: PendenteCamera;
  /** Lugar na fila: "1 de 2". */
  posicao: number;
  total: number;
  timeZoneId: string | null;
  podeMudarJanela: boolean;
}

/** O que o operador escolheu. A entrada do agendado e a recusa já voltam registradas. */
export interface DecisaoPlaca {
  acao: Exclude<AcaoPlaca, 'depois' | 'mudarJanela'>;
  placa: string;
  entradaSaidaId: number | null;
  suspenso: boolean;
}

export interface OpcaoPlaca {
  acao: AcaoPlaca;
  titulo: string;
}

export interface TelaPlaca {
  titulo: string;
  resumo: string;
  /** Mensagem em destaque, quando algo impede ou exige atenção. */
  nota?: string | null;
  impedida?: boolean;
  /** O operador marca cada um antes de dar a entrada. */
  avisos: string[];
  /** A última é a principal. */
  opcoes: OpcaoPlaca[];
}

const DEPOIS: OpcaoPlaca = { acao: 'depois', titulo: 'Decidir depois' };
const RECUSAR: OpcaoPlaca = { acao: 'recusar', titulo: 'Recusar entrada' };
const CORRIGIR: OpcaoPlaca = { acao: 'corrigirPlaca', titulo: 'Corrigir placa' };
const DAR_ENTRADA: OpcaoPlaca = { acao: 'darEntrada', titulo: 'Dar entrada' };
const RETORNAR: OpcaoPlaca = { acao: 'retornar', titulo: 'Retornar ao pátio' };
const SAIR: OpcaoPlaca = { acao: 'registrarSaida', titulo: 'Registrar saída' };

/** Datas do pátio vêm na hora local dele: não converte. */
export function dataHoraPatio(local: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(local ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]} às ${m[4]}` : '—';
}

/** Situação em uma linha, para a fila. */
export function situacaoPendente(p: LeituraPendente): string {
  switch (p.decisao) {
    case DecisaoLeitura.Saida:
      return 'Já está no pátio, pronto para sair';
    case DecisaoLeitura.Retorno:
      return 'Permanência suspensa, voltando ao pátio';
    case DecisaoLeitura.EntradaSemAgendamento:
      return p.motivo || 'Sem agendamento';
    default:
      if (p.motivo) return p.motivo;
      if (p.horario === HorarioAgendamento.Antecipado) return 'Chegou antes do horário agendado';
      return p.horario === HorarioAgendamento.Atrasado
        ? 'Chegou depois do horário agendado'
        : 'Agendado para este horário';
  }
}

export function telaAgendado(p: LeituraPendente, previa: EntradaAgendadaPrevia, podeMudarJanela: boolean): TelaPlaca {
  const resumo = `Agendado para ${dataHoraPatio(p.dataHoraAgendada)}`;
  if (previa.impedimento)
    return {
      titulo: 'Entrada não liberada',
      resumo,
      nota: previa.impedimento,
      impedida: true,
      avisos: [],
      opcoes: [
        RECUSAR,
        DEPOIS,
        CORRIGIR,
        ...(podeMudarJanela ? [{ acao: 'mudarJanela', titulo: 'Mudar a janela' } as const] : []),
      ],
    };

  const opcoes = [RECUSAR, DEPOIS, CORRIGIR, DAR_ENTRADA];
  if (previa.horario === HorarioAgendamento.NoHorario)
    return { titulo: 'Agendado para agora', resumo, nota: p.motivo, avisos: previa.avisos, opcoes };

  const antes = previa.horario === HorarioAgendamento.Antecipado;
  return {
    titulo: previa.resumo || (antes ? 'Chegou antes do horário' : 'Chegou depois do horário'),
    resumo,
    avisos: previa.avisos,
    opcoes,
  };
}

export function telaSemAgendamento(p: LeituraPendente): TelaPlaca {
  return {
    titulo: 'Sem agendamento',
    resumo: 'A entrada só é gravada quando você confirmar o formulário.',
    nota: p.motivo,
    avisos: [],
    opcoes: [RECUSAR, DEPOIS, CORRIGIR, { acao: 'registrarEntrada', titulo: 'Registrar entrada' }],
  };
}

export function telaMovimento(d: EntradaSaidaOutput, retorno: boolean): TelaPlaca {
  const resumo = `Entrou em ${dataHoraPatio(d.dataHoraEntrada)}`;
  const parado = (titulo: string): TelaPlaca => ({
    titulo,
    resumo,
    nota: 'Não há nada para registrar.',
    avisos: [],
    opcoes: [{ acao: 'depois', titulo: 'Fechar' }],
  });
  if (d.finalizado) return parado('A saída já foi registrada');
  if (retorno && !d.permanenciaSuspensa) return parado('Já está no pátio');

  if (d.permanenciaSuspensa)
    return {
      titulo: retorno ? 'Permanência suspensa' : 'Saindo com a permanência suspensa',
      resumo,
      avisos: [],
      opcoes: retorno ? [DEPOIS, SAIR, RETORNAR] : [DEPOIS, RETORNAR, SAIR],
    };
  return {
    titulo: 'Já está no pátio',
    resumo,
    avisos: [],
    opcoes: [DEPOIS, { acao: 'suspender', titulo: 'Suspender' }, SAIR],
  };
}
