// Utilidades mínimas de DOM: construir elementos sin HTML en texto y pintar
// "sincronizando", es decir, llevando el DOM existente al estado nuevo en vez
// de reemplazarlo. Así un repintado no quita el foco, no mueve el cursor de un
// campo ni cierra un desplegable abierto.
//
// La política de contenido de la página prohíbe estilos en atributos; por eso
// `style` se aplica siempre por propiedades.

const ESPACIO_SVG = 'http://www.w3.org/2000/svg';

/** Propiedades de formulario que no se reflejan (bien) en atributos. */
const PROPIEDADES = ['value', 'checked', 'disabled', 'selected', 'hidden'];

/** Manejadores de eventos de un elemento: {tipo: función}. */
const MANEJADORES = Symbol('manejadores');

function despachar(evento) {
  this[MANEJADORES]?.[evento.type]?.call(this, evento);
}

function escuchar(elemento, tipo, manejador) {
  elemento[MANEJADORES] ??= {};
  if (!(tipo in elemento[MANEJADORES])) elemento.addEventListener(tipo, despachar);
  elemento[MANEJADORES][tipo] = manejador;
}

function aplicar(elemento, atributos) {
  for (const [clave, valor] of Object.entries(atributos)) {
    if (valor === undefined || valor === null || valor === false) continue;
    if (clave === 'class') elemento.setAttribute('class', [valor].flat().filter(Boolean).join(' '));
    else if (clave === 'style') for (const [propiedad, v] of Object.entries(valor)) elemento.style.setProperty(propiedad, v);
    else if (clave === 'dataset') Object.assign(elemento.dataset, valor);
    else if (clave.startsWith('on')) escuchar(elemento, clave.slice(2), valor);
    else if (PROPIEDADES.includes(clave)) elemento[clave] = valor;
    else elemento.setAttribute(clave, valor === true ? '' : valor);
  }
}

function agregar(elemento, hijos) {
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo === undefined || hijo === null || hijo === false || hijo === '') continue;
    elemento.append(hijo instanceof Node ? hijo : String(hijo));
  }
}

const esAtributos = (v) => v !== null && typeof v === 'object' && !(v instanceof Node) && !Array.isArray(v);

function crear(elemento, resto) {
  if (esAtributos(resto[0])) aplicar(elemento, resto.shift());
  agregar(elemento, resto);
  return elemento;
}

/** h('div', {class: 'x', onclick: fn}, 'texto', otroNodo) */
export const h = (etiqueta, ...resto) => crear(document.createElement(etiqueta), resto);

/** Igual que `h`, para elementos SVG. */
export const s = (etiqueta, ...resto) => crear(document.createElementNS(ESPACIO_SVG, etiqueta), resto);

// ---------------------------------------------------------------------------
// Sincronización
// ---------------------------------------------------------------------------

/** Los hijos con `data-id` se emparejan por ese id; el resto, por posición. */
const claveDe = (nodo) => nodo.dataset?.id;

const mismoTipo = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName;

/** Lleva `viejo` al estado de `nuevo`, que es del mismo tipo. */
export function sincronizarElemento(viejo, nuevo) {
  for (const { name } of [...viejo.attributes]) {
    if (name !== 'style' && !nuevo.hasAttribute(name)) viejo.removeAttribute(name);
  }
  for (const { name, value } of nuevo.attributes) {
    if (name !== 'style' && viejo.getAttribute(name) !== value) viejo.setAttribute(name, value);
  }
  if (viejo.style.cssText !== nuevo.style.cssText) viejo.style.cssText = nuevo.style.cssText;

  const anteriores = viejo[MANEJADORES] ?? {};
  const actuales = nuevo[MANEJADORES] ?? {};
  for (const tipo of Object.keys(anteriores)) {
    if (!(tipo in actuales)) {
      viejo.removeEventListener(tipo, despachar);
      delete anteriores[tipo];
    }
  }
  for (const [tipo, manejador] of Object.entries(actuales)) escuchar(viejo, tipo, manejador);

  sincronizarHijos(viejo, nuevo);

  // Después de los hijos: el valor de un <select> depende de sus opciones.
  // No se pisa el texto del campo en el que se está escribiendo.
  const escribiendo = viejo === document.activeElement && (viejo.nodeName === 'INPUT' || viejo.nodeName === 'TEXTAREA');
  for (const propiedad of PROPIEDADES) {
    if (!(propiedad in nuevo) || viejo[propiedad] === nuevo[propiedad]) continue;
    if (propiedad === 'value' && escribiendo) continue;
    viejo[propiedad] = nuevo[propiedad];
  }
}

function sincronizarHijos(viejo, nuevo) {
  const conClave = new Map();
  for (const hijo of viejo.children) {
    const clave = claveDe(hijo);
    if (clave !== undefined) conClave.set(clave, hijo);
  }

  let cursor = viejo.firstChild;
  for (const hijoNuevo of [...nuevo.childNodes]) {
    const clave = claveDe(hijoNuevo);
    let pareja = null;
    if (clave !== undefined) {
      const candidata = conClave.get(clave);
      if (candidata && mismoTipo(candidata, hijoNuevo)) pareja = candidata;
    } else if (cursor && claveDe(cursor) === undefined && mismoTipo(cursor, hijoNuevo)) {
      pareja = cursor;
    }

    if (!pareja) {
      viejo.insertBefore(hijoNuevo, cursor);
      continue;
    }
    if (pareja === cursor) cursor = cursor.nextSibling;
    else viejo.insertBefore(pareja, cursor);

    if (pareja.nodeType === Node.ELEMENT_NODE) sincronizarElemento(pareja, hijoNuevo);
    else if (pareja.data !== hijoNuevo.data) pareja.data = hijoNuevo.data;
  }

  while (cursor) {
    const siguiente = cursor.nextSibling;
    cursor.remove();
    cursor = siguiente;
  }
}

/** Deja `contenedor` con exactamente estos hijos, reutilizando los que ya tenía. */
export function pintarEn(contenedor, ...hijos) {
  const borrador = document.createDocumentFragment();
  agregar(borrador, hijos);
  sincronizarHijos(contenedor, borrador);
}
