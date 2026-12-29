// Resume o relatório JSON do Vitest no formato lido pela tela Qualidade e Testes (public/qa/vitest-summary.json).
// Uso: node scripts/qa-resumo.mjs relatorio.json public/qa/vitest-summary.json
import { readFileSync, writeFileSync } from 'node:fs';

const [entrada, saida] = process.argv.slice(2);
const r = JSON.parse(readFileSync(entrada, 'utf8'));

const porArquivo = {};
for (const arquivo of r.testResults) {
  const nome = arquivo.name.replace(/\\/g, '/').replace(/^.*?\/(?=src\/app\/)/, '');
  const situacoes = arquivo.assertionResults.map((a) => a.status);
  porArquivo[nome] =
    arquivo.status === 'failed' || situacoes.includes('failed')
      ? 'falhou'
      : situacoes.length && situacoes.every((s) => s === 'passed')
        ? 'aprovado'
        : 'nao_executado';
}

writeFileSync(
  saida,
  JSON.stringify(
    {
      ferramenta: 'vitest',
      geradoEm: new Date().toISOString(),
      versao: (process.env.GITHUB_SHA ?? 'local').slice(0, 7),
      total: r.numTotalTests,
      aprovados: r.numPassedTests,
      falhos: r.numFailedTests,
      porArquivo,
    },
    null,
    2,
  ) + '\n',
);
