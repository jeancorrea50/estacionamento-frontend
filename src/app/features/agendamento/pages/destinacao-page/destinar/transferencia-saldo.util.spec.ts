import { describe, expect, it } from 'vitest';
import {
  aplicarTransferenciaSaldo,
  saldoTransferenciaUtilizavel,
} from './transferencia-saldo.util';

describe('transferencia-saldo.util', () => {
  const slots = [
    { horaInicio: '12:00', horaFim: '12:30', vagas: 2, usadas: 0 },
    { horaInicio: '12:30', horaFim: '13:00', vagas: 2, usadas: 0 },
  ];

  it('durante o 1º horário não transfere ainda', () => {
    const r = aplicarTransferenciaSaldo(slots, '12:10');
    expect(r[0]).toMatchObject({
      livresProprios: 2,
      recebido: 0,
      saldoEfetivo: 2,
      transferido: 0,
      encerrado: false,
    });
    expect(r[1]).toMatchObject({
      recebido: 0,
      saldoEfetivo: 2,
      encerrado: false,
    });
  });

  it('após o 1º horário, saldo sobra no 2º', () => {
    const r = aplicarTransferenciaSaldo(slots, '12:45');
    expect(r[0]).toMatchObject({
      encerrado: true,
      transferido: 2,
      saldoEfetivo: 2,
    });
    expect(r[1]).toMatchObject({
      recebido: 2,
      saldoEfetivo: 4,
      transferido: 0,
      encerrado: false,
    });
    expect(saldoTransferenciaUtilizavel(slots, '12:45')).toBe(4);
  });

  it('após o último horário o saldo expira', () => {
    const r = aplicarTransferenciaSaldo(slots, '16:08');
    expect(r[0].transferido).toBe(2);
    expect(r[1]).toMatchObject({
      recebido: 2,
      saldoEfetivo: 4,
      transferido: 4,
      encerrado: true,
    });
    expect(saldoTransferenciaUtilizavel(slots, '16:08')).toBe(0);
  });

  it('respeita usos no horário de origem', () => {
    const comUso = [
      { horaInicio: '12:00', horaFim: '12:30', vagas: 2, usadas: 1 },
      { horaInicio: '12:30', horaFim: '13:00', vagas: 2, usadas: 0 },
    ];
    const r = aplicarTransferenciaSaldo(comUso, '12:45');
    expect(r[0].transferido).toBe(1);
    expect(r[1].saldoEfetivo).toBe(3);
  });

  it('agendamentos acima do destinado consomem o saldo recebido', () => {
    // 12:30–13:00: 2 destinadas + 2 recebidas, 3 já agendadas → resta 1.
    const comExcedente = [
      { horaInicio: '12:00', horaFim: '12:30', vagas: 2, usadas: 0 },
      { horaInicio: '12:30', horaFim: '13:00', vagas: 2, usadas: 3 },
    ];
    const r = aplicarTransferenciaSaldo(comExcedente, '12:45');
    expect(r[1]).toMatchObject({ recebido: 2, livresProprios: 0, saldoEfetivo: 1 });
  });
});
