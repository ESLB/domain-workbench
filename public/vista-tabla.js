// Vista de tabla, de bloques o de flechas. Solo se dibujan las filas que caben
// en la pantalla, así que da igual que haya miles.

import { ordenar } from '/lib/filtros.js';
import { h, pintarEn } from './dom.js';
import { chips, colorDe, fraseDe, signoDe, tituloDe } from './piezas.js';

/** Debe coincidir con `.fila` en estilos.css. */
const ALTO_DE_FILA = 36;
const FILAS_DE_MARGEN = 8;

export function crearTabla(seccion, { estado, acciones }) {
  const cabecera = h('div', { class: 'fila cabecera' });
  const cuerpo = h('div', { class: 'filas' });
  const marco = h('div', { class: 'tabla-marco', tabindex: '-1' }, cabecera, cuerpo);
  seccion.append(marco);

  /** Las filas, en su orden, y de qué salió ese orden. */
  let ids = [];
  let origen = '';
  /** La fila por la que empezó la selección con Mayús. */
  let ancla = null;

  let pendiente = null;
  marco.addEventListener('scroll', () => {
    pendiente ??= requestAnimationFrame(() => {
      pendiente = null;
      if (estado.doc) pintarFilas();
    });
  });

  const lista = () => (estado.ui.vista === 'flechas' ? 'flechas' : 'bloques');

  /**
   * El orden solo se rehace al cambiar de vista, de foco, de filtros o de
   * orden: si no, editar una fila la movería de sitio o la haría desaparecer.
   * Lo que aparece entre medias entra arriba, o detrás de `tras`.
   */
  function ponerAlDia(tras) {
    const { foco, filtros, orden } = estado.ui;
    const clave = JSON.stringify([lista(), foco, filtros, orden, estado.cargas]);
    const indice = estado.indice[lista()];
    const alcance = estado.alcance[lista()];
    // El recién creado entra aunque no cumpla los filtros: hay que poder escribirlo.
    const entra = (id) => alcance.has(id) && (estado.coinciden.has(id) || estado.nuevo === id);
    if (clave !== origen) {
      origen = clave;
      ids = ordenar(estado.doc[lista()].filter((e) => entra(e.id)), orden, estado.indice).map((e) => e.id);
      marco.scrollTop = 0;
      return;
    }
    ids = ids.filter((id) => indice.has(id) && alcance.has(id));
    const estan = new Set(ids);
    const nuevos = estado.doc[lista()].filter((e) => !estan.has(e.id) && entra(e.id)).map((e) => e.id);
    if (nuevos.length > 0) ids.splice(tras === null ? 0 : ids.indexOf(tras) + 1, 0, ...nuevos);
  }

  function alPulsar(evento, id) {
    if (evento.button !== 0 || evento.target.closest('button')) return;
    if (evento.shiftKey && ancla !== null && ids.includes(ancla)) {
      evento.preventDefault();
      const [i, j] = [ids.indexOf(ancla), ids.indexOf(id)].sort((a, b) => a - b);
      acciones.seleccionar(ids.slice(i, j + 1));
      return;
    }
    ancla = id;
    if (evento.ctrlKey || evento.metaKey) {
      evento.preventDefault();
      acciones.alternarSeleccion(id);
    } else {
      acciones.seleccionar([id]);
    }
  }

  function alTeclear(evento, id) {
    const { key } = evento;
    if (key === 'Enter' && !evento.isComposing) {
      evento.preventDefault();
      if (lista() === 'bloques') acciones.seguirCreando(id);
      return;
    }
    if (key === 'Escape') {
      evento.target.blur();
      return;
    }
    if (key !== 'ArrowDown' && key !== 'ArrowUp') return;
    evento.preventDefault();
    const siguiente = ids[ids.indexOf(id) + (key === 'ArrowDown' ? 1 : -1)];
    if (siguiente) enfocar(siguiente);
  }

  /** Deja la fila a la vista, seleccionada y con el cursor en su texto. */
  function enfocar(id) {
    acciones.seleccionar([id]);
    traer(id);
    pintarFilas();
    cuerpo.querySelector(`[data-id="${id}"] .texto-de-fila`)?.focus();
  }

  function traer(id) {
    const i = ids.indexOf(id);
    if (i === -1) return;
    const arriba = i * ALTO_DE_FILA;
    const visible = marco.clientHeight - ALTO_DE_FILA;
    if (arriba < marco.scrollTop) marco.scrollTop = arriba;
    else if (arriba + ALTO_DE_FILA > marco.scrollTop + visible) marco.scrollTop = arriba + ALTO_DE_FILA - visible;
  }

  function fila(id, i) {
    const e = estado.indice[lista()].get(id);
    const color = colorDe(estado, e);
    const esBloque = lista() === 'bloques';
    const propias = esBloque ? estado.indice.flechasDe.get(id) : null;
    const extremo = (lado) =>
      h('span', { class: ['celda', 'extremo', e[lado] === null && 'nulo'] }, e[lado] === null ? 'suelto' : tituloDe(estado.indice.bloques.get(e[lado])));

    return h(
      'div',
      {
        class: ['fila', estado.seleccion.includes(id) && 'seleccionada', color && 'con-color'],
        style: { top: `${i * ALTO_DE_FILA}px`, ...(color && { '--color': color.color }) },
        dataset: { id },
        onpointerdown: (evento) => alPulsar(evento, id),
      },
      !esBloque && extremo('de'),
      esBloque
        ? h('input', {
            class: 'celda texto-de-fila',
            type: 'text',
            value: e.titulo,
            placeholder: 'Sin título',
            'aria-label': 'Título',
            autocomplete: 'off',
            onfocus: () => {
              if (estado.seleccion.length !== 1 || estado.seleccion[0] !== id) acciones.seleccionar([id]);
            },
            oninput: (evento) => acciones.cambiar(id, { titulo: evento.target.value }),
            onkeydown: (evento) => alTeclear(evento, id),
            onblur: () => acciones.soltarNuevo(id),
          })
        : h(
            'span',
            { class: 'celda' },
            h(
              'button',
              { type: 'button', class: ['frase-de-fila', 'texto-de-fila', e.frase === '' && 'nulo'], title: 'Cambiar la frase', onclick: (evento) => acciones.elegirFrase(id, evento.currentTarget), onkeydown: (evento) => evento.key !== 'Enter' && alTeclear(evento, id) },
              `${fraseDe(e)} ${signoDe(e)}`,
            ),
          ),
      !esBloque && extremo('a'),
      h('span', { class: 'celda' }, chips(estado, 'tags', e)),
      h('span', { class: 'celda' }, chips(estado, 'personas', e)),
      esBloque && h('span', { class: 'celda numero' }, propias.length > 0 && propias.length),
      esBloque && h('span', { class: 'celda numero' }, e.adjuntos.length > 0 && e.adjuntos.length),
    );
  }

  function pintarFilas() {
    const desde = Math.max(0, Math.floor(marco.scrollTop / ALTO_DE_FILA) - FILAS_DE_MARGEN);
    const hasta = Math.min(ids.length, Math.ceil((marco.scrollTop + marco.clientHeight) / ALTO_DE_FILA) + FILAS_DE_MARGEN);
    cuerpo.style.height = `${ids.length * ALTO_DE_FILA}px`;
    if (ids.length === 0) {
      const { foco, vista } = estado.ui;
      let mensaje = vista === 'flechas' ? 'Todavía no hay flechas. Se crean en el mapa o desde el detalle de un bloque.' : 'Todavía no hay bloques. Crea el primero con «+ Bloque».';
      if (foco !== null) mensaje = vista === 'flechas' ? 'No hay flechas entre los bloques de este foco.' : 'Este foco no tiene bloques. Selecciona alguno en «Todo» y agrégalo desde el detalle.';
      if (estado.filtrando) mensaje = 'Nada coincide con la búsqueda o los filtros.';
      pintarEn(cuerpo, h('p', { class: 'vacio' }, mensaje));
      return;
    }
    pintarEn(cuerpo, ids.slice(desde, hasta).map((id, i) => fila(id, desde + i)));
  }

  function pintar({ tras = null } = {}) {
    const titulos = lista() === 'bloques' ? ['Título', 'Tags', 'Personas', 'Flechas', 'Adjuntos'] : ['De', 'Frase', 'A', 'Tags', 'Personas'];
    marco.dataset.lista = lista();
    pintarEn(cabecera, titulos.map((titulo) => h('span', { class: 'celda' }, titulo)));
    ponerAlDia(tras);
    pintarFilas();
  }

  return { pintar, enfocar, traer, ids: () => ids };
}
