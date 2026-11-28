import { describe, expect, it } from 'vitest';
import type { JanelaAgendamentoDetalhe } from '../../../models/janela-agendamento.models';
import {
  agregarSlotsCapacidade,
  diaSemanaIso,
  janelaAplicaNoDia,
  slotsFromJanelaDetalhe,
} from './janela-slots-dia.util';

function detalhe(
  partial: Partial<JanelaAgendamentoDetalhe> &
    Pick<JanelaAgendamentoDetalhe, 'dataVigenciaInicio' | 'faixas' | 'vagasPorSlot'>,
): JanelaAgendamentoDetalhe {
  return {
    id: 1,
    estacionamentoId: 1,
    modalidade: 1,
    nome: 'Teste',
    descricao: '',
    dataVigenciaFim: '2026-11-29',
    ativo: true,
    granularidadeUnidade: 2,
    granularidadeValor: 30,
    periodicidades: [
      {
        tipo: 1,
        diasSemana: '',
        diaMes: null,
        mes: null,
        dataInicio: '2026-11-28',
        dataFim: '2026-11-29',
        ativo: true,
        descricao: 'Diário',
      },
    ],
    excecoes: [],
    ...partial,
  };
}

describe('janela-slots-dia.util', () => {
  it('reconhece sábado 28/11/2026', () => {
    expect(diaSemanaIso('2026-11-28')).toBe(6);
    expect(diaSemanaIso('2026-11-29')).toBe(0);
  });

  it('janela diária 28–29 aplica nos dois dias', () => {
    const j = detalhe({
      dataVigenciaInicio: '2026-11-28',
      faixas: [
        { horaInicio: '11:00', horaFim: '11:30', ordem: 1 },
        { horaInicio: '11:30', horaFim: '12:00', ordem: 2 },
      ],
      vagasPorSlot: 1,
    });
    expect(janelaAplicaNoDia(j, '2026-11-28')).toBe(true);
    expect(janelaAplicaNoDia(j, '2026-11-29')).toBe(true);
    expect(janelaAplicaNoDia(j, '2026-11-30')).toBe(false);
  });

  it('Seg–Sáb não aplica no domingo', () => {
    const j = detalhe({
      dataVigenciaInicio: '2026-11-01',
      dataVigenciaFim: '2026-12-31',
      faixas: [{ horaInicio: '06:00', horaFim: '07:00', ordem: 1 }],
      vagasPorSlot: 10,
      periodicidades: [
        {
          tipo: 2,
          diasSemana: '1,2,3,4,5,6',
          diaMes: null,
          mes: null,
          dataInicio: '2026-11-01',
          dataFim: '2026-12-31',
          ativo: true,
          descricao: 'Seg a Sáb',
        },
      ],
    });
    expect(janelaAplicaNoDia(j, '2026-11-28')).toBe(true);
    expect(janelaAplicaNoDia(j, '2026-11-29')).toBe(false);
  });

  it('monta slots a partir das faixas e soma overlap', () => {
    const j = detalhe({
      dataVigenciaInicio: '2026-11-28',
      faixas: [
        { horaInicio: '11:00', horaFim: '11:30', ordem: 1 },
        { horaInicio: '11:30', horaFim: '12:00', ordem: 2 },
      ],
      vagasPorSlot: 1,
    });
    expect(slotsFromJanelaDetalhe(j)).toEqual([
      { horaInicio: '11:00', horaFim: '11:30', capacidade: 1 },
      { horaInicio: '11:30', horaFim: '12:00', capacidade: 1 },
    ]);
    expect(
      agregarSlotsCapacidade([
        { horaInicio: '11:00', horaFim: '11:30', capacidade: 1 },
        { horaInicio: '11:00', horaFim: '11:30', capacidade: 10 },
      ]),
    ).toEqual([{ horaInicio: '11:00', horaFim: '11:30', capacidade: 11 }]);
  });
});
