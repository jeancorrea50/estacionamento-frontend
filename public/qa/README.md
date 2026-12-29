# Artefatos de automação (somente leitura na Central de Qualidade)

A tela **Administração > Qualidade e Testes** **não executa** testes no navegador.
Ela apenas lê estes arquivos (se existirem):

- `vitest-summary.json`: gerado a cada publicação por `.github/workflows/_deploy-vps.yml`
- `backend-summary.json`: gerado pelo deploy do `estacionamento-backend` e servido pelo gateway
- `playwright-summary.json`: manual (o e2e ainda não roda na publicação)

Se um teste falhar, a versão não é publicada.

## Formato

```json
{
  "ferramenta": "vitest",
  "geradoEm": "2026-10-26T23:00:00.000Z",
  "versao": "a1b2c3d",
  "total": 2,
  "aprovados": 2,
  "falhos": 0,
  "porArquivo": {
    "src/app/features/cadastro/utils/placa-br.spec.ts": "aprovado"
  }
}
```

Status por arquivo: `aprovado` | `falhou` | `nao_executado`.

## Como gerar na máquina local

```bash
npx ng test --watch=false --reporters=json --output-file=relatorio.json
node scripts/qa-resumo.mjs relatorio.json public/qa/vitest-summary.json
```

Não commite o resultado local: a publicação gera o dela.

Arquivos placeholder neste diretório têm `geradoEm: null` e **não** marcam casos como aprovados.
