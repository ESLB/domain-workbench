// Cómo se dibuja una flecha entre dos nodos. Módulo puro.

import { ALTO, ANCHO, RADIO_DE_SUELTO } from './disposicion.js';

const SEPARACION = 44;
const AIRE_DE_PUNTA = 3;

/** Dónde corta el borde del nodo la línea que va de su centro hacia `hacia`. */
function borde(nodo, hacia) {
  const dx = hacia.x - nodo.x;
  const dy = hacia.y - nodo.y;
  const distancia = Math.hypot(dx, dy) || 1;
  const hasta = nodo.suelto
    ? RADIO_DE_SUELTO / distancia
    : Math.min(ANCHO / 2 / (Math.abs(dx) || 1e-9), ALTO / 2 / (Math.abs(dy) || 1e-9));
  const t = Math.min(hasta + AIRE_DE_PUNTA / distancia, 0.95);
  return { x: nodo.x + dx * t, y: nodo.y + dy * t };
}

const n = (valor) => Math.round(valor * 10) / 10;

/**
 * @param {{x: number, y: number, suelto?: boolean}} p de dónde sale
 * @param {{x: number, y: number, suelto?: boolean}} q adónde llega
 * @param {number} desvio cuánto se curva hacia un lado, para no pisar a otra flecha
 * @returns {{d: string, medio: {x: number, y: number}}} el trazo y dónde va su frase
 */
export function trazar(p, q, desvio = 0) {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const largo = Math.hypot(dx, dy) || 1;
  const control = { x: (p.x + q.x) / 2 - (dy / largo) * desvio * 2, y: (p.y + q.y) / 2 + (dx / largo) * desvio * 2 };
  const i = borde(p, control);
  const f = borde(q, control);
  const medio = { x: (i.x + 2 * control.x + f.x) / 4, y: (i.y + 2 * control.y + f.y) / 4 };
  const d = desvio === 0 ? `M${n(i.x)} ${n(i.y)}L${n(f.x)} ${n(f.y)}` : `M${n(i.x)} ${n(i.y)}Q${n(control.x)} ${n(control.y)} ${n(f.x)} ${n(f.y)}`;
  return { d, medio };
}

/** Lo más que se aleja del centro, a lo largo de la flecha, el punto por el que se la curva a mano. */
const TOPE_A_LO_LARGO = 0.4;

function ejes(p, q) {
  const largo = Math.hypot(q.x - p.x, q.y - p.y);
  const u = largo < 1 ? { x: 1, y: 0 } : { x: (q.x - p.x) / largo, y: (q.y - p.y) / largo };
  return { u, largo, centro: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } };
}

/**
 * La curva de una flecha que se lleva a mano hasta `punto`. Se mide desde el
 * centro de la flecha, `x` a lo largo e `y` hacia un lado, para que la siga
 * cuando se mueven sus bloques.
 */
export function curvaPor(p, q, punto) {
  const { u, largo, centro } = ejes(p, q);
  const [dx, dy] = [punto.x - centro.x, punto.y - centro.y];
  const tope = largo * TOPE_A_LO_LARGO;
  return { x: Math.min(tope, Math.max(-tope, dx * u.x + dy * u.y)), y: dy * u.x - dx * u.y };
}

/** Como `trazar`, con la curva dada por `curvaPor`: la frase queda justo en ese punto. */
export function trazarCurva(p, q, curva) {
  const { u, largo, centro } = ejes(p, q);
  const tope = largo * TOPE_A_LO_LARGO;
  const x = Math.min(tope, Math.max(-tope, curva.x));
  const medio = { x: centro.x + u.x * x - u.y * curva.y, y: centro.y + u.y * x + u.x * curva.y };
  let control = { x: 2 * medio.x - centro.x, y: 2 * medio.y - centro.y };
  let i;
  let f;
  // Los bordes dependen del control y el control de los bordes: en pocas vueltas se asienta.
  for (let vuelta = 0; vuelta < 4; vuelta += 1) {
    i = borde(p, control);
    f = borde(q, control);
    control = { x: 2 * medio.x - (i.x + f.x) / 2, y: 2 * medio.y - (i.y + f.y) / 2 };
  }
  return { d: `M${n(i.x)} ${n(i.y)}Q${n(control.x)} ${n(control.y)} ${n(f.x)} ${n(f.y)}`, medio };
}

/** Una flecha de un bloque a sí mismo: un lazo por encima. `vuelta` separa a varias. */
export function trazarLazo(p, vuelta = 0) {
  const arriba = p.y - ALTO / 2 - AIRE_DE_PUNTA;
  const alto = 50 + vuelta * 26;
  const abre = 34 + vuelta * 10;
  return {
    d: `M${n(p.x - abre / 2)} ${n(arriba)}C${n(p.x - abre)} ${n(arriba - alto)} ${n(p.x + abre)} ${n(arriba - alto)} ${n(p.x + abre / 2)} ${n(arriba)}`,
    medio: { x: p.x, y: arriba - alto * 0.75 },
  };
}

/**
 * Cuánto se desvía cada flecha para que las que unen los mismos dos nodos no se pisen.
 * @param {{id: string, de: string, a: string}[]} flechas con las claves de sus dos nodos
 * @returns {Map<string, number>} en un lazo, el número de vuelta
 */
export function desvios(flechas) {
  const juntas = new Map();
  for (const f of flechas) {
    const clave = f.de < f.a ? `${f.de} ${f.a}` : `${f.a} ${f.de}`;
    if (!juntas.has(clave)) juntas.set(clave, []);
    juntas.get(clave).push(f);
  }
  const resultado = new Map();
  for (const grupo of juntas.values()) {
    for (const [i, f] of grupo.entries()) {
      if (f.de === f.a) resultado.set(f.id, i);
      // El desvío es a la izquierda de quien va por la flecha: en las que van al revés se invierte.
      else resultado.set(f.id, (i - (grupo.length - 1) / 2) * SEPARACION * (f.de < f.a ? 1 : -1));
    }
  }
  return resultado;
}

const RODEOS = [0, 60, -60, 95, -95, 135, -135, 180, -180];
const MUESTRAS = 14;

/**
 * Cuánto hay que curvar la flecha de `p` a `q` para que no pase por encima de
 * otros nodos. Si no hay forma, lo que menos pise.
 * @param {{x: number, y: number}[]} otros los centros de los demás bloques
 */
export function rodeo(p, q, otros) {
  const [dx, dy] = [q.x - p.x, q.y - p.y];
  const largo = Math.hypot(dx, dy) || 1;
  const cerca = otros.filter((o) => {
    const t = ((o.x - p.x) * dx + (o.y - p.y) * dy) / largo;
    const lejos = Math.abs((o.x - p.x) * dy - (o.y - p.y) * dx) / largo;
    return t > -ANCHO && t < largo + ANCHO && lejos < RODEOS.at(-2) + ANCHO;
  });
  let mejor = { desvio: 0, pisados: Infinity };
  for (const desvio of RODEOS) {
    let pisados = 0;
    for (let i = 1; i < MUESTRAS; i += 1) {
      const t = i / MUESTRAS;
      const curva = 4 * t * (1 - t) * desvio;
      const x = p.x + dx * t - (dy / largo) * curva;
      const y = p.y + dy * t + (dx / largo) * curva;
      if (cerca.some((o) => Math.abs(o.x - x) < ANCHO / 2 + 4 && Math.abs(o.y - y) < ALTO / 2 + 4)) pisados += 1;
    }
    if (pisados < mejor.pisados) mejor = { desvio, pisados };
    if (pisados === 0) break;
  }
  return mejor.desvio;
}
