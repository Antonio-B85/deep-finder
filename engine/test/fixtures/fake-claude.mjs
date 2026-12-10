// CLI falso que imita `claude -p --output-format json` para pruebas deterministas.
// Modo: variable FAKE_CLAUDE_MODO o argumento `--modo <modo>`.
// Sin modo (p. ej. cuando `node --test` recorre esta carpeta) termina sin hacer nada.
const i = process.argv.indexOf('--modo');
const modo = process.env.FAKE_CLAUDE_MODO || (i >= 0 ? process.argv[i + 1] : null);
if (!modo) process.exit(0);

const DIAGNOSTICO = [
  '## Resumen ejecutivo',
  '- Fallo de conexión a la base de datos (**alta** prioridad).',
  '',
  '### E1 — Conexión rechazada',
  '**Causa raíz probable:** el servicio no está disponible.',
  '**Pasos de verificación:**',
  '1. Revisar `DB_HOST`.',
  '2. Probar la conexión.',
].join('\n');

const resultado = (result, extra = {}) =>
  JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result,
    session_id: 'fake-session',
    num_turns: 1,
    total_cost_usd: 0,
    ...extra,
  });

async function leerStdin() {
  const partes = [];
  for await (const c of process.stdin) partes.push(c);
  return Buffer.concat(partes).toString('utf8');
}

const prompt = await leerStdin();
switch (modo) {
  case 'ok':
    process.stdout.write(resultado(DIAGNOSTICO));
    break;
  case 'eco':
    process.stdout.write(resultado(prompt));
    break;
  case 'args':
    process.stdout.write(resultado(JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() })));
    break;
  case 'inyeccion':
    process.stdout.write(resultado('## Resumen ejecutivo\n<script>alert(1)</script>\n- **negrita** y `codigo`'));
    break;
  case 'error':
    process.stdout.write(resultado('Límite de turnos alcanzado', { is_error: true, subtype: 'error_max_turns' }));
    break;
  case 'codigo-2':
    process.stderr.write('fallo simulado del CLI');
    process.exitCode = 2;
    break;
  case 'vacio':
    process.stdout.write(resultado(''));
    break;
  case 'no-json':
    process.stdout.write('Diagnóstico en texto plano.');
    break;
  case 'salida-enorme':
    process.stdout.write('x'.repeat(3 * 1024 * 1024));
    break;
  case 'colgado':
    process.stdout.write('salida parcial antes de colgarse');
    setInterval(() => {}, 1000);
    break;
  default:
    process.stderr.write(`modo desconocido: ${modo}`);
    process.exitCode = 3;
}
