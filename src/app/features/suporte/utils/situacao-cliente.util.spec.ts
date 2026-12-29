import { describe, expect, it } from 'vitest';

import { SITUACOES, StatusChamado } from '../../backlog/models/chamado.models';
import { destinoSuporte } from '../suporte-rotas';
import { eventoCliente, situacaoCliente } from './situacao-cliente.util';

describe('situação para o cliente', () => {
  it('toda situação interna tem um rótulo simples', () => {
    const rotulos = SITUACOES.map((s) => situacaoCliente(s.valor).rotulo);
    expect(rotulos).toEqual([
      'Recebido',
      'Em análise',
      'Em análise',
      'Em andamento',
      'Em andamento',
      'Resolvido',
      'Encerrado',
    ]);
    expect(situacaoCliente(StatusChamado.Recusado).etapa).toBe(-1);
  });

  it('traduz o histórico e esconde o que é interno', () => {
    expect(eventoCliente('Chamado registrado.')).toBe('Chamado registrado.');
    expect(eventoCliente('Triagem: responsável Ana, estimativa 4 h.')).toBeNull();
    expect(eventoCliente('Novo → Em análise.')).toBe('Em análise.');
    expect(eventoCliente('Em análise → Planejado.')).toBeNull();
    expect(eventoCliente('Em análise → Planejado. Entra em janeiro')).toBe('Entra em janeiro');
    expect(eventoCliente('Em teste → Concluído. Corrigido na v2. Obrigado!')).toBe(
      'Resolvido. Corrigido na v2. Obrigado!',
    );
    expect(eventoCliente('Novo → Concluído, junto com o original #5. Pronto')).toBe(
      'Resolvido. Pronto',
    );
  });
});

describe('destino depois do login', () => {
  it('aceita só endereço da Central', () => {
    expect(destinoSuporte('/suporte/novo?tipo=problema')).toBe('/suporte/novo?tipo=problema');
    expect(destinoSuporte('/suporte')).toBe('/suporte');
    for (const ruim of ['//mal.com', 'https://mal.com', '/suportefalso', '/app/inicio', undefined])
      expect(destinoSuporte(ruim)).toBeNull();
  });
});
