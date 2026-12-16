import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentoVacio, normalizar, validar } from '../lib/documento.js';
import { agregarALista, cambiarEnLista, eliminarDeLista, ponerA, quitarDe, usoDe } from '../lib/listas.js';

const doc = normalizar({
  ...documentoVacio(),
  tags: [{ id: 't1', nombre: 'Regla' }, { id: 't2', nombre: 'Fuente' }],
  colores: [{ id: 'c1', nombre: 'Dudoso', color: '#3b82f6' }, { id: 'c2', nombre: 'Seguro', color: '#22a559' }],
  bloques: [{ id: 'a', tags: ['t1'], color: 'c1' }, { id: 'b' }],
  flechas: [{ id: 'f', tags: ['t1'] }],
});

test('los tags se acumulan y el color se reemplaza, en bloques y flechas a la vez', () => {
  const conTag = ponerA(doc, 'tags', 't2', ['a', 'f']);
  assert.deepEqual([conTag.bloques[0].tags, conTag.flechas[0].tags], [['t1', 't2'], ['t1', 't2']]);
  const conColor = ponerA(doc, 'colores', 'c2', ['a', 'f']);
  assert.deepEqual([conColor.bloques[0].color, conColor.flechas[0].color, conColor.bloques[1].color], ['c2', 'c2', null]);
});

test('poner lo que ya está, o quitar lo que no, no cambia nada', () => {
  assert.equal(ponerA(doc, 'tags', 't1', ['a', 'f']), doc);
  assert.equal(quitarDe(doc, 'tags', 't2', ['a']), doc);
});

test('eliminar algo de una lista lo quita de todo lo que lo lleva', () => {
  const sin = eliminarDeLista(eliminarDeLista(doc, 'tags', 't1'), 'colores', 'c1');
  assert.deepEqual([sin.bloques[0].tags, sin.bloques[0].color, sin.flechas[0].tags], [[], null, []]);
  assert.deepEqual(validar(sin), []);
});

test('no hay dos nombres iguales en una lista, ni vacíos', () => {
  assert.throws(() => agregarALista(doc, 'tags', { id: 'x', nombre: ' régla ' }), /Ya existe/);
  assert.throws(() => cambiarEnLista(doc, 'tags', 't2', { nombre: 'REGLA' }), /Ya existe/);
  assert.throws(() => agregarALista(doc, 'personas', { id: 'x', nombre: '  ' }), /Falta el nombre/);
  assert.equal(cambiarEnLista(doc, 'tags', 't1', { nombre: 'regla' }).tags[0].nombre, 'regla');
});

test('un color nuevo recibe uno que nadie usa', () => {
  assert.equal(agregarALista(doc, 'colores', { id: 'x', nombre: 'Otro' }).colores[2].color, '#f59e0b');
});

test('los focos solo se ponen a los bloques', () => {
  const con = agregarALista(doc, 'focos', { id: 'z', nombre: 'Z' });
  const puesto = ponerA(con, 'focos', 'z', ['a', 'f']);
  assert.deepEqual([puesto.bloques[0].focos, puesto.flechas], [['z'], doc.flechas]);
  assert.deepEqual([...usoDe(puesto, 'focos')], [['z', 1]]);
  assert.deepEqual(validar(eliminarDeLista(puesto, 'focos', 'z')), []);
});

test('el uso cuenta bloques y flechas', () => {
  assert.deepEqual([...usoDe(doc, 'tags')], [['t1', 2], ['t2', 0]]);
  assert.deepEqual([...usoDe(doc, 'colores')], [['c1', 1], ['c2', 0]]);
});
