import { describe, expect, it } from 'vitest';
import {
  diasDoPeriodo,
  mapTimelineDias,
  mapTimelineSlots,
  periodoSemOcupacao,
  reservaCobreDia,
  resolverKpiJanelasDia,
  segmentosBarraSlot,
  somarAgendadosSlots,
  somarDestinacaoCifFob,
  somarDisponiveisSlots,
  somarOcupacaoDia,
  type AgendamentoTimelineSlot,
} from './agendamento-dashboard.util';
import type { JanelaSlotDisponivel } from '../../models/janela-agendamento.models';
import type { VagaReservaTransportadoraItem } from '../../models/vaga-disponibilidade.models';

function slot(
  partial: Partial<AgendamentoTimelineSlot> & Pick<AgendamentoTimelineSlot, 'disponiveis' | 'agendado'>
): AgendamentoTimelineSlot {
  return {
    key: partial.key ?? 'k',
    label: partial.label ?? '08:00 às 09:00',
    horaInicio: partial.horaInicio ?? '08:00',
    horaFim: partial.horaFim ?? '09:00',
    cadastrado: partial.cadastrado ?? 4,
    agendado: partial.agendado,
    disponiveis: partial.disponiveis,
    ocupado: partial.ocupado ?? 0,
    ocupacaoPct: partial.ocupacaoPct ?? 0,
  };
}

describe('agendamento-dashboard.util KPIs de janelas', () => {
  it('sem janelas → vagas disponíveis 0', () => {
    expect(somarDisponiveisSlots([])).toBe(0);
    expect(somarAgendadosSlots([])).toBe(0);
    expect(resolverKpiJanelasDia({ slots: [] })).toEqual({ disponiveis: 0, ocupados: 0 });
  });

  it('soma disponíveis de N janelas do mesmo dia (ex.: 4×4 = 16)', () => {
    const slots = [
      slot({ disponiveis: 4, agendado: 0 }),
      slot({ disponiveis: 4, agendado: 0 }),
      slot({ disponiveis: 4, agendado: 0 }),
      slot({ disponiveis: 4, agendado: 0 }),
    ];
    expect(somarDisponiveisSlots(slots)).toBe(16);
    expect(resolverKpiJanelasDia({ slots }).disponiveis).toBe(16);
  });

  it('preferência pelos totais do BE quando informados', () => {
    const slots = [slot({ disponiveis: 4, agendado: 1 })];
    expect(
      resolverKpiJanelasDia({
        totalDisponiveis: 12,
        totalOcupadas: 5,
        slots,
      })
    ).toEqual({ disponiveis: 12, ocupados: 5 });
  });

  it('mapTimelineSlots alimenta a mesma soma usada no card', () => {
    const api: JanelaSlotDisponivel[] = [
      {
        janelaAgendamentoId: 1,
        horaInicio: '08:00',
        horaFim: '09:00',
        capacidade: 4,
        ocupadas: 0,
        disponiveis: 4,
        viaDestinacao: false,
        label: '08:00 às 09:00',
      },
      {
        janelaAgendamentoId: 1,
        horaInicio: '09:00',
        horaFim: '10:00',
        capacidade: 4,
        ocupadas: 1,
        disponiveis: 3,
        viaDestinacao: false,
        label: '09:00 às 10:00',
      },
    ];
    const mapped = mapTimelineSlots(api);
    expect(somarDisponiveisSlots(mapped)).toBe(7);
    expect(somarAgendadosSlots(mapped)).toBe(1);
  });

  it('mapTimelineSlots separa agendado (vai chegar) de no pátio (noPatio do BE)', () => {
    const [slot] = mapTimelineSlots([
      {
        janelaAgendamentoId: 1,
        horaInicio: '08:00',
        horaFim: '09:00',
        capacidade: 10,
        ocupadas: 5,
        noPatio: 2,
        disponiveis: 5,
        viaDestinacao: false,
        label: '08:00 às 09:00',
      },
    ]);
    expect(slot.agendado).toBe(3);
    expect(slot.ocupado).toBe(2);
    expect(slot.ocupacaoPct).toBe(50);
  });
});

function reserva(
  partial: Partial<VagaReservaTransportadoraItem> &
    Pick<VagaReservaTransportadoraItem, 'quantidade' | 'dataInicio'>
): VagaReservaTransportadoraItem {
  return {
    id: partial.id ?? 1,
    transportadoraId: partial.transportadoraId ?? 10,
    transportadoraNome: partial.transportadoraNome ?? 'T',
    modalidade: partial.modalidade ?? 1,
    modalidadeLabel: partial.modalidadeLabel ?? 'Estacionamento',
    quantidade: partial.quantidade,
    dataInicio: partial.dataInicio,
    dataFim: partial.dataFim ?? null,
    periodicidade: partial.periodicidade ?? 1,
    periodicidadeLabel: partial.periodicidadeLabel ?? 'Diário',
    periodoDia: partial.periodoDia ?? null,
    periodoDiaLabel: partial.periodoDiaLabel ?? null,
    horaInicio: partial.horaInicio ?? '08:00',
    horaFim: partial.horaFim ?? '10:00',
    responsavelFaturamentoId: partial.responsavelFaturamentoId ?? null,
    responsavelFaturamentoNome: partial.responsavelFaturamentoNome ?? null,
    avulso: partial.avulso ?? false,
    transferenciaAutomaticaSaldo: partial.transferenciaAutomaticaSaldo ?? false,
    ativo: partial.ativo ?? true,
  };
}

describe('agendamento-dashboard.util barra/donut', () => {
  it('segmentosBarraSlot fecha 100% e prioriza DISP/AGEND/OCUP', () => {
    const segs = segmentosBarraSlot({
      cadastrado: 5,
      disponiveis: 4,
      agendado: 1,
      ocupado: 0,
    });
    expect(segs.pctDisponiveis + segs.pctAgendado + segs.pctOcupado).toBe(100);
    expect(segs.pctDisponiveis).toBe(80);
    expect(segs.pctAgendado).toBe(20);
    expect(segs.pctOcupado).toBe(0);
  });

  it('somarOcupacaoDia agrega slots do dia', () => {
    expect(
      somarOcupacaoDia([
        slot({ cadastrado: 5, disponiveis: 4, agendado: 1 }),
        slot({ cadastrado: 5, disponiveis: 5, agendado: 0 }),
      ])
    ).toEqual({ disponiveis: 9, agendado: 1, ocupado: 0, capacidade: 10 });
  });
});

describe('agendamento-dashboard.util CIF/FOB destinacao', () => {
  it('reservaCobreDia usa vigência aberta quando dataFim é nula', () => {
    expect(
      reservaCobreDia({ ativo: true, dataInicio: '2026-11-01', dataFim: null }, '2026-11-19')
    ).toBe(true);
    expect(
      reservaCobreDia({ ativo: true, dataInicio: '2026-11-20', dataFim: null }, '2026-11-19')
    ).toBe(false);
  });

  it('soma CIF e FOB gerais no dia (3 + 2)', () => {
    const reservas = [
      reserva({
        id: 1,
        quantidade: 3,
        dataInicio: '2026-11-19',
        dataFim: '2026-11-19',
        responsavelFaturamentoId: null,
      }),
      reserva({
        id: 2,
        quantidade: 2,
        dataInicio: '2026-11-19',
        dataFim: '2026-11-19',
        responsavelFaturamentoId: 99,
        responsavelFaturamentoNome: 'Terceiro X',
      }),
      reserva({
        id: 3,
        quantidade: 5,
        dataInicio: '2026-11-01',
        dataFim: '2026-11-18',
        ativo: true,
      }),
    ];
    expect(somarDestinacaoCifFob(reservas, { dataIso: '2026-11-19' })).toEqual({ cif: 3, fob: 2 });
  });

  it('filtra por transportadora quando informado', () => {
    const reservas = [
      reserva({
        transportadoraId: 10,
        quantidade: 3,
        dataInicio: '2026-11-19',
        dataFim: '2026-11-19',
      }),
      reserva({
        transportadoraId: 20,
        quantidade: 4,
        dataInicio: '2026-11-19',
        dataFim: '2026-11-19',
        responsavelFaturamentoId: 1,
      }),
    ];
    expect(
      somarDestinacaoCifFob(reservas, { dataIso: '2026-11-19', transportadoraId: 10 })
    ).toEqual({ cif: 3, fob: 0 });
  });
});

describe('período de vários dias', () => {
  const dia = (data: string, x = {}) => ({
    data,
    possuiJanelas: true,
    usouDestinacao: false,
    totalDisponiveis: 6,
    horariosDisponiveis: 1,
    ...x,
  });

  it('uma linha por dia, separando agendados de quem chegou', () => {
    const [a, b] = mapTimelineDias([
      dia('2026-12-28', { totalCapacidade: 10, totalOcupadas: 4, totalNoPatio: 1 }),
      dia('2026-12-29', { possuiJanelas: false, totalDisponiveis: 0 }),
    ]);
    expect(a).toMatchObject({
      dia: '2026-12-28',
      label: 'Seg, 28/12/2026',
      cadastrado: 10,
      agendado: 3,
      ocupado: 1,
      disponiveis: 6,
      ocupacaoPct: 40,
    });
    expect(b).toMatchObject({ cadastrado: 0, agendado: 0, ocupado: 0, disponiveis: 0 });
  });

  it('nenhum dia com janela resulta em lista vazia', () => {
    expect(mapTimelineDias([dia('2026-12-28', { possuiJanelas: false })])).toEqual([]);
  });

  it('reconhece a API que ainda não manda a ocupação por dia', () => {
    expect(periodoSemOcupacao([dia('2026-12-28', {})])).toBe(true);
    expect(periodoSemOcupacao([dia('2026-12-28', { totalCapacidade: 0 })])).toBe(false);
    expect(periodoSemOcupacao([])).toBe(false);
  });

  it('atravessa a virada do ano', () => {
    expect(diasDoPeriodo('2026-12-31', '2027-01-01')).toEqual(['2026-12-31', '2027-01-01']);
  });
});
