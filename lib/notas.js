// Notas con formato: un Markdown mínimo, con negrita y viñetas. Módulo puro.
//
// La nota se guarda como texto. Al mostrarla:
// - `**texto**` es negrita;
// - una línea que empieza por "- " (o "* ", o "• ") es una viñeta, y con dos
//   espacios más de sangría, una subviñeta de la anterior;
// - una línea en blanco separa párrafos, y dentro de un párrafo se respetan
//   los saltos de línea.
// Todo lo demás es texto tal cual.

const NEGRITA = /\*\*(\S(?:.*?\S)?)\*\*/g;
const VINETA = /^([ \t]*)([-*•])[ \t]+(.*)$/;
const SANGRIA_POR_NIVEL = 2;

/** Ancho de una sangría en espacios; una tabulación vale un nivel. */
const anchoDe = (sangria) => [...sangria].reduce((ancho, caracter) => ancho + (caracter === '\t' ? SANGRIA_POR_NIVEL : 1), 0);

/**
 * Parte una línea en trozos normales y en negrita.
 * @returns {{texto: string, negrita: boolean}[]}
 */
export function partesDeLinea(linea) {
  const partes = [];
  let desde = 0;
  for (const hallazgo of linea.matchAll(NEGRITA)) {
    if (hallazgo.index > desde) partes.push({ texto: linea.slice(desde, hallazgo.index), negrita: false });
    partes.push({ texto: hallazgo[1], negrita: true });
    desde = hallazgo.index + hallazgo[0].length;
  }
  if (desde < linea.length) partes.push({ texto: linea.slice(desde), negrita: false });
  return partes;
}

/**
 * La nota como bloques, en orden: párrafos y listas de viñetas.
 *
 * @typedef {{texto: string, negrita: boolean}[]} Partes
 * @typedef {{partes: Partes, hijos: Item[]}} Item
 * @returns {({tipo: 'parrafo', lineas: Partes[]} | {tipo: 'lista', items: Item[]})[]}
 */
export function bloquesDeNota(nota) {
  const bloques = [];
  let parrafo = null;
  /** `niveles[n]` es la lista donde se cuelgan las viñetas de nivel n; null fuera de una lista. */
  let niveles = null;

  for (const linea of nota.split(/\r?\n/)) {
    const vineta = VINETA.exec(linea);
    if (vineta) {
      parrafo = null;
      if (!niveles) {
        const lista = { tipo: 'lista', items: [] };
        bloques.push(lista);
        niveles = [lista.items];
      }
      // Una viñeta puede bajar como mucho un nivel respecto de la anterior.
      const nivel = Math.min(Math.floor(anchoDe(vineta[1]) / SANGRIA_POR_NIVEL), niveles.length - 1);
      const item = { partes: partesDeLinea(vineta[3].trimEnd()), hijos: [] };
      niveles[nivel].push(item);
      niveles.length = nivel + 1;
      niveles.push(item.hijos);
    } else if (linea.trim() === '') {
      parrafo = null;
      niveles = null;
    } else {
      niveles = null;
      if (!parrafo) {
        parrafo = { tipo: 'parrafo', lineas: [] };
        bloques.push(parrafo);
      }
      parrafo.lineas.push(partesDeLinea(linea.trim()));
    }
  }
  return bloques;
}

/** La nota sin marcas de formato, para donde solo cabe texto: las viñetas quedan como "• ". */
export function textoPlanoDeNota(nota) {
  const plano = (partes) => partes.map((parte) => parte.texto).join('');
  const lineas = [];
  const escribir = (items, nivel) => {
    for (const item of items) {
      lineas.push(`${'  '.repeat(nivel)}• ${plano(item.partes)}`);
      escribir(item.hijos, nivel + 1);
    }
  };
  for (const bloque of bloquesDeNota(nota)) {
    if (lineas.length > 0) lineas.push('');
    if (bloque.tipo === 'lista') escribir(bloque.items, 0);
    else for (const linea of bloque.lineas) lineas.push(plano(linea));
  }
  return lineas.join('\n');
}

// ---------------------------------------------------------------------------
// Ayudas para escribir la nota
//
// Cada una recibe el texto y la selección del campo (`inicio` y `fin`, iguales
// si solo hay cursor) y devuelve el texto y la selección que quedan.
// ---------------------------------------------------------------------------

/** Dónde empiezan y terminan las líneas que toca la selección. */
function lineasDe(texto, inicio, fin) {
  // Una selección que acaba justo al empezar una línea no la incluye.
  const ultimo = fin > inicio && texto[fin - 1] === '\n' ? fin - 1 : fin;
  const desde = texto.lastIndexOf('\n', inicio - 1) + 1;
  const salto = texto.indexOf('\n', ultimo);
  return { desde, hasta: salto === -1 ? texto.length : salto };
}

/** Cambia las líneas de la selección una a una. Con solo cursor, este acompaña al texto de su línea; si no, quedan seleccionadas las líneas. */
function cambiarLineas(texto, inicio, fin, cambio) {
  const { desde, hasta } = lineasDe(texto, inicio, fin);
  const lineas = texto.slice(desde, hasta).split('\n');
  const nuevas = lineas.map(cambio);
  const reemplazo = nuevas.join('\n');
  const resultado = texto.slice(0, desde) + reemplazo + texto.slice(hasta);
  if (inicio !== fin) return { texto: resultado, inicio: desde, fin: desde + reemplazo.length };
  const cursor = Math.max(desde, inicio + nuevas[0].length - lineas[0].length);
  return { texto: resultado, inicio: cursor, fin: cursor };
}

/**
 * Pone o quita la negrita de lo seleccionado. Sin selección, deja las marcas
 * con el cursor en medio. En una selección de varias líneas marca cada línea
 * por separado, después de su viñeta si la tiene.
 */
export function alternarNegrita(texto, inicio, fin) {
  if (inicio === fin) {
    return { texto: `${texto.slice(0, inicio)}****${texto.slice(fin)}`, inicio: inicio + 2, fin: inicio + 2 };
  }
  const seleccion = texto.slice(inicio, fin);
  if (texto.slice(inicio - 2, inicio) === '**' && texto.slice(fin, fin + 2) === '**') {
    return { texto: texto.slice(0, inicio - 2) + seleccion + texto.slice(fin + 2), inicio: inicio - 2, fin: fin - 2 };
  }
  if (seleccion.length > 4 && seleccion.startsWith('**') && seleccion.endsWith('**')) {
    return { texto: texto.slice(0, inicio) + seleccion.slice(2, -2) + texto.slice(fin), inicio, fin: fin - 4 };
  }
  const marcada = seleccion
    .split('\n')
    .map((linea) => {
      const [, antes, nucleo, despues] = /^((?:[ \t]*[-*•][ \t]+)?\s*)(.*?)(\s*)$/.exec(linea);
      return nucleo === '' ? linea : `${antes}**${nucleo}**${despues}`;
    })
    .join('\n');
  return { texto: texto.slice(0, inicio) + marcada + texto.slice(fin), inicio, fin: inicio + marcada.length };
}

/** Convierte en viñetas las líneas de la selección, o les quita la viñeta si ya la tienen todas. */
export function alternarVinetas(texto, inicio, fin) {
  const { desde, hasta } = lineasDe(texto, inicio, fin);
  const lineas = texto.slice(desde, hasta).split('\n');
  const conTexto = lineas.filter((linea) => linea.trim() !== '');
  const quitar = conTexto.length > 0 && conTexto.every((linea) => VINETA.test(linea));
  return cambiarLineas(texto, inicio, fin, (linea) => {
    const vineta = VINETA.exec(linea);
    if (quitar) return vineta ? vineta[1] + vineta[3] : linea;
    // Las líneas en blanco de en medio se dejan; una sola línea en blanco sí estrena viñeta.
    if (vineta || (linea.trim() === '' && lineas.length > 1)) return linea;
    const [, sangria, resto] = /^([ \t]*)(.*)$/.exec(linea);
    return `${sangria}- ${resto}`;
  });
}

/** Quita un nivel de sangría del principio de una línea. */
const quitarUnNivel = (linea) => linea.replace(/^(?:\t| {1,2})/, '');

/**
 * Lo que hace Intro dentro de una viñeta: abre la siguiente con la misma
 * sangría. En una viñeta vacía, la sube un nivel o, si ya está arriba, la quita.
 * @returns {{texto: string, inicio: number, fin: number}|null} null si el cursor no está en una viñeta
 */
export function continuarVineta(texto, cursor) {
  const { desde, hasta } = lineasDe(texto, cursor, cursor);
  const vineta = VINETA.exec(texto.slice(desde, hasta));
  if (!vineta) return null;
  const [, sangria, marca, contenido] = vineta;
  if (contenido.trim() === '') {
    const linea = anchoDe(sangria) >= SANGRIA_POR_NIVEL ? `${quitarUnNivel(sangria)}${marca} ` : '';
    return { texto: texto.slice(0, desde) + linea + texto.slice(hasta), inicio: desde + linea.length, fin: desde + linea.length };
  }
  // Con el cursor antes del texto de la viñeta, Intro es un salto de línea normal.
  if (cursor < hasta - contenido.length) return null;
  const nueva = `\n${sangria}${marca} `;
  return { texto: texto.slice(0, cursor) + nueva + texto.slice(cursor), inicio: cursor + nueva.length, fin: cursor + nueva.length };
}

/**
 * Baja (`direccion` 1) o sube (-1) un nivel las viñetas de la selección.
 * @returns {{texto: string, inicio: number, fin: number}|null} null si la selección no toca ninguna viñeta
 */
export function sangrarVinetas(texto, inicio, fin, direccion) {
  const { desde, hasta } = lineasDe(texto, inicio, fin);
  if (!texto.slice(desde, hasta).split('\n').some((linea) => VINETA.test(linea))) return null;
  return cambiarLineas(texto, inicio, fin, (linea) => {
    if (!VINETA.test(linea)) return linea;
    return direccion > 0 ? `${' '.repeat(SANGRIA_POR_NIVEL)}${linea}` : quitarUnNivel(linea);
  });
}
