// Lo que comparten las vistas.

import { h } from './dom.js';

export const tituloDe = (bloque) => bloque.titulo.trim() || 'Sin título';
export const fraseDe = (flecha) => flecha.frase || 'sin frase';
export const signoDe = (flecha) => (flecha.doble ? '↔' : '→');

export function colorDe(estado, e) {
  return e.color === null ? null : estado.doc.colores.find((c) => c.id === e.color);
}

/** Los chips de una lista (tags, personas o focos) que lleva `e`. */
export function chips(estado, lista, e, alQuitar) {
  return e[lista].map((id) => {
    const { nombre } = estado.doc[lista].find((x) => x.id === id);
    return h(
      'span',
      { class: ['chip', `de-${lista}`], title: nombre, dataset: { id } },
      h('span', { class: 'chip-texto' }, nombre),
      alQuitar && h('button', { type: 'button', class: 'quitar', title: `Quitar «${nombre}»`, 'aria-label': `Quitar «${nombre}»`, onclick: () => alQuitar(id) }, '×'),
    );
  });
}
