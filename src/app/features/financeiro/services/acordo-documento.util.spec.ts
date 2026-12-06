import { describe, expect, it } from 'vitest';
import {
  escolherPeriodoVigente,
  mapAcordoDocumento,
  validarArquivoAcordo,
} from './acordo-documento.util';

describe('acordo-documento.util', () => {
  const periodos = [
    { id: 1, dataInicio: '2025-01-01', dataFim: '2025-12-31' },
    { id: 2, dataInicio: '2026-01-01', dataFim: '2026-12-31' },
    { id: 3, dataInicio: '2027-01-01', dataFim: '2027-12-31' },
  ];

  it('escolhe o período vigente hoje', () => {
    expect(escolherPeriodoVigente(periodos, '2026-12-06')?.id).toBe(2);
  });

  it('sem vigente, escolhe o mais recente (mesma regra do backend)', () => {
    expect(escolherPeriodoVigente(periodos, '2030-01-01')?.id).toBe(3);
    expect(escolherPeriodoVigente([], '2026-12-06')).toBeNull();
  });

  it('valida extensão e tamanho antes de enviar', () => {
    expect(validarArquivoAcordo({ name: 'acordo.PDF', size: 1000 })).toBeNull();
    expect(validarArquivoAcordo({ name: 'scan.jpeg', size: 1000 })).toBeNull();
    expect(validarArquivoAcordo({ name: 'acordo.docx', size: 1000 })).toContain('PDF, JPG ou PNG');
    expect(validarArquivoAcordo({ name: 'acordo.pdf', size: 0 })).toContain('vazio');
    expect(validarArquivoAcordo({ name: 'acordo.pdf', size: 10 * 1024 * 1024 + 1 })).toContain('10 MB');
  });

  it('mapeia o documento em camelCase ou PascalCase', () => {
    const doc = mapAcordoDocumento({
      Id: 7,
      AcordoCobrancaId: 2,
      NomeArquivo: 'acordo assinado.pdf',
      ContentType: 'application/pdf',
      TamanhoBytes: 2048,
      DataCriacao: '2026-12-06T10:00:00',
      UsuarioCriacao: null,
    });
    expect(doc).toEqual({
      id: 7,
      acordoCobrancaId: 2,
      nomeArquivo: 'acordo assinado.pdf',
      contentType: 'application/pdf',
      tamanhoBytes: 2048,
      dataCriacao: '2026-12-06T10:00:00',
      usuarioCriacao: null,
    });
  });
});
