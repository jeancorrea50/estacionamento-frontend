import { SITUACOES, StatusChamado, TipoChamado } from '../../backlog/models/chamado.models';

/** Etapas que o cliente vê. As situações internas do backlog são mais detalhadas. */
export const ETAPAS = ['Recebido', 'Em análise', 'Em andamento', 'Resolvido'] as const;

export interface SituacaoCliente {
  rotulo: string;
  /** Posição em ETAPAS; -1 quando o chamado foi encerrado sem atendimento. */
  etapa: number;
  tom: 'novo' | 'andamento' | 'resolvido' | 'encerrado';
}

export function situacaoCliente(status: StatusChamado): SituacaoCliente {
  switch (status) {
    case StatusChamado.Novo:
      return { rotulo: ETAPAS[0], etapa: 0, tom: 'novo' };
    case StatusChamado.EmAnalise:
    case StatusChamado.Planejado:
      return { rotulo: ETAPAS[1], etapa: 1, tom: 'andamento' };
    case StatusChamado.EmAndamento:
    case StatusChamado.EmTeste:
      return { rotulo: ETAPAS[2], etapa: 2, tom: 'andamento' };
    case StatusChamado.Concluido:
      return { rotulo: ETAPAS[3], etapa: 3, tom: 'resolvido' };
    default:
      return { rotulo: 'Encerrado', etapa: -1, tom: 'encerrado' };
  }
}

/**
 * Histórico automático em linguagem do cliente. Null = detalhe interno (triagem, ou mudança que para
 * o cliente continua na mesma etapa).
 */
export function eventoCliente(texto: string): string | null {
  if (texto.startsWith('Triagem:')) return null;
  const mudanca = /^(.+?) → ([^.,]+)(?:, junto com o original #\d+)?\.\s*([\s\S]*)$/.exec(texto);
  if (!mudanca) return texto;
  const [de, para] = [mudanca[1], mudanca[2]].map((r) => SITUACOES.find((s) => s.rotulo === r));
  if (!de || !para) return texto;
  const [antes, depois] = [situacaoCliente(de.valor), situacaoCliente(para.valor)];
  const motivo = mudanca[3].trim();
  if (antes.rotulo === depois.rotulo) return motivo || null;
  return `${depois.rotulo}.${motivo ? ` ${motivo}` : ''}`;
}

export const ASSUNTOS: {
  tipo: TipoChamado;
  chave: string;
  icone: string;
  titulo: string;
  texto: string;
  exemplo: string;
}[] = [
  {
    tipo: TipoChamado.Bug,
    chave: 'problema',
    icone: 'build_circle',
    titulo: 'Algo não funciona',
    texto: 'Erro, tela travada ou resultado errado.',
    exemplo: 'O que você estava fazendo, o que aconteceu e o que esperava que acontecesse?',
  },
  {
    tipo: TipoChamado.Melhoria,
    chave: 'sugestao',
    icone: 'lightbulb',
    titulo: 'Tenho uma sugestão',
    texto: 'Uma ideia para facilitar o seu trabalho.',
    exemplo: 'Como funciona hoje, como você gostaria que fosse e no que isso ajudaria?',
  },
  {
    tipo: TipoChamado.Log,
    chave: 'ocorrencia',
    icone: 'edit_note',
    titulo: 'Registrar uma ocorrência',
    texto: 'Algo que aconteceu e precisa ficar anotado.',
    exemplo: 'O que aconteceu, quando e quem estava envolvido?',
  },
];
