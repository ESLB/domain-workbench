// Dónde va cada nodo del mapa cuando nadie lo ha colocado. Módulo puro y sin
// azar: con los mismos nodos y las mismas aristas sale siempre el mismo dibujo.
//
// Cada grupo de nodos conectados se acomoda por su cuenta, con fuerzas (los
// nodos se repelen, las aristas tiran), y después los grupos se reparten en
// filas, de mayor a menor, con los nodos sin conexiones al final.
//
// Las posiciones son siempre el centro del nodo.

/** Medidas de un bloque en el mapa, en píxeles a escala 1. Deben coincidir con `.nodo` en estilos.css. */
export const ANCHO = 200;
export const ALTO = 66;
/** El extremo suelto de una flecha: un círculo. */
export const RADIO_DE_SUELTO = 9;

const AIRE_X = 130;
const AIRE_Y = 44;
const ENTRE_GRUPOS = 90;
const LARGO = 110;
/** Los bloques son más anchos que altos: el dibujo se estira para que quepan las frases. */
const ESTIRAR_X = 1.8;
const ANGULO_AUREO = Math.PI * (3 - Math.sqrt(5));
const APERTURA = 0.9;

/**
 * @param {string[]} nodos
 * @param {{de: string, a: string}[]} aristas
 * @param {Map<string, Map<string, {x: number, y: number}>>} [memoria] grupos ya
 *   acomodados la vez anterior; se actualiza para que solo se rehagan los que cambian
 * @returns {Map<string, {x: number, y: number}>}
 */
export function disponer(nodos, aristas, memoria = new Map()) {
  const usados = new Map();
  const grupos = separar(nodos, aristas).map((grupo) => {
    const firma = `${grupo.nodos.join()}|${grupo.aristas.map((x) => `${x.de}>${x.a}`).join()}`;
    const lugares = memoria.get(firma) ?? acomodar(grupo);
    usados.set(firma, lugares);
    return { lugares, caja: cajaDe(lugares) };
  });
  memoria.clear();
  for (const [firma, lugares] of usados) memoria.set(firma, lugares);
  return repartir(grupos);
}

function separar(nodos, aristas) {
  const vecinos = new Map(nodos.map((id) => [id, []]));
  for (const arista of aristas) {
    vecinos.get(arista.de).push(arista.a);
    vecinos.get(arista.a).push(arista.de);
  }
  const grupoDe = new Map();
  const grupos = [];
  for (const id of nodos) {
    if (grupoDe.has(id)) continue;
    const grupo = { nodos: [id], aristas: [] };
    grupoDe.set(id, grupo);
    for (let i = 0; i < grupo.nodos.length; i += 1) {
      for (const vecino of vecinos.get(grupo.nodos[i])) {
        if (grupoDe.has(vecino)) continue;
        grupoDe.set(vecino, grupo);
        grupo.nodos.push(vecino);
      }
    }
    grupos.push(grupo);
  }
  for (const arista of aristas) if (arista.de !== arista.a) grupoDe.get(arista.de).aristas.push(arista);
  return grupos;
}

function cajaDe(lugares) {
  let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of lugares.values()) {
    x1 = Math.min(x1, x - ANCHO / 2);
    x2 = Math.max(x2, x + ANCHO / 2);
    y1 = Math.min(y1, y - ALTO / 2);
    y2 = Math.max(y2, y + ALTO / 2);
  }
  return { x: x1, y: y1, ancho: x2 - x1, alto: y2 - y1 };
}

function repartir(grupos) {
  const area = grupos.reduce((suma, { caja }) => suma + (caja.ancho + ENTRE_GRUPOS) * (caja.alto + ENTRE_GRUPOS), 0);
  const masAncho = Math.max(0, ...grupos.map(({ caja }) => caja.ancho));
  const ancho = Math.max(masAncho, Math.sqrt(area * 1.8));
  const posiciones = new Map();
  let [x, y, altoDeFila] = [0, 0, 0];
  let aire = ENTRE_GRUPOS;
  for (const { lugares, caja } of [...grupos].sort((a, b) => b.lugares.size - a.lugares.size || b.caja.alto - a.caja.alto)) {
    const empiezanLosSolos = lugares.size === 1 && aire === ENTRE_GRUPOS;
    if (x > 0 && (x + caja.ancho > ancho || empiezanLosSolos)) {
      y += altoDeFila + aire;
      [x, altoDeFila] = [0, 0];
    }
    if (empiezanLosSolos) aire = AIRE_Y / 2;
    for (const [id, lugar] of lugares) posiciones.set(id, { x: lugar.x - caja.x + x, y: lugar.y - caja.y + y });
    x += caja.ancho + aire;
    altoDeFila = Math.max(altoDeFila, caja.alto);
  }
  return posiciones;
}

function acomodar({ nodos, aristas }) {
  const n = nodos.length;
  if (n === 1) return new Map([[nodos[0], { x: 0, y: 0 }]]);
  const orden = new Map(nodos.map((id, i) => [id, i]));
  if (n === 2) {
    const [{ de, a }] = aristas;
    return new Map([[de, { x: 0, y: 0 }], [a, { x: ANCHO + AIRE_X, y: 0 }]]);
  }
  const pares = aristas.map(({ de, a }) => [orden.get(de), orden.get(a)]);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const radio = LARGO * 0.6 * Math.sqrt(i);
    x[i] = radio * Math.cos(i * ANGULO_AUREO);
    y[i] = radio * Math.sin(i * ANGULO_AUREO);
  }
  aplicarFuerzas(x, y, pares);
  girarALaDerecha(x, y, pares);
  for (let i = 0; i < n; i += 1) x[i] *= ESTIRAR_X;
  separarEncimados(x, y);
  return new Map(nodos.map((id, i) => [id, { x: x[i], y: y[i] }]));
}

function aplicarFuerzas(x, y, pares) {
  const n = x.length;
  const vueltas = n > 1500 ? 80 : n > 400 ? 200 : 320;
  const fx = new Float64Array(n);
  const fy = new Float64Array(n);
  let paso = LARGO * Math.max(1, Math.sqrt(n) / 5);
  const enfriar = (1 / paso) ** (1 / vueltas);
  for (let vuelta = 0; vuelta < vueltas; vuelta += 1) {
    fx.fill(0);
    fy.fill(0);
    repeler(x, y, fx, fy);
    for (const [i, j] of pares) {
      const dx = x[j] - x[i];
      const dy = y[j] - y[i];
      const tiron = Math.hypot(dx, dy) / LARGO;
      fx[i] += dx * tiron;
      fy[i] += dy * tiron;
      fx[j] -= dx * tiron;
      fy[j] -= dy * tiron;
    }
    for (let i = 0; i < n; i += 1) {
      fx[i] -= x[i] * 0.15;
      fy[i] -= y[i] * 0.15;
      const fuerza = Math.hypot(fx[i], fy[i]) || 1;
      const avance = Math.min(fuerza, paso) / fuerza;
      x[i] += fx[i] * avance;
      y[i] += fy[i] * avance;
    }
    paso *= enfriar;
  }
}

/**
 * Repulsión entre todos los nodos. Un grupo de nodos lejano cuenta como uno
 * solo (Barnes-Hut): sin eso, miles de nodos tardarían minutos.
 */
function repeler(x, y, fx, fy) {
  const n = x.length;
  let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i += 1) {
    x1 = Math.min(x1, x[i]);
    x2 = Math.max(x2, x[i]);
    y1 = Math.min(y1, y[i]);
    y2 = Math.max(y2, y[i]);
  }
  const celda = (cx, cy, lado) => ({ cx, cy, lado, masa: 0, mx: 0, my: 0, nodo: -1, hijas: null });
  const raiz = celda((x1 + x2) / 2, (y1 + y2) / 2, Math.max(x2 - x1, y2 - y1, 1) * 1.01);
  const hijaPara = (c, i) => {
    const derecha = x[i] >= c.cx;
    const abajo = y[i] >= c.cy;
    const cual = (derecha ? 1 : 0) + (abajo ? 2 : 0);
    const cuarto = c.lado / 4;
    c.hijas[cual] ??= celda(c.cx + (derecha ? cuarto : -cuarto), c.cy + (abajo ? cuarto : -cuarto), c.lado / 2);
    return c.hijas[cual];
  };
  for (let i = 0; i < n; i += 1) {
    let c = raiz;
    for (;;) {
      c.masa += 1;
      c.mx += x[i];
      c.my += y[i];
      if (c.masa === 1) {
        c.nodo = i;
        break;
      }
      // Dos nodos en el mismo punto no se pueden separar en celdas.
      if (c.lado < 0.01) break;
      if (!c.hijas) {
        c.hijas = [null, null, null, null];
        const hija = hijaPara(c, c.nodo);
        hija.masa = 1;
        hija.mx = x[c.nodo];
        hija.my = y[c.nodo];
        hija.nodo = c.nodo;
        c.nodo = -1;
      }
      c = hijaPara(c, i);
    }
  }
  const pendientes = [];
  for (let i = 0; i < n; i += 1) {
    pendientes.push(raiz);
    while (pendientes.length > 0) {
      const c = pendientes.pop();
      if (c.nodo === i) continue;
      let dx = x[i] - c.mx / c.masa;
      let dy = y[i] - c.my / c.masa;
      let distancia2 = dx * dx + dy * dy;
      if (c.hijas && c.lado * c.lado > APERTURA * APERTURA * distancia2) {
        for (const hija of c.hijas) if (hija) pendientes.push(hija);
        continue;
      }
      if (distancia2 < 1) {
        dx = Math.cos(i);
        dy = Math.sin(i);
        distancia2 = 1;
      }
      const empuje = (LARGO * LARGO * c.masa) / distancia2;
      fx[i] += dx * empuje;
      fy[i] += dy * empuje;
    }
  }
}

/** Gira el grupo para que, en conjunto, sus flechas vayan de izquierda a derecha. */
function girarALaDerecha(x, y, pares) {
  let [sx, sy] = [0, 0];
  for (const [i, j] of pares) {
    sx += x[j] - x[i];
    sy += y[j] - y[i];
  }
  const largo = Math.hypot(sx, sy);
  if (largo < 1) return;
  const [cos, sen] = [sx / largo, sy / largo];
  for (let i = 0; i < x.length; i += 1) {
    [x[i], y[i]] = [x[i] * cos + y[i] * sen, y[i] * cos - x[i] * sen];
  }
}

/** Empuja los bloques que se pisan hasta que haya aire entre todos. */
function separarEncimados(x, y) {
  const [minimoX, minimoY] = [ANCHO + AIRE_X, ALTO + AIRE_Y];
  for (let vuelta = 0; vuelta < 200; vuelta += 1) {
    const casillas = new Map();
    for (let i = 0; i < x.length; i += 1) {
      const clave = `${Math.floor(x[i] / minimoX)},${Math.floor(y[i] / minimoY)}`;
      if (!casillas.has(clave)) casillas.set(clave, []);
      casillas.get(clave).push(i);
    }
    let encimados = false;
    for (let i = 0; i < x.length; i += 1) {
      const [cx, cy] = [Math.floor(x[i] / minimoX), Math.floor(y[i] / minimoY)];
      for (let ox = -1; ox <= 1; ox += 1) {
        for (let oy = -1; oy <= 1; oy += 1) {
          for (const j of casillas.get(`${cx + ox},${cy + oy}`) ?? []) {
            if (j <= i) continue;
            const faltaX = minimoX - Math.abs(x[j] - x[i]);
            const faltaY = minimoY - Math.abs(y[j] - y[i]);
            if (faltaX <= 0.5 || faltaY <= 0.5) continue;
            encimados = true;
            if (faltaX / minimoX < faltaY / minimoY) {
              const lado = x[j] >= x[i] ? 1 : -1;
              x[i] -= (lado * faltaX) / 2;
              x[j] += (lado * faltaX) / 2;
            } else {
              const lado = y[j] >= y[i] ? 1 : -1;
              y[i] -= (lado * faltaY) / 2;
              y[j] += (lado * faltaY) / 2;
            }
          }
        }
      }
    }
    if (!encimados) return;
  }
}

/**
 * Las posiciones guardadas y, para los nodos que no tienen, un hueco libre
 * cerca de algo con lo que estén conectados. Sin ninguna guardada, acomoda todo.
 * @param {Record<string, {x: number, y: number}>} fijas
 */
export function completar(fijas, nodos, aristas, memoria) {
  const posiciones = new Map(nodos.filter((id) => fijas[id]).map((id) => [id, fijas[id]]));
  if (posiciones.size === nodos.length) return posiciones;
  if (posiciones.size === 0) return disponer(nodos, aristas, memoria);
  const caja = cajaDe(posiciones);
  const abajo = { x: caja.x + ANCHO / 2, y: caja.y + caja.alto + AIRE_Y + ALTO / 2 };
  const casillas = casillasDe(posiciones.values());
  let faltan = nodos.filter((id) => !posiciones.has(id));
  while (faltan.length > 0) {
    const vecinos = new Map();
    for (const { de, a } of aristas) {
      if (!posiciones.has(de) && posiciones.has(a)) vecinos.set(de, posiciones.get(a));
      if (!posiciones.has(a) && posiciones.has(de)) vecinos.set(a, posiciones.get(de));
    }
    const id = faltan.find((candidato) => vecinos.has(candidato)) ?? faltan[0];
    const hueco = buscarHueco(vecinos.get(id) ?? abajo, casillas);
    posiciones.set(id, hueco);
    casillas.ocupar(hueco);
    faltan = faltan.filter((otro) => otro !== id);
  }
  return posiciones;
}

/** El hueco libre más cercano a un punto, mirando en una cuadrícula alrededor suyo. */
export const huecoCercaDe = (punto, posiciones) => buscarHueco(punto, casillasDe(posiciones.values()));

/** Los nodos repartidos en casillas, para saber si un sitio está ocupado sin mirarlos todos. */
function casillasDe(lugares) {
  const [ancho, alto] = [ANCHO + 20, ALTO + 16];
  const casillas = new Map();
  const casillaDe = ({ x, y }) => [Math.floor(x / ancho), Math.floor(y / alto)];
  const ocupar = (p) => {
    const clave = casillaDe(p).join();
    if (!casillas.has(clave)) casillas.set(clave, []);
    casillas.get(clave).push(p);
  };
  const ocupado = (p) => {
    const [cx, cy] = casillaDe(p);
    for (let i = cx - 1; i <= cx + 1; i += 1) {
      for (let j = cy - 1; j <= cy + 1; j += 1) {
        if (casillas.get(`${i},${j}`)?.some((q) => Math.abs(q.x - p.x) < ancho && Math.abs(q.y - p.y) < alto)) return true;
      }
    }
    return false;
  };
  for (const p of lugares) ocupar(p);
  return { ocupar, ocupado };
}

function buscarHueco(punto, { ocupado }) {
  const [pasoX, pasoY] = [ANCHO + AIRE_X, ALTO + AIRE_Y];
  if (!ocupado(punto)) return { ...punto };
  for (let anillo = 1; ; anillo += 1) {
    const candidatos = [];
    for (let i = -anillo; i <= anillo; i += 1) {
      for (let j = -anillo; j <= anillo; j += 1) {
        if (Math.max(Math.abs(i), Math.abs(j)) === anillo) candidatos.push({ x: punto.x + i * pasoX, y: punto.y + j * pasoY });
      }
    }
    const lejania = (c) => Math.hypot(c.x - punto.x, c.y - punto.y) - (c.x > punto.x ? 1 : 0);
    const libre = candidatos.sort((a, b) => lejania(a) - lejania(b)).find((c) => !ocupado(c));
    if (libre) return libre;
  }
}
