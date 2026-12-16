import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claveDeCurva, documentoVacio, normalizar, validar } from '../lib/documento.js';
import { alcanceDe, fijarPosiciones, reemplazarPosiciones, vecinosFuera } from '../lib/focos.js';
import { actualizar, crearBloque, crearFlecha, eliminar, frasesUsadas, indexar } from '../lib/grafo.js';

const AHORA = '2026-12-15T10:00:00.000Z';
const doc = normalizar({
  ...documentoVacio(),
  focos: [{ id: 'z', nombre: 'Z', posiciones: { a: { x: 10, y: 20 }, b: { x: 300, y: 20 } } }],
  bloques: [{ id: 'a', focos: ['z'] }, { id: 'b', focos: ['z'] }, { id: 'c' }],
  flechas: [
    { id: 'ab', de: 'a', a: 'b', frase: 'depende de' },
    { id: 'ac', de: 'a', a: 'c', frase: 'Depende de' },
    { id: 'aa', de: 'a', a: 'a', frase: 'contiene' },
    { id: 'sola', frase: 'depende de' },
  ],
});

test('crear, actualizar y eliminar no tocan el documento de antes', () => {
  const antes = structuredClone(doc);
  const con = crearFlecha(crearBloque(doc, { id: 'n', titulo: 'N' }, AHORA), { id: 'nf', de: 'n', frase: '  habla   de ' }, AHORA);
  assert.deepEqual(validar(con), []);
  assert.equal(con.flechas.at(-1).frase, 'habla de');
  actualizar(doc, 'a', { titulo: 'otro' }, AHORA);
  eliminar(doc, ['a']);
  assert.deepEqual(doc, antes);
});

test('actualizar anota cuándo, y sin cambios devuelve el mismo documento', () => {
  assert.equal(actualizar(doc, 'a', { titulo: 'A' }, AHORA).bloques[0].editado, AHORA);
  assert.equal(actualizar(doc, 'a', { titulo: '' }, AHORA), doc);
  assert.throws(() => actualizar(doc, 'ab', { a: 'nadie' }, AHORA), /No existe el bloque/);
});

test('al eliminar un bloque, su flecha queda suelta donde estaba él', () => {
  const sin = eliminar(doc, ['b']);
  assert.equal(sin.flechas.find((f) => f.id === 'ab').a, null);
  assert.deepEqual(sin.focos[0].posiciones, { a: { x: 10, y: 20 }, 'ab:a': { x: 300, y: 20 } });
  assert.deepEqual(validar(sin), []);
  const enTodo = fijarPosiciones(doc, null, new Map([['b', { x: 7, y: 8 }]]));
  assert.deepEqual(eliminar(enTodo, ['b']).posiciones, { 'ab:a': { x: 7, y: 8 } }, 'también en «Todo»');
});

test('la flecha que se queda sin ningún bloque se elimina; la que ya estaba sola, no', () => {
  assert.deepEqual(eliminar(doc, ['a', 'b']).flechas.map((f) => f.id), ['ac', 'sola']);
  assert.deepEqual(eliminar(eliminar(doc, ['a']), ['b']).flechas.map((f) => f.id), ['ac', 'sola']);
  assert.ok(!eliminar(doc, ['a']).flechas.some((f) => f.id === 'aa'), 'la que iba de un bloque a sí mismo también');
});

test('al conectar un extremo suelto se olvida su posición', () => {
  const conPosicion = fijarPosiciones(doc, 'z', new Map([['sola:de', { x: 1.4, y: 2.6 }]]));
  assert.deepEqual(conPosicion.focos[0].posiciones['sola:de'], { x: 1, y: 3 });
  assert.ok(!('sola:de' in actualizar(conPosicion, 'sola', { de: 'b' }, AHORA).focos[0].posiciones));
});

test('invertir una flecha no mueve su dibujo', () => {
  const suelta = crearFlecha(doc, { id: 's', de: 'a' }, AHORA);
  const puesta = fijarPosiciones(suelta, null, new Map([['s:a', { x: 5, y: 6 }], [claveDeCurva('s'), { x: 10, y: -30 }]]));
  assert.deepEqual(actualizar(puesta, 's', { de: null, a: 'a' }, AHORA).posiciones, { 's:de': { x: 5, y: 6 }, 's:curva': { x: -10, y: 30 } });
});

test('«Todo» y cada foco guardan sus posiciones por separado; ordenar olvida las de antes', () => {
  const con = fijarPosiciones(doc, null, new Map([['c', { x: 1, y: 1 }]]));
  assert.deepEqual([con.posiciones, con.focos], [{ c: { x: 1, y: 1 } }, doc.focos]);
  assert.deepEqual(Object.keys(fijarPosiciones(con, null, new Map([['a', { x: 2, y: 2 }]])).posiciones), ['c', 'a']);
  assert.deepEqual(Object.keys(reemplazarPosiciones(con, null, new Map([['a', { x: 2, y: 2 }]])).posiciones), ['a']);
  assert.throws(() => fijarPosiciones(doc, 'nadie', new Map()), /ya no existe/);
});

test('una flecha de un bloque a sí mismo cuenta una vez', () => {
  assert.deepEqual(indexar(doc).flechasDe.get('a').map((f) => f.id), ['ab', 'ac', 'aa']);
});

test('las frases se juntan sin fijarse en mayúsculas, de más a menos usadas', () => {
  assert.deepEqual(frasesUsadas(doc), [{ frase: 'depende de', veces: 3 }, { frase: 'contiene', veces: 1 }]);
});

test('en un foco se ven sus bloques y las flechas que solo tocan bloques suyos', () => {
  const con = crearFlecha(doc, { id: 'as', de: 'a' }, AHORA);
  const alcance = alcanceDe(con, 'z');
  assert.deepEqual([...alcance.bloques], ['a', 'b']);
  assert.deepEqual([...alcance.flechas], ['ab', 'aa', 'as'], 'con un extremo suelto sí; sin ningún bloque, no');
});

test('los vecinos de fuera son los bloques conectados que no están en el foco', () => {
  const indice = indexar(doc);
  assert.deepEqual(vecinosFuera(indice, 'z', 'a').map((b) => b.id), ['c']);
  assert.deepEqual([vecinosFuera(indice, 'z', 'b'), vecinosFuera(indice, 'z', 'c'), vecinosFuera(indice, null, 'a')], [[], [], []]);
});

test('sin foco se ve todo', () => {
  const alcance = alcanceDe(doc, null);
  assert.deepEqual([alcance.bloques.size, alcance.flechas.size], [3, 4]);
});
