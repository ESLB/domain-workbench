// Lectura y escritura del archivo de datos.
//
// Garantías:
// - Nunca se escribe sobre un archivo que no se pudo leer como datos válidos.
// - La escritura es atómica: archivo temporal en la misma carpeta y renombrado.
// - No se pisa un cambio ajeno: otra pestaña (revisión distinta) o una edición
//   a mano del archivo. Quien lee recibe una huella de lo que leyó y la
//   devuelve al guardar: si ya no es la del archivo, no se guarda.
// - Antes de la primera escritura de cada día se guarda una copia del archivo
//   tal como estaba (ver «Copias del día» más abajo).

import { createHash } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { documentoVacio, normalizar, validar } from '../lib/documento.js';

const MAXIMO_DE_ERRORES = 20;

// Copias del día: `<carpeta del archivo>/copias/<nombre-base>-AAAA-MM-DD.json`.
// Cada una es «así estaba el archivo al empezar ese día»: se escribe una vez,
// antes del primer guardado del día, y ya no se toca. Se conservan las más
// recientes; de esa carpeta solo se borra lo que tiene exactamente ese nombre.
const CARPETA_DE_COPIAS = 'copias';
const COPIAS_QUE_SE_CONSERVAN = 30;

/** `AAAA-MM-DD` en hora local: el día empieza a medianoche de quien lo usa. */
function diaLocal(fecha) {
  const dos = (n) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

/** Identifica el contenido exacto del archivo; sin archivo, 'ausente'. */
const huellaDe = (bytes) => (bytes === null ? 'ausente' : createHash('sha256').update(bytes).digest('hex'));

const escaparRegex = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @param {string} ruta archivo de datos
 * @param {{ahora?: () => Date}} [opciones] `ahora` da la hora actual; se
 *   cambia en las pruebas para simular el paso de los días.
 */
export function crearAlmacen(ruta, { ahora = () => new Date() } = {}) {
  /** Las operaciones van una detrás de otra. */
  let cola = Promise.resolve();
  const enCola = (operacion) => {
    const resultado = cola.then(operacion);
    cola = resultado.catch(() => {});
    return resultado;
  };

  const danado = (mensaje, detalle) => ({ ok: false, motivo: 'danado', mensaje, detalle, ruta });

  /** Los bytes del archivo, o `null` si todavía no existe. */
  async function leerBytes() {
    try {
      return await readFile(ruta);
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  // Recibe los bytes ya leídos para que la copia del día sea exactamente lo
  // que se validó, sin volver a leer un archivo que pudo cambiar entretanto.
  function interpretar(bytes) {
    if (bytes === null) return { ok: true, doc: documentoVacio(), ruta };
    const texto = bytes.toString('utf8');
    let crudo;
    try {
      crudo = JSON.parse(texto);
    } catch (error) {
      return danado('El archivo de datos no es JSON válido.', [error.message]);
    }
    const doc = normalizar(crudo);
    const errores = validar(doc);
    if (errores.length) {
      return danado('El archivo de datos tiene contenido que la herramienta no reconoce.', errores.slice(0, MAXIMO_DE_ERRORES));
    }
    return { ok: true, doc, ruta };
  }

  async function escribirAtomico(destino, contenido) {
    await mkdir(path.dirname(destino), { recursive: true });
    const temporal = `${destino}.tmp-${process.pid}`;
    try {
      const archivo = await open(temporal, 'w', 0o600);
      try {
        await archivo.writeFile(contenido);
        await archivo.sync();
      } finally {
        await archivo.close();
      }
      await rename(temporal, destino);
    } catch (error) {
      await unlink(temporal).catch(() => {});
      throw error;
    }
  }

  const carpetaDeCopias = path.join(path.dirname(ruta), CARPETA_DE_COPIAS);
  const nombreBase = path.basename(ruta, path.extname(ruta));
  const esCopia = new RegExp(`^${escaparRegex(nombreBase)}-\\d{4}-\\d{2}-\\d{2}\\.json$`);
  /** Último día cuya copia sabemos que está en disco: ahorra mirar en cada guardado. */
  let diaYaCopiado;

  /** Copia `bytes` como la del día de hoy, si todavía no hay una. */
  async function copiarDelDia(bytes) {
    const dia = diaLocal(ahora());
    if (dia === diaYaCopiado) return;
    const destino = path.join(carpetaDeCopias, `${nombreBase}-${dia}.json`);
    try {
      await stat(destino);
      // Ya existe (de antes de reiniciar, o de otra ejecución): se respeta.
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await escribirAtomico(destino, bytes);
      await podarCopias();
    }
    diaYaCopiado = dia;
  }

  async function podarCopias() {
    const entradas = await readdir(carpetaDeCopias, { withFileTypes: true });
    // El nombre lleva la fecha en orden año-mes-día: ordenar por nombre es
    // ordenar por fecha.
    const copias = entradas
      .filter((e) => e.isFile() && esCopia.test(e.name))
      .map((e) => e.name)
      .sort();
    for (const nombre of copias.slice(0, -COPIAS_QUE_SE_CONSERVAN)) {
      await unlink(path.join(carpetaDeCopias, nombre));
    }
  }

  return {
    ruta,

    /** @returns {Promise<{ok: true, doc: object, ruta: string, huella: string} | {ok: false, motivo: 'danado', mensaje: string, detalle: string[], ruta: string}>} */
    leer: () =>
      enCola(async () => {
        const bytes = await leerBytes();
        return { ...interpretar(bytes), huella: huellaDe(bytes) };
      }),

    /**
     * Guarda `doc`, cuya `revision` debe ser la del archivo actual. La nueva
     * revisión es esa más uno. `huella` es la que dio la última lectura o
     * escritura de quien guarda; sin ella solo se compara la revisión.
     * @returns {Promise<{ok: true, revision: number, huella: string} | {ok: false, motivo: 'danado'|'conflicto'|'invalido', mensaje: string, detalle?: string[]}>}
     */
    guardar: (doc, huella) =>
      enCola(async () => {
        const bytes = await leerBytes();
        const actual = interpretar(bytes);
        if (!actual.ok) return actual;

        const cambioEnDisco = huella !== undefined && huella !== huellaDe(bytes);
        if (cambioEnDisco || actual.doc.revision !== doc?.revision) {
          return { ok: false, motivo: 'conflicto', mensaje: 'Los datos cambiaron fuera de esta pestaña.' };
        }

        const nuevo = normalizar(doc);
        const errores = validar(nuevo);
        if (errores.length) {
          return { ok: false, motivo: 'invalido', mensaje: 'Los datos enviados no son válidos.', detalle: errores.slice(0, MAXIMO_DE_ERRORES) };
        }
        nuevo.revision += 1;
        // La copia es una red de seguridad, no parte del guardado: si falla
        // (permisos, disco lleno) se avisa y se guarda igual. Sin archivo
        // previo (primer guardado) no hay nada que copiar.
        if (bytes !== null) {
          await copiarDelDia(bytes).catch((error) => {
            console.warn(`No se pudo hacer la copia del día en ${carpetaDeCopias}: ${error.message}`);
          });
        }
        const contenido = Buffer.from(`${JSON.stringify(nuevo, null, 2)}\n`);
        await escribirAtomico(ruta, contenido);
        return { ok: true, revision: nuevo.revision, huella: huellaDe(contenido) };
      }),
  };
}
