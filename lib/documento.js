// El documento: qué forma tiene, cómo se lee y qué se comprueba. Módulo puro.

import { esColor } from './listas.js';

export const VERSION = 1;

export const documentoVacio = () => ({
  version: VERSION,
  revision: 0,
  personas: [],
  tags: [],
  colores: [],
  focos: [],
  posiciones: {},
  bloques: [],
  flechas: [],
});

const COMUN = { descripcion: '', color: null, tags: [], personas: [], creado: null, editado: null };
export const BLOQUE_NUEVO = Object.freeze({ titulo: '', ...COMUN, focos: [], adjuntos: [] });
export const FLECHA_NUEVA = Object.freeze({ frase: '', doble: false, de: null, a: null, ...COMUN });

const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const esTexto = (v) => typeof v === 'string';
/** Los dos puntos se reservan para las claves de `claveDeExtremo` y `claveDeCurva`. */
const esId = (v) => esTexto(v) && v !== '' && !v.includes(':');

const completar = (lista, defecto) => (Array.isArray(lista) ? lista.map((e) => (esObjeto(e) ? { ...structuredClone(defecto), ...e } : e)) : lista);

/** Dónde se guarda la posición del extremo suelto de una flecha. `lado` es 'de' o 'a'. */
export const claveDeExtremo = (flechaId, lado) => `${flechaId}:${lado}`;

/** Dónde se guarda la curva que se dio a mano a una flecha (ver `trazarCurva`). */
export const claveDeCurva = (flechaId) => `${flechaId}:curva`;

/**
 * Aplica `cambio` a las posiciones de «Todo» y a las de cada foco. Si ninguna
 * cambia, devuelve el mismo documento.
 */
export function cambiarPosiciones(doc, cambio) {
  const posiciones = cambio(doc.posiciones);
  const focos = doc.focos.map((foco) => {
    const suyas = cambio(foco.posiciones);
    return suyas === foco.posiciones ? foco : { ...foco, posiciones: suyas };
  });
  const iguales = posiciones === doc.posiciones && focos.every((foco, i) => foco === doc.focos[i]);
  return iguales ? doc : { ...doc, posiciones, focos };
}

/**
 * Quita las posiciones de lo que ya no existe: bloques y flechas eliminados, y
 * extremos que ya no están sueltos. Si nada cambia, devuelve el mismo documento.
 */
export function podarPosiciones(doc) {
  const validas = new Set(doc.bloques.map((b) => b.id));
  for (const f of doc.flechas) {
    validas.add(claveDeCurva(f.id));
    for (const lado of ['de', 'a']) if (f[lado] === null) validas.add(claveDeExtremo(f.id, lado));
  }
  return cambiarPosiciones(doc, (posiciones) => {
    const entradas = Object.entries(posiciones);
    const quedan = entradas.filter(([clave]) => validas.has(clave));
    return quedan.length === entradas.length ? posiciones : Object.fromEntries(quedan);
  });
}

/** Al principio también las flechas se marcaban en los focos: sus bloques heredan la marca, y siguen viéndose. */
function pasarFocosABloques(doc) {
  if (!doc.flechas.some((f) => 'focos' in f)) return doc;
  const existen = new Set(doc.focos.map((foco) => foco.id));
  const heredados = new Map(doc.bloques.map((b) => [b.id, new Set(b.focos)]));
  const flechas = doc.flechas.map(({ focos, ...f }) => {
    const suyos = (Array.isArray(focos) ? focos : []).filter((id) => existen.has(id));
    for (const id of [f.de, f.a]) if (id !== null) for (const foco of suyos) heredados.get(id).add(foco);
    return f;
  });
  const bloques = doc.bloques.map((b) => (heredados.get(b.id).size === b.focos.length ? b : { ...b, focos: [...heredados.get(b.id)] }));
  return { ...doc, bloques, flechas };
}

/** Completa los campos que falten. Lo que no tiene la forma esperada se deja igual, para que lo diga `validar`. */
export function normalizar(crudo) {
  if (!esObjeto(crudo)) return crudo;
  const doc = { ...documentoVacio(), ...crudo };
  doc.focos = completar(doc.focos, { posiciones: {} });
  doc.bloques = completar(doc.bloques, BLOQUE_NUEVO);
  doc.flechas = completar(doc.flechas, FLECHA_NUEVA);
  return validar(doc).length === 0 ? podarPosiciones(pasarFocosABloques(doc)) : doc;
}

/** @returns {string[]} los errores encontrados; vacía si el documento es válido */
export function validar(doc) {
  if (!esObjeto(doc)) return ['El documento no es un objeto.'];
  const errores = [];
  if (doc.version !== VERSION) errores.push(`Versión desconocida: ${JSON.stringify(doc.version)}.`);
  if (!Number.isInteger(doc.revision) || doc.revision < 0) errores.push('«revision» debe ser un entero desde 0.');

  const sonPosiciones = (v) => esObjeto(v) && Object.values(v).every((p) => esObjeto(p) && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!sonPosiciones(doc.posiciones)) errores.push('«posiciones» debe ser {id: {x, y}}.');

  const ids = {};
  for (const lista of ['personas', 'tags', 'colores', 'focos']) {
    ids[lista] = new Set();
    if (!Array.isArray(doc[lista])) {
      errores.push(`«${lista}» debe ser una lista.`);
      continue;
    }
    for (const [i, e] of doc[lista].entries()) {
      const donde = `${lista}[${i}]`;
      if (!esObjeto(e) || !esId(e.id)) {
        errores.push(`${donde}: falta el id, o no es válido.`);
        continue;
      }
      if (ids[lista].has(e.id)) errores.push(`${donde}: el id «${e.id}» está repetido.`);
      ids[lista].add(e.id);
      if (!esTexto(e.nombre) || e.nombre.trim() === '') errores.push(`${donde}: falta el nombre.`);
      if (lista === 'colores' && !esColor(e.color)) errores.push(`${donde}: el color debe ser como "#3b82f6".`);
      if (lista === 'focos' && !sonPosiciones(e.posiciones)) errores.push(`${donde}: las posiciones deben ser {id: {x, y}}.`);
    }
  }

  if (!Array.isArray(doc.bloques)) errores.push('«bloques» debe ser una lista.');
  if (!Array.isArray(doc.flechas)) errores.push('«flechas» debe ser una lista.');
  if (!Array.isArray(doc.bloques) || !Array.isArray(doc.flechas)) return errores;

  const bloques = new Set();
  const usados = new Set();
  const revisarComun = (e, donde, listas) => {
    if (!esObjeto(e) || !esId(e.id)) {
      errores.push(`${donde}: falta el id, o no es válido.`);
      return false;
    }
    if (usados.has(e.id)) errores.push(`${donde}: el id «${e.id}» está repetido.`);
    usados.add(e.id);
    if (!esTexto(e.descripcion)) errores.push(`${donde}: «descripcion» debe ser texto.`);
    if (e.color !== null && !ids.colores.has(e.color)) errores.push(`${donde}: no existe el color «${e.color}».`);
    for (const lista of listas) {
      if (!Array.isArray(e[lista])) errores.push(`${donde}: «${lista}» debe ser una lista.`);
      else for (const id of e[lista]) if (!ids[lista].has(id)) errores.push(`${donde}: «${id}» no está en ${lista}.`);
    }
    for (const campo of ['creado', 'editado']) {
      if (e[campo] !== null && !esTexto(e[campo])) errores.push(`${donde}: «${campo}» debe ser una fecha o null.`);
    }
    return true;
  };

  for (const [i, b] of doc.bloques.entries()) {
    const donde = `bloques[${i}]`;
    if (!revisarComun(b, donde, ['tags', 'personas', 'focos'])) continue;
    bloques.add(b.id);
    if (!esTexto(b.titulo)) errores.push(`${donde}: «titulo» debe ser texto.`);
    if (!Array.isArray(b.adjuntos)) errores.push(`${donde}: «adjuntos» debe ser una lista.`);
    else for (const a of b.adjuntos) errores.push(...erroresDeAdjunto(a).map((e) => `${donde}: ${e}`));
  }
  for (const [i, f] of doc.flechas.entries()) {
    const donde = `flechas[${i}]`;
    if (!revisarComun(f, donde, ['tags', 'personas'])) continue;
    if (!esTexto(f.frase)) errores.push(`${donde}: «frase» debe ser texto.`);
    if (typeof f.doble !== 'boolean') errores.push(`${donde}: «doble» debe ser true o false.`);
    for (const lado of ['de', 'a']) {
      if (f[lado] !== null && !bloques.has(f[lado])) errores.push(`${donde}: no existe el bloque «${f[lado]}».`);
    }
  }
  return errores;
}

/** Nombre con el que el servidor guarda un archivo adjunto: un uuid y, si la tiene, su extensión. */
export const NOMBRE_DE_ARCHIVO = /^[0-9a-f]{8}-[0-9a-f-]{27}(\.[a-z0-9]{1,10})?$/;

export function esEnlace(url) {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

function erroresDeAdjunto(a) {
  if (!esObjeto(a) || !esId(a.id) || !esTexto(a.nombre)) return ['un adjunto no tiene id o nombre.'];
  if (a.tipo === 'enlace') return esEnlace(a.url) ? [] : [`el enlace «${a.nombre}» debe empezar por http:// o https://.`];
  if (a.tipo === 'archivo') return esTexto(a.archivo) && NOMBRE_DE_ARCHIVO.test(a.archivo) ? [] : [`el archivo «${a.nombre}» no tiene un nombre válido.`];
  return [`el adjunto «${a.nombre}» debe ser un enlace o un archivo.`];
}
