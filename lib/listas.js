// Tags, personas, colores y focos: listas con nombre que los bloques y las
// flechas usan por su id (los focos, solo los bloques). Módulo puro: los cambios devuelven un documento nuevo
// y lanzan Error (con mensaje para mostrar) si no se pueden hacer.

import { normalizarTexto } from './texto.js';

/**
 * `campo`: dónde lo guarda un bloque o una flecha. `varios`: si puede llevar más
 * de uno. `soloBloques`: las flechas no lo llevan.
 */
export const LISTAS = {
  tags: { campo: 'tags', varios: true, uno: 'tag', titulo: 'Tags' },
  colores: { campo: 'color', varios: false, uno: 'color', titulo: 'Colores' },
  personas: { campo: 'personas', varios: true, uno: 'persona', titulo: 'Personas' },
  focos: { campo: 'focos', varios: true, uno: 'foco', titulo: 'Focos', soloBloques: true },
};

export const PALETA = ['#3b82f6', '#f59e0b', '#22a559', '#e5484d', '#8b5cf6', '#14b8a6', '#ec4899', '#f97316', '#84cc16', '#64748b'];

export const esColor = (valor) => typeof valor === 'string' && /^#[0-9a-f]{6}$/i.test(valor);

/** El primero de la paleta que nadie usa; si se usan todos, vuelve a empezar. */
export function colorSugerido(colores) {
  const usados = new Set(colores.map((c) => c.color.toLowerCase()));
  return PALETA.find((color) => !usados.has(color)) ?? PALETA[colores.length % PALETA.length];
}

export const limpiar = (texto) => (typeof texto === 'string' ? texto.trim().replace(/\s+/g, ' ') : '');

function exigirNombre(doc, lista, nombre, salvoId = null) {
  const limpio = limpiar(nombre);
  if (limpio === '') throw new Error('Falta el nombre.');
  const clave = normalizarTexto(limpio);
  if (doc[lista].some((e) => e.id !== salvoId && normalizarTexto(e.nombre) === clave)) {
    throw new Error(`Ya existe «${limpio}» en ${LISTAS[lista].titulo}.`);
  }
  return limpio;
}

function exigir(doc, lista, id) {
  const elemento = doc[lista].find((e) => e.id === id);
  if (!elemento) throw new Error(`No existe «${id}» en ${LISTAS[lista].titulo}.`);
  return elemento;
}

export function agregarALista(doc, lista, { id, nombre, color }) {
  if (doc[lista].some((e) => e.id === id)) throw new Error(`Ya existe el id «${id}».`);
  const nuevo = { id, nombre: exigirNombre(doc, lista, nombre) };
  if (lista === 'colores') nuevo.color = esColor(color) ? color.toLowerCase() : colorSugerido(doc.colores);
  if (lista === 'focos') nuevo.posiciones = {};
  return { ...doc, [lista]: [...doc[lista], nuevo] };
}

/** @param {{nombre?: string, color?: string}} cambios */
export function cambiarEnLista(doc, lista, id, cambios) {
  const actual = exigir(doc, lista, id);
  const nuevo = { ...actual };
  if ('nombre' in cambios) nuevo.nombre = exigirNombre(doc, lista, cambios.nombre, id);
  if ('color' in cambios) {
    if (!esColor(cambios.color)) throw new Error('El color debe ser como "#3b82f6".');
    nuevo.color = cambios.color.toLowerCase();
  }
  if (nuevo.nombre === actual.nombre && nuevo.color === actual.color) return doc;
  return { ...doc, [lista]: doc[lista].map((e) => (e.id === id ? nuevo : e)) };
}

const lleva = (e, { campo, varios }, id) => (varios ? e[campo].includes(id) : e[campo] === id);

function cambiarTodos(doc, { soloBloques }, cambio) {
  const aplicar = (lista) => {
    const nueva = lista.map(cambio);
    return nueva.some((e, i) => e !== lista[i]) ? nueva : lista;
  };
  const bloques = aplicar(doc.bloques);
  const flechas = soloBloques ? doc.flechas : aplicar(doc.flechas);
  return bloques === doc.bloques && flechas === doc.flechas ? doc : { ...doc, bloques, flechas };
}

/** Lo elimina de la lista y de todo lo que lo llevaba. */
export function eliminarDeLista(doc, lista, id) {
  exigir(doc, lista, id);
  const limpio = quitarDe(doc, lista, id, null);
  return { ...limpio, [lista]: doc[lista].filter((e) => e.id !== id) };
}

/**
 * Pone `id` a los bloques y flechas de `ids`. En los que solo admiten uno
 * (el color) reemplaza al que hubiera.
 */
export function ponerA(doc, lista, id, ids) {
  exigir(doc, lista, id);
  const donde = LISTAS[lista];
  const elegidos = new Set(ids);
  return cambiarTodos(doc, donde, (e) => {
    if (!elegidos.has(e.id) || lleva(e, donde, id)) return e;
    return { ...e, [donde.campo]: donde.varios ? [...e[donde.campo], id] : id };
  });
}

/** Quita `id` a los bloques y flechas de `ids`, o a todos con null. */
export function quitarDe(doc, lista, id, ids) {
  const donde = LISTAS[lista];
  const elegidos = ids && new Set(ids);
  return cambiarTodos(doc, donde, (e) => {
    if ((elegidos && !elegidos.has(e.id)) || !lleva(e, donde, id)) return e;
    return { ...e, [donde.campo]: donde.varios ? e[donde.campo].filter((x) => x !== id) : null };
  });
}

/** @returns {Map<string, number>} id → cuántos bloques y flechas lo llevan */
export function usoDe(doc, lista) {
  const { campo, varios, soloBloques } = LISTAS[lista];
  const uso = new Map(doc[lista].map((e) => [e.id, 0]));
  for (const e of soloBloques ? doc.bloques : [...doc.bloques, ...doc.flechas]) {
    for (const id of varios ? e[campo] : [e[campo]]) if (uso.has(id)) uso.set(id, uso.get(id) + 1);
  }
  return uso;
}

export const porNombre = (lista) => [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
