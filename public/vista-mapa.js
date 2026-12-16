// Vista de mapa: todo, o lo que entra en el foco puesto. «Todo» y cada foco
// tienen sus posiciones; mientras no se guarda ninguna, se acomoda solo.

import { claveDeCurva, claveDeExtremo } from '/lib/documento.js';
import { ALTO, ANCHO, RADIO_DE_SUELTO, completar, disponer } from '/lib/disposicion.js';
import { posicionesDe, vecinosFuera } from '/lib/focos.js';
import { curvaPor, desvios, rodeo, trazar, trazarCurva, trazarLazo } from '/lib/trazos.js';
import { h, pintarEn, s, sincronizarElemento } from './dom.js';
import { colorDe, fraseDe, tituloDe } from './piezas.js';

const ZOOM_MINIMO = 0.03;
const ZOOM_MAXIMO = 2;
/** Por debajo de este zoom las frases no se leen y solo se ven las de lo seleccionado. */
const ZOOM_CON_FRASES = 0.4;
/** Por debajo de este tampoco los títulos: los bloques se ven como manchas de su color. */
const ZOOM_CON_TITULOS = 0.18;
const UMBRAL_DE_ARRASTRE = 4;
const MARGEN = 40;
/** Con más bloques que estos, las flechas van rectas aunque pasen por debajo de otros: rodearlos tardaría demasiado. */
const TOPE_PARA_RODEAR = 300;

const limitar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor));

export function crearMapa(seccion, { estado, acciones }) {
  const trazos = s('svg', { class: 'trazos', width: '1', height: '1' });
  const temporal = s('path', { class: 'temporal' });
  const capaDeFrases = h('div', { class: 'capa' });
  const capaDeNodos = h('div', { class: 'capa' });
  const recuadro = h('div', { class: 'recuadro', hidden: true });
  const lienzo = h('div', { class: 'lienzo' }, trazos, capaDeFrases, capaDeNodos);
  const mensaje = h('p', { class: 'vacio', hidden: true });
  const marco = h('div', { class: 'mapa-marco', tabindex: '-1' }, lienzo, recuadro, mensaje);
  const herramientas = h('div', { class: 'mapa-herramientas' });
  seccion.append(herramientas, marco);
  trazos.append(
    s(
      'defs',
      s(
        'marker',
        { id: 'punta', markerWidth: '10', markerHeight: '10', refX: '8', refY: '5', orient: 'auto-start-reverse', markerUnits: 'userSpaceOnUse' },
        s('path', { d: 'M0 0L9 5L0 10z', fill: 'context-stroke' }),
      ),
    ),
    temporal,
  );

  /** clave → {el, firma}. La clave es el id del bloque o la del extremo suelto. */
  const nodos = new Map();
  /** id → {grupo, zona, linea, frase, firma, d}. */
  const flechas = new Map();
  let aristas = [];
  let posiciones = new Map();
  let firmaDeDisposicion = '';
  let fijasDeDisposicion = null;
  /** Una por foco: al volver a uno, sigue donde se dejó. */
  const camaras = new Map();
  const memorias = new Map();
  let camara = { x: 0, y: 0, k: 1 };
  let focoPintado;
  let sobre = null;

  // --- Cámara ---------------------------------------------------------------

  function aplicarCamara() {
    lienzo.style.transform = `translate(${camara.x}px, ${camara.y}px) scale(${camara.k})`;
    lienzo.classList.toggle('lejos', camara.k < ZOOM_CON_FRASES);
    lienzo.classList.toggle('muy-lejos', camara.k < ZOOM_CON_TITULOS);
    camaras.set(focoPintado, camara);
  }

  function acercar(factor, clienteX, clienteY) {
    const caja = marco.getBoundingClientRect();
    const px = (clienteX ?? caja.left + caja.width / 2) - caja.left;
    const py = (clienteY ?? caja.top + caja.height / 2) - caja.top;
    const k = limitar(camara.k * factor, ZOOM_MINIMO, ZOOM_MAXIMO);
    camara = { k, x: px - ((px - camara.x) * k) / camara.k, y: py - ((py - camara.y) * k) / camara.k };
    aplicarCamara();
  }

  function encuadrar() {
    const { width, height } = marco.getBoundingClientRect();
    if (!width || posiciones.size === 0) return;
    const xs = [...posiciones.values()].map((p) => p.x);
    const ys = [...posiciones.values()].map((p) => p.y);
    const [x1, x2] = [xs.reduce((a, b) => Math.min(a, b)) - ANCHO / 2, xs.reduce((a, b) => Math.max(a, b)) + ANCHO / 2];
    const [y1, y2] = [ys.reduce((a, b) => Math.min(a, b)) - ALTO / 2, ys.reduce((a, b) => Math.max(a, b)) + ALTO / 2];
    const k = limitar(Math.min((width - 2 * MARGEN) / (x2 - x1), (height - 2 * MARGEN) / (y2 - y1)), ZOOM_MINIMO, 1);
    camara = { k, x: width / 2 - ((x1 + x2) / 2) * k, y: height / 2 - ((y1 + y2) / 2) * k };
    aplicarCamara();
  }

  const enElDibujo = (evento) => {
    const caja = marco.getBoundingClientRect();
    return { x: (evento.clientX - caja.left - camara.x) / camara.k, y: (evento.clientY - caja.top - camara.y) / camara.k };
  };

  const enLaPantalla = ({ x, y }) => {
    const caja = marco.getBoundingClientRect();
    return { x: caja.left + camara.x + x * camara.k, y: caja.top + camara.y + y * camara.k };
  };

  const lugarDe = (id) => posiciones.get(id) ?? flechas.get(id)?.medio;

  /** Mueve el mapa lo justo para que se vea un bloque o una flecha, y lo acerca si no se lee. */
  function traer(id) {
    const lugar = lugarDe(id);
    if (!lugar) return;
    const { width, height } = marco.getBoundingClientRect();
    if (camara.k < ZOOM_CON_FRASES) {
      const k = 0.8;
      camara = { k, x: width / 2 - lugar.x * k, y: height / 2 - lugar.y * k };
    } else {
      const aireX = Math.min(width / 2, (ANCHO / 2) * camara.k + 12);
      const aireY = Math.min(height / 2, (ALTO / 2) * camara.k + 12);
      const x = camara.x + lugar.x * camara.k;
      const y = camara.y + lugar.y * camara.k;
      camara = { ...camara, x: camara.x + limitar(x, aireX, width - aireX) - x, y: camara.y + limitar(y, aireY, height - aireY) - y };
    }
    aplicarCamara();
  }

  marco.addEventListener(
    'wheel',
    (evento) => {
      evento.preventDefault();
      if (evento.ctrlKey || evento.metaKey) {
        acercar(Math.exp(-evento.deltaY * 0.0025), evento.clientX, evento.clientY);
        return;
      }
      camara = { ...camara, x: camara.x - (evento.shiftKey ? evento.deltaY : evento.deltaX), y: camara.y - (evento.shiftKey ? 0 : evento.deltaY) };
      aplicarCamara();
    },
    { passive: false },
  );

  // Al recibir el cursor algo fuera de la vista, el navegador desplaza el marco; aquí solo se mueve la cámara.
  marco.addEventListener('scroll', () => {
    marco.scrollTo(0, 0);
  });

  // --- Gestos ---------------------------------------------------------------

  /** Qué hay bajo el puntero. */
  function apuntado(elemento) {
    const nodo = elemento?.closest?.('.nodo, .suelto');
    if (nodo && marco.contains(nodo)) return { clave: nodo.dataset.clave, bloque: nodo.dataset.bloque, flecha: nodo.dataset.flecha, lado: nodo.dataset.lado, conector: elemento.closest('.conector') !== null };
    const flecha = elemento?.closest?.('[data-flecha]');
    return flecha && marco.contains(flecha) ? { flecha: flecha.dataset.flecha, frase: flecha.classList.contains('frase') } : {};
  }

  /** El gesto en curso: {tipo, que, x, y, activo, …}. */
  let gesto = null;

  const aristaDe = (id) => aristas.find((a) => a.id === id);

  function tipoDeGesto(evento, que) {
    if (que.conector) return 'conectar';
    if (que.lado || que.bloque) return 'mover';
    // La línea sola no: en un mapa lleno, al desplazarlo se agarraría alguna sin querer.
    if (que.flecha && (que.frase || estado.seleccion.includes(que.flecha))) {
      const { de, a } = aristaDe(que.flecha);
      if (de.includes(':') && a.includes(':')) return 'mover';
      if (de !== a) return 'curvar';
    }
    return evento.shiftKey ? 'recuadro' : 'desplazar';
  }

  marco.addEventListener('pointerdown', (evento) => {
    if (evento.button !== 0 || estado.bloqueo || evento.target.closest('textarea, .fuera')) return;
    const que = apuntado(evento.target);
    gesto = { tipo: tipoDeGesto(evento, que), que, x: evento.clientX, y: evento.clientY, inicio: enElDibujo(evento), camara, activo: false };
  });

  marco.addEventListener('pointermove', (evento) => {
    if (!gesto) return;
    // El botón se soltó fuera de la ventana o detrás de un menú.
    if ((evento.buttons & 1) === 0) {
      cancelar();
      return;
    }
    const dx = evento.clientX - gesto.x;
    const dy = evento.clientY - gesto.y;
    if (!gesto.activo) {
      if (Math.hypot(dx, dy) < UMBRAL_DE_ARRASTRE) return;
      gesto.activo = true;
      gesto.base = versionDelDocumento();
      marco.setPointerCapture(evento.pointerId);
      marco.classList.add(`al-${gesto.tipo}`);
      if (gesto.tipo === 'mover') empezarAMover();
      if (gesto.tipo === 'curvar') gesto.medio = flechas.get(gesto.que.flecha).medio;
    }
    const punto = enElDibujo(evento);
    if (gesto.tipo === 'desplazar') {
      camara = { ...camara, x: gesto.camara.x + dx, y: gesto.camara.y + dy };
      aplicarCamara();
    } else if (gesto.tipo === 'mover') {
      for (const [clave, p] of gesto.antes) posiciones.set(clave, { x: p.x + punto.x - gesto.inicio.x, y: p.y + punto.y - gesto.inicio.y });
      colocar(gesto.antes.keys(), gesto.tocadas);
      if (gesto.que.lado) marcarDestino(destinoBajo(evento, gesto.que));
    } else if (gesto.tipo === 'curvar') {
      const arista = aristaDe(gesto.que.flecha);
      const hasta = { x: gesto.medio.x + punto.x - gesto.inicio.x, y: gesto.medio.y + punto.y - gesto.inicio.y };
      arista.curva = curvaPor(posiciones.get(arista.de), posiciones.get(arista.a), hasta);
      colocar([], [arista]);
    } else if (gesto.tipo === 'conectar') {
      const desde = posiciones.get(gesto.que.bloque);
      temporal.setAttribute('d', `M${desde.x} ${desde.y}L${punto.x} ${punto.y}`);
      marcarDestino(destinoBajo(evento, gesto.que));
    } else {
      const caja = marco.getBoundingClientRect();
      Object.assign(recuadro.style, {
        left: `${Math.min(gesto.x, evento.clientX) - caja.left}px`,
        top: `${Math.min(gesto.y, evento.clientY) - caja.top}px`,
        width: `${Math.abs(dx)}px`,
        height: `${Math.abs(dy)}px`,
      });
      recuadro.hidden = false;
    }
  });

  function empezarAMover() {
    const { que } = gesto;
    const nodosDe = (id) => (posiciones.has(id) ? [id] : ['de', 'a'].map((lado) => claveDeExtremo(id, lado)).filter((clave) => posiciones.has(clave)));
    const id = que.bloque ?? que.flecha;
    let juntos = [que.clave];
    if (!que.lado) juntos = estado.seleccion.includes(id) ? estado.seleccion.flatMap(nodosDe) : nodosDe(id);
    posiciones = new Map(posiciones);
    gesto.antes = new Map(juntos.map((clave) => [clave, posiciones.get(clave)]));
    gesto.tocadas = aristas.filter((a) => gesto.antes.has(a.de) || gesto.antes.has(a.a));
  }

  /** El bloque sobre el que caería lo que se arrastra, o null. */
  function destinoBajo(evento, que) {
    for (const elemento of document.elementsFromPoint(evento.clientX, evento.clientY)) {
      const { bloque } = apuntado(elemento);
      if (bloque && bloque !== que.bloque) return bloque;
    }
    return null;
  }

  let destino = null;
  function marcarDestino(id) {
    if (destino === id) return;
    nodos.get(destino)?.el.classList.remove('destino');
    destino = id;
    nodos.get(destino)?.el.classList.add('destino');
  }

  const versionDelDocumento = () => [estado.doc.bloques, estado.doc.flechas, estado.doc.focos, estado.doc.posiciones];

  function terminar() {
    const g = gesto;
    gesto = null;
    marcarDestino(null);
    temporal.removeAttribute('d');
    recuadro.hidden = true;
    if (g) marco.classList.remove(`al-${g.tipo}`);
    return g;
  }

  marco.addEventListener('pointerup', (evento) => {
    if (!gesto) return;
    const cae = gesto.activo && (gesto.tipo === 'conectar' || gesto.que.lado) ? destinoBajo(evento, gesto.que) : null;
    const punto = enElDibujo(evento);
    const g = terminar();
    if (!g.activo) {
      pulsar(evento, g.que);
      return;
    }
    if (g.tipo === 'conectar') {
      // Al acabar el gesto: si no, el navegador toma este mismo clic como uno fuera del selector y lo cierra.
      setTimeout(() => acciones.crearFlecha({ de: g.que.bloque, a: cae }, { lado: 'a', punto }));
    } else if (g.tipo === 'recuadro') {
      const dentro = ({ x, y }) => x >= Math.min(g.inicio.x, punto.x) && x <= Math.max(g.inicio.x, punto.x) && y >= Math.min(g.inicio.y, punto.y) && y <= Math.max(g.inicio.y, punto.y);
      const elegidos = [...estado.alcance.bloques].filter((id) => dentro(posiciones.get(id)));
      const suyas = aristas.filter((a) => dentro(posiciones.get(a.de)) && dentro(posiciones.get(a.a))).map((a) => a.id);
      acciones.seleccionar([...new Set([...estado.seleccion, ...elegidos, ...suyas])]);
    } else if (g.tipo === 'mover') {
      if (g.que.lado && cae) acciones.cambiar(g.que.flecha, { [g.que.lado]: cae });
      else acciones.fijar(posiciones);
    } else if (g.tipo === 'curvar') {
      acciones.fijar(new Map(posiciones).set(claveDeCurva(g.que.flecha), aristaDe(g.que.flecha).curva));
    }
  });
  marco.addEventListener('pointercancel', cancelar);

  function cancelar() {
    const g = terminar();
    if (g?.activo && g.tipo === 'mover') deshacerArrastre(g);
    if (g?.activo && g.tipo === 'curvar') {
      const arista = aristaDe(g.que.flecha);
      arista.curva = curvaGuardada(arista.id);
      colocar([], [arista]);
    }
  }

  /** Si el documento cambia a mitad de un gesto (Supr, deshacer), el gesto ya no vale. */
  function revisarGesto() {
    if (!gesto) return;
    const { clave } = gesto.que;
    const cambio = gesto.activo ? versionDelDocumento().some((parte, i) => parte !== gesto.base[i]) : clave && !posiciones.has(clave);
    if (cambio) cancelar();
  }

  function deshacerArrastre({ antes, tocadas }) {
    for (const [clave, p] of antes) posiciones.set(clave, p);
    colocar(antes.keys(), tocadas);
  }

  function pulsar(evento, que) {
    const id = que.bloque ?? que.flecha ?? null;
    if (id === null) {
      if (!evento.shiftKey && !evento.ctrlKey && !evento.metaKey) acciones.seleccionar([]);
    } else if (evento.ctrlKey || evento.metaKey || evento.shiftKey) acciones.alternarSeleccion(id);
    else acciones.seleccionar([id]);
  }

  marco.addEventListener('dblclick', (evento) => {
    if (estado.bloqueo || evento.target.closest('textarea, .fuera')) return;
    const que = apuntado(evento.target);
    if (que.conector || que.lado) return;
    if (que.bloque) acciones.editarTitulo(que.bloque);
    else if (que.flecha) acciones.elegirFrase(que.flecha, { x: evento.clientX, y: evento.clientY });
    else acciones.crearBloque({ punto: enElDibujo(evento) });
  });

  marco.addEventListener('pointerover', (evento) => {
    const { bloque, flecha } = apuntado(evento.target);
    if (gesto?.activo || sobre === (bloque ?? flecha ?? null)) return;
    sobre = bloque ?? flecha ?? null;
    resaltar();
  });

  // --- Dibujo ---------------------------------------------------------------

  let resaltados = [];
  /** Resalta las flechas de lo seleccionado y de lo que está bajo el puntero, y sus bloques. */
  function resaltar() {
    for (const el of resaltados) el.classList.remove('resaltada');
    resaltados = [];
    const centro = new Set(estado.seleccion);
    if (sobre !== null) centro.add(sobre);
    if (centro.size === 0) {
      lienzo.classList.remove('con-resaltado');
      return;
    }
    for (const a of aristas) {
      if (!centro.has(a.id) && !centro.has(a.de) && !centro.has(a.a)) continue;
      const { grupo, frase } = flechas.get(a.id);
      resaltados.push(grupo, frase, nodos.get(a.de).el, nodos.get(a.a).el);
    }
    for (const id of centro) if (nodos.has(id)) resaltados.push(nodos.get(id).el);
    for (const el of resaltados) el.classList.add('resaltada');
    lienzo.classList.toggle('con-resaltado', estado.seleccion.some((id) => nodos.has(id) || flechas.has(id)));
  }

  function elementoDeBloque(id) {
    const b = estado.indice.bloques.get(id);
    const color = colorDe(estado, b);
    const fuera = vecinosFuera(estado.indice, estado.ui.foco, id).length;
    const editando = estado.editando === id;
    const clases = ['nodo', estado.filtrando && !estado.coinciden.has(id) && 'apagado', estado.seleccion.includes(id) && 'seleccionado', color && 'con-color'];
    const firma = JSON.stringify([b.titulo, color?.color, clases, fuera, editando]);
    const hacer = () =>
      h(
        'div',
        { class: clases, style: color && { '--color': color.color }, dataset: { clave: id, bloque: id } },
        editando
          ? h('textarea', {
              value: b.titulo,
              rows: '3',
              'aria-label': 'Título',
              placeholder: 'Título',
              oninput: (evento) => acciones.cambiar(id, { titulo: evento.target.value.replace(/\s*\n\s*/g, ' ') }),
              onkeydown: (evento) => {
                if (evento.key !== 'Escape' && evento.key !== 'Enter') return;
                evento.preventDefault();
                evento.stopPropagation();
                evento.target.blur();
              },
              onblur: () => acciones.terminarTitulo(id),
            })
          : h('div', { class: ['nodo-titulo', b.titulo.trim() === '' && 'nulo'], title: b.titulo }, tituloDe(b)),
        fuera > 0 &&
          h('button', { type: 'button', class: 'fuera', title: `${fuera} ${fuera === 1 ? 'bloque conectado no está' : 'bloques conectados no están'} en este foco. Pulsa para agregarlos.`, onclick: (evento) => acciones.elegirVecinosFuera(id, evento.currentTarget) }, `+${fuera}`),
        h('span', { class: 'conector', title: 'Arrastra hasta otro bloque para crear una flecha' }),
      );
    return { firma, hacer };
  }

  const elementoSuelto = (f, lado) => ({
    firma: estado.seleccion.includes(f.id) ? 'seleccionado' : '',
    hacer: () => h('div', { class: ['suelto', estado.seleccion.includes(f.id) && 'seleccionado'], dataset: { clave: claveDeExtremo(f.id, lado), flecha: f.id, lado }, title: 'Extremo suelto: arrástralo hasta un bloque' }),
  });

  function ponerNodo(clave, { firma, hacer }) {
    const actual = nodos.get(clave);
    if (actual?.firma === firma) return;
    const nuevo = hacer();
    if (actual) {
      sincronizarElemento(actual.el, nuevo);
      actual.firma = firma;
      // La sincronización rehace los estilos: la posición se vuelve a poner.
      actual.lugar = null;
    } else {
      capaDeNodos.append(nuevo);
      nodos.set(clave, { el: nuevo, firma, lugar: null });
    }
  }

  function ponerFlecha(f) {
    if (!flechas.has(f.id)) {
      const zona = s('path', { class: 'zona' });
      const linea = s('path', { class: 'linea', 'marker-end': 'url(#punta)' });
      const grupo = s('g', { class: 'flecha', dataset: { flecha: f.id } }, zona, linea);
      const frase = h('div', { class: 'frase', dataset: { flecha: f.id } });
      trazos.append(grupo);
      capaDeFrases.append(frase);
      flechas.set(f.id, { grupo, zona, linea, frase, firma: '', d: '', medio: null });
    }
    const partes = flechas.get(f.id);
    const color = colorDe(estado, f)?.color ?? '';
    const clases = [estado.filtrando && !estado.coinciden.has(f.id) && 'apagado', estado.seleccion.includes(f.id) && 'seleccionado', color && 'con-color', f.frase === '' && 'sin-frase'].filter(Boolean).join(' ');
    const firma = JSON.stringify([f.frase, f.doble, color, clases]);
    if (partes.firma === firma) return;
    partes.firma = firma;
    partes.grupo.setAttribute('class', `flecha ${clases}`);
    partes.frase.setAttribute('class', `frase ${clases}`);
    partes.grupo.style.setProperty('--color', color);
    partes.frase.style.setProperty('--color', color);
    partes.frase.textContent = f.frase;
    partes.frase.title = fraseDe(f);
    if (f.doble) partes.linea.setAttribute('marker-start', 'url(#punta)');
    else partes.linea.removeAttribute('marker-start');
  }

  /** Lleva al DOM las posiciones de los nodos y las flechas que se piden. */
  function colocar(claves, cuales) {
    for (const clave of claves) {
      const nodo = nodos.get(clave);
      const p = posiciones.get(clave);
      if (nodo.lugar?.x === p.x && nodo.lugar?.y === p.y) continue;
      nodo.lugar = p;
      const suelto = clave.includes(':');
      nodo.el.style.left = `${p.x - (suelto ? RADIO_DE_SUELTO : ANCHO / 2)}px`;
      nodo.el.style.top = `${p.y - (suelto ? RADIO_DE_SUELTO : ALTO / 2)}px`;
    }
    for (const a of cuales) {
      const partes = flechas.get(a.id);
      const p = { ...posiciones.get(a.de), suelto: a.de.includes(':') };
      const q = { ...posiciones.get(a.a), suelto: a.a.includes(':') };
      const { d, medio } = trazoDe(a, p, q);
      if (partes.d === d) continue;
      Object.assign(partes, { d, medio });
      partes.zona.setAttribute('d', d);
      partes.linea.setAttribute('d', d);
      partes.frase.style.left = `${medio.x}px`;
      partes.frase.style.top = `${medio.y}px`;
    }
  }

  function trazoDe(a, p, q) {
    if (a.de === a.a) return trazarLazo(p, a.desvio);
    if (a.curva) return trazarCurva(p, q, a.curva);
    return trazar(p, q, a.desvio || rodeoDe(a, p, q));
  }

  const curvaGuardada = (id) => posicionesDe(estado.doc, estado.ui.foco)[claveDeCurva(id)];

  function rodeoDe(a, p, q) {
    if (posiciones.size > TOPE_PARA_RODEAR) return 0;
    const otros = [...posiciones].filter(([clave]) => clave !== a.de && clave !== a.a && !clave.includes(':')).map(([, lugar]) => lugar);
    return rodeo(p, q, otros);
  }

  function calcularPosiciones(claves) {
    const { foco } = estado.ui;
    const fijas = posicionesDe(estado.doc, foco);
    const firma = `${foco}|${claves.join()}|${aristas.map((a) => `${a.de}>${a.a}`).join()}`;
    if (firma === firmaDeDisposicion && fijas === fijasDeDisposicion) return;
    firmaDeDisposicion = firma;
    fijasDeDisposicion = fijas;
    if (!memorias.has(foco)) memorias.set(foco, new Map());
    const antes = posiciones;
    posiciones = completar(fijas, claves, aristas, memorias.get(foco));
    if (foco !== focoPintado || Object.keys(fijas).length > 0) return;
    // Al rehacerse el acomodo automático, lo seleccionado se queda quieto en la pantalla y lo demás se mueve a su alrededor.
    const quieto = [...estado.seleccion, ...antes.keys()].find((id) => antes.has(id) && posiciones.has(id));
    if (quieto === undefined) return;
    const [p, q] = [antes.get(quieto), posiciones.get(quieto)];
    camara = { ...camara, x: camara.x + (p.x - q.x) * camara.k, y: camara.y + (p.y - q.y) * camara.k };
    aplicarCamara();
  }

  function pintarHerramientas() {
    const boton = (texto, titulo, alPulsar) => h('button', { type: 'button', title: titulo, 'aria-label': titulo, onclick: alPulsar }, texto);
    pintarEn(
      herramientas,
      boton('−', 'Alejar', () => acercar(1 / 1.25)),
      boton('+', 'Acercar', () => acercar(1.25)),
      boton('Ver todo', 'Encuadrar el mapa entero', encuadrar),
      boton('Ordenar', 'Acomodar todo de nuevo, también las flechas ajustadas a mano. Se puede deshacer.', () => {
        acciones.ordenar(disponer([...posiciones.keys()], aristas));
        pintar();
        encuadrar();
      }),
      h('span', { class: 'leyenda' }, 'Doble clic: crear o renombrar · Arrastra el punto azul de un bloque para conectar · Arrastra un bloque o la frase de una flecha para moverlos · Mayús + arrastrar: seleccionar varios'),
    );
  }

  function pintar() {
    revisarGesto();
    pintarHerramientas();
    const { foco } = estado.ui;
    const visibles = [...estado.alcance.bloques];
    const suyas = estado.doc.flechas.filter((f) => estado.alcance.flechas.has(f.id));

    const claves = [...visibles];
    aristas = suyas.map((f) => {
      const nodoDe = (lado) => {
        if (f[lado] !== null) return f[lado];
        claves.push(claveDeExtremo(f.id, lado));
        return claveDeExtremo(f.id, lado);
      };
      return { id: f.id, de: nodoDe('de'), a: nodoDe('a') };
    });
    const desvio = desvios(aristas);
    for (const a of aristas) Object.assign(a, { desvio: desvio.get(a.id), curva: curvaGuardada(a.id) });

    calcularPosiciones(claves);

    const quedan = new Set(claves);
    for (const [clave, { el }] of nodos) {
      if (quedan.has(clave)) continue;
      nodos.delete(clave);
      el.remove();
    }
    for (const [id, { grupo, frase }] of flechas) {
      if (estado.alcance.flechas.has(id)) continue;
      flechas.delete(id);
      grupo.remove();
      frase.remove();
    }
    for (const id of visibles) ponerNodo(id, elementoDeBloque(id));
    for (const f of suyas) {
      ponerFlecha(f);
      for (const lado of ['de', 'a']) if (f[lado] === null) ponerNodo(claveDeExtremo(f.id, lado), elementoSuelto(f, lado));
    }
    colocar(claves, aristas);
    if (sobre !== null && !nodos.has(sobre) && !flechas.has(sobre)) sobre = null;
    resaltar();

    mensaje.hidden = claves.length > 0;
    mensaje.textContent = foco === null ? 'Haz doble clic aquí para crear el primer bloque.' : 'Este foco está vacío. Haz doble clic para crear un bloque en él, o selecciona bloques en «Todo» y agrégalos desde el detalle.';

    if (foco !== focoPintado || (!camaras.has(foco) && claves.length > 0)) {
      focoPintado = foco;
      if (camaras.has(foco)) {
        camara = camaras.get(foco);
        aplicarCamara();
      } else if (claves.length > 0) encuadrar();
    }
  }

  return {
    pintar,
    traer,
    /** Las posiciones de todo lo que se ve, para fijarlas en el foco. */
    posiciones: () => posiciones,
    /** El centro de lo que se ve, en el dibujo. */
    centro() {
      const { width, height } = marco.getBoundingClientRect();
      return { x: (width / 2 - camara.x) / camara.k, y: (height / 2 - camara.y) / camara.k };
    },
    puntoEnPantalla: (id) => (lugarDe(id) ? enLaPantalla(lugarDe(id)) : null),
  };
}
