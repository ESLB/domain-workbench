import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alternarNegrita, alternarVinetas, bloquesDeNota, continuarVineta, partesDeLinea, sangrarVinetas, textoPlanoDeNota } from '../lib/notas.js';

const normal = (texto) => ({ texto, negrita: false });
const negrita = (texto) => ({ texto, negrita: true });

/** Aplica una ayuda de escritura a un texto donde `[` y `]` marcan la selección (o `|` el cursor) y devuelve el resultado marcado igual. */
function editar(ayuda, marcado, ...resto) {
  const inicio = marcado.search(/[[|]/);
  const fin = marcado.includes('|') ? inicio : marcado.indexOf(']') - 1;
  const resultado = ayuda(marcado.replace(/[[\]|]/g, ''), inicio, fin, ...resto);
  if (resultado === null) return null;
  const { texto } = resultado;
  if (resultado.inicio === resultado.fin) return `${texto.slice(0, resultado.inicio)}|${texto.slice(resultado.inicio)}`;
  return `${texto.slice(0, resultado.inicio)}[${texto.slice(resultado.inicio, resultado.fin)}]${texto.slice(resultado.fin)}`;
}

test('nota: la negrita va entre dos asteriscos y lo demás es texto tal cual', () => {
  assert.deepEqual(partesDeLinea('Llamar a **Ana** hoy'), [normal('Llamar a '), negrita('Ana'), normal(' hoy')]);
  assert.deepEqual(partesDeLinea('**uno** y **dos**'), [negrita('uno'), normal(' y '), negrita('dos')]);
  assert.deepEqual(partesDeLinea('2 * 3 * 4 y un ** suelto'), [normal('2 * 3 * 4 y un ** suelto')]);
  assert.deepEqual(partesDeLinea('** no ** es negrita'), [normal('** no ** es negrita')], 'con espacios pegados a las marcas no cuenta');
  assert.deepEqual(partesDeLinea('<b>html</b>'), [normal('<b>html</b>')]);
  assert.deepEqual(partesDeLinea(''), []);
});

test('nota: párrafos con sus saltos de línea y listas de viñetas con subviñetas', () => {
  const nota = ['Primera línea', 'segunda **línea**', '', '- uno', '- dos', '  - dos a', '    - dos a i', '  * dos b', '- tres', 'Cierre'].join('\n');
  const item = (texto, hijos = []) => ({ partes: [normal(texto)], hijos });
  assert.deepEqual(bloquesDeNota(nota), [
    { tipo: 'parrafo', lineas: [[normal('Primera línea')], [normal('segunda '), negrita('línea')]] },
    { tipo: 'lista', items: [item('uno'), item('dos', [item('dos a', [item('dos a i')]), item('dos b')]), item('tres')] },
    { tipo: 'parrafo', lineas: [[normal('Cierre')]] },
  ]);
});

test('nota: casos límite de las viñetas', () => {
  assert.deepEqual(bloquesDeNota(''), []);
  assert.deepEqual(bloquesDeNota('  \n\n'), []);
  assert.equal(bloquesDeNota('**negrita** al empezar').at(0).tipo, 'parrafo', 'dos asteriscos no son una viñeta');
  assert.equal(bloquesDeNota('-sin espacio').at(0).tipo, 'parrafo');
  assert.equal(bloquesDeNota('- a\n\n- b').length, 2, 'una línea en blanco separa dos listas');
  const saltada = bloquesDeNota('      - muy adentro\n- arriba').at(0);
  assert.equal(saltada.items.length, 2, 'la primera viñeta siempre es de primer nivel');
  assert.deepEqual(bloquesDeNota('- a\n\t- b').at(0).items[0].hijos.length, 1, 'una tabulación vale un nivel');
});

test('nota: en texto plano se quitan las marcas y las viñetas quedan como puntos', () => {
  assert.equal(textoPlanoDeNota('**Ojo:** revisar\n- uno\n  - **dos**\n\nfin'), 'Ojo: revisar\n\n• uno\n  • dos\n\nfin');
});

test('escribir: negrita sobre la selección, sin selección y para quitarla', () => {
  assert.equal(editar(alternarNegrita, 'Llamar a [Ana] hoy'), 'Llamar a [**Ana**] hoy');
  assert.equal(editar(alternarNegrita, 'Llamar a [**Ana**] hoy'), 'Llamar a [Ana] hoy');
  assert.equal(editar(alternarNegrita, 'Llamar a **[Ana]** hoy'), 'Llamar a [Ana] hoy');
  assert.equal(editar(alternarNegrita, 'Llamar a | hoy'), 'Llamar a **|** hoy');
  assert.equal(editar(alternarNegrita, 'Llamar a[ Ana ]hoy'), 'Llamar a[ **Ana** ]hoy', 'los espacios quedan fuera de las marcas');
  assert.equal(editar(alternarNegrita, '[- uno\n- dos\n\nfin]'), '[- **uno**\n- **dos**\n\n**fin**]', 'línea a línea y después de la viñeta');
});

test('escribir: poner y quitar viñetas', () => {
  assert.equal(editar(alternarVinetas, 'un|o\ndos'), '- un|o\ndos');
  assert.equal(editar(alternarVinetas, '- un|o\ndos'), 'un|o\ndos');
  assert.equal(editar(alternarVinetas, '[uno\n\n- dos\n  tres]'), '[- uno\n\n- dos\n  - tres]', 'solo a las que no la tienen, respetando la sangría');
  assert.equal(editar(alternarVinetas, '[- uno\n  - dos]\ntres'), '[uno\n  dos]\ntres');
  assert.equal(editar(alternarVinetas, 'uno\n|'), 'uno\n- |', 'una línea vacía estrena viñeta');
  assert.equal(editar(alternarVinetas, '[uno\n]dos'), '[- uno]\ndos', 'la línea donde solo termina la selección no entra');
});

test('escribir: Intro en una viñeta abre la siguiente y en una vacía la cierra', () => {
  assert.equal(editar(continuarVineta, '- uno|'), '- uno\n- |');
  assert.equal(editar(continuarVineta, '  * uno|\nfin'), '  * uno\n  * |\nfin', 'misma sangría y misma marca');
  assert.equal(editar(continuarVineta, '- uno dos| tres'), '- uno dos\n- | tres');
  assert.equal(editar(continuarVineta, '- uno\n- |'), '- uno\n|', 'vacía de primer nivel: se quita');
  assert.equal(editar(continuarVineta, '- uno\n  - |'), '- uno\n- |', 'vacía con sangría: sube un nivel');
  assert.equal(editar(continuarVineta, 'texto| normal'), null);
  assert.equal(editar(continuarVineta, '|- uno'), null, 'antes de la viñeta, Intro es un salto normal');
});

test('escribir: sangrar y desangrar viñetas', () => {
  assert.equal(editar(sangrarVinetas, '- uno\n- do|s', 1), '- uno\n  - do|s');
  assert.equal(editar(sangrarVinetas, '- uno\n  - do|s', -1), '- uno\n- do|s');
  assert.equal(editar(sangrarVinetas, '- un|o', -1), '- un|o', 'arriba del todo no hace nada');
  assert.equal(editar(sangrarVinetas, '[- uno\ntexto\n- dos]', 1), '[  - uno\ntexto\n  - dos]', 'solo las viñetas');
  assert.equal(editar(sangrarVinetas, 'tex|to', 1), null, 'fuera de una viñeta no interviene');
});
