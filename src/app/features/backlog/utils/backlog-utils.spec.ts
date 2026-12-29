import { describe, expect, it } from 'vitest';

import { NAV, flattenNav } from '../../../core/layout/shell/nav.config';
import { mascararCorpo } from '../../../core/services/api-registro.service';
import { filtroDoMes } from '../pages/backlog-relatorio-page/backlog-relatorio-page.component';
import { AmbienteChamado } from '../models/chamado.models';
import { ambienteDoHost, novoRascunho } from '../services/reportar.service';
import { formatar, markdownParaHtml } from './markdown.util';
import { tamanhoReduzido, tipoLimpo } from './midia.util';
import { telaDaUrl, telasDoSistema } from './telas-sistema.util';

describe('telas do sistema', () => {
  const telas = telasDoSistema();

  it('traz toda tela do menu, sem repetir rota', () => {
    const rotas = telas.map((t) => t.rota.toLowerCase());
    expect(new Set(rotas).size).toBe(rotas.length);
    for (const e of flattenNav(NAV)) {
      if (e.item.route) expect(rotas).toContain(e.item.route.toLowerCase());
    }
  });

  it('acha a tela mais específica da URL', () => {
    expect(telaDaUrl('/app/gerenciamento/erros?x=1', telas)?.nome).toContain('Monitor de erros');
    expect(telaDaUrl('/app/cadastro/transportadoras/convites/9', telas)?.nome).toContain(
      'Convites',
    );
    expect(telaDaUrl('/app/nao-existe', telas)).toBeNull();
  });
});

describe('relatório', () => {
  it('começa no mês atual, sem trocar o dia pelo fuso', () => {
    const f = filtroDoMes(new Date(2026, 11, 28, 23, 30));
    expect([f.dataInicial, f.dataFinal]).toEqual(['2026-12-01', '2026-12-28']);
  });
});

describe('rascunho', () => {
  const agora = Date.parse('2026-12-28T12:00:00Z');
  const chamada = (status: number, quando: string) => ({
    id: 7,
    quando,
    metodo: 'POST',
    url: '/estac/api/x',
    status,
    duracaoMs: 1,
    traceId: null,
    requisicao: null,
    resposta: null,
  });

  it('já escolhe a falha recente e sugere o título', () => {
    const r = novoRascunho(
      '/app/gerenciamento/erros',
      'gtsistema.com',
      [chamada(500, '2026-12-28T11:59:00Z')],
      agora,
    );
    expect(r.origemPayload).toBe(7);
    expect(r.titulo).toContain('Erro 500');
    expect(r.telaRota).toBe('/app/gerenciamento/erros');
  });

  it('ignora sucesso e falha antiga', () => {
    const antiga = [chamada(200, '2026-12-28T11:59:00Z'), chamada(500, '2026-12-28T10:00:00Z')];
    expect(novoRascunho('/app', 'x', antiga, agora).origemPayload).toBe('nenhum');
  });

  it('só o domínio de produção vira Produção', () => {
    expect(ambienteDoHost('gtsistema.com')).toBe(AmbienteChamado.Producao);
    expect(ambienteDoHost('gtsistema.cloud')).toBe(AmbienteChamado.Desenvolvimento);
    expect(ambienteDoHost('gtsistema.com.outro.net')).toBe(AmbienteChamado.Desenvolvimento);
  });
});

describe('texto e payload', () => {
  it('escapa HTML antes de formatar', () => {
    const html = markdownParaHtml('**a** <img src=x onerror=alert(1)>\n- um\n- dois\n\n1. x');
    expect(html).toContain('<strong>a</strong>');
    expect(html).not.toContain('<img');
    expect(html).toContain('<ul><li>um</li><li>dois</li></ul>');
    expect(html).toContain('<ol><li>x</li></ol>');
  });

  it('formata a seleção', () => {
    expect(formatar('um dois', 3, 7, 'negrito').texto).toBe('um **dois**');
    expect(formatar('a\nb', 0, 3, 'numerada').texto).toBe('1. a\n2. b');
  });

  it('mascara campos sensíveis em qualquer nível', () => {
    const texto = mascararCorpo({
      senha: 'abc',
      itens: [{ cpfMotorista: '1', id: 5 }],
      corpo: { accessToken: 'zzz' },
    })!;
    expect(texto).not.toMatch(/abc|zzz/);
    expect(texto).toContain('5');
    expect(mascararCorpo('{"password":"abc"}')).not.toContain('abc');
    expect(mascararCorpo(null)).toBeNull();
  });

  it('reduz só o que passa do limite', () => {
    expect(tamanhoReduzido(3200, 1600)).toEqual({ largura: 1600, altura: 800 });
    expect(tamanhoReduzido(800, 600)).toEqual({ largura: 800, altura: 600 });
    expect(tipoLimpo('video/webm;codecs=vp9')).toBe('video/webm');
  });
});
