// Bloques y flechas. Módulo puro: los cambios devuelven un documento nuevo y
// lanzan Error (con mensaje para mostrar) si no se pueden hacer.

import { BLOQUE_NUEVO, FLECHA_NUEVA, cambiarPosiciones, claveDeCurva, claveDeExtremo, podarPosiciones } from './documento.js';
import { limpiar } from './listas.js';
import { normalizarTexto } from './texto.js';

export const nuevoId = (prefijo) => `${prefijo}-${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;

/**
 * @returns {{bloques: Map<string, object>, flechas: Map<string, object>, flechasDe: Map<string, object[]>}}
 *   `flechasDe`: id de bloque → las flechas que lo tocan, cada una una vez
 */
export function indexar(doc) {
  const bloques = new Map(doc.bloques.map((b) => [b.id, b]));
  const flechas = new Map(doc.flechas.map((f) => [f.id, f]));
  const flechasDe = new Map(doc.bloques.map((b) => [b.id, []]));
  for (const f of doc.flechas) {
    for (const id of new Set([f.de, f.a])) if (id !== null) flechasDe.get(id).push(f);
  }
  return { bloques, flechas, flechasDe };
}

export function crearBloque(doc, datos, ahora) {
  const bloque = { id: datos.id, ...structuredClone(BLOQUE_NUEVO), ...datos, creado: ahora, editado: ahora };
  return { ...doc, bloques: [...doc.bloques, bloque] };
}

function exigirExtremos(doc, { de, a }) {
  for (const id of [de, a]) {
    if (id !== null && !doc.bloques.some((b) => b.id === id)) throw new Error(`No existe el bloque «${id}».`);
  }
}

export function crearFlecha(doc, datos, ahora) {
  const flecha = { id: datos.id, ...structuredClone(FLECHA_NUEVA), ...datos, creado: ahora, editado: ahora };
  flecha.frase = limpiar(flecha.frase);
  exigirExtremos(doc, flecha);
  return { ...doc, flechas: [...doc.flechas, flecha] };
}

/** Al cambiar de lado los dos extremos de una flecha, su dibujo se queda como estaba. */
function invertirPosiciones(doc, id) {
  const [de, a, curva] = [claveDeExtremo(id, 'de'), claveDeExtremo(id, 'a'), claveDeCurva(id)];
  return cambiarPosiciones(doc, (posiciones) => {
    const { [de]: deAntes, [a]: aAntes, [curva]: curvaAntes, ...resto } = posiciones;
    if (!deAntes && !aAntes && !curvaAntes) return posiciones;
    if (deAntes) resto[a] = deAntes;
    if (aAntes) resto[de] = aAntes;
    if (curvaAntes) resto[curva] = { x: 0 - curvaAntes.x, y: 0 - curvaAntes.y };
    return resto;
  });
}

/** Cambia campos de un bloque o de una flecha. Si nada cambia, devuelve el mismo documento. */
export function actualizar(doc, id, cambios, ahora) {
  const lista = doc.bloques.some((b) => b.id === id) ? 'bloques' : 'flechas';
  const actual = doc[lista].find((e) => e.id === id);
  if (!actual) throw new Error('Eso ya no existe.');
  if (Object.entries(cambios).every(([campo, valor]) => actual[campo] === valor)) return doc;
  const nuevo = { ...actual, ...cambios, editado: ahora };
  if (lista === 'flechas') exigirExtremos(doc, nuevo);
  const resultado = { ...doc, [lista]: doc[lista].map((e) => (e.id === id ? nuevo : e)) };
  if (!('de' in cambios || 'a' in cambios)) return resultado;
  const seInvierte = nuevo.de === actual.a && nuevo.a === actual.de;
  return podarPosiciones(seInvierte ? invertirPosiciones(resultado, id) : resultado);
}

/**
 * Elimina bloques y flechas. Las flechas de un bloque eliminado quedan con ese
 * extremo suelto, en el lugar que ocupaba el bloque en cada mapa; la que se
 * queda sin ningún bloque se elimina también. Una flecha que ya estaba sola no
 * se toca.
 */
export function eliminar(doc, ids) {
  const fuera = new Set(ids);
  const sueltos = [];
  const flechas = [];
  for (const f of doc.flechas) {
    if (fuera.has(f.id)) continue;
    const pierde = ['de', 'a'].filter((lado) => fuera.has(f[lado]));
    if (pierde.length === 0) {
      flechas.push(f);
      continue;
    }
    const nueva = { ...f, ...Object.fromEntries(pierde.map((lado) => [lado, null])) };
    if (nueva.de === null && nueva.a === null) continue;
    flechas.push(nueva);
    sueltos.push(...pierde.map((lado) => ({ clave: claveDeExtremo(f.id, lado), bloque: f[lado] })));
  }
  const conHeredadas = cambiarPosiciones(doc, (posiciones) => {
    const heredadas = sueltos.filter(({ bloque }) => posiciones[bloque]).map(({ clave, bloque }) => [clave, posiciones[bloque]]);
    return heredadas.length === 0 ? posiciones : { ...posiciones, ...Object.fromEntries(heredadas) };
  });
  return podarPosiciones({ ...conHeredadas, flechas, bloques: doc.bloques.filter((b) => !fuera.has(b.id)) });
}

/**
 * Las frases ya usadas, de la más a la menos frecuente. Las que solo cambian en
 * mayúsculas o tildes cuentan como una, escrita como la más usada.
 * @returns {{frase: string, veces: number}[]}
 */
export function frasesUsadas(doc) {
  const grupos = new Map();
  for (const { frase } of doc.flechas) {
    if (frase === '') continue;
    const clave = normalizarTexto(frase);
    if (!grupos.has(clave)) grupos.set(clave, new Map());
    const formas = grupos.get(clave);
    formas.set(frase, (formas.get(frase) ?? 0) + 1);
  }
  return [...grupos.values()]
    .map((formas) => {
      const [[frase]] = [...formas].sort((a, b) => b[1] - a[1]);
      return { frase, veces: [...formas.values()].reduce((x, y) => x + y, 0) };
    })
    .sort((a, b) => b.veces - a.veces || a.frase.localeCompare(b.frase, 'es'));
}
