import { ENQUADRAMENTO_INICIAL, calcularRecorte, dimensaoFinal, girada, tamanhoLegivel } from './foto.util';

const FOTO = { largura: 4000, altura: 3000 };

describe('foto.util', () => {
  it('avatar: recorta o maior quadrado no centro', () => {
    expect(calcularRecorte(FOTO, ENQUADRAMENTO_INICIAL, true)).toEqual({ x: 500, y: 0, largura: 3000, altura: 3000 });
  });

  it('CNH: sem zoom, a foto inteira é mantida', () => {
    expect(calcularRecorte(FOTO, ENQUADRAMENTO_INICIAL, false)).toEqual({ x: 0, y: 0, ...FOTO });
  });

  it('o recorte nunca sai da foto, mesmo arrastando além da borda', () => {
    const r = calcularRecorte(FOTO, { giros: 0, zoom: 2, centroX: 5, centroY: -3 }, true);
    expect(r).toEqual({ x: 2500, y: 0, largura: 1500, altura: 1500 });
  });

  it('girar troca largura e altura', () => {
    expect(girada(FOTO, 1)).toEqual({ largura: 3000, altura: 4000 });
    expect(calcularRecorte(FOTO, { ...ENQUADRAMENTO_INICIAL, giros: 3 }, false)).toEqual({ x: 0, y: 0, largura: 3000, altura: 4000 });
  });

  it('reduz ao lado máximo e não amplia foto pequena', () => {
    expect(dimensaoFinal(FOTO, 1600)).toEqual({ largura: 1600, altura: 1200 });
    expect(dimensaoFinal({ largura: 300, altura: 200 }, 512)).toEqual({ largura: 300, altura: 200 });
  });

  it('mostra o tamanho em KB ou MB', () => {
    expect(tamanhoLegivel(150 * 1024)).toBe('150 KB');
    expect(tamanhoLegivel(4.8 * 1024 * 1024)).toBe('4,8 MB');
  });
});
