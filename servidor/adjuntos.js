// Archivos adjuntos: cada uno se guarda en `adjuntos/`, junto al archivo de
// datos, con un nombre propio. Nunca se borran desde aquí: deshacer, o volver a
// una copia de otro día, puede necesitarlos.

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NOMBRE_DE_ARCHIVO } from '../lib/documento.js';

/** Lo que el navegador puede abrir sin riesgo. Todo lo demás (HTML y SVG incluidos) se descarga. */
const SE_ABREN = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

export function crearAdjuntos(carpeta) {
  return {
    /** @returns {Promise<string>} el nombre con el que quedó guardado */
    async guardar(nombreOriginal, contenido) {
      const extension = path.extname(nombreOriginal).toLowerCase();
      const archivo = `${randomUUID()}${/^\.[a-z0-9]{1,10}$/.test(extension) ? extension : ''}`;
      await mkdir(carpeta, { recursive: true });
      const temporal = path.join(carpeta, `${archivo}.tmp`);
      try {
        await writeFile(temporal, contenido, { mode: 0o600 });
        await rename(temporal, path.join(carpeta, archivo));
      } catch (error) {
        await unlink(temporal).catch(() => {});
        throw error;
      }
      return archivo;
    },

    /** @returns {Promise<{contenido: Buffer, tipo: string, seAbre: boolean} | null>} null si no existe */
    async leer(archivo) {
      if (!NOMBRE_DE_ARCHIVO.test(archivo)) return null;
      try {
        const contenido = await readFile(path.join(carpeta, archivo));
        const tipo = SE_ABREN[path.extname(archivo)];
        return { contenido, tipo: tipo ?? 'application/octet-stream', seAbre: tipo !== undefined };
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
  };
}
