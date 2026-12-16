import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentoVacio, normalizar } from '../lib/documento.js';
import { NINGUNO, buscarOpciones, coincidencias, filtrosVacios, ordenar } from '../lib/filtros.js';
import { indexar } from '../lib/grafo.js';

const doc = normalizar({
  ...documentoVacio(),
  tags: [{ id: 't', nombre: 'T' }],
  bloques: [
    { id: 'prestamo', titulo: 'Préstamo', tags: ['t'], editado: '2026-01-01' },
    { id: 'multa', titulo: 'Multa', descripcion: 'por un préstamo tarde', editado: '2026-03-01' },
    { id: 'solo', titulo: 'Árbol', editado: '2026-02-01' },
  ],
  flechas: [
    { id: 'f', de: 'multa', a: 'prestamo', frase: 'Depende de' },
    { id: 'g', de: 'multa', frase: 'habla de' },
    { id: 'sola' },
  ],
});
const indice = indexar(doc);
const con = (filtros) => [...coincidencias(doc, indice, { ...filtrosVacios(), ...filtros })];

test('sin filtros coincide todo', () => {
  assert.equal(con({}).length, 6);
});

test('la búsqueda no mira tildes ni el orden, y alcanza la descripción y los bloques de una flecha', () => {
  assert.deepEqual(con({ busqueda: 'prestamo' }), ['prestamo', 'multa', 'f', 'g']);
  assert.deepEqual(con({ busqueda: 'TARDE multa' }), ['multa', 'f', 'g']);
});

test('por tag, y por no tener ninguno', () => {
  assert.deepEqual(con({ tag: 't' }), ['prestamo']);
  assert.ok(!con({ tag: NINGUNO }).includes('prestamo'));
});

test('por frase: las flechas que la llevan y los bloques que tocan', () => {
  assert.deepEqual(con({ frase: 'depende de' }), ['prestamo', 'multa', 'f']);
});

test('por conexiones: sin ninguna, y con un extremo suelto', () => {
  assert.deepEqual(con({ conexion: 'sin' }), ['solo', 'sola']);
  assert.deepEqual(con({ conexion: 'suelto' }), ['multa', 'g', 'sola']);
});

test('los tres órdenes', () => {
  const ids = (orden) => ordenar(doc.bloques, orden, indice).map((b) => b.id);
  assert.deepEqual(ids('reciente'), ['multa', 'solo', 'prestamo']);
  assert.deepEqual(ids('titulo'), ['solo', 'multa', 'prestamo']);
  assert.deepEqual(ids('flechas'), ['multa', 'prestamo', 'solo']);
});

test('en un selector va primero lo idéntico, luego lo que empieza igual', () => {
  const opciones = ['No depende de', 'Depende de ello', 'depende de'].map((texto) => ({ texto }));
  assert.deepEqual(buscarOpciones(opciones, 'depende de').map((o) => o.texto), ['depende de', 'Depende de ello', 'No depende de']);
});
