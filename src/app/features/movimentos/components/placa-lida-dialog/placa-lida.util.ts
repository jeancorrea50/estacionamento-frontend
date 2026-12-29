import {
  HorarioAgendamento,
  SentidoCamera,
  SituacaoLeitura,
  type LeituraAgendada,
  type LeituraPlaca,
} from '../../../configuracoes/models/vision.models';
import type { EntradaAgendadaPrevia, EntradaSaidaOutput } from '../../models/entrada-saida.models';

export type CasoPlaca = 'agendado' | 'semAgendamento' | 'suspenso' | 'saida' | 'semEntrada';
export type AcaoPlaca =
  | 'darEntrada'
  | 'mudarJanela'
  | 'registrarEntrada'
  | 'corrigirPlaca'
  | 'retornar'
  | 'registrarSaida'
  | 'suspender'
  | 'procurarPatio'
  | 'depois';

export interface PlacaLidaDialogData {
  caso: CasoPlaca;
  placa: string;
  cameraId: number;
  /** Null: placa que veio da lista de agendados, sem a leitura; usa a foto mais recente dela. */
  leituraId: number | null;
  /** Placa do cadastro, quando difere da lida (padrão antigo da mesma placa). */
  placaCadastro: string | null;
  entradaSaidaId: number | null;
  veiculoCadastrado: boolean;
  /** Lido na saída, mas o agendamento ainda não virou entrada. */
  soAgendado: boolean;
  agendado: LeituraAgendada | null;
  podeMudarJanela: boolean;
}

/** O que o operador escolheu. A entrada do agendado já volta registrada. */
export interface DecisaoPlaca {
  acao: Exclude<AcaoPlaca, 'depois' | 'mudarJanela'>;
  placa: string;
  entradaSaidaId: number | null;
  suspenso: boolean;
}

export interface OpcaoPlaca {
  acao: AcaoPlaca;
  titulo: string;
  efeito: string;
}

export interface TelaPlaca {
  tom: 'ok' | 'alerta' | 'erro' | 'info';
  icone: string;
  titulo: string;
  resumo: string;
  /** Mensagem em destaque, quando algo impede ou exige atenção. */
  nota?: string | null;
  avisos: string[];
  opcoes: OpcaoPlaca[];
  passos: string[];
  detalhe: string;
}

const CONFERIR = 'Confira a placa na foto.';
const CANCELA = 'A cancela não abre sozinha: abra como hoje.';
const DEPOIS: OpcaoPlaca = { acao: 'depois', titulo: 'Decidir depois', efeito: 'Nada é registrado.' };
const NAO_REGISTRAR: OpcaoPlaca = {
  acao: 'depois',
  titulo: 'Não registrar',
  efeito: 'A leitura continua em Últimos registros.',
};
const RETORNAR: OpcaoPlaca = { acao: 'retornar', titulo: 'Retornar ao pátio', efeito: 'O tempo volta a contar agora.' };

/** Null: a leitura não pede decisão (entrada automática) ou depende do movimento (já está no pátio). */
export function casoDaLeitura(l: LeituraPlaca): CasoPlaca | null {
  if (l.situacao === SituacaoLeitura.EntradaAutomatica) return null;
  if (l.sentido === SentidoCamera.Saida)
    return l.situacao === SituacaoLeitura.NoPatio ? 'saida' : 'semEntrada';
  if (l.situacao === SituacaoLeitura.NoPatio) return null;
  return l.situacao === SituacaoLeitura.Agendado ? 'agendado' : 'semAgendamento';
}

/** Datas do pátio vêm na hora local dele: não converte. */
export function dataHoraPatio(local: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(local ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]} às ${m[4]}` : '—';
}

export function telaAgendado(a: LeituraAgendada, previa: EntradaAgendadaPrevia, podeMudarJanela: boolean): TelaPlaca {
  const base = {
    resumo: `${a.motorista || 'Motorista não informado'}, agendado para ${dataHoraPatio(a.dataHoraAgendada)}`,
    avisos: [],
    detalhe: `Transportadora: ${a.transportadora || 'não informada'}. ${CANCELA}`,
  };
  if (previa.impedimento)
    return {
      ...base,
      tom: 'erro',
      icone: 'block',
      titulo: 'Entrada não liberada',
      nota: previa.impedimento,
      opcoes: [
        ...(podeMudarJanela
          ? [{ acao: 'mudarJanela', titulo: 'Mudar a janela', efeito: 'Abre as janelas de agendamento.' } as const]
          : []),
        { ...DEPOIS, efeito: 'O agendamento continua valendo.' },
      ],
      passos: ['Avise o motorista.', 'Mude a janela ou espere o próximo horário com vaga.', 'Volte a esta placa no painel.'],
    };

  const darEntrada = {
    acao: 'darEntrada',
    titulo: 'Dar entrada',
    efeito: 'Entra agora e o tempo começa a contar.',
  } as const;
  if (previa.horario === HorarioAgendamento.NoHorario)
    return {
      ...base,
      tom: 'ok',
      icone: 'event_available',
      titulo: 'Agendado para agora',
      nota: a.motivo,
      opcoes: [darEntrada, DEPOIS],
      passos: [CONFERIR, 'Confira o motorista.', 'Clique em Dar entrada.'],
    };

  const antes = previa.horario === HorarioAgendamento.Antecipado;
  return {
    ...base,
    tom: 'alerta',
    icone: 'schedule',
    titulo: previa.resumo || (antes ? 'Chegou antes do horário' : 'Chegou depois do horário'),
    avisos: previa.avisos,
    opcoes: [darEntrada, { ...DEPOIS, efeito: 'Nada é registrado e o agendamento continua valendo.' }],
    passos: [CONFERIR, 'Toque em cada aviso.', 'Clique em Dar entrada.'],
  };
}

export function telaSemAgendamento(cadastrado: boolean): TelaPlaca {
  return {
    tom: 'alerta',
    icone: 'event_busy',
    titulo: 'Sem agendamento',
    resumo: cadastrado ? 'Veículo cadastrado' : 'Veículo sem cadastro',
    avisos: [],
    opcoes: [
      { acao: 'registrarEntrada', titulo: 'Registrar entrada', efeito: 'Abre o formulário com a placa preenchida.' },
      { acao: 'corrigirPlaca', titulo: 'Corrigir a placa', efeito: 'Abre o formulário para digitar a placa certa.' },
      NAO_REGISTRAR,
    ],
    passos: [CONFERIR, 'Clique em Registrar entrada.', 'Complete CPF e motorista e confirme.'],
    detalhe: `A entrada só é gravada quando você confirmar o formulário. ${CANCELA}`,
  };
}

export function telaSemEntrada(soAgendado: boolean): TelaPlaca {
  return {
    tom: 'erro',
    icone: 'error',
    titulo: 'Sem entrada registrada',
    resumo: soAgendado ? 'Tem agendamento, mas não deu entrada' : 'Não está no pátio',
    avisos: [],
    opcoes: [
      { acao: 'procurarPatio', titulo: 'Procurar no pátio', efeito: 'Abre a lista de veículos do pátio.' },
      NAO_REGISTRAR,
    ],
    passos: ['Confira se a placa foi lida certo.', 'Procure o veículo na lista.', 'Se não achar, fale com o responsável.'],
    detalhe: 'Nada é registrado até você escolher um veículo.',
  };
}

export function telaMovimento(caso: 'suspenso' | 'saida', d: EntradaSaidaOutput): TelaPlaca {
  const motorista = Array.isArray(d.motorista) ? d.motorista[0] : d.motorista;
  const nome = String(motorista?.pessoaFisica?.['nome'] ?? '').trim();
  const base = {
    resumo: `${nome ? `${nome}, entrou` : 'Entrou'} em ${dataHoraPatio(d.dataHoraEntrada)}`,
    avisos: [],
  };
  const parado = (titulo: string): TelaPlaca => ({
    ...base,
    tom: 'info',
    icone: 'info',
    titulo,
    opcoes: [{ acao: 'depois', titulo: 'Fechar', efeito: 'Não há nada para registrar.' }],
    passos: [],
    detalhe: '',
  });
  if (d.finalizado) return parado('A saída já foi registrada');

  if (caso === 'suspenso') {
    if (!d.permanenciaSuspensa) return parado('Já está no pátio');
    return {
      ...base,
      tom: 'alerta',
      icone: 'pause_circle',
      titulo: 'Permanência suspensa',
      opcoes: [RETORNAR, { ...DEPOIS, efeito: 'A permanência continua suspensa.' }],
      passos: [CONFERIR, 'Clique em Retornar ao pátio.'],
      detalhe: `Não é criada outra entrada. ${CANCELA}`,
    };
  }

  return {
    ...base,
    tom: d.permanenciaSuspensa ? 'alerta' : 'ok',
    icone: d.permanenciaSuspensa ? 'pause_circle' : 'logout',
    titulo: d.permanenciaSuspensa ? 'Saindo com a permanência suspensa' : 'Pronto para sair',
    opcoes: [
      { acao: 'registrarSaida', titulo: 'Registrar saída', efeito: 'Mostra o tempo e o valor para você confirmar.' },
      d.permanenciaSuspensa
        ? RETORNAR
        : { acao: 'suspender', titulo: 'Suspender', efeito: 'Sai por um tempo e volta depois. O tempo para de contar.' },
      { ...DEPOIS, efeito: d.permanenciaSuspensa ? 'Continua suspenso.' : 'Continua no pátio e o tempo segue contando.' },
    ],
    passos: [CONFERIR, 'Clique em Registrar saída.', 'Confira o tempo e o valor e confirme.'],
    detalhe: CANCELA,
  };
}
