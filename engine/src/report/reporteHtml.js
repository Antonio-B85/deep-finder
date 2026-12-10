// Informe HTML autocontenido (CSS embebido, sin recursos externos) con botón "Imprimir / Guardar como PDF".
import { escapeHtml as e, markdownSeguro } from './markdownSeguro.js';

const CSS = `
:root { --tinta:#1f2328; --suave:#59636e; --borde:#d1d9e0; --fondo:#f6f8fa; --ok:#1a7f37; --ok-f:#dafbe1; --warn:#9a6700; --warn-f:#fff8c5; --acento:#0969da; }
* { box-sizing: border-box; }
body { margin:0; background:var(--fondo); color:var(--tinta); font:15px/1.55 "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif; }
main { max-width: 980px; margin: 0 auto; padding: 32px 24px 64px; }
header.portada { display:flex; justify-content:space-between; align-items:flex-start; gap:16px; margin-bottom:24px; }
h1 { font-size: 24px; margin: 0 0 4px; }
.subtitulo { color: var(--suave); margin: 0; word-break: break-all; }
h2 { font-size: 18px; margin: 32px 0 12px; padding-bottom: 6px; border-bottom: 1px solid var(--borde); }
h3 { font-size: 16px; margin: 20px 0 8px; } h4, h5, h6 { font-size: 15px; margin: 16px 0 6px; }
.tarjeta { background:#fff; border:1px solid var(--borde); border-radius:8px; padding:16px 20px; margin-bottom:16px; box-shadow:0 1px 2px rgba(0,0,0,.04); }
.estado { display:inline-block; font-weight:700; letter-spacing:.04em; padding:4px 12px; border-radius:999px; font-size:13px; }
.estado.COMPLETA { color:var(--ok); background:var(--ok-f); border:1px solid var(--ok); }
.estado.INCOMPLETA { color:var(--warn); background:var(--warn-f); border:1px solid var(--warn); }
.aviso { border-left: 4px solid var(--warn); background: var(--warn-f); }
dl.meta { display:grid; grid-template-columns: max-content 1fr; gap: 6px 16px; margin:0; }
dl.meta dt { color: var(--suave); } dl.meta dd { margin:0; word-break: break-all; }
.cifras { display:grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap:12px; }
.cifra { background:#fff; border:1px solid var(--borde); border-radius:8px; padding:12px 16px; }
.cifra b { display:block; font-size:22px; } .cifra span { color: var(--suave); font-size: 13px; }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
th, td { text-align:left; padding:6px 8px; border-bottom:1px solid var(--borde); vertical-align: top; }
th { color: var(--suave); font-weight:600; }
code { font-family: Consolas, "Cascadia Mono", Menlo, monospace; font-size: 13px; background: var(--fondo); padding: 1px 4px; border-radius: 4px; }
pre { font-family: Consolas, "Cascadia Mono", Menlo, monospace; font-size: 12.5px; line-height:1.45; background:#fff; border:1px solid var(--borde); border-radius:6px; padding:10px 12px; overflow-x:auto; white-space: pre-wrap; word-break: break-word; }
pre code { background: none; padding: 0; }
pre.bloque .disparadora { background: #ffebe9; display:block; font-weight:600; }
pre.bloque .num { color: var(--suave); user-select: none; }
.diagnostico h3 { color: var(--acento); }
button.imprimir { font: inherit; font-weight:600; color:#fff; background: var(--acento); border:0; border-radius:6px; padding:10px 16px; cursor:pointer; white-space:nowrap; }
button.imprimir:hover { filter: brightness(1.1); }
footer { color: var(--suave); font-size: 12px; margin-top: 40px; text-align: center; }
@page { size: A4; margin: 15mm; }
@media print {
  .no-print { display: none !important; }
  body { background: #fff; color: #000; font-size: 11pt; }
  main { max-width: none; padding: 0; }
  .tarjeta, .cifra, pre { box-shadow: none; border-color: #999; }
  .tarjeta, .cifra, pre, table, tr, .error-analizado { break-inside: avoid; page-break-inside: avoid; }
  h1, h2, h3, h4 { break-after: avoid; page-break-after: avoid; }
  pre { overflow: visible; white-space: pre-wrap; word-break: break-word; font-size: 9pt; }
  a { color: #000; text-decoration: none; }
}
`;

function bloqueHtml(error) {
  const ancho = String(Math.max(0, ...error.bloque.map((l) => l.numero))).length;
  const lineas = error.bloque.map((l) => {
    const contenido = `<span class="num">${String(l.numero).padStart(ancho)} | </span>${e(l.texto)}`;
    return l.disparadora ? `<span class="disparadora">${contenido}</span>` : `${contenido}\n`;
  });
  return `<pre class="bloque"><code>${lineas.join('')}</code></pre>`;
}

function filaMeta(etiqueta, valor) {
  return valor === undefined || valor === null || valor === '' ? '' : `<dt>${e(etiqueta)}</dt><dd>${e(valor)}</dd>`;
}

/**
 * @param {object} p
 * @param {object} p.meta { titulo, programa, rutaAplicativo, carpetaRelativa, nombreAuditoria, estadoAuditoria, fechaAuditoria, fechaAnalisis }
 * @param {Array} p.archivos [{ origen, estadoRevision, errorLectura? }]
 * @param {object} p.prompt { incluidos, omitidos, recortes }
 * @param {object} p.resultado salida de ejecutarClaude (o equivalente)
 * @param {'COMPLETA'|'INCOMPLETA'} p.estado estado final del reporte
 * @param {Array} p.motivosIncompleta razones del estado INCOMPLETA
 */
export function generarReporteHtml({ meta, archivos, prompt, resultado, estado, motivosIncompleta = [] }) {
  const errores = [...prompt.incluidos, ...prompt.omitidos].sort((a, b) => a.orden - b.orden);
  const ocurrencias = errores.reduce((t, x) => t + x.count, 0);
  const patrones = [...new Set(errores.map((x) => x.patronId))];
  const carpeta = meta.carpetaRelativa || 'RAIZ (raíz de la carpeta auditada)';
  const titulo = `Deep Finder — Diagnóstico ${meta.carpetaRelativa || 'RAIZ'}`;
  const md = resultado?.metadatos ?? {};
  const advertencias = [...(resultado?.advertencias ?? [])];

  const partes = [];
  partes.push(`<header class="portada">
  <div>
    <h1>${e(titulo)}</h1>
    <p class="subtitulo">${e(meta.programa)} · ${e(meta.rutaAplicativo)}</p>
  </div>
  <div style="text-align:right">
    <button type="button" class="imprimir no-print" onclick="window.print()">Imprimir / Guardar como PDF</button>
    <p><span class="estado ${estado}">${estado}</span></p>
  </div>
</header>`);

  if (estado === 'INCOMPLETA') {
    partes.push(`<section class="tarjeta aviso">
  <strong>Revisión INCOMPLETA.</strong>
  <ul>${motivosIncompleta.map((m) => `<li>${e(m)}</li>`).join('')}</ul>
</section>`);
  }

  partes.push(`<section class="tarjeta"><dl class="meta">
${filaMeta('Programa', meta.programa)}
${filaMeta('Ruta auditada', meta.rutaAplicativo)}
${filaMeta('Carpeta', carpeta)}
${filaMeta('Auditoría', `${meta.nombreAuditoria}${meta.estadoAuditoria ? ` (${meta.estadoAuditoria})` : ''}`)}
${filaMeta('Fecha de la auditoría', meta.fechaAuditoria)}
${filaMeta('Fecha del análisis', meta.fechaAnalisis)}
${filaMeta('Duración del análisis', resultado?.duracionMs != null ? `${(resultado.duracionMs / 1000).toFixed(1)} s` : null)}
${filaMeta('Modelo', md.modelo)}
${filaMeta('Coste estimado (USD)', md.costeUsd != null ? String(md.costeUsd) : null)}
</dl></section>`);

  partes.push(`<h2>Resumen ejecutivo</h2>
<div class="cifras">
  <div class="cifra"><b>${archivos.length}</b><span>archivos .log</span></div>
  <div class="cifra"><b>${errores.length}</b><span>errores únicos</span></div>
  <div class="cifra"><b>${ocurrencias}</b><span>ocurrencias</span></div>
  <div class="cifra"><b>${prompt.incluidos.length}</b><span>bloques enviados a Claude</span></div>
</div>
<section class="tarjeta" style="margin-top:12px">
  <table><thead><tr><th>Archivo origen</th><th>Revisión</th><th>Errores</th></tr></thead><tbody>
  ${archivos
    .map((a) => {
      const n = errores.filter((x) => x.origen === a.origen).length;
      return `<tr><td><code>${e(a.origen)}</code></td><td>${e(a.errorLectura ? `no leído: ${a.errorLectura}` : a.estadoRevision)}</td><td>${n}</td></tr>`;
    })
    .join('\n  ')}
  </tbody></table>
  <p><strong>Patrones:</strong> ${patrones.map((p) => `<code>${e(p)}</code>`).join(' ') || '—'}</p>
</section>`);

  if (prompt.recortes.length) {
    partes.push(`<h2>Recortes por límites de tamaño</h2>
<section class="tarjeta aviso"><ul>
${prompt.recortes.map((r) => `<li><code>${e(r.tipo)}</code> ${e([r.error, r.origen].filter(Boolean).join(' · '))}: ${e(r.detalle)}</li>`).join('\n')}
</ul></section>`);
  }

  partes.push('<h2>Diagnóstico de Claude</h2>');
  if (resultado?.estado === 'COMPLETA' && resultado.texto) {
    partes.push(`<section class="tarjeta diagnostico">${markdownSeguro(resultado.texto)}</section>`);
  } else {
    const detalle = [resultado?.motivo, resultado?.detalle].filter(Boolean).join(' — ');
    partes.push(`<section class="tarjeta aviso"><p><strong>No se obtuvo un diagnóstico completo.</strong>${detalle ? ` ${e(detalle)}` : ''}</p></section>`);
    if (resultado?.texto) {
      partes.push(`<section class="tarjeta"><p><strong>Respuesta parcial:</strong></p><pre>${e(resultado.texto)}</pre></section>`);
    }
  }

  if (advertencias.length) {
    partes.push(`<h2>Advertencias</h2><section class="tarjeta"><ul>
${advertencias.map((a) => `<li><code>${e(a.tipo)}</code> <pre>${e(a.detalle)}</pre></li>`).join('\n')}
</ul></section>`);
  }

  partes.push('<h2>Anexo — bloques analizados</h2>');
  for (const x of errores) {
    const omitido = prompt.omitidos.includes(x);
    partes.push(`<section class="tarjeta error-analizado">
  <h3>${e(x.id)} — <code>${e(x.origen)}</code> (#${x.n})${omitido ? ' <span class="estado INCOMPLETA">NO ENVIADO</span>' : ''}</h3>
  <p>Patrón <code>${e(x.patronId)}</code> · count ${x.count} · líneas ${e(x.lineasOcurrencia.join(', '))}${x.masOcurrencias ? ', …' : ''}${x.truncado ? ' · bloque truncado por el motor' : ''}</p>
  ${bloqueHtml(x)}
</section>`);
  }

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(titulo)}</title>
<style>${CSS}</style>
</head>
<body>
<main>
${partes.join('\n')}
<footer>Generado localmente por Deep Finder · ${e(meta.fechaAnalisis)}</footer>
</main>
</body>
</html>
`;
}
