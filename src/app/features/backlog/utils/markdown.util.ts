const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function linha(texto: string): string {
  return texto
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
}

/**
 * Markdown do editor (negrito, itálico, código, títulos e listas) → HTML. Escapa tudo antes de
 * formatar; o Angular ainda sanitiza o resultado no [innerHTML].
 */
export function markdownParaHtml(texto: string): string {
  const saida: string[] = [];
  let lista: 'ul' | 'ol' | null = null;
  const fecharLista = () => {
    if (lista) saida.push(`</${lista}>`);
    lista = null;
  };

  for (const bruta of texto.replace(/[&<>"']/g, (c) => ESCAPES[c]).split(/\r?\n/)) {
    const item = /^\s*(?:([-*])|\d+\.)\s+(.*)$/.exec(bruta);
    if (item) {
      const tipo = item[1] ? 'ul' : 'ol';
      if (lista !== tipo) {
        fecharLista();
        saida.push(`<${tipo}>`);
        lista = tipo;
      }
      saida.push(`<li>${linha(item[2])}</li>`);
      continue;
    }
    fecharLista();
    const titulo = /^#{1,3}\s+(.*)$/.exec(bruta);
    if (titulo) saida.push(`<h4>${linha(titulo[1])}</h4>`);
    else if (bruta.trim()) saida.push(`<p>${linha(bruta)}</p>`);
  }
  fecharLista();
  return saida.join('');
}

export type Formato = 'negrito' | 'italico' | 'codigo' | 'titulo' | 'lista' | 'numerada';

/** Aplica o formato na seleção e devolve o texto novo com a seleção reposicionada. */
export function formatar(
  texto: string,
  inicio: number,
  fim: number,
  formato: Formato,
): { texto: string; inicio: number; fim: number } {
  const marca = { negrito: '**', italico: '*', codigo: '`' }[formato as 'negrito'];
  if (marca) {
    const trecho = texto.slice(inicio, fim) || 'texto';
    return {
      texto: texto.slice(0, inicio) + marca + trecho + marca + texto.slice(fim),
      inicio: inicio + marca.length,
      fim: inicio + marca.length + trecho.length,
    };
  }
  const comeco = texto.lastIndexOf('\n', inicio - 1) + 1;
  const quebra = texto.indexOf('\n', fim);
  const final = quebra < 0 ? texto.length : quebra;
  const novo = texto
    .slice(comeco, final)
    .split('\n')
    .map((l, i) => (formato === 'titulo' ? '### ' : formato === 'lista' ? '- ' : `${i + 1}. `) + l)
    .join('\n');
  return {
    texto: texto.slice(0, comeco) + novo + texto.slice(final),
    inicio: comeco + novo.length,
    fim: comeco + novo.length,
  };
}
