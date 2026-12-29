import type { LeituraPlaca } from '../../../configuracoes/models/vision.models';
import { textoPassagem } from './passagem.util';

describe('textoPassagem', () => {
  it.each([
    [6, 1, 1, 'Automática'],
    [3, 1, 1, 'Entrada'],
    [4, 2, 2, 'Saída'],
    [7, 1, null, 'Bloqueada'],
    [4, 2, null, 'No pátio'],
    [3, 1, null, 'Agendado'],
    [5, 2, null, 'Sem entrada'],
    [1, 1, null, 'Sem agendamento'],
  ])('situação %i, sentido %i, resultado %s: %s', (situacao, sentido, resultado, selo) => {
    expect(textoPassagem({ situacao, sentido, resultado } as LeituraPlaca).selo).toBe(selo);
  });
});
