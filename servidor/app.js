// Servidor HTTP: archivos estáticos y la API de datos. Sin dependencias.
//
// Está pensado para escuchar solo en 127.0.0.1 (ver server.js). Aun así, un
// servidor local es alcanzable desde cualquier página abierta en el navegador,
// así que además:
// - solo atiende peticiones cuyo Host sea localhost o 127.0.0.1 con su puerto
//   (corta el "DNS rebinding");
// - solo acepta escrituras del mismo origen y con un tipo de cuerpo que obliga
//   al navegador a pedir permiso antes (corta que otra página escriba en los datos);
// - la política de contenido impide que la página pida nada fuera de sí misma.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearAdjuntos } from './adjuntos.js';
import { crearAlmacen } from './almacen.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Prefijo de URL → carpeta. El primero que coincide gana. */
const ESTATICOS = [
  ['/lib/', path.join(RAIZ, 'lib')],
  ['/', path.join(RAIZ, 'public')],
];

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const CABECERAS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

const MEGA = 1024 * 1024;
const LIMITE_DE_LOS_DATOS = 50 * MEGA;
const LIMITE_DE_UN_ADJUNTO = 100 * MEGA;

const ESTADO_POR_MOTIVO = { danado: 423, conflicto: 409, invalido: 422 };

function responder(res, estado, tipo, cuerpo, extra = {}) {
  res.writeHead(estado, { ...CABECERAS, 'Content-Type': tipo, ...extra });
  res.end(cuerpo);
}

const json = (res, estado, objeto) => responder(res, estado, 'application/json; charset=utf-8', JSON.stringify(objeto));
const texto = (res, estado, mensaje, extra) => responder(res, estado, 'text/plain; charset=utf-8', mensaje, extra);

/** @returns {Promise<Buffer>} Si pasa del límite, se descarta lo que llegue y falla con `estado` 413. */
function leerCuerpo(req, limite) {
  return new Promise((resolve, reject) => {
    let trozos = [];
    let total = 0;
    req.on('data', (trozo) => {
      total += trozo.length;
      if (total > limite) trozos = [];
      else trozos.push(trozo);
    });
    req.on('end', () => {
      if (total > limite) reject(Object.assign(new Error(`No puede pasar de ${limite / MEGA} MB.`), { estado: 413 }));
      else resolve(Buffer.concat(trozos));
    });
    req.on('error', reject);
  });
}

function resolverEstatico(rutaUrl) {
  let ruta;
  try {
    ruta = decodeURIComponent(rutaUrl);
  } catch {
    return null;
  }
  if (ruta.includes('\0')) return null;
  if (ruta === '/') ruta = '/index.html';
  for (const [prefijo, carpeta] of ESTATICOS) {
    if (!ruta.startsWith(prefijo)) continue;
    const archivo = path.resolve(carpeta, ruta.slice(prefijo.length));
    if (!archivo.startsWith(carpeta + path.sep)) return null;
    return TIPOS[path.extname(archivo)] ? archivo : null;
  }
  return null;
}

/**
 * @param {{rutaDatos: string}} opciones
 * @returns {http.Server} sin escuchar todavía
 */
export function crearServidor({ rutaDatos }) {
  const almacen = crearAlmacen(rutaDatos);
  const adjuntos = crearAdjuntos(path.join(path.dirname(rutaDatos), 'adjuntos'));

  /** Comprueba el origen y el tipo de una escritura; si no valen, responde y devuelve false. */
  function escrituraPermitida(req, res, origenes, tipo) {
    const origen = req.headers.origin;
    const sitio = req.headers['sec-fetch-site'];
    if ((origen !== undefined && !origenes.has(origen)) || (sitio !== undefined && sitio !== 'same-origin')) {
      texto(res, 403, 'Origen no permitido.');
      return false;
    }
    if ((req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== tipo) {
      texto(res, 415, `Se esperaba ${tipo}.`);
      return false;
    }
    return true;
  }

  async function guardar(req, res, origenes) {
    if (!escrituraPermitida(req, res, origenes, 'application/json')) return undefined;
    let doc;
    try {
      doc = JSON.parse((await leerCuerpo(req, LIMITE_DE_LOS_DATOS)).toString('utf8'));
    } catch (error) {
      return texto(res, error.estado ?? 400, error.estado ? error.message : 'El cuerpo no es JSON válido.');
    }
    const resultado = await almacen.guardar(doc, req.headers['if-match']);
    return json(res, resultado.ok ? 200 : ESTADO_POR_MOTIVO[resultado.motivo], resultado);
  }

  async function adjuntar(req, res, url, origenes) {
    if (!escrituraPermitida(req, res, origenes, 'application/octet-stream')) return undefined;
    let contenido;
    try {
      contenido = await leerCuerpo(req, LIMITE_DE_UN_ADJUNTO);
    } catch (error) {
      if (!error.estado) throw error;
      return texto(res, error.estado, error.message);
    }
    const archivo = await adjuntos.guardar(url.searchParams.get('nombre') ?? '', contenido);
    return json(res, 200, { archivo, tamano: contenido.length });
  }

  async function adjunto(nombre, req, res) {
    const hallado = await adjuntos.leer(nombre);
    if (!hallado) return texto(res, 404, 'No encontrado.');
    const extra = { 'Content-Disposition': hallado.seAbre ? 'inline' : 'attachment' };
    return responder(res, 200, hallado.tipo, req.method === 'HEAD' ? undefined : hallado.contenido, extra);
  }

  async function estatico(rutaUrl, req, res) {
    const archivo = resolverEstatico(rutaUrl);
    if (!archivo) return texto(res, 404, 'No encontrado.');
    let contenido;
    try {
      contenido = await readFile(archivo);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') return texto(res, 404, 'No encontrado.');
      throw error;
    }
    return responder(res, 200, TIPOS[path.extname(archivo)], req.method === 'HEAD' ? undefined : contenido);
  }

  async function atender(req, res) {
    const { port: puerto } = servidor.address();
    const anfitriones = [`localhost:${puerto}`, `127.0.0.1:${puerto}`];
    if (!anfitriones.includes(req.headers.host)) return texto(res, 403, 'Host no permitido.');

    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return texto(res, 400, 'Dirección no válida.');
    }

    const origenes = new Set(anfitriones.map((a) => `http://${a}`));
    if (url.pathname === '/api/datos') {
      if (req.method === 'GET') return json(res, 200, await almacen.leer());
      if (req.method === 'PUT') return guardar(req, res, origenes);
      return texto(res, 405, 'Método no permitido.', { Allow: 'GET, PUT' });
    }
    if (url.pathname === '/api/adjuntos') {
      if (req.method === 'POST') return adjuntar(req, res, url, origenes);
      return texto(res, 405, 'Método no permitido.', { Allow: 'POST' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return texto(res, 405, 'Método no permitido.', { Allow: 'GET, HEAD' });
    }
    if (url.pathname.startsWith('/adjuntos/')) return adjunto(url.pathname.slice('/adjuntos/'.length), req, res);
    return estatico(url.pathname, req, res);
  }

  const servidor = http.createServer((req, res) => {
    atender(req, res).catch((error) => {
      console.error(error);
      if (res.headersSent) res.destroy();
      else texto(res, 500, 'Error interno.');
    });
  });
  return servidor;
}
