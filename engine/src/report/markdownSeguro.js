// Subconjunto de Markdown → HTML. Todo el texto se escapa antes de dar formato: nunca pasa HTML crudo.

const ENTIDADES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, (c) => ENTIDADES[c]);
}

/** Formato en línea sobre texto YA escapado: `código`, **negrita**, *cursiva*. */
function enLinea(escapado) {
  const codigos = [];
  let s = escapado.replace(/`([^`]+)`/g, (_, c) => {
    codigos.push(c);
    return `\u0000${codigos.length - 1}\u0000`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codigos[Number(i)]}</code>`);
}

/**
 * Convierte Markdown básico (encabezados, listas, bloques de código, párrafos, negrita, cursiva,
 * código en línea) a HTML seguro. Los encabezados `#`/`##` se degradan a `<h3>`/`<h4>` para no
 * competir con la estructura del informe.
 */
export function markdownSeguro(md) {
  const lineas = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  let parrafo = [];
  let lista = null; // 'ul' | 'ol'
  let codigo = null;

  const cerrarParrafo = () => {
    if (parrafo.length) html.push(`<p>${parrafo.map((l) => enLinea(escapeHtml(l))).join('<br>')}</p>`);
    parrafo = [];
  };
  const cerrarLista = () => {
    if (lista) html.push(`</${lista}>`);
    lista = null;
  };

  for (const linea of lineas) {
    if (codigo !== null) {
      if (/^\s*```/.test(linea)) {
        html.push(`<pre class="codigo"><code>${escapeHtml(codigo.join('\n'))}</code></pre>`);
        codigo = null;
      } else codigo.push(linea);
      continue;
    }
    if (/^\s*```/.test(linea)) {
      cerrarParrafo();
      cerrarLista();
      codigo = [];
      continue;
    }
    const h = /^(#{1,6})\s+(.*?)\s*#*$/.exec(linea);
    if (h) {
      cerrarParrafo();
      cerrarLista();
      const nivel = Math.min(6, Math.max(3, h[1].length + 1));
      html.push(`<h${nivel}>${enLinea(escapeHtml(h[2]))}</h${nivel}>`);
      continue;
    }
    const li = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(linea);
    if (li) {
      cerrarParrafo();
      const tipo = li[1] ? 'ul' : 'ol';
      if (lista !== tipo) {
        cerrarLista();
        html.push(`<${tipo}>`);
        lista = tipo;
      }
      html.push(`<li>${enLinea(escapeHtml(li[3]))}</li>`);
      continue;
    }
    if (!linea.trim()) {
      cerrarParrafo();
      cerrarLista();
      continue;
    }
    cerrarLista();
    parrafo.push(linea);
  }
  if (codigo !== null) html.push(`<pre class="codigo"><code>${escapeHtml(codigo.join('\n'))}</code></pre>`);
  cerrarParrafo();
  cerrarLista();
  return html.join('\n');
}
