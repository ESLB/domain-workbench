// Estado de la página, carga y guardado, y las acciones. Las vistas reciben el
// estado y las acciones; ninguna toca los datos por su cuenta.

import { claveDeCurva, claveDeExtremo, esEnlace } from '/lib/documento.js';
import { huecoCercaDe } from '/lib/disposicion.js';
import { NINGUNO, ORDENES, coincidencias, filtrosVacios, hayFiltro, ordenar } from '/lib/filtros.js';
import { alcanceDe, fijarPosiciones, posicionesDe, reemplazarPosiciones, vecinosFuera } from '/lib/focos.js';
import { actualizar, crearBloque, crearFlecha, eliminar, frasesUsadas, indexar, nuevoId } from '/lib/grafo.js';
import { anotarCambio, cerrarGrupo, deshacer, historialVacio, rehacer } from '/lib/historial.js';
import { LISTAS, agregarALista, cambiarEnLista, eliminarDeLista, limpiar, ponerA, porNombre, quitarDe } from '/lib/listas.js';
import { normalizarTexto } from '/lib/texto.js';
import { h, pintarEn } from './dom.js';
import { fraseDe, tituloDe } from './piezas.js';
import { abrirSelector } from './selector.js';
import { pintarAyuda } from './vista-ayuda.js';
import { crearDetalle } from './vista-detalle.js';
import { pintarListas } from './vista-listas.js';
import { crearMapa } from './vista-mapa.js';
import { crearTabla } from './vista-tabla.js';

const CLAVE_UI = 'domain-workbench.ui.v1';
const VISTAS = ['bloques', 'flechas', 'mapa'];
const ESPERA_DE_GUARDADO = 400;
const ESPERA_DE_REINTENTO = 3000;
const DURACION_DE_AVISO = 6000;

const $ = (id) => document.getElementById(id);
const ahora = () => new Date().toISOString();

const estado = {
  /** El documento tal como se guarda. null mientras no se pudo cargar. */
  doc: null,
  /** Lo que se deriva de él: ver `indexar`, `alcanceDe` y `coincidencias`. */
  indice: null,
  alcance: null,
  coinciden: new Set(),
  filtrando: false,
  seleccion: [],
  /** El bloque cuyo título se escribe en el mapa, o null. */
  editando: null,
  /** El bloque recién creado mientras no se sale de su título, o null. */
  nuevo: null,
  /** Cuántas veces se han cargado los datos: al recargar, la tabla rehace su orden. */
  cargas: 0,
  /** Si existe, no se puede editar ni guardar: {tipo, mensaje, detalle?}. */
  bloqueo: null,
  ruta: null,
  ui: cargarUi(),
};

let historial = historialVacio();
/** Cómo estaba todo antes de crear `estado.nuevo`: si se abandona vacío, se vuelve ahí. */
let antesDelNuevo = null;

function cargarUi() {
  const ui = { vista: 'bloques', foco: null, orden: 'reciente', filtros: filtrosVacios(), sinDetalle: false };
  try {
    const guardada = JSON.parse(localStorage.getItem(CLAVE_UI)) ?? {};
    if (VISTAS.includes(guardada.vista)) ui.vista = guardada.vista;
    if (guardada.orden in ORDENES) ui.orden = guardada.orden;
    if (typeof guardada.foco === 'string') ui.foco = guardada.foco;
    ui.sinDetalle = guardada.sinDetalle === true;
  } catch {
    // Preferencias ilegibles: se empieza con las de fábrica.
  }
  return ui;
}

function guardarUi() {
  const { vista, foco, orden, sinDetalle } = estado.ui;
  try {
    localStorage.setItem(CLAVE_UI, JSON.stringify({ vista, foco, orden, sinDetalle }));
  } catch {
    // Sin almacenamiento local la página funciona igual.
  }
}

// ---------------------------------------------------------------------------
// Carga y guardado
// ---------------------------------------------------------------------------

/** Identifica el archivo que leímos o escribimos por última vez: el servidor la compara antes de guardar. */
let huella;
let sucio = false;
let guardando = false;
let temporizador = null;

const TEXTO_DE_GUARDADO = {
  guardado: 'Guardado',
  pendiente: 'Sin guardar…',
  guardando: 'Guardando…',
  error: 'No se pudo guardar, reintentando…',
  sinServidor: 'El servidor no responde, reintentando…',
  detenido: 'Guardado detenido',
};

function mostrarGuardado(situacion) {
  const marca = $('estado-guardado');
  marca.textContent = TEXTO_DE_GUARDADO[situacion];
  marca.dataset.situacion = situacion;
}

async function cargar() {
  let respuesta;
  try {
    respuesta = await (await fetch('/api/datos')).json();
  } catch {
    bloquear({ tipo: 'conexion', mensaje: 'No se pudieron leer los datos. ¿Sigue en marcha el servidor local?' });
    pintar();
    return;
  }
  estado.ruta = respuesta.ruta ?? null;
  if (!respuesta.ok) {
    estado.doc = null;
    bloquear({ tipo: 'danado', ...respuesta });
    pintar();
    return;
  }
  estado.doc = respuesta.doc;
  huella = respuesta.huella;
  estado.bloqueo = null;
  estado.cargas += 1;
  estado.nuevo = null;
  historial = historialVacio();
  sucio = false;
  recalcular();
  mostrarGuardado('guardado');
  pintar();
}

function bloquear(bloqueo) {
  estado.bloqueo = bloqueo;
  estado.nuevo = null;
  estado.editando = null;
  historial = historialVacio();
  clearTimeout(temporizador);
  mostrarGuardado('detenido');
}

function programarGuardado(espera = ESPERA_DE_GUARDADO) {
  clearTimeout(temporizador);
  temporizador = setTimeout(guardar, espera);
}

async function guardar({ alSalir = false } = {}) {
  clearTimeout(temporizador);
  if (!sucio || guardando || estado.bloqueo) return;
  guardando = true;
  sucio = false;
  mostrarGuardado('guardando');
  const cuerpo = JSON.stringify(estado.doc);
  let respuesta;
  let resultado;
  try {
    respuesta = await fetch('/api/datos', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-Match': huella },
      body: cuerpo,
      // Deja terminar la petición aunque la pestaña se cierre (el navegador lo limita a cuerpos pequeños).
      keepalive: alSalir && cuerpo.length < 60_000,
    });
    resultado = await respuesta.json();
  } catch {
    resultado = null;
  }
  guardando = false;

  if (respuesta?.ok && resultado?.ok) {
    huella = resultado.huella;
    estado.doc = { ...estado.doc, revision: resultado.revision };
    if (sucio) programarGuardado();
    else mostrarGuardado('guardado');
    return;
  }
  sucio = true;
  if (['conflicto', 'danado', 'invalido'].includes(resultado?.motivo)) {
    bloquear({ tipo: resultado.motivo, ...resultado });
    pintar();
    return;
  }
  mostrarGuardado(respuesta ? 'error' : 'sinServidor');
  programarGuardado(ESPERA_DE_REINTENTO);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') guardar({ alSalir: true });
});

window.addEventListener('beforeunload', (evento) => {
  if ((sucio || guardando) && !estado.bloqueo) {
    guardar({ alSalir: true });
    evento.preventDefault();
  }
});

// ---------------------------------------------------------------------------
// Cambios
// ---------------------------------------------------------------------------

/** Rehace lo que sale del documento y de las preferencias. */
function recalcular() {
  const { doc, ui } = estado;
  if (!doc.focos.some((f) => f.id === ui.foco)) ui.foco = null;
  for (const [filtro, lista] of [['tag', 'tags'], ['color', 'colores'], ['persona', 'personas']]) {
    const valor = ui.filtros[filtro];
    if (valor !== '' && valor !== NINGUNO && !doc[lista].some((e) => e.id === valor)) ui.filtros[filtro] = '';
  }
  if (ui.filtros.frase !== '') {
    const clave = normalizarTexto(ui.filtros.frase);
    ui.filtros.frase = frasesUsadas(doc).find(({ frase }) => normalizarTexto(frase) === clave)?.frase ?? '';
  }
  estado.indice = indexar(doc);
  estado.alcance = alcanceDe(doc, ui.foco);
  estado.filtrando = hayFiltro(ui.filtros);
  estado.coinciden = coincidencias(doc, estado.indice, ui.filtros);
  const existe = (id) => estado.indice.bloques.has(id) || estado.indice.flechas.has(id);
  if (!estado.seleccion.every(existe)) estado.seleccion = estado.seleccion.filter(existe);
  if (estado.editando !== null && !existe(estado.editando)) estado.editando = null;
  if (estado.nuevo !== null && !existe(estado.nuevo)) estado.nuevo = null;
}

/**
 * Aplica un cambio puro al documento y lo anota para poder deshacerlo. Si una
 * regla lo rechaza, avisa.
 * `agrupar`: los cambios seguidos con el mismo valor son un solo paso de deshacer.
 */
function mutar(cambio, { agrupar = null, avisar: conAviso = true } = {}) {
  if (estado.bloqueo || !estado.doc) return false;
  let nuevo;
  try {
    nuevo = cambio(estado.doc);
  } catch (error) {
    if (conAviso) avisar(error.message);
    ultimoError = error.message;
    return false;
  }
  if (nuevo !== estado.doc) {
    historial = anotarCambio(historial, estado.doc, agrupar);
    ocultarTostada({ soloSiDeshace: true });
    ponerDocumento(nuevo);
  }
  programarPintado();
  return true;
}

function ponerDocumento(doc) {
  estado.doc = doc;
  recalcular();
  sucio = true;
  mostrarGuardado('pendiente');
  programarGuardado();
}

function moverseEnElHistorial(paso) {
  if (estado.bloqueo || !estado.doc) return;
  const resultado = paso(historial, estado.doc);
  if (!resultado) {
    avisar(paso === deshacer ? 'No hay nada que deshacer.' : 'No hay nada que rehacer.');
    return;
  }
  historial = resultado.historial;
  estado.nuevo = null;
  estado.editando = null;
  ocultarTostada();
  ponerDocumento(resultado.doc);
  programarPintado();
}

let ultimoError = '';
const enElFoco = () => (estado.ui.foco === null ? [] : [estado.ui.foco]);
const bloquesDe = (ids) => ids.filter((id) => estado.indice.bloques.has(id));

const acciones = {
  repintar: () => programarPintado(),

  // --- Selección ---

  seleccionar(ids) {
    if (ids.length === estado.seleccion.length && ids.every((id, i) => id === estado.seleccion[i])) return;
    // Crear un bloque lo selecciona: su título sigue siendo el mismo paso de deshacer.
    if (estado.nuevo === null || !ids.includes(estado.nuevo)) historial = cerrarGrupo(historial);
    estado.seleccion = ids;
    programarPintado();
  },
  alternarSeleccion(id) {
    acciones.seleccionar(estado.seleccion.includes(id) ? estado.seleccion.filter((x) => x !== id) : [...estado.seleccion, id]);
  },
  /** Selecciona algo y lo deja a la vista. Si no está en el foco, solo se ve su detalle. */
  irA(id) {
    acciones.seleccionar([id]);
    pintar();
    if (estado.ui.vista === 'mapa') {
      mapa.traer(id);
      return;
    }
    const vista = estado.indice.bloques.has(id) ? 'bloques' : 'flechas';
    if (estado.ui.vista !== vista) {
      estado.ui.vista = vista;
      guardarUi();
      pintar();
    }
    tabla.traer(id);
  },

  // --- Bloques y flechas ---

  /** `punto`: dónde, en el dibujo, si se crea desde el mapa. `tras`: la fila detrás de la que entra en la tabla. */
  crearBloque({ punto = null, tras = null } = {}) {
    if (estado.bloqueo || !estado.doc) return;
    const id = nuevoId('b');
    antesDelNuevo = { doc: estado.doc, historial };
    const { vista, foco } = estado.ui;
    mutar((doc) => {
      const con = crearBloque(doc, { id, focos: enElFoco() }, ahora());
      if (vista !== 'mapa') return con;
      const puestas = new Map(mapa.posiciones());
      return fijarPosiciones(con, foco, puestas.set(id, punto ?? huecoCercaDe(mapa.centro(), puestas)));
    }, { agrupar: `nuevo:${id}` });
    estado.nuevo = id;
    if (vista === 'mapa') {
      estado.seleccion = [id];
      acciones.editarTitulo(id);
      return;
    }
    if (vista === 'flechas') estado.ui.vista = 'bloques';
    pintar({ tras });
    tabla.enfocar(id);
  },
  /** Intro en el título de una fila: crea la siguiente. En una recién creada y vacía, termina. */
  seguirCreando(id) {
    const bloque = estado.indice.bloques.get(id);
    if (estado.nuevo === id && bloque.titulo.trim() === '') {
      document.activeElement.blur();
      return;
    }
    acciones.soltarNuevo(id);
    acciones.crearBloque({ tras: id });
  },
  /** Se sale del título de un bloque recién creado: si quedó vacío y sin tocar, se descarta. */
  soltarNuevo(id) {
    if (estado.nuevo !== id) {
      if (estado.nuevo === null) historial = cerrarGrupo(historial);
      return;
    }
    historial = cerrarGrupo(historial);
    const b = estado.indice.bloques.get(id);
    const vacio = b.titulo.trim() === '' && b.descripcion === '' && b.color === null && b.tags.length + b.personas.length + b.adjuntos.length === 0 && estado.indice.flechasDe.get(id).length === 0;
    if (vacio && sigueConElNuevo) return;
    estado.nuevo = null;
    if (!vacio) return;
    if (historial.atras.at(-1) === antesDelNuevo.doc) {
      historial = antesDelNuevo.historial;
      ponerDocumento({ ...antesDelNuevo.doc, revision: estado.doc.revision });
      programarPintado();
    } else mutar((doc) => eliminar(doc, [id]));
  },
  editarTitulo(id) {
    estado.editando = id;
    estado.seleccion = [id];
    pintar();
    mapa.traer(id);
    const campo = document.querySelector('#vista-mapa .nodo textarea');
    campo?.focus({ preventScroll: true });
    campo?.select();
  },
  terminarTitulo(id) {
    if (estado.editando === id) estado.editando = null;
    acciones.soltarNuevo(id);
    programarPintado();
  },

  cambiar(id, cambios) {
    const grupo = estado.nuevo === id ? `nuevo:${id}` : `${id}:${Object.keys(cambios).join()}`;
    const escribiendo = 'titulo' in cambios || 'descripcion' in cambios;
    return mutar((doc) => actualizar(doc, id, cambios, ahora()), { agrupar: escribiendo ? grupo : null });
  },

  eliminar(ids) {
    const b = bloquesDe(ids);
    const unico = ids.length === 1;
    const nombre = unico && (b.length === 1 ? `«${tituloDe(estado.indice.bloques.get(ids[0]))}»` : `la flecha «${fraseDe(estado.indice.flechas.get(ids[0]))}»`);
    const antes = estado.doc.flechas.length;
    if (!mutar((doc) => eliminar(doc, ids))) return;
    const arrastradas = antes - estado.doc.flechas.length - (ids.length - b.length);
    const sinBloques = arrastradas > 0 ? ` y ${arrastradas} ${arrastradas === 1 ? 'flecha que se quedó' : 'flechas que se quedaron'} sin bloques` : '';
    avisar(`Se eliminó ${unico ? nombre : `${ids.length} elementos`}${sinBloques}.`, { deshacer: true });
  },

  /**
   * Crea una flecha y, si es desde el mapa, pide su frase al lado.
   * `suelto`: dónde queda el extremo que no cayó en un bloque.
   */
  crearFlecha({ de = null, a = null, frase = '' }, suelto = null) {
    const id = nuevoId('f');
    const { vista, foco } = estado.ui;
    const hecho = mutar((doc) => {
      const con = crearFlecha(doc, { id, de, a, frase }, ahora());
      if (vista !== 'mapa') return con;
      const puestas = new Map(mapa.posiciones());
      for (const lado of ['de', 'a']) {
        if (con.flechas.at(-1)[lado] !== null) continue;
        const punto = suelto?.lado === lado ? suelto.punto : huecoCercaDe(mapa.centro(), puestas);
        puestas.set(claveDeExtremo(id, lado), punto);
      }
      return fijarPosiciones(con, foco, puestas);
    }, { agrupar: `nueva:${id}` });
    if (!hecho) return null;
    estado.seleccion = [id];
    pintar();
    if (vista === 'mapa') {
      if (suelto === null) mapa.traer(id);
      acciones.elegirFrase(id, mapa.puntoEnPantalla(id), `nueva:${id}`);
    }
    return id;
  },

  // --- Listas ---

  poner: (lista, valor, ids) => mutar((doc) => ponerA(doc, lista, valor, ids)),
  quitar: (lista, valor, ids) => mutar((doc) => quitarDe(doc, lista, valor, ids)),
  cambiarEnLista: (lista, id, cambios) => conErrorDeListas((doc) => cambiarEnLista(doc, lista, id, cambios)),
  eliminarDeLista: (lista, id) => conErrorDeListas((doc) => eliminarDeLista(doc, lista, id)),
  agregarALista: (lista, nombre) => conErrorDeListas((doc) => agregarALista(doc, lista, { id: nuevoId(lista[0]), nombre })),
  errorDeListas: () => errorDeListas,

  // --- Posiciones en el mapa, las de «Todo» o las del foco puesto ---

  fijar: (posiciones) => mutar((doc) => fijarPosiciones(doc, estado.ui.foco, posiciones)),
  ordenar: (posiciones) => mutar((doc) => reemplazarPosiciones(doc, estado.ui.foco, posiciones)),
  estaCurvada: (id) => claveDeCurva(id) in posicionesDe(estado.doc, estado.ui.foco),
  quitarCurva: (id) =>
    mutar((doc) => {
      const { [claveDeCurva(id)]: _, ...resto } = posicionesDe(doc, estado.ui.foco);
      return reemplazarPosiciones(doc, estado.ui.foco, Object.entries(resto));
    }),

  // --- Selectores ---

  elegirDeLista(lista, ids, ancla) {
    const { campo, varios, uno, titulo } = LISTAS[lista];
    const elementos = () => ids.map((id) => estado.indice.bloques.get(id) ?? estado.indice.flechas.get(id)).filter(Boolean);
    const llevan = (id) => elementos().filter((e) => (varios ? e[campo].includes(id) : e[campo] === id)).length;
    const conDeshacer = (cambio) => mutar(cambio);
    abrirSelector({
      ancla,
      titulo: ids.length === 1 ? titulo : `${titulo} de ${ids.length} elementos`,
      seguir: varios,
      opciones: () =>
        porNombre(estado.doc[lista]).map((e) => {
          const cuantos = llevan(e.id);
          const parcial = cuantos > 0 && cuantos < ids.length;
          return { id: e.id, texto: e.nombre, color: e.color, marcada: cuantos === ids.length, detalle: parcial ? `en ${cuantos} de ${ids.length}` : !varios && cuantos > 0 ? 'actual' : undefined };
        }),
      alElegir: (id) => conDeshacer((doc) => (varios && llevan(id) === ids.length ? quitarDe(doc, lista, id, ids) : ponerA(doc, lista, id, ids))),
      crear: {
        texto: (escrito) => `Crear ${uno} «${escrito}»`,
        hacer: (nombre) => {
          const id = nuevoId(lista[0]);
          conDeshacer((doc) => ponerA(agregarALista(doc, lista, { id, nombre }), lista, id, ids));
        },
      },
      vacio: !varios && elementos().some((e) => e[campo] !== null) ? { texto: 'Sin color', hacer: () => conDeshacer((doc) => estado.doc.colores.reduce((d, c) => quitarDe(d, lista, c.id, ids), doc)) } : undefined,
    });
  },

  elegirFrase(id, ancla, agrupar = null) {
    const flecha = estado.indice.flechas.get(id);
    const poner = (frase) => mutar((doc) => actualizar(doc, id, { frase: limpiar(frase) }, ahora()), { agrupar });
    abrirSelector({
      ancla,
      titulo: 'Frase de la flecha',
      inicial: flecha.frase,
      opciones: opcionesDeFrase,
      alElegir: poner,
      crear: { texto: (escrito) => `Usar «${escrito}»`, hacer: poner },
      vacio: { texto: 'Dejar sin frase', hacer: () => poner('') },
    });
  },

  elegirExtremo(id, lado, ancla) {
    const otro = estado.indice.flechas.get(id)[lado === 'de' ? 'a' : 'de'];
    const alFoco = otro === null || estado.alcance.bloques.has(otro);
    elegirBloque(ancla, lado === 'de' ? '¿De qué bloque sale?' : '¿A qué bloque llega?', { alFoco, suelto: true }, (bloque) => {
      mutar((doc) => {
        const [con, destino] = resolver(doc, bloque, alFoco);
        return actualizar(con, id, { [lado]: destino }, ahora());
      });
    });
  },

  /** En un foco no se ve una flecha sin bloques: se empieza por el bloque del que sale. */
  nuevaEnElFoco(ancla) {
    elegirBloque(ancla, 'Flecha nueva: ¿de qué bloque sale?', { alFoco: true, suelto: false }, (bloque) => {
      let id;
      mutar((doc) => {
        const [con, elegido] = resolver(doc, bloque, true);
        id = elegido;
        return con;
      });
      acciones.nuevaDesde(id, 'de', ancla);
    });
  },

  /** Una flecha nueva desde el detalle de un bloque, en dos pasos: la frase y el otro bloque. */
  nuevaDesde(id, lado, ancla) {
    const caja = ancla.getBoundingClientRect();
    const punto = { x: caja.left, y: caja.bottom };
    const otro = lado === 'de' ? 'a' : 'de';
    const alFoco = estado.alcance.bloques.has(id);
    const conFrase = (frase) => {
      const titulo = lado === 'de' ? `${frase || 'sin frase'} → ¿a qué bloque?` : `¿qué bloque? → ${frase || 'sin frase'}`;
      elegirBloque(punto, titulo, { alFoco, suelto: true }, (bloque) => {
        const nueva = nuevoId('f');
        mutar((doc) => {
          const [con, destino] = resolver(doc, bloque, alFoco);
          return crearFlecha(con, { id: nueva, frase, [lado]: id, [otro]: destino }, ahora());
        });
      });
    };
    abrirSelector({
      ancla: punto,
      titulo: lado === 'de' ? 'Flecha que sale: ¿con qué frase?' : 'Flecha que llega: ¿con qué frase?',
      opciones: opcionesDeFrase,
      alElegir: conFrase,
      crear: { texto: (escrito) => `Usar «${escrito}»`, hacer: conFrase },
      vacio: { texto: 'Sin frase por ahora', hacer: () => conFrase('') },
    });
  },

  elegirVecinosFuera(id, ancla) {
    const { foco } = estado.ui;
    const fuera = () => vecinosFuera(estado.indice, foco, id);
    abrirSelector({
      ancla,
      titulo: 'Conectados que no están en este foco',
      seguir: true,
      opciones: () => fuera().map((b) => ({ id: b.id, texto: tituloDe(b) })),
      alElegir: (vecino) => acciones.poner('focos', foco, [vecino]),
      vacio: { texto: 'Agregar todos', hacer: () => acciones.poner('focos', foco, fuera().map((b) => b.id)) },
    });
  },

  // --- Adjuntos ---

  elegirArchivos(id) {
    const campo = $('archivos');
    campo.value = '';
    campo.onchange = () => adjuntar(id, [...campo.files]);
    campo.click();
  },
  agregarEnlace(id, url, nombre) {
    const escrita = url.trim();
    const completa = /^[a-z][a-z0-9+.-]*:/i.test(escrita) ? escrita : `https://${escrita}`;
    if (escrita === '' || !esEnlace(completa)) {
      avisar('El enlace debe ser una dirección web, como https://ejemplo.com.');
      return false;
    }
    return agregarAdjuntos(id, [{ id: nuevoId('a'), tipo: 'enlace', nombre: limpiar(nombre) || completa.replace(/^https?:\/\//, ''), url: completa }]);
  },
  quitarAdjunto(id, adjunto) {
    const { adjuntos } = estado.indice.bloques.get(id);
    if (acciones.cambiar(id, { adjuntos: adjuntos.filter((a) => a.id !== adjunto) })) avisar('Se quitó el adjunto.', { deshacer: true });
  },

  esconderDetalle() {
    estado.ui.sinDetalle = true;
    guardarUi();
    pintar();
  },
};

let errorDeListas = '';
function conErrorDeListas(cambio) {
  const hecho = mutar(cambio, { avisar: false });
  errorDeListas = hecho ? '' : ultimoError;
  programarPintado();
  return hecho;
}

const opcionesDeFrase = () => frasesUsadas(estado.doc).map(({ frase, veces }) => ({ id: frase, texto: frase, detalle: String(veces) }));

/**
 * Pide un bloque: uno que ya existe, uno nuevo o, si se puede dejar `suelto`, ninguno.
 * `alFoco`: si el elegido entrará en el foco puesto (ver `resolver`).
 * @param {(elegido: {id: string}|{titulo: string}|null) => void} alElegir
 */
function elegirBloque(ancla, titulo, { alFoco, suelto }, alElegir) {
  const { foco } = estado.ui;
  const bloques = ordenar(estado.doc.bloques, 'reciente', estado.indice);
  const cercanos = foco === null ? bloques : [...bloques.filter((b) => b.focos.includes(foco)), ...bloques.filter((b) => !b.focos.includes(foco))];
  const opciones = cercanos.map((b) => ({ id: b.id, texto: tituloDe(b), detalle: foco !== null && !b.focos.includes(foco) ? (alFoco ? 'se agrega al foco' : 'fuera del foco') : undefined }));
  abrirSelector({
    ancla,
    titulo,
    opciones: () => opciones,
    alElegir: (id) => alElegir({ id }),
    crear: { texto: (escrito) => `Crear el bloque «${escrito}»`, hacer: (nuevo) => alElegir({ titulo: nuevo }) },
    vacio: suelto ? { texto: 'Dejar suelto', hacer: () => alElegir(null) } : undefined,
  });
}

/**
 * El documento y el id del bloque elegido, creándolo si es nuevo. `alFoco`: si
 * estaba fuera del foco puesto, entra en él, para que la flecha se vea.
 */
function resolver(doc, elegido, alFoco) {
  if (elegido === null) return [doc, null];
  if (elegido.id) return [alFoco && estado.ui.foco !== null ? ponerA(doc, 'focos', estado.ui.foco, [elegido.id]) : doc, elegido.id];
  const id = nuevoId('b');
  return [crearBloque(doc, { id, titulo: elegido.titulo, focos: enElFoco() }, ahora()), id];
}

// ---------------------------------------------------------------------------
// Adjuntos
// ---------------------------------------------------------------------------

const agregarAdjuntos = (id, nuevos) => mutar((doc) => {
  const bloque = doc.bloques.find((b) => b.id === id);
  if (!bloque) throw new Error('El bloque ya no existe.');
  return actualizar(doc, id, { adjuntos: [...bloque.adjuntos, ...nuevos] }, ahora());
});

async function adjuntar(id, archivos) {
  // Un bloque recién creado deja de poder descartarse: el archivo puede llegar después de salir de su título.
  if (estado.nuevo === id) estado.nuevo = null;
  for (const archivo of archivos) {
    try {
      const respuesta = await fetch(`/api/adjuntos?nombre=${encodeURIComponent(archivo.name)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: archivo,
      });
      if (!respuesta.ok) throw new Error(await respuesta.text());
      const { archivo: guardado, tamano } = await respuesta.json();
      if (!agregarAdjuntos(id, [{ id: nuevoId('a'), tipo: 'archivo', nombre: archivo.name || 'imagen', archivo: guardado, tamano }])) {
        throw new Error(estado.bloqueo ? 'la página dejó de guardar mientras subía.' : ultimoError);
      }
    } catch (error) {
      avisar(`No se pudo adjuntar «${archivo.name}»: ${error.message}`);
    }
  }
}

const bloqueSeleccionado = () => (estado.seleccion.length === 1 && estado.indice?.bloques.has(estado.seleccion[0]) && !estado.bloqueo ? estado.seleccion[0] : null);

document.addEventListener('paste', (evento) => {
  const archivos = [...(evento.clipboardData?.files ?? [])];
  const id = bloqueSeleccionado();
  const esTexto = esCampo(evento.target) && evento.clipboardData.types.includes('text/plain');
  if (archivos.length === 0 || id === null || esTexto) return;
  evento.preventDefault();
  adjuntar(id, archivos);
});

const traeArchivos = (evento) => evento.dataTransfer?.types.includes('Files');
document.addEventListener('dragover', (evento) => {
  if (!traeArchivos(evento)) return;
  evento.preventDefault();
  const sirve = $('detalle').contains(evento.target) && bloqueSeleccionado() !== null;
  evento.dataTransfer.dropEffect = sirve ? 'copy' : 'none';
  $('detalle').classList.toggle('soltar-aqui', sirve);
});
document.addEventListener('dragleave', (evento) => {
  if (evento.relatedTarget === null) $('detalle').classList.remove('soltar-aqui');
});
document.addEventListener('drop', (evento) => {
  if (!traeArchivos(evento)) return;
  evento.preventDefault();
  $('detalle').classList.remove('soltar-aqui');
  const id = bloqueSeleccionado();
  if (id !== null && $('detalle').contains(evento.target)) adjuntar(id, [...evento.dataTransfer.files]);
});

// ---------------------------------------------------------------------------
// Avisos
// ---------------------------------------------------------------------------

let cierreDeTostada = null;
let tostadaDeshace = false;

function avisar(mensaje, { deshacer: conDeshacer = false } = {}) {
  clearTimeout(cierreDeTostada);
  tostadaDeshace = conDeshacer;
  pintarEn($('tostada'), h('span', mensaje), conDeshacer && h('button', { type: 'button', onclick: () => moverseEnElHistorial(deshacer) }, 'Deshacer'));
  $('tostada').hidden = false;
  cierreDeTostada = setTimeout(ocultarTostada, DURACION_DE_AVISO);
}

function ocultarTostada({ soloSiDeshace = false } = {}) {
  if (soloSiDeshace && !tostadaDeshace) return;
  clearTimeout(cierreDeTostada);
  tostadaDeshace = false;
  $('tostada').hidden = true;
}

function pintarAviso() {
  const { bloqueo } = estado;
  $('aviso').hidden = !bloqueo;
  if (!bloqueo) return;
  const recargar = h('button', { type: 'button', onclick: () => { sucio = false; cargar(); } }, 'Volver a cargar');
  const explicacion = {
    conflicto: 'Se cambió en otra pestaña o a mano. Al volver a cargar se ven los datos del archivo; lo último que escribiste aquí se pierde.',
    danado: 'No se puede editar hasta que el archivo se arregle. No se ha tocado.',
    invalido: 'El último cambio no se guardó.',
  }[bloqueo.tipo];
  pintarEn($('aviso'), h('strong', bloqueo.mensaje), explicacion && h('p', explicacion), bloqueo.detalle?.length > 0 && h('ul', bloqueo.detalle.map((linea) => h('li', linea))), bloqueo.tipo === 'danado' && h('p', h('code', estado.ruta)), recargar);
}

// ---------------------------------------------------------------------------
// Pintado
// ---------------------------------------------------------------------------

const tabla = crearTabla($('vista-tabla'), { estado, acciones });
const mapa = crearMapa($('vista-mapa'), { estado, acciones });
const detalle = crearDetalle($('detalle'), { estado, acciones });

let pintado = null;
function programarPintado() {
  pintado ??= requestAnimationFrame(() => pintar());
}

/** Lo que coincide con los filtros y se ve en la vista actual. */
function resultados() {
  const { vista } = estado.ui;
  const { bloques, flechas } = estado.alcance;
  const ambito = vista === 'mapa' ? [...bloques, ...flechas] : [...(vista === 'bloques' ? bloques : flechas)];
  return ambito.filter((id) => estado.coinciden.has(id));
}

function pintarBarra() {
  const { doc, ui } = estado;
  for (const boton of $('vistas').children) boton.setAttribute('aria-pressed', String(boton.dataset.vista === ui.vista));
  for (const id of ['crear-bloque', 'crear-flecha', 'abrir-listas']) $(id).disabled = !doc || Boolean(estado.bloqueo);
  if (!doc) return;

  const opcion = (valor, texto) => h('option', { value: valor }, texto);
  pintarEn($('foco'), opcion('', 'Todo'), porNombre(doc.focos).map((f) => opcion(f.id, `Foco: ${f.nombre}`)));
  $('foco').value = ui.foco ?? '';
  $('foco').classList.toggle('activo', ui.foco !== null);

  const deLista = (lista, todos, ninguno) => [opcion('', todos), porNombre(doc[lista]).map((e) => opcion(e.id, e.nombre)), opcion(NINGUNO, ninguno)];
  const contenido = {
    tag: deLista('tags', 'Tag', 'Sin tags'),
    color: deLista('colores', 'Color', 'Sin color'),
    persona: deLista('personas', 'Persona', 'Sin personas'),
    frase: [opcion('', 'Frase'), frasesUsadas(doc).map(({ frase }) => opcion(frase, frase))],
    conexion: [opcion('', 'Conexiones'), opcion('sin', 'Sin conexiones'), opcion('suelto', 'Con un extremo suelto')],
  };
  for (const selector of document.querySelectorAll('[data-filtro]')) {
    const { filtro } = selector.dataset;
    pintarEn(selector, contenido[filtro]);
    selector.value = ui.filtros[filtro];
    selector.classList.toggle('activo', ui.filtros[filtro] !== '');
  }
  if (document.activeElement !== $('buscar')) $('buscar').value = ui.filtros.busqueda;

  const cuantos = estado.filtrando ? resultados().length : 0;
  $('resultados').textContent = estado.filtrando ? `${cuantos} ${cuantos === 1 ? 'coincide' : 'coinciden'}` : '';
  $('seleccionar-resultados').hidden = cuantos === 0;
  $('quitar-filtros').hidden = !estado.filtrando;

  const ordenes = Object.entries(ORDENES).filter(([clave]) => clave !== 'flechas' || ui.vista === 'bloques');
  pintarEn($('orden'), ordenes.map(([clave, texto]) => opcion(clave, texto)));
  $('orden').value = ui.vista === 'flechas' && ui.orden === 'flechas' ? 'titulo' : ui.orden;
  $('orden-marco').hidden = ui.vista === 'mapa';
}

function pintar({ tras = null } = {}) {
  cancelAnimationFrame(pintado);
  pintado = null;
  const { doc, ui, bloqueo } = estado;
  document.body.classList.toggle('bloqueado', Boolean(bloqueo));
  pintarAviso();
  pintarBarra();
  document.querySelector('main').inert = Boolean(bloqueo);
  $('vista-tabla').hidden = ui.vista === 'mapa';
  $('vista-mapa').hidden = ui.vista !== 'mapa';
  $('detalle').hidden = ui.sinDetalle || !doc;
  $('mostrar-detalle').hidden = !ui.sinDetalle || !doc;
  if (!doc) return;
  if (ui.vista === 'mapa') mapa.pintar();
  else tabla.pintar({ tras });
  if (!ui.sinDetalle) detalle.pintar();
  if ($('dialogo-listas').open) pintarListas($('dialogo-listas'), { estado, acciones });
}

// ---------------------------------------------------------------------------
// Barra y teclado
// ---------------------------------------------------------------------------

function cambiarUi(cambios) {
  Object.assign(estado.ui, cambios);
  estado.editando = null;
  guardarUi();
  if (!estado.doc) return;
  recalcular();
  pintar();
}

$('vistas').addEventListener('click', (evento) => {
  const { vista } = evento.target.dataset;
  if (!vista || vista === estado.ui.vista) return;
  cambiarUi({ vista });
  const [id] = estado.seleccion;
  if (estado.seleccion.length === 1) (vista === 'mapa' ? mapa : tabla).traer(id);
});
$('foco').addEventListener('change', (evento) => {
  estado.seleccion = [];
  cambiarUi({ foco: evento.target.value || null });
});
$('orden').addEventListener('change', (evento) => cambiarUi({ orden: evento.target.value }));

const filtrar = (cambios) => cambiarUi({ filtros: { ...estado.ui.filtros, ...cambios } });
$('buscar').addEventListener('input', (evento) => filtrar({ busqueda: evento.target.value }));
$('buscar').addEventListener('keydown', (evento) => {
  if (evento.key !== 'Escape') return;
  evento.stopPropagation();
  evento.target.value = '';
  filtrar({ busqueda: '' });
  evento.target.blur();
});
for (const selector of document.querySelectorAll('[data-filtro]')) {
  selector.addEventListener('change', () => filtrar({ [selector.dataset.filtro]: selector.value }));
}
$('quitar-filtros').addEventListener('click', () => {
  $('buscar').value = '';
  filtrar(filtrosVacios());
});
$('seleccionar-resultados').addEventListener('click', () => acciones.seleccionar(resultados()));

$('crear-bloque').addEventListener('click', () => acciones.crearBloque());
$('crear-flecha').addEventListener('click', () => {
  if (estado.ui.vista === 'bloques') cambiarUi({ vista: 'flechas' });
  if (estado.ui.foco !== null) {
    acciones.nuevaEnElFoco($('crear-flecha'));
    return;
  }
  const id = acciones.crearFlecha({});
  if (id && estado.ui.vista === 'flechas') {
    tabla.traer(id);
    acciones.elegirFrase(id, document.querySelector(`#vista-tabla [data-id="${id}"] .frase-de-fila`) ?? $('crear-flecha'), `nueva:${id}`);
  }
});
$('abrir-listas').addEventListener('click', () => {
  errorDeListas = '';
  pintarListas($('dialogo-listas'), { estado, acciones });
  $('dialogo-listas').showModal();
});
$('abrir-ayuda').addEventListener('click', () => {
  pintarAyuda($('dialogo-ayuda'), { estado });
  $('dialogo-ayuda').showModal();
});
$('mostrar-detalle').addEventListener('click', () => cambiarUi({ sinDetalle: false }));

/** Si lo último fue pulsar en el detalle, en un selector o en el punto de conectar del bloque nuevo: se sigue trabajando con él. */
let sigueConElNuevo = false;
document.addEventListener('pointerdown', (evento) => {
  const { target } = evento;
  const conector = target.closest('.conector')?.closest('[data-bloque]');
  sigueConElNuevo = target.closest('#detalle, #selector') !== null || (conector && conector.dataset.bloque === estado.nuevo);
}, true);
document.addEventListener('keydown', () => {
  sigueConElNuevo = false;
}, true);

const esCampo = (elemento) => elemento.matches?.('input, textarea, select');

document.addEventListener('keydown', (evento) => {
  if (!estado.doc || estado.bloqueo || document.querySelector('dialog[open], .selector:popover-open')) return;
  const conCtrl = evento.ctrlKey || evento.metaKey;
  const tecla = evento.key.toLowerCase();
  if (evento.key === 'F2') {
    if (estado.seleccion.length !== 1) return;
    evento.preventDefault();
    const [id] = estado.seleccion;
    if (estado.indice.flechas.has(id)) acciones.elegirFrase(id, (estado.ui.vista === 'mapa' && mapa.puntoEnPantalla(id)) || $('detalle'));
    else if (estado.ui.vista === 'mapa' && mapa.puntoEnPantalla(id)) acciones.editarTitulo(id);
    else if (estado.ui.vista === 'bloques') tabla.enfocar(id);
    return;
  }
  if (esCampo(evento.target)) return;
  if (conCtrl && tecla === 'z') moverseEnElHistorial(evento.shiftKey ? rehacer : deshacer);
  else if (conCtrl && tecla === 'y') moverseEnElHistorial(rehacer);
  else if (conCtrl || evento.altKey) return;
  else if (evento.key === 'Delete' && estado.seleccion.length > 0) acciones.eliminar(estado.seleccion);
  else if (evento.key === 'Escape') acciones.seleccionar([]);
  else if (evento.key === '/') $('buscar').focus();
  else if (tecla === 'n') acciones.crearBloque();
  else return;
  evento.preventDefault();
});

window.addEventListener('resize', programarPintado);

cargar();
