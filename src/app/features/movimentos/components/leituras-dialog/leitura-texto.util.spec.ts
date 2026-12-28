import { horaLeitura } from './leitura-texto.util';

describe('horaLeitura', () => {
  it('mostra a hora UTC no fuso do pátio, com ou sem Z', () => {
    expect(horaLeitura('2026-12-24T15:00:00', 'America/Cuiaba')).toContain('11:00:00');
    expect(horaLeitura('2026-12-24T15:00:00Z', 'America/Cuiaba')).toContain('11:00:00');
  });
});
