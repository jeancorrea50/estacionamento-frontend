import { formatTelefone } from '../../cadastro/directives/telefone-format.directive';
import type { ChamadoContato } from '../models/chamado.models';

const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
/** DDD e 9 dígitos começando por 9, como na API. */
const CELULAR_RE = /^[1-9][1-9]9\d{8}$/;

/** "(11) 98765-4321 · ana@empresa.com", ou vazio quando não há contato. */
export function contatoTexto(email: string | null, celular: string | null): string {
  return [celular && formatTelefone(celular), email].filter(Boolean).join(' · ');
}

/**
 * Mensagem do que falta ou está errado, ou vazio. `registrado` null = consulta sem resposta:
 * só o formato é conferido aqui, e a API decide se falta contato.
 */
export function erroContato(
  registrado: ChamadoContato | null,
  email: string,
  celular: string,
): string {
  const novoEmail = registrado?.email ? '' : email.trim();
  const novoCelular = registrado?.celular ? '' : celular.trim();
  if (novoCelular && !CELULAR_RE.test(novoCelular.replace(/\D/g, '')))
    return 'Celular inválido. Informe DDD e 9 dígitos.';
  if (novoEmail && !EMAIL_RE.test(novoEmail)) return 'E-mail inválido.';
  if (registrado && !registrado.email && !registrado.celular && !novoEmail && !novoCelular)
    return 'Informe um celular ou e-mail para contato.';
  return '';
}
