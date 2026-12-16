// El diálogo de listas: focos, tags, colores y personas.

import { LISTAS, usoDe } from '/lib/listas.js';
import { h, pintarEn } from './dom.js';

const ORDEN = ['focos', 'tags', 'colores', 'personas'];

export function pintarListas(dialogo, { estado, acciones }) {
  const seccion = (lista) => {
    const { uno, titulo, soloBloques } = LISTAS[lista];
    const uso = usoDe(estado.doc, lista);
    return h(
      'section',
      { dataset: { id: lista } },
      h('h3', titulo),
      h(
        'ul',
        estado.doc[lista].map((e) =>
          h(
            'li',
            { dataset: { id: e.id } },
            lista === 'colores' && h('input', { type: 'color', value: e.color, 'aria-label': `Color de «${e.nombre}»`, onchange: (evento) => acciones.cambiarEnLista(lista, e.id, { color: evento.target.value }) }),
            h('input', {
              type: 'text',
              value: e.nombre,
              'aria-label': `Nombre de ${uno}`,
              onchange: (evento) => {
                if (!acciones.cambiarEnLista(lista, e.id, { nombre: evento.target.value })) evento.target.value = e.nombre;
              },
              onkeydown: (evento) => {
                if (evento.key === 'Enter') evento.target.blur();
              },
            }),
            h('span', { class: 'cuenta', title: soloBloques ? 'Bloques que lo llevan' : 'Bloques y flechas que lo llevan' }, String(uso.get(e.id))),
            h('button', { type: 'button', class: 'quitar', title: `Eliminar «${e.nombre}»`, 'aria-label': `Eliminar «${e.nombre}»`, onclick: () => acciones.eliminarDeLista(lista, e.id) }, '×'),
          ),
        ),
      ),
      h(
        'form',
        {
          onsubmit: (evento) => {
            evento.preventDefault();
            const campo = evento.target.elements.nombre;
            if (acciones.agregarALista(lista, campo.value)) campo.value = '';
          },
        },
        h('input', { type: 'text', name: 'nombre', placeholder: `Agregar ${uno}…`, 'aria-label': `Agregar ${uno}`, autocomplete: 'off' }),
      ),
    );
  };
  // Los campos de «Agregar…» se sincronizan vacíos: se conserva lo que haya escrito a medias.
  const aMedias = [...dialogo.querySelectorAll('form input')].map((campo) => campo.value);
  pintarEn(
    dialogo,
    h('div', { class: 'dialogo-cabecera' }, h('h2', 'Listas'), h('button', { type: 'button', onclick: () => dialogo.close() }, 'Cerrar')),
    h('p', { class: 'nada' }, 'Cambiar un nombre lo cambia en todas partes. Eliminar algo lo quita de los bloques y las flechas que lo llevan, sin borrarlos.'),
    h('p', { id: 'error-de-listas', class: 'error', role: 'alert' }, acciones.errorDeListas()),
    h('div', { class: 'listas' }, ORDEN.map(seccion)),
  );
  for (const [i, campo] of [...dialogo.querySelectorAll('form input')].entries()) if (aMedias[i]) campo.value = aMedias[i];
}
