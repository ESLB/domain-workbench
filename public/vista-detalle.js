// El panel de detalle, el mismo en todas las vistas: un bloque, una flecha o
// varios a la vez.

import { vecinosFuera } from '/lib/focos.js';
import { LISTAS } from '/lib/listas.js';
import { alternarNegrita, alternarVinetas, bloquesDeNota, continuarVineta, sangrarVinetas } from '/lib/notas.js';
import { h, pintarEn } from './dom.js';
import { chips, colorDe, fraseDe, signoDe, tituloDe } from './piezas.js';

const IMAGEN = /\.(png|jpe?g|gif|webp)$/;

export function crearDetalle(panel, { estado, acciones }) {
  /** El id cuya descripción se está escribiendo, o null. */
  let escribiendo = null;
  /** El id del bloque con el formulario de enlace abierto, o null. */
  let conEnlace = null;

  const boton = (texto, alPulsar, extra = {}) => h('button', { type: 'button', onclick: alPulsar, ...extra }, texto);

  // --- Lo que comparten bloques y flechas ------------------------------------

  function cabecera(texto, ids) {
    return h(
      'div',
      { class: 'detalle-cabecera' },
      h('h2', texto),
      ids.length > 0 && boton('Eliminar', () => acciones.eliminar(ids), { class: 'peligro', title: 'Eliminar (Supr)' }),
      boton('»', acciones.esconderDetalle, { title: 'Esconder el detalle', 'aria-label': 'Esconder el detalle' }),
    );
  }

  const fila = (titulo, ...contenido) => h('div', { class: 'propiedad' }, h('span', { class: 'propiedad-nombre' }, titulo), h('div', { class: 'propiedad-valor' }, contenido));

  function filasDeListas(e) {
    const color = colorDe(estado, e);
    const abrir = (lista) => (evento) => acciones.elegirDeLista(lista, [e.id], evento.currentTarget);
    const conChips = (lista) => [
      chips(estado, lista, e, (id) => acciones.quitar(lista, id, [e.id])),
      boton('+', abrir(lista), { class: 'agregar', title: `Agregar ${LISTAS[lista].uno}`, 'aria-label': `Agregar ${LISTAS[lista].uno}`, dataset: { id: `agregar-${lista}` } }),
    ];
    return [
      fila('Tags', conChips('tags')),
      fila(
        'Color',
        h('button', { type: 'button', class: ['color-elegido', !color && 'nulo'], onclick: abrir('colores') }, color && h('span', { class: 'muestra', style: { '--color': color.color } }), color ? color.nombre : 'Sin color'),
      ),
      fila('Personas', conChips('personas')),
      'focos' in e && fila('Focos', conChips('focos')),
    ];
  }

  const partes = (linea) => linea.map((parte) => (parte.negrita ? h('strong', parte.texto) : parte.texto));
  const vinetas = (items) => h('ul', items.map((item) => h('li', partes(item.partes), item.hijos.length > 0 && vinetas(item.hijos))));
  const nota = (texto) =>
    bloquesDeNota(texto).map((bloque) =>
      bloque.tipo === 'lista' ? vinetas(bloque.items) : h('p', bloque.lineas.map((linea, i) => [i > 0 && h('br'), partes(linea)])),
    );

  function descripcion(e) {
    const cerrada = e.descripcion !== '' && escribiendo !== e.id;
    const abrir = () => {
      escribiendo = e.id;
      pintar();
      panel.querySelector('.descripcion')?.focus();
    };
    const ponerTexto = (campo, resultado) => {
      campo.value = resultado.texto;
      campo.setSelectionRange(resultado.inicio, resultado.fin);
      acciones.cambiar(e.id, { descripcion: resultado.texto });
    };
    return h(
      'section',
      h('h3', 'Descripción'),
      cerrada
        ? h(
            'div',
            {
              class: 'descripcion-leida',
              tabindex: '0',
              role: 'button',
              title: 'Editar la descripción',
              onclick: () => {
                if (getSelection().isCollapsed) abrir();
              },
              onkeydown: (evento) => {
                if (evento.key !== 'Enter') return;
                evento.preventDefault();
                abrir();
              },
            },
            nota(e.descripcion),
          )
        : h('textarea', {
            class: 'descripcion',
            value: e.descripcion,
            placeholder: 'Escribe aquí. Ctrl+B pone negrita y «- » empieza una viñeta.',
            'aria-label': 'Descripción',
            dataset: { id: `descripcion-${e.id}` },
            onfocus: () => {
              escribiendo = e.id;
            },
            onblur: () => {
              escribiendo = null;
              acciones.repintar();
            },
            oninput: (evento) => acciones.cambiar(e.id, { descripcion: evento.target.value }),
            onkeydown: (evento) => {
              const campo = evento.target;
              const { value: texto, selectionStart: inicio, selectionEnd: fin } = campo;
              const conCtrl = evento.ctrlKey || evento.metaKey;
              let resultado = null;
              if (conCtrl && evento.key.toLowerCase() === 'b') resultado = alternarNegrita(texto, inicio, fin);
              else if (conCtrl && evento.shiftKey && evento.code === 'Digit8') resultado = alternarVinetas(texto, inicio, fin);
              else if (evento.key === 'Enter' && !evento.shiftKey && !conCtrl && inicio === fin) resultado = continuarVineta(texto, inicio);
              else if (evento.key === 'Tab') resultado = sangrarVinetas(texto, inicio, fin, evento.shiftKey ? -1 : 1);
              else if (evento.key === 'Escape') campo.blur();
              if (!resultado) return;
              evento.preventDefault();
              ponerTexto(campo, resultado);
            },
          }),
    );
  }

  const fecha = (iso) => (iso ? new Date(iso).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  const pie = (e) => h('p', { class: 'detalle-pie' }, `Creado: ${fecha(e.creado)} · Editado: ${fecha(e.editado)}`);

  // --- Bloque ----------------------------------------------------------------

  function flechasDelBloque(b) {
    const suyas = estado.indice.flechasDe.get(b.id);
    const { foco } = estado.ui;
    const fuera = new Set(vecinosFuera(estado.indice, foco, b.id).map((vecino) => vecino.id));
    const una = (f) => {
      const sale = f.de === b.id;
      const otro = sale ? f.a : f.de;
      const sentido = f.doble ? '↔' : sale ? '→' : '←';
      return h(
        'li',
        { dataset: { id: f.id }, class: fuera.has(otro) && 'de-fuera' },
        h('span', { class: 'sentido', title: f.doble ? 'En los dos sentidos' : sale ? 'Sale de este bloque' : 'Llega a este bloque' }, sentido),
        h('button', { type: 'button', class: ['enlace', f.frase === '' && 'nulo'], title: 'Ver la flecha', onclick: () => acciones.irA(f.id) }, fraseDe(f)),
        otro === null
          ? h('button', { type: 'button', class: 'enlace nulo', title: 'Elegir el bloque', onclick: (evento) => acciones.elegirExtremo(f.id, sale ? 'a' : 'de', evento.currentTarget) }, 'suelto')
          : h('button', { type: 'button', class: 'enlace bloque', title: 'Ver el bloque', onclick: () => acciones.irA(otro) }, otro === b.id ? 'sí mismo' : tituloDe(estado.indice.bloques.get(otro))),
        fuera.has(otro) && boton('+ foco', () => acciones.poner('focos', foco, [otro]), { class: 'chico', title: 'Agregar el bloque al foco, para que se vea la flecha' }),
      );
    };
    return h(
      'section',
      h(
        'h3',
        `Flechas${suyas.length > 0 ? ` (${suyas.length})` : ''}`,
        h(
          'span',
          { class: 'acciones' },
          fuera.size > 1 && boton(`+ foco (${fuera.size})`, () => acciones.poner('focos', foco, [...fuera]), { class: 'chico', title: 'Agregar al foco todos los bloques conectados con este que no están' }),
          boton('+ Sale', (evento) => acciones.nuevaDesde(b.id, 'de', evento.currentTarget), { class: 'chico', title: 'Nueva flecha que sale de este bloque' }),
          boton('+ Llega', (evento) => acciones.nuevaDesde(b.id, 'a', evento.currentTarget), { class: 'chico', title: 'Nueva flecha que llega a este bloque' }),
        ),
      ),
      suyas.length > 0 && h('ul', { class: 'lista-de-flechas' }, suyas.map(una)),
    );
  }

  const tamano = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

  function formularioDeEnlace(b) {
    const cerrar = () => {
      conEnlace = null;
      pintar();
    };
    return h(
      'form',
      {
        class: 'nuevo-enlace',
        dataset: { id: 'nuevo-enlace' },
        onsubmit: (evento) => {
          evento.preventDefault();
          const { url, nombre } = evento.target.elements;
          if (acciones.agregarEnlace(b.id, url.value, nombre.value)) cerrar();
          else url.focus();
        },
        onkeydown: (evento) => {
          if (evento.key === 'Escape') cerrar();
        },
      },
      h('input', { type: 'text', name: 'url', placeholder: 'https://…', 'aria-label': 'Dirección del enlace', autocomplete: 'off', spellcheck: 'false' }),
      h('input', { type: 'text', name: 'nombre', placeholder: 'Nombre (opcional)', 'aria-label': 'Nombre del enlace', autocomplete: 'off' }),
      h('button', { type: 'submit', class: 'chico' }, 'Agregar'),
    );
  }

  function adjuntos(b) {
    const uno = (a) => {
      const href = a.tipo === 'enlace' ? a.url : `/adjuntos/${a.archivo}`;
      const esImagen = a.tipo === 'archivo' && IMAGEN.test(a.archivo);
      const seAbre = a.tipo === 'enlace' || esImagen || /\.(pdf|txt|md)$/.test(a.archivo);
      return h(
        'li',
        { dataset: { id: a.id } },
        h(
          'a',
          { href, title: a.tipo === 'enlace' ? a.url : a.nombre, rel: 'noreferrer', ...(seAbre ? { target: '_blank' } : { download: a.nombre }) },
          esImagen ? h('img', { src: href, alt: '', loading: 'lazy' }) : h('span', { class: 'tipo' }, a.tipo === 'enlace' ? '🔗' : '📄'),
          h('span', { class: 'nombre' }, a.nombre),
        ),
        a.tipo === 'archivo' && h('span', { class: 'cuenta' }, tamano(a.tamano ?? 0)),
        boton('×', () => acciones.quitarAdjunto(b.id, a.id), { class: 'quitar', title: 'Quitar', 'aria-label': `Quitar «${a.nombre}»` }),
      );
    };
    return h(
      'section',
      h(
        'h3',
        `Adjuntos${b.adjuntos.length > 0 ? ` (${b.adjuntos.length})` : ''}`,
        h(
          'span',
          { class: 'acciones' },
          boton('+ Enlace', () => {
            conEnlace = b.id;
            pintar();
            panel.querySelector('.nuevo-enlace input')?.focus();
          }, { class: 'chico' }),
          boton('+ Archivo', () => acciones.elegirArchivos(b.id), { class: 'chico', title: 'También puedes soltar archivos aquí o pegar una imagen' }),
        ),
      ),
      conEnlace === b.id && formularioDeEnlace(b),
      b.adjuntos.length > 0 && h('ul', { class: 'lista-de-adjuntos' }, b.adjuntos.map(uno)),
    );
  }

  function detalleDeBloque(b) {
    return [
      cabecera('Bloque', [b.id]),
      h('textarea', {
        class: 'titulo',
        rows: '1',
        value: b.titulo,
        placeholder: 'Sin título',
        'aria-label': 'Título',
        dataset: { id: `titulo-${b.id}` },
        oninput: (evento) => acciones.cambiar(b.id, { titulo: evento.target.value.replace(/\s*\n\s*/g, ' ') }),
        onkeydown: (evento) => {
          if (evento.key !== 'Enter' && evento.key !== 'Escape') return;
          evento.preventDefault();
          evento.target.blur();
        },
      }),
      filasDeListas(b),
      descripcion(b),
      flechasDelBloque(b),
      adjuntos(b),
      pie(b),
    ];
  }

  // --- Flecha ----------------------------------------------------------------

  function detalleDeFlecha(f) {
    const extremo = (lado, titulo) => {
      const b = f[lado] === null ? null : estado.indice.bloques.get(f[lado]);
      const elegir = (evento) => acciones.elegirExtremo(f.id, lado, evento.currentTarget);
      return fila(
        titulo,
        b ? h('button', { type: 'button', class: 'enlace bloque', title: 'Ver el bloque', onclick: () => acciones.irA(b.id) }, tituloDe(b)) : h('span', { class: 'nulo' }, 'suelto'),
        boton(b ? 'Cambiar' : 'Elegir', elegir, { class: 'chico' }),
      );
    };
    const sentido = (doble, texto, titulo) => boton(texto, () => acciones.cambiar(f.id, { doble }), { 'aria-pressed': String(f.doble === doble), title: titulo });
    return [
      cabecera('Flecha', [f.id]),
      h('button', { type: 'button', class: ['titulo', 'frase-elegida', f.frase === '' && 'nulo'], title: 'Cambiar la frase', onclick: (evento) => acciones.elegirFrase(f.id, evento.currentTarget) }, fraseDe(f)),
      extremo('de', 'De'),
      extremo('a', 'A'),
      fila(
        'Sentido',
        h('span', { class: 'segmento' }, sentido(false, '→', 'En un solo sentido'), sentido(true, '↔', 'La misma frase vale en los dos sentidos')),
        boton('Invertir', () => acciones.cambiar(f.id, { de: f.a, a: f.de }), { class: 'chico', title: 'Cambiar de lado los dos bloques' }),
      ),
      estado.ui.vista === 'mapa' && acciones.estaCurvada(f.id) && fila('Trazo', 'Ajustado a mano', boton('Automático', () => acciones.quitarCurva(f.id), { class: 'chico', title: 'Volver al trazo que elige el mapa' })),
      filasDeListas(f),
      descripcion(f),
      pie(f),
    ];
  }

  // --- Varios ----------------------------------------------------------------

  function detalleDeVarios(ids) {
    const deBloques = ids.filter((id) => estado.indice.bloques.has(id));
    const bloques = deBloques.length;
    const flechas = ids.length - bloques;
    const cuantos = [bloques > 0 && `${bloques} ${bloques === 1 ? 'bloque' : 'bloques'}`, flechas > 0 && `${flechas} ${flechas === 1 ? 'flecha' : 'flechas'}`].filter(Boolean).join(' y ');
    const deLista = (lista, cuales = ids) => fila(LISTAS[lista].titulo, boton('Poner o quitar…', (evento) => acciones.elegirDeLista(lista, cuales, evento.currentTarget), { class: 'chico' }));
    const entreSi = estado.doc.flechas.filter((f) => f.de !== null && f.a !== null && ids.includes(f.de) && ids.includes(f.a) && !ids.includes(f.id));
    const alRededor = estado.doc.flechas.filter((f) => (ids.includes(f.de) || ids.includes(f.a)) && !ids.includes(f.id));
    const sumar = (texto, cuales) => cuales.length > 0 && boton(`${texto} (${cuales.length})`, () => acciones.seleccionar([...ids, ...cuales.map((f) => f.id)]), { class: 'chico' });
    return [
      cabecera(cuantos, ids),
      bloques > 0 && deLista('focos', deBloques),
      deLista('tags'),
      deLista('colores'),
      deLista('personas'),
      (entreSi.length > 0 || alRededor.length > 0) &&
        h('section', h('h3', 'Sumar a la selección'), h('div', { class: 'propiedad-valor' }, sumar('Las flechas entre ellos', entreSi), sumar('Todas sus flechas', alRededor))),
    ];
  }

  function sinSeleccion() {
    const { bloques, flechas } = estado.doc;
    return [
      cabecera('Detalle', []),
      h('p', { class: 'nada' }, 'Selecciona un bloque o una flecha.'),
      h('p', { class: 'nada' }, `${bloques.length} ${bloques.length === 1 ? 'bloque' : 'bloques'} y ${flechas.length} ${flechas.length === 1 ? 'flecha' : 'flechas'} en total.`),
    ];
  }

  let pintado = '';
  function pintar() {
    const [id] = estado.seleccion;
    const clave = estado.seleccion.join();
    if (conEnlace !== null && conEnlace !== id) conEnlace = null;
    let contenido;
    if (estado.seleccion.length === 0) contenido = sinSeleccion();
    else if (estado.seleccion.length > 1) contenido = detalleDeVarios(estado.seleccion);
    else contenido = estado.indice.bloques.has(id) ? detalleDeBloque(estado.indice.bloques.get(id)) : detalleDeFlecha(estado.indice.flechas.get(id));
    // Cada selección estrena panel: lo escrito a medias en uno no pasa a otro.
    pintarEn(panel, h('div', { class: 'detalle-cuerpo', dataset: { id: `detalle-${clave}` } }, contenido));
    if (clave !== pintado) panel.scrollTop = 0;
    pintado = clave;
  }

  return { pintar };
}
