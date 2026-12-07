import { describe, expect, it } from 'vitest';
import type { BancoDadosConexao, MigracoesBanco, ServidorBancoDados } from '../models/banco-dados-conexao.models';
import {
  conexoesPorAmbiente,
  descreverMigration,
  formatarBytes,
  historicoMigracoes,
  nivelUso,
  percentual,
  resumirMigracoes,
  resumirServidores,
  rotuloServidor,
  situacaoMigracao,
  sugerirBancoDestino,
} from './banco-dados-painel.util';

function mig(parcial: Partial<MigracoesBanco>): MigracoesBanco {
  return { nome: 'x', host: 'db', nomeBanco: 'x', ativo: true, aplicadas: 10, pendentes: [], ...parcial };
}

describe('banco-dados-painel.util', () => {
  it('formata bytes em unidades legíveis', () => {
    expect(formatarBytes(0)).toBe('0 B');
    expect(formatarBytes(512)).toBe('512 B');
    expect(formatarBytes(1536)).toBe('1,5 KB');
    expect(formatarBytes(50 * 1024 ** 3)).toBe('50,0 GB');
    expect(formatarBytes(200 * 1024 ** 3)).toBe('200 GB');
  });

  it('percentual e nível de uso', () => {
    expect(percentual(30, 0)).toBe(0);
    expect(percentual(75, 100)).toBe(75);
    expect(nivelUso(74)).toBe('ok');
    expect(nivelUso(75)).toBe('atencao');
    expect(nivelUso(90)).toBe('critico');
  });

  it('resume servidores somando bancos, disco e memória', () => {
    const s: ServidorBancoDados[] = [
      {
        host: 'db', porta: 1433, central: true, online: true, quantidadePerfis: 2,
        memoriaTotalMb: 2000, memoriaDisponivelMb: 500,
        volumes: [{ ponto: '/', totalBytes: 100, livreBytes: 40 }],
        bancos: [
          { nome: 'GtCentral', dadosMb: 10, logMb: 2, central: true },
          { nome: 'gts', dadosMb: 5, logMb: 1, central: false },
        ],
      },
      { host: 'x', porta: 14330, central: false, online: false, quantidadePerfis: 1, volumes: [], bancos: [] },
    ];
    expect(resumirServidores(s)).toEqual({
      servidores: 2, online: 1, bancos: 2, dadosMb: 15, logMb: 3,
      discoTotalBytes: 100, discoLivreBytes: 40, memoriaTotalMb: 2000, memoriaDisponivelMb: 500,
    });
    expect(rotuloServidor(s[0])).toBe('db (central)');
    expect(rotuloServidor(s[1])).toBe('x:14330');
  });

  it('classifica a situação das migrations e resume o painel', () => {
    expect(situacaoMigracao(mig({}))).toBe('em-dia');
    expect(situacaoMigracao(mig({ pendentes: ['a'] }))).toBe('pendente');
    expect(situacaoMigracao(mig({ erro: 'falhou' }))).toBe('erro');
    expect(situacaoMigracao(mig({ ativo: false, erro: 'Perfil inativo.' }))).toBe('inativo');

    const r = resumirMigracoes({
      central: mig({ pendentes: ['c1'] }),
      perfis: [mig({}), mig({ pendentes: ['a', 'b'] }), mig({ erro: 'e' })],
      totalMigrationsGts: 12,
    });
    expect(r).toEqual({ emDia: 1, pendentes: 2, erro: 1, inativos: 0, totalPendencias: 3 });
    expect(resumirMigracoes(null).totalPendencias).toBe(0);
  });

  it('descreve o id da migration', () => {
    expect(descreverMigration('20261206150000_AcordoCobrancaTerceiro')).toEqual({
      data: '06/12/2026 15:00',
      nome: 'AcordoCobrancaTerceiro',
    });
    expect(descreverMigration('Inicial')).toEqual({ data: null, nome: 'Inicial' });
  });

  it('junta o histórico de migrations dos perfis, mais recente primeiro', () => {
    const base = { ambiente: 1, host: 'db', porta: 1433, nomeBanco: 'a', migrationName: 'm', status: 3, dataCriacao: '' };
    const conexoes = [
      { id: 1, nome: 'A', migration: [{ ...base, id: 1, bancoDadosConexaoId: 1, dataUltimaAtualizacao: '2026-12-01T10:00:00' }] },
      { id: 2, nome: 'B', migration: [{ ...base, id: 2, bancoDadosConexaoId: 2, dataUltimaAtualizacao: '2026-12-05T10:00:00' }] },
    ] as unknown as BancoDadosConexao[];
    const h = historicoMigracoes(conexoes);
    expect(h.map((x) => x.perfilNome)).toEqual(['B', 'A']);
    expect(historicoMigracoes(conexoes, 1)).toHaveLength(1);
  });

  it('conta conexões por ambiente', () => {
    const c = [{ ambiente: 1 }, { ambiente: 3 }, { ambiente: 3 }] as BancoDadosConexao[];
    expect(conexoesPorAmbiente(c)).toEqual({ 1: 1, 2: 0, 3: 2 });
  });

  it('sugere o banco destino de um .bak', () => {
    expect(sugerirBancoDestino('GtCentral_prod_20261206_150000.bak')).toBe('GtCentral');
    expect(sugerirBancoDestino('loja_dev_01_20261206_150000.bak')).toBe('loja_dev_01');
    expect(sugerirBancoDestino('qualquer.bak', 'GtCentral')).toBe('GtCentral');
    expect(sugerirBancoDestino('manual.bak')).toBe('manual');
  });
});
