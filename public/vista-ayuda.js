import { h, pintarEn } from './dom.js';

const SECCIONES = [
  ['La idea', [
    'Todo es un bloque: un sustantivo, un verbo, un enunciado, quién lo dijo, la evidencia.',
    'Una flecha une dos bloques con una frase. También puede tener un extremo suelto, o los dos, y conectarse después.',
    'La herramienta no sabe qué significa ninguna frase: el significado lo das tú al usarlas.',
  ]],
  ['Focos', [
    'Solo los bloques se marcan en focos. Una flecha se ve en un foco cuando todos sus bloques están en él.',
    'El «+2» de un bloque son bloques conectados con él que no están en el foco: púlsalo para agregarlos.',
    'Los bloques que creas o conectas con un foco puesto entran en él.',
    '«Todo» y cada foco guardan sus propias posiciones. Al principio el mapa se acomoda solo; desde que mueves algo, todo se queda donde está. «Ordenar» lo acomoda de nuevo.',
  ]],
  ['En el mapa', [
    'Doble clic en el fondo: crear un bloque. En un bloque o en una frase: cambiar el texto.',
    'Arrastrar el punto azul de un bloque hasta otro: crear una flecha. Si lo sueltas en el fondo, queda con ese extremo suelto.',
    'Arrastrar un extremo suelto (el círculo) hasta un bloque: conectarlo.',
    'Arrastrar un bloque: moverlo. Arrastrar la frase de una flecha, o su línea si está seleccionada: curvarla. Para volver al trazo automático, el botón está en su detalle.',
    'Arrastrar el fondo: moverse. Rueda: moverse. Ctrl + rueda: acercar.',
    'Mayús + arrastrar el fondo, o Ctrl + clic: seleccionar varios.',
  ]],
  ['En la tabla', [
    'Intro en un título: crear el bloque siguiente. ↑ y ↓: cambiar de fila.',
    'Ctrl + clic y Mayús + clic: seleccionar varios.',
    'El orden no se rehace mientras editas, para que la fila no se mueva; se rehace al cambiar de vista, foco, filtro u orden.',
  ]],
  ['Teclado', [
    'N: nuevo bloque · / : buscar · F2: cambiar el texto de lo seleccionado · Supr: eliminar · Esc: quitar la selección',
    'Ctrl+Z: deshacer · Ctrl+Mayús+Z o Ctrl+Y: rehacer',
  ]],
];

export function pintarAyuda(dialogo, { estado }) {
  pintarEn(
    dialogo,
    h('div', { class: 'dialogo-cabecera' }, h('h2', 'Ayuda'), h('button', { type: 'button', onclick: () => dialogo.close() }, 'Cerrar')),
    SECCIONES.map(([titulo, puntos]) => h('section', h('h3', titulo), h('ul', puntos.map((punto) => h('li', punto))))),
    h('section', h('h3', 'Tus datos'), h('p', h('code', estado.ruta ?? '')), h('p', 'Los archivos adjuntos se guardan al lado, en la carpeta adjuntos. Cada día se hace una copia de los datos en la carpeta copias.')),
  );
}
