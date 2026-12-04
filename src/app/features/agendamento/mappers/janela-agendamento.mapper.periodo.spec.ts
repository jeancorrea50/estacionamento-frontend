import { describe, expect, it } from 'vitest';
import { mapJanelaDisponibilidadePeriodo } from './janela-agendamento.mapper';

describe('mapJanelaDisponibilidadePeriodo', () => {
  it('mapeia array e alias de totais', () => {
    expect(
      mapJanelaDisponibilidadePeriodo([
        {
          data: '2026-11-28',
          usouDestinacao: true,
          disponiveis: 3,
          horarios: 2,
          possuiJanelas: true,
        },
      ]),
    ).toEqual([
      {
        data: '2026-11-28',
        possuiJanelas: true,
        usouDestinacao: true,
        totalDisponiveis: 3,
        horariosDisponiveis: 2,
      },
    ]);
  });

  it('aceita envelope items/results', () => {
    expect(
      mapJanelaDisponibilidadePeriodo({
        items: [{ Data: '2026-11-29', UsouDestinacao: true, TotalDisponiveis: 1 }],
      }),
    ).toEqual([
      {
        data: '2026-11-29',
        possuiJanelas: false,
        usouDestinacao: true,
        totalDisponiveis: 1,
        horariosDisponiveis: 0,
      },
    ]);
  });
});
