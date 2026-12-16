// Búsqueda, filtros y orden. Módulo puro.

import { normalizarTexto } from './texto.js';

/** Valor de un filtro que pide lo que no tiene nada en ese campo. */
export const NINGUNO = '(ninguno)';

export const filtrosVacios = () => ({ busqueda: '', tag: '', color: '', persona: '', frase: '', conexion: '' });

export const hayFiltro = (filtros) => Object.values(filtros).some((valor) => valor.trim() !== '');

// Los bloques y las flechas no se modifican nunca: su texto vale mientras sean el mismo objeto.
const textos = new WeakMap();
function textoDe(e) {
  if (!textos.has(e)) textos.set(e, normalizarTexto(`${e.titulo ?? e.frase}\n${e.descripcion}`));
  return textos.get(e);
}

const palabrasDe = (texto) => normalizarTexto(texto).split(/\s+/).filter(Boolean);

const enLista = (lista, pedido) => pedido === '' || (pedido === NINGUNO ? lista.length === 0 : lista.includes(pedido));

/**
 * Los ids de los bloques y las flechas que cumplen todos los filtros.
 * - La búsqueda mira el título o la frase y la descripción; en una flecha,
 *   también sus dos bloques.
 * - `frase`: las flechas con esa frase y los bloques que alguna de ellas toca.
 * - `conexion`: 'sin' son los bloques sin flechas y las flechas sin bloques;
 *   'suelto', las flechas con algún extremo suelto y los bloques que tocan.
 */
export function coincidencias(doc, indice, filtros) {
  const palabras = palabrasDe(filtros.busqueda);
  const frase = normalizarTexto(filtros.frase);
  const conFrase = (f) => normalizarTexto(f.frase) === frase;
  const suelta = (f) => f.de === null || f.a === null;

  const comun = (e, texto) =>
    palabras.every((p) => texto.includes(p)) &&
    enLista(e.tags, filtros.tag) &&
    enLista(e.personas, filtros.persona) &&
    enLista(e.color === null ? [] : [e.color], filtros.color);

  const ids = new Set();
  for (const b of doc.bloques) {
    const suyas = indice.flechasDe.get(b.id);
    if (!comun(b, textoDe(b))) continue;
    if (frase !== '' && !suyas.some(conFrase)) continue;
    if (filtros.conexion === 'sin' && suyas.length > 0) continue;
    if (filtros.conexion === 'suelto' && !suyas.some(suelta)) continue;
    ids.add(b.id);
  }
  for (const f of doc.flechas) {
    const extremos = [f.de, f.a].filter((id) => id !== null).map((id) => textoDe(indice.bloques.get(id)));
    if (!comun(f, [textoDe(f), ...extremos].join('\n'))) continue;
    if (frase !== '' && !conFrase(f)) continue;
    if (filtros.conexion === 'sin' && extremos.length > 0) continue;
    if (filtros.conexion === 'suelto' && !suelta(f)) continue;
    ids.add(f.id);
  }
  return ids;
}

export const ORDENES = { reciente: 'Editados hace poco', titulo: 'Alfabético', flechas: 'Más flechas' };

/** Copia ordenada de una lista de bloques o de flechas. */
export function ordenar(lista, orden, indice) {
  const nombre = (e) => e.titulo ?? e.frase;
  const alfabetico = (a, b) => nombre(a).localeCompare(nombre(b), 'es', { sensitivity: 'base', numeric: true });
  const reciente = (a, b) => ((b.editado ?? '') > (a.editado ?? '') ? 1 : (b.editado ?? '') < (a.editado ?? '') ? -1 : 0);
  const cuantas = (e) => indice.flechasDe.get(e.id)?.length ?? 0;
  const criterio = { reciente, titulo: alfabetico, flechas: (a, b) => cuantas(b) - cuantas(a) || alfabetico(a, b) }[orden];
  return [...lista].sort(criterio);
}

/**
 * Las opciones que contienen todas las palabras, en cualquier orden y sin
 * fijarse en tildes ni mayúsculas: primero las que empiezan por lo escrito.
 * @param {{texto: string}[]} opciones
 */
export function buscarOpciones(opciones, texto) {
  const palabras = palabrasDe(texto);
  if (palabras.length === 0) return opciones;
  const entero = palabras.join(' ');
  const hallazgos = [];
  for (const opcion of opciones) {
    const suyo = normalizarTexto(opcion.texto);
    if (!palabras.every((p) => suyo.includes(p))) continue;
    hallazgos.push({ opcion, lugar: suyo === entero ? 0 : suyo.startsWith(entero) ? 1 : 2 });
  }
  return hallazgos.sort((a, b) => a.lugar - b.lugar).map(({ opcion }) => opcion);
}
