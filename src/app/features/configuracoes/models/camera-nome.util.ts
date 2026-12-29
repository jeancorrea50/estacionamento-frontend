/** Mesma regra do servidor: minúsculo e sem espaço sobrando. */
export function normalizarNomeCamera(nome: string): string {
  return nome.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Aviso quando o servidor numerou a câmera porque o nome já existia. */
export function avisoNomeRepetido(informado: string, salvo: string | undefined): string | null {
  return salvo && salvo !== normalizarNomeCamera(informado)
    ? `Já existe uma câmera com esse nome. Salva como "${salvo}".`
    : null;
}
