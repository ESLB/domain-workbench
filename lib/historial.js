// Historial para deshacer y rehacer. Módulo puro: cada función devuelve un
// historial nuevo y no toca el que recibe.
//
// Cada cambio reemplaza el documento entero por otro, así que un paso de
// deshacer es simplemente el documento de antes. Los documentos no se copian:
// nunca se modifican, y guardar uno de antes cuesta solo la referencia.
//
// La `revision` no viaja con el historial: es lo que usa el servidor para
// detectar cambios hechos desde otra pestaña y no puede retroceder. Al
// deshacer o rehacer se conserva la del documento actual.

/** Cuántos pasos se recuerdan para deshacer. */
export const TOPE_DE_PASOS = 100;

/**
 * `atras`: documentos anteriores, del más viejo al más reciente.
 * `adelante`: los deshechos, para rehacer, del más viejo al más reciente.
 * `grupo`: el del último cambio anotado, o null (ver `anotarCambio`).
 */
export function historialVacio() {
  return { atras: [], adelante: [], grupo: null };
}

/**
 * Anota que `anterior` acaba de reemplazarse por un cambio. Lo deshecho ya no
 * se puede rehacer.
 *
 * `grupo` junta cambios seguidos en un solo paso: si es el mismo del cambio
 * anterior, no se anota otro paso y deshacer vuelve a antes del primero. Sirve
 * para que escribir en un campo, que cambia el documento en cada tecla, sea un
 * solo paso. Con null, el cambio es un paso por sí mismo.
 */
export function anotarCambio(historial, anterior, grupo = null, tope = TOPE_DE_PASOS) {
  const sigue = grupo !== null && grupo === historial.grupo;
  const atras = sigue ? historial.atras : [...historial.atras, anterior].slice(-tope);
  return { atras, adelante: [], grupo };
}

/** Termina el grupo en curso: el próximo cambio será un paso nuevo aunque traiga el mismo grupo. */
export function cerrarGrupo(historial) {
  return historial.grupo === null ? historial : { ...historial, grupo: null };
}

const conRevision = (doc, actual) => ({ ...doc, revision: actual.revision });

/**
 * Vuelve al documento de antes del último paso.
 * @returns {{historial: object, doc: object}|null} null si no hay nada que deshacer
 */
export function deshacer(historial, actual) {
  if (historial.atras.length === 0) return null;
  return {
    historial: { atras: historial.atras.slice(0, -1), adelante: [...historial.adelante, actual], grupo: null },
    doc: conRevision(historial.atras.at(-1), actual),
  };
}

/**
 * Vuelve a aplicar el último paso deshecho.
 * @returns {{historial: object, doc: object}|null} null si no hay nada que rehacer
 */
export function rehacer(historial, actual) {
  if (historial.adelante.length === 0) return null;
  return {
    historial: { atras: [...historial.atras, actual], adelante: historial.adelante.slice(0, -1), grupo: null },
    doc: conRevision(historial.adelante.at(-1), actual),
  };
}
