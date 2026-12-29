import { describe, expect, it } from 'vitest';
import { estadoCamera } from './estado-camera.util';
import type { VisionCamera } from './vision.models';

describe('estadoCamera', () => {
  const agora = Date.parse('2026-12-28T20:00:00Z');
  const camera = (x: object) =>
    ({ agenteOnline: true, conectada: true, ocrAtivo: true, tipoFonte: 2, ultimoErro: null, ultimaLeitura: null, ...x }) as VisionCamera;
  const texto = (x: object) => estadoCamera(camera(x), agora).texto;

  it('separa a conexão da leitura', () => {
    expect(texto({ ultimaLeitura: { dataHoraUtc: '2026-12-28T19:45:00' } })).toBe('Ativa');
    expect(texto({ ultimaLeitura: { dataHoraUtc: '2026-12-28T19:00:00Z' } })).toBe('Sem leitura');
    expect(texto({})).toBe('Sem leitura');
    expect(texto({ ocrAtivo: false })).toBe('Leitura desligada');
    expect(texto({ conectada: false })).toBe('Desconectada');
  });

  it('diz o motivo da desconexão', () => {
    expect(estadoCamera(camera({ agenteOnline: false }), agora).detalhe).toContain('computador da leitura');
    expect(estadoCamera(camera({ agenteOnline: false, tipoFonte: 3 }), agora).detalhe).toContain('Nenhum aparelho');
    expect(estadoCamera(camera({ conectada: false, ultimoErro: 'Senha recusada' }), agora).detalhe).toBe('Senha recusada');
  });
});
