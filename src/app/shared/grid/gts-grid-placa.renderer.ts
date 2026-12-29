import type { ICellRendererParams } from 'ag-grid-community';
import { desenharPlaca } from '../ui/placa/placa.util';

/** Largura mínima da coluna para a placa não cortar. */
export const GTS_GRID_PLACA_WIDTH = 124;

/** Célula com a placa desenhada (mesmo visual do `app-placa`). Vazia quando a linha não tem placa. */
export function gtsPlacaRenderer(p: Pick<ICellRendererParams, 'value'>): HTMLElement | string {
  const valor = String(p.value ?? '').trim();
  if (!valor || valor === '—') return valor;
  const { modelo, texto } = desenharPlaca(valor);
  const placa = document.createElement('span');
  placa.className = `gts-placa gts-placa--${modelo}`;
  if (modelo !== 'outra') {
    const pais = document.createElement('span');
    pais.className = 'gts-placa__pais';
    pais.setAttribute('aria-hidden', 'true');
    pais.appendChild(document.createElement('span')).textContent = 'BRASIL';
    placa.appendChild(pais);
  }
  const numero = document.createElement('span');
  numero.className = 'gts-placa__texto';
  numero.textContent = texto;
  placa.appendChild(numero);
  return placa;
}
