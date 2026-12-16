import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { crearServidor } from '../servidor/app.js';

let carpeta;
let servidor;
let base;

before(async () => {
  carpeta = await mkdtemp(path.join(os.tmpdir(), 'domain-workbench-'));
  servidor = crearServidor({ rutaDatos: path.join(carpeta, 'dominio.json') });
  await new Promise((listo) => servidor.listen(0, '127.0.0.1', listo));
  base = `http://localhost:${servidor.address().port}`;
});

after(async () => {
  servidor.closeAllConnections();
  await new Promise((listo) => servidor.close(listo));
  await rm(carpeta, { recursive: true, force: true });
});

const guardar = (doc, cabeceras = {}) => fetch(`${base}/api/datos`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...cabeceras }, body: JSON.stringify(doc) });
const subir = (nombre, cuerpo, cabeceras = {}) => fetch(`${base}/api/adjuntos?nombre=${encodeURIComponent(nombre)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', ...cabeceras }, body: cuerpo });

/** `fetch` no deja cambiar el Host ni pedir rutas con «..»: aquí sí. */
const pedir = (ruta, headers = {}) => new Promise((listo, falla) => {
  http.get({ host: '127.0.0.1', port: servidor.address().port, path: ruta, headers }, (res) => {
    res.resume();
    res.on('end', () => listo(res.statusCode));
  }).on('error', falla);
});

test('guarda, sube la revisión y rechaza una revisión vieja', async () => {
  const { doc } = await (await fetch(`${base}/api/datos`)).json();
  const nuevo = { ...doc, bloques: [{ id: 'a', titulo: 'A' }] };
  assert.equal((await guardar(nuevo)).status, 200);
  assert.equal((await guardar(nuevo)).status, 409);
  const leido = (await (await fetch(`${base}/api/datos`)).json()).doc;
  assert.equal(leido.revision, doc.revision + 1);
  assert.equal(leido.bloques[0].titulo, 'A');
});

test('rechaza datos que no cumplen el modelo', async () => {
  const { doc } = await (await fetch(`${base}/api/datos`)).json();
  assert.equal((await guardar({ ...doc, flechas: [{ id: 'f', de: 'nadie' }] })).status, 422);
});

test('rechaza otros orígenes, otros hosts y otros tipos de cuerpo', async () => {
  assert.equal((await guardar({}, { Origin: 'https://example.com' })).status, 403);
  assert.equal((await guardar({}, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await subir('a.png', 'x', { Origin: 'https://example.com' })).status, 403);
  assert.equal((await subir('a.png', 'x', { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal(await pedir('/api/datos', { Host: 'example.com' }), 403);
});

test('un adjunto se guarda con nombre propio y se lee igual', async () => {
  const contenido = Buffer.from([0, 1, 2, 250]);
  const { archivo, tamano } = await (await subir('../../foto rara.PNG', contenido)).json();
  assert.match(archivo, /^[0-9a-f-]{36}\.png$/);
  assert.equal(tamano, 4);
  assert.deepEqual(await readdir(path.join(carpeta, 'adjuntos')), [archivo]);
  const leido = await fetch(`${base}/adjuntos/${archivo}`);
  assert.equal(leido.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await leido.arrayBuffer()), contenido);
});

test('lo que podría ejecutarse se descarga en vez de abrirse', async () => {
  for (const nombre of ['x.html', 'x.svg', 'x.js', 'x']) {
    const { archivo } = await (await subir(nombre, '<script>1</script>')).json();
    const leido = await fetch(`${base}/adjuntos/${archivo}`);
    assert.equal(leido.headers.get('content-disposition'), 'attachment', nombre);
    assert.equal(leido.headers.get('content-type'), 'application/octet-stream', nombre);
  }
});

test('no se sale de sus carpetas', async () => {
  for (const ruta of ['/adjuntos/..%2fdominio.json', '/adjuntos/../dominio.json', '/lib/..%2fpackage.json', '/..%2fserver.js']) {
    assert.equal(await pedir(ruta, { Host: `localhost:${servidor.address().port}` }), 404, ruta);
  }
});
