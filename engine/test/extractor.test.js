import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import {
    CONFIG_POR_DEFECTO,
    ConfigError,
    loadConfig,
    normalizarConfig,
} from '../src/config/loadConfig.js';
import { ExtractorBloques } from '../src/extractor/blockExtractor.js';
import { AgrupadorErrores, normalizarLinea } from '../src/extractor/normalizer.js';
import { crearTmp } from './helpers.js';

function extraer(lineas, crudo = {}) {
    const cfg = normalizarConfig(crudo);
    const bloques = [];
    const ex = new ExtractorBloques({
        patrones: cfg.patronesCompilados,
        lineasContextoPrevio: cfg.motor.lineasContextoPrevio,
        maxLineasBloque: cfg.motor.maxLineasBloque,
        onBloque: (b) => bloques.push(b),
    });
    lineas.forEach((l, i) => ex.procesarLinea(l, i + 1));
    ex.finalizar();
    return bloques;
}

const textos = (bloque) => bloque.lineas.map((l) => l.texto);

test('la configuración del archivo coincide con los valores por defecto del código', async(t) => {
    const tmp = await crearTmp(t);
    const configLimpia = path.join(tmp, 'deep-finder.config.json');
    await fs.writeFile(configLimpia, JSON.stringify({ claude: { comando: 'claude' } }));
    const archivo = JSON.parse(await fs.readFile(configLimpia, 'utf8'));
    assert.deepEqual(archivo.claude, { comando: 'claude' });
    const cfg = await loadConfig(configLimpia);
    assert.equal(cfg.patronesCompilados.length, 10);
    assert.deepEqual(cfg.motor, { tamanoMaximoArchivoMB: 50, lineasContextoPrevio: 5, maxLineasBloque: 50 });
});

test('configuración inválida produce ConfigError claro', async() => {
    assert.throws(() => normalizarConfig({ patrones: [{ id: 'X', regex: '(' }] }), ConfigError);
    assert.throws(() => normalizarConfig({ motor: { maxLineasBloque: 0 } }), /maxLineasBloque/);
    assert.throws(() => normalizarConfig({ motor: { lineasContextoPrevio: -1 } }), /lineasContextoPrevio/);
    assert.throws(() => normalizarConfig({ motor: { tamanoMaximoArchivoMB: 0 } }), /tamanoMaximoArchivoMB/);
    const cfg = await loadConfig('ruta/que/no/existe.json');
    assert.equal(cfg.patronesCompilados.length, 10, 'sin archivo se usan los valores por defecto');
});

test('T10 cada patrón por defecto detecta su caso y no hay falsos positivos básicos', () => {
    const positivos = [
        ['2026-12-07 10:00:00 ERROR Database connection failed', 'ERROR'],
        ['[ERR] socket closed', 'ERR'],
        ['FATAL could not start server', 'FATAL'],
        ['CRITICAL disk almost full', 'CRITICAL'],
        ['panic: runtime error: index out of range', 'PANIC'],
        ['java.lang.NullPointerException: value is null', 'Exception'],
        ['Traceback (most recent call last):', 'Traceback'],
        ['Segmentation fault (core dumped)', 'Segmentation fault'],
        ['java.lang.OutOfMemoryError: Java heap space', 'OutOfMemoryError'],
        ['127.0.0.1 - - "GET /api HTTP/1.1" 503 12', 'HTTP 5xx'],
        ['request finished status=502', 'HTTP 5xx'],
    ];
    for (const [linea, esperado] of positivos) {
        const bloques = extraer([linea]);
        assert.equal(bloques.length, 1, `debe detectar: ${linea}`);
        assert.equal(bloques[0].patronId, esperado, linea);
    }
    const negativos = [
        'INFO 0 ERRORS found',
        'the terror of debugging',
        'error handler registered', // minúsculas: ERROR es sensible a mayúsculas
        '127.0.0.1 - - "GET / HTTP/1.1" 200 512',
        'status=200 took 503ms',
        'INFO Segmentation of users done',
    ];
    for (const linea of negativos) assert.equal(extraer([linea]).length, 0, `no debe detectar: ${linea}`);
});

test('T11 un patrón inactivo no genera bloques', () => {
    const patrones = CONFIG_POR_DEFECTO.patrones.map((p) => (p.id === 'FATAL' ? {...p, activo: false } : p));
    assert.equal(extraer(['FATAL boom'], { patrones }).length, 0);
    assert.equal(extraer(['ERROR boom'], { patrones }).length, 1);
});

test('T8 contexto previo: exactamente N líneas antes de la disparadora', () => {
    const lineas = ['uno', 'dos', 'tres', 'cuatro', 'ERROR fallo'];
    const [b] = extraer(lineas, { motor: { lineasContextoPrevio: 2 } });
    assert.deepEqual(textos(b), ['tres', 'cuatro', 'ERROR fallo']);
    assert.equal(b.indiceDisparadora, 2);
    assert.equal(b.lineaInicio, 5);
    const [sinContexto] = extraer(lineas, { motor: { lineasContextoPrevio: 0 } });
    assert.deepEqual(textos(sinContexto), ['ERROR fallo']);
});

test('T7 límite de líneas por bloque en un stack trace largo', () => {
    const stack = ['Exception in thread "main" java.lang.IllegalStateException: boom'];
    for (let i = 0; i < 150; i++) stack.push(`\tat com.app.Clase.metodo${i}(Clase.java:${i})`);
    stack.push('Caused by: java.io.IOException: disk');
    for (let i = 0; i < 48; i++) stack.push(`\tat com.app.Io.leer${i}(Io.java:${i})`);
    stack.push('INFO siguiente línea normal');
    assert.equal(stack.length, 201);

    const bloques = extraer(stack, { motor: { maxLineasBloque: 10, lineasContextoPrevio: 0 } });
    assert.equal(bloques.length, 1, 'el resto del stack trace no abre bloques nuevos');
    assert.equal(bloques[0].lineas.length, 10);
    assert.equal(bloques[0].truncado, true);

    const completo = extraer(stack, { motor: { maxLineasBloque: 500, lineasContextoPrevio: 0 } });
    assert.equal(completo[0].lineas.length, 200);
    assert.equal(completo[0].truncado, false);
});

test('stack trace: continuaciones y cierre de Traceback de Python', () => {
    const lineas = [
        'INFO previo',
        'Traceback (most recent call last):',
        '  File "app.py", line 3, in <module>',
        '    dividir()',
        'ZeroDivisionError: division by zero',
        'INFO después',
    ];
    const bloques = extraer(lineas, { motor: { lineasContextoPrevio: 1 } });
    assert.equal(bloques.length, 1);
    assert.deepEqual(textos(bloques[0]), lineas.slice(0, 5));
});

test('T9 normalización y count: recurrentes agrupados y únicos con count 1', () => {
    const lineas = [
        '2026-12-07 10:00:01 ERROR Timeout id=550e8400-e29b-41d4-a716-446655440000 after 3000ms',
        '2026-12-07 10:05:44 ERROR Timeout id=6fa459ea-ee8a-3ca4-894e-db77e160355e after 3001ms',
        '2026-12-08T11:00:00.123Z ERROR Timeout id=16fd2706-8baf-433b-82eb-8c7fada847da after 15ms',
        '2026-12-07 10:06:00 ERROR Disk /dev/sda1 is read-only',
    ];
    const agrupador = new AgrupadorErrores();
    for (const b of extraer(lineas, { motor: { lineasContextoPrevio: 0 } })) agrupador.agregar(b);
    const errores = agrupador.resultados();
    assert.equal(errores.length, 2);
    assert.equal(errores[0].count, 3);
    assert.deepEqual(errores[0].lineasOcurrencia, [1, 2, 3]);
    assert.equal(errores[1].count, 1, 'un error que ocurre una sola vez se conserva');
    assert.equal(normalizarLinea('ptr 0xDEADBEEF at 12:30:01'), 'ptr <HEX> at <HORA>');
});