import { listarTodosCasosQualidade } from '../data/qualidade-inventario.data';
import type { QualidadeArtefatoSuite } from '../models/qualidade.models';
import { statusDeArtefato, statusEfetivo } from './qualidade-catalog.service';

const suite = (porArquivo: QualidadeArtefatoSuite['porArquivo']): QualidadeArtefatoSuite => ({
  ferramenta: 'vitest',
  geradoEm: '2026-12-28T12:00:00Z',
  total: 1,
  aprovados: 1,
  falhos: 0,
  porArquivo,
});

describe('resultado dos testes na Central de Qualidade', () => {
  it('junta telas e servidor: só aprova quando todos os testes do caso passaram', () => {
    const telas = suite({ 'src/a.spec.ts': 'aprovado' });
    const servidor = suite({ 'backend/ATests': 'aprovado', 'backend/BTests': 'nao_executado' });
    expect(statusDeArtefato(['src/a.spec.ts', 'backend/ATests'], [telas, servidor])).toBe('aprovado');
    expect(statusDeArtefato(['src/a.spec.ts', 'backend/BTests'], [telas, servidor])).toBe('nao_executado');
    expect(statusDeArtefato(['src/a.spec.ts', 'backend/Sumiu'], [telas, servidor])).toBe('nao_executado');
    expect(statusDeArtefato(['backend/Sumiu'], [telas, servidor])).toBeNull();
    expect(statusDeArtefato([], [telas, servidor])).toBeNull();
  });

  it('uma falha basta para o caso falhar', () => {
    const s = suite({ 'src/a.spec.ts': 'aprovado', 'src/b.spec.ts': 'falhou' });
    expect(statusDeArtefato(['src/a.spec.ts', 'src/b.spec.ts'], [s])).toBe('falhou');
  });

  it('falha da publicação aparece mesmo com aprovação manual antiga', () => {
    expect(statusEfetivo('aprovado', 'falhou', 'automatizado')).toBe('falhou');
    expect(statusEfetivo('bloqueado', 'aprovado', 'automatizado')).toBe('bloqueado');
    expect(statusEfetivo(undefined, 'aprovado', 'automatizado')).toBe('aprovado');
    expect(statusEfetivo(undefined, null, 'sem_cobertura')).toBe('nao_automatizado');
  });

  it('as áreas priorizadas têm caso crítico automatizado', () => {
    const criticos = listarTodosCasosQualidade()
      .map((c) => c.caso)
      .filter((c) => c.id.startsWith('CRIT-'));
    expect(criticos.map((c) => c.id.split('-')[1]).sort()).toEqual(
      ['AG', 'AUTH', 'ES', 'EXC', 'FAT', 'OCR', 'VAGA'],
    );
    expect(criticos.every((c) => c.severidade === 'critica' && c.automacaoSpecPaths?.length)).toBe(true);
  });
});
