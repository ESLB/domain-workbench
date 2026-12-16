import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { documentoVacio, normalizar, validar } from '../lib/documento.js';

const con = (partes) => normalizar({ ...documentoVacio(), ...partes });
const errores = (partes) => validar(con(partes));

test('el ejemplo es válido', async () => {
  const ejemplo = JSON.parse(await readFile(new URL('../ejemplo/dominio.ejemplo.json', import.meta.url), 'utf8'));
  assert.deepEqual(validar(normalizar(ejemplo)), []);
});

test('al leer se completan los campos que faltan, sin compartirlos entre bloques', () => {
  const doc = con({ bloques: [{ id: 'a' }, { id: 'b' }], flechas: [{ id: 'f' }] });
  assert.deepEqual(validar(doc), []);
  assert.equal(doc.bloques[0].titulo, '');
  assert.notEqual(doc.bloques[0].tags, doc.bloques[1].tags);
  assert.deepEqual([doc.flechas[0].de, doc.flechas[0].a, doc.flechas[0].doble], [null, null, false]);
});

test('una flecha puede no tener bloques, pero no nombrar uno que no existe', () => {
  assert.deepEqual(errores({ flechas: [{ id: 'f' }] }), []);
  assert.match(errores({ flechas: [{ id: 'f', de: 'x' }] })[0], /no existe el bloque/);
});

test('los ids no se repiten entre bloques y flechas, ni llevan dos puntos', () => {
  assert.match(errores({ bloques: [{ id: 'a' }], flechas: [{ id: 'a' }] })[0], /repetido/);
  assert.match(errores({ bloques: [{ id: 'a:b' }] })[0], /id/);
});

test('no se aceptan tags, colores, personas ni focos que no están en su lista', () => {
  for (const campo of [{ tags: ['x'] }, { color: 'x' }, { personas: ['x'] }, { focos: ['x'] }]) {
    assert.equal(errores({ bloques: [{ id: 'a', ...campo }] }).length, 1, JSON.stringify(campo));
  }
});

test('los adjuntos: solo enlaces web, y archivos con el nombre que pone el servidor', () => {
  const adjunto = (a) => errores({ bloques: [{ id: 'b', adjuntos: [{ id: 'a', nombre: 'x', ...a }] }] }).length;
  assert.equal(adjunto({ tipo: 'enlace', url: 'https://example.com' }), 0);
  assert.equal(adjunto({ tipo: 'enlace', url: 'javascript:alert(1)' }), 1);
  assert.equal(adjunto({ tipo: 'archivo', archivo: '3f2504e0-4f89-41d3-9a0c-0305e82c3301.png' }), 0);
  assert.equal(adjunto({ tipo: 'archivo', archivo: '../dominio.json' }), 1);
});

test('al leer se olvidan las posiciones de lo que ya no existe', () => {
  const posiciones = { a: { x: 1, y: 2 }, nadie: { x: 0, y: 0 }, 'f:de': { x: 0, y: 0 }, 'f:a': { x: 5, y: 5 } };
  const doc = con({ posiciones: { 'f:curva': { x: 0, y: 9 }, 'g:curva': { x: 0, y: 9 } }, focos: [{ id: 'z', nombre: 'Z', posiciones }], bloques: [{ id: 'a' }], flechas: [{ id: 'f', de: 'a' }] });
  assert.deepEqual(Object.keys(doc.focos[0].posiciones), ['a', 'f:a']);
  assert.deepEqual(Object.keys(doc.posiciones), ['f:curva']);
  assert.equal(errores({ posiciones: { a: { x: 1 } } }).length, 1);
});

test('los focos que llevaban las flechas pasan a sus bloques', () => {
  const doc = con({
    focos: [{ id: 'z', nombre: 'Z' }],
    bloques: [{ id: 'a', focos: ['z'] }, { id: 'b' }, { id: 'c' }],
    flechas: [{ id: 'f', de: 'a', a: 'b', focos: ['z', 'borrado'] }, { id: 'g', de: 'c', focos: [] }, { id: 'h', focos: ['z'] }],
  });
  assert.deepEqual(validar(doc), []);
  assert.deepEqual(doc.bloques.map((b) => b.focos), [['z'], ['z'], []]);
  assert.ok(doc.flechas.every((f) => !('focos' in f)));
});

test('lo que no es un documento da errores, no excepciones', () => {
  for (const raro of [null, 3, [], { version: 9 }, { version: 1, bloques: 3 }, { version: 1, bloques: [null], flechas: [7], focos: [null] }]) {
    assert.ok(validar(normalizar(raro)).length > 0, JSON.stringify(raro));
  }
});
