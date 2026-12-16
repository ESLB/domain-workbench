// Qué se ve con un foco puesto y dónde está cada cosa en él. Módulo puro.
// En todo el archivo, `focoId` null es «Todo».

/**
 * Lo que entra en un foco: sus bloques y las flechas que solo tocan bloques
 * suyos. Un extremo suelto no cuenta, pero una flecha sin ningún bloque solo
 * se ve en «Todo».
 * @returns {{bloques: Set<string>, flechas: Set<string>}}
 */
export function alcanceDe(doc, focoId) {
  if (focoId === null) return { bloques: new Set(doc.bloques.map((b) => b.id)), flechas: new Set(doc.flechas.map((f) => f.id)) };
  const bloques = new Set(doc.bloques.filter((b) => b.focos.includes(focoId)).map((b) => b.id));
  const entra = (f) => {
    const suyos = [f.de, f.a].filter((id) => id !== null);
    return suyos.length > 0 && suyos.every((id) => bloques.has(id));
  };
  return { bloques, flechas: new Set(doc.flechas.filter(entra).map((f) => f.id)) };
}

/** Los bloques conectados con uno del foco que no están en él. */
export function vecinosFuera(indice, focoId, bloqueId) {
  const enElFoco = (b) => b.focos.includes(focoId);
  if (focoId === null || !enElFoco(indice.bloques.get(bloqueId))) return [];
  const vecinos = new Set(indice.flechasDe.get(bloqueId).flatMap((f) => [f.de, f.a]).filter((id) => id !== null));
  return [...vecinos].map((id) => indice.bloques.get(id)).filter((b) => !enElFoco(b));
}

/** Las posiciones guardadas. Vacías, el mapa se acomoda solo. */
export const posicionesDe = (doc, focoId) => (focoId === null ? doc.posiciones : doc.focos.find((f) => f.id === focoId)?.posiciones ?? {});

/** Guarda `nuevas` (clave → {x, y}) en lugar de todas las que había. */
export function reemplazarPosiciones(doc, focoId, nuevas) {
  const posiciones = Object.fromEntries([...nuevas].map(([clave, { x, y }]) => [clave, { x: Math.round(x), y: Math.round(y) }]));
  if (focoId === null) return { ...doc, posiciones };
  if (!doc.focos.some((f) => f.id === focoId)) throw new Error('Ese foco ya no existe.');
  return { ...doc, focos: doc.focos.map((f) => (f.id === focoId ? { ...f, posiciones } : f)) };
}

/** Guarda `nuevas` y conserva las demás. */
export const fijarPosiciones = (doc, focoId, nuevas) => reemplazarPosiciones(doc, focoId, new Map([...Object.entries(posicionesDe(doc, focoId)), ...nuevas]));
