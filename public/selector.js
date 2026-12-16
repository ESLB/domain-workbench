// El desplegable con buscador con el que se elige todo: una frase, un bloque,
// un tag… Hay uno solo en la página y se abre junto a lo que lo pide.

import { buscarOpciones } from '/lib/filtros.js';
import { normalizarTexto } from '/lib/texto.js';
import { h, pintarEn } from './dom.js';

const TOPE = 60;
const MARGEN = 8;

const caja = document.getElementById('selector');
let pedido = null;
let texto = '';
let activa = 0;

/**
 * @param {object} nuevo
 * @param {Element|{x: number, y: number}} nuevo.ancla junto a qué se abre
 * @param {string} nuevo.titulo
 * @param {() => {id: string, texto: string, detalle?: string, color?: string, marcada?: boolean}[]} nuevo.opciones
 * @param {(id: string) => void} nuevo.alElegir
 * @param {{texto: (escrito: string) => string, hacer: (escrito: string) => void}} [nuevo.crear] para usar lo escrito si no está en la lista
 * @param {{texto: string, hacer: () => void}} [nuevo.vacio] lo que se ofrece sin nada escrito
 * @param {string} [nuevo.inicial] lo que trae escrito al abrir
 * @param {boolean} [nuevo.seguir] no se cierra al elegir: para marcar varias
 */
export function abrirSelector(nuevo) {
  const donde = nuevo.ancla instanceof Element ? nuevo.ancla.getBoundingClientRect() : { left: nuevo.ancla.x, top: nuevo.ancla.y, bottom: nuevo.ancla.y };
  if (caja.matches(':popover-open')) caja.hidePopover();
  pedido = nuevo;
  texto = nuevo.inicial ?? '';
  activa = 0;
  pintarEn(caja);
  pintar();
  caja.showPopover();
  const { width, height } = caja.getBoundingClientRect();
  const x = Math.max(MARGEN, Math.min(donde.left, innerWidth - width - MARGEN));
  const cabeAbajo = donde.bottom + 4 + height <= innerHeight - MARGEN;
  caja.style.left = `${x}px`;
  caja.style.top = `${Math.max(MARGEN, cabeAbajo ? donde.bottom + 4 : Math.min(donde.top - height - 4, innerHeight - height - MARGEN))}px`;
  const campo = caja.querySelector('input');
  campo.focus();
  campo.select();
}

caja.addEventListener('toggle', (evento) => {
  if (evento.newState === 'closed' && !caja.matches(':popover-open')) pedido = null;
});

function lineas() {
  const escrito = texto.trim().replace(/\s+/g, ' ');
  const todas = pedido.opciones();
  const halladas = buscarOpciones(todas, escrito);
  const salida = halladas.slice(0, TOPE).map((o) => ({ ...o, hacer: () => pedido.alElegir(o.id) }));
  const exacta = todas.some((o) => normalizarTexto(o.texto) === normalizarTexto(escrito));
  const { crear, vacio } = pedido;
  if (crear && escrito !== '' && !exacta) {
    const linea = { id: ':crear', texto: crear.texto(escrito), accion: true, hacer: () => crear.hacer(escrito) };
    // Si lo escrito solo aparece en medio de otras opciones, lo más probable es que sea nuevo.
    const empiezaAlguna = salida.length > 0 && normalizarTexto(salida[0].texto).startsWith(normalizarTexto(escrito));
    if (empiezaAlguna) salida.push(linea);
    else salida.unshift(linea);
  }
  if (vacio && escrito === '') salida.unshift({ id: ':vacio', texto: vacio.texto, accion: true, hacer: vacio.hacer });
  return { salida, sobran: halladas.length - TOPE };
}

function elegir(linea) {
  const actual = pedido;
  if (!actual.seguir) {
    caja.hidePopover();
    linea.hacer();
    return;
  }
  linea.hacer();
  if (pedido !== actual) return;
  texto = '';
  const campo = caja.querySelector('input');
  campo.value = '';
  pintar();
  campo.focus();
}

function pintar() {
  const { salida, sobran } = lineas();
  activa = Math.max(0, Math.min(activa, salida.length - 1));
  pintarEn(
    caja,
    h('div', { class: 'selector-titulo' }, pedido.titulo),
    h('input', {
      type: 'text',
      value: texto,
      'aria-label': pedido.titulo,
      placeholder: 'Escribe para buscar…',
      autocomplete: 'off',
      spellcheck: 'false',
      oninput: (evento) => {
        texto = evento.target.value;
        activa = 0;
        pintar();
      },
      onkeydown: (evento) => {
        if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
          activa = (activa + (evento.key === 'ArrowDown' ? 1 : -1) + salida.length) % Math.max(1, salida.length);
          pintar();
          caja.querySelector('.activa')?.scrollIntoView({ block: 'nearest' });
        } else if (evento.key === 'Enter') {
          if (salida[activa]) elegir(salida[activa]);
        } else {
          return;
        }
        evento.preventDefault();
        evento.stopPropagation();
      },
    }),
    h(
      'ul',
      { role: 'listbox', 'aria-label': pedido.titulo },
      salida.map((linea, i) =>
        h(
          'li',
          {
            role: 'option',
            'aria-selected': String(i === activa),
            class: [i === activa && 'activa', linea.accion && 'accion'],
            dataset: { id: linea.id },
            onpointermove: () => {
              if (activa === i) return;
              activa = i;
              pintar();
            },
            // Que el campo no pierda el cursor al elegir con el ratón.
            onmousedown: (evento) => evento.preventDefault(),
            onclick: () => elegir(linea),
          },
          pedido.seguir && !linea.accion && h('span', { class: 'marca' }, linea.marcada ? '✓' : ''),
          linea.color && h('span', { class: 'muestra', style: { '--color': linea.color } }),
          h('span', { class: 'texto' }, linea.texto),
          linea.detalle && h('span', { class: 'cuenta' }, linea.detalle),
        ),
      ),
      salida.length === 0 && h('li', { class: 'nada' }, pedido.crear ? 'Escribe para crear el primero.' : 'Nada coincide.'),
      sobran > 0 && h('li', { class: 'nada' }, `y ${sobran} más: sigue escribiendo`),
    ),
  );
}
