import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALTO, ANCHO, completar, disponer } from '../lib/disposicion.js';
import { curvaPor, desvios, rodeo, trazar, trazarCurva } from '../lib/trazos.js';

/** Un grafo siempre igual: un grupo grande, una pareja, una flecha de un nodo a sí mismo y nodos solos. */
function grafo() {
  const nodos = Array.from({ length: 60 }, (_, i) => `n${i}`);
  const aristas = [];
  for (let i = 1; i < 45; i += 1) aristas.push({ de: `n${i}`, a: `n${(i * 7) % i}` });
  aristas.push({ de: 'n50', a: 'n51' }, { de: 'n55', a: 'n55' });
  return { nodos, aristas };
}

function encimados(posiciones) {
  const p = [...posiciones.values()];
  let cuantos = 0;
  for (let i = 0; i < p.length; i += 1) {
    for (let j = i + 1; j < p.length; j += 1) if (Math.abs(p[i].x - p[j].x) < ANCHO && Math.abs(p[i].y - p[j].y) < ALTO) cuantos += 1;
  }
  return cuantos;
}

test('el acomodo coloca todo, sin encimar y siempre igual', () => {
  const { nodos, aristas } = grafo();
  const una = disponer(nodos, aristas);
  assert.equal(una.size, nodos.length);
  assert.ok([...una.values()].every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
  assert.equal(encimados(una), 0);
  assert.deepEqual(disponer(nodos, aristas), una);
});

test('con memoria da lo mismo que sin ella', () => {
  const { nodos, aristas } = grafo();
  const memoria = new Map();
  disponer(nodos, aristas, memoria);
  const mas = [...aristas, { de: 'n50', a: 'n52' }];
  assert.deepEqual(disponer(nodos, mas, memoria), disponer(nodos, mas));
});

test('un mapa vacío no falla', () => {
  assert.equal(disponer([], []).size, 0);
  assert.equal(completar({}, [], []).size, 0);
});

test('lo colocado no se mueve, y lo nuevo cae cerca de lo que conecta', () => {
  const fijas = { a: { x: 0, y: 0 }, b: { x: 5000, y: 0 } };
  const todas = completar(fijas, ['a', 'b', 'c', 'd'], [{ de: 'b', a: 'c' }]);
  assert.deepEqual([todas.get('a'), todas.get('b')], [fijas.a, fijas.b]);
  assert.ok(Math.hypot(todas.get('c').x - 5000, todas.get('c').y) < 600);
  assert.equal(encimados(todas), 0);
});

test('la flecha va de borde a borde', () => {
  assert.equal(trazar({ x: 0, y: 0 }, { x: 400, y: 0 }).d, 'M103 0L297 0');
});

test('las flechas entre los mismos dos bloques se separan, también si van al revés', () => {
  const d = desvios([{ id: 'f', de: 'a', a: 'b' }, { id: 'g', de: 'b', a: 'a' }, { id: 'h', de: 'a', a: 'c' }]);
  const [p, q] = [{ x: 0, y: 0 }, { x: 400, y: 0 }];
  assert.notEqual(Math.sign(trazar(p, q, d.get('f')).medio.y), Math.sign(trazar(q, p, d.get('g')).medio.y));
  assert.equal(Math.abs(d.get('h')), 0);
});

test('una flecha curvada a mano pasa por donde se la llevó y sigue a sus bloques', () => {
  const [p, q, punto] = [{ x: 0, y: 0 }, { x: 600, y: 200 }, { x: 260, y: 240 }];
  const curva = curvaPor(p, q, punto);
  const cerca = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 0.01;
  assert.ok(cerca(trazarCurva(p, q, curva).medio, punto));
  const mover = ({ x, y }) => ({ x: x + 50, y: y - 90 });
  assert.ok(cerca(trazarCurva(mover(p), mover(q), curva).medio, mover(punto)));
  const girar = ({ x, y }) => ({ x: -y, y: x });
  assert.ok(cerca(trazarCurva(girar(p), girar(q), curva).medio, girar(punto)), 'al girar la flecha, la curva gira con ella');
  assert.ok(cerca(trazarCurva(q, p, { x: -curva.x, y: -curva.y }).medio, punto), 'invertida');
});

test('una curva a mano con los dos bloques en el mismo sitio no falla', () => {
  const p = { x: 10, y: 10 };
  assert.ok(!trazarCurva(p, p, curvaPor(p, p, { x: 10, y: 90 })).d.includes('NaN'));
  assert.ok(!trazarCurva(p, p, { x: 0, y: 0 }).d.includes('NaN'));
});

test('una flecha rodea el bloque que tiene en medio', () => {
  const [p, q] = [{ x: 0, y: 0 }, { x: 800, y: 0 }];
  assert.equal(rodeo(p, q, [{ x: 400, y: 300 }]), 0);
  assert.ok(Math.abs(rodeo(p, q, [{ x: 400, y: 0 }])) > ALTO / 2);
});
