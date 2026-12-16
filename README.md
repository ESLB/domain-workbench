# Domain workbench

Herramienta personal y local para mapear un dominio: conceptos, lo que se dice
de ellos, quién lo dijo y con qué se respalda.

Todo se hace con dos piezas, **bloques** y **flechas**. Es un servidor mínimo en
Node y una página HTML con JavaScript: sin dependencias, sin paso de build y sin
peticiones a internet.

## Cómo correrlo

Necesita Node 22 o superior.

```sh
pnpm start        # http://localhost:4320
pnpm test
pnpm dev          # igual que start, reiniciando al cambiar el servidor
```

Para probarlo con datos inventados:

```sh
mkdir -p datos && cp ejemplo/dominio.ejemplo.json datos/dominio.json
```

Variables de entorno opcionales: `PUERTO` (por defecto 4320) y `DOMINIO_DATOS`
(ruta de otro archivo de datos). El servidor escucha solo en `127.0.0.1`.

## La idea

- Un **bloque** es un texto: un sustantivo, un verbo, un enunciado, una fuente,
  quien lo dijo. No tiene tipo. Puede llevar adjuntos (enlaces y archivos).
- Una **flecha** une dos bloques con una frase («depende de», «se contradice
  con») y un sentido: → o, si la misma frase vale en los dos, ↔.
- Los dos llevan descripción, varios tags, un color y personas. Los bloques,
  además, focos: cada foco es un mapa con solo una parte.
- La herramienta no da significado a ninguna frase, tag o color: eso lo decide
  quien la usa.
- Las flechas solo unen bloques. Para respaldar o discutir una relación, se
  escribe como bloque («El préstamo consume ejemplares») y se conecta.

## Reglas

| Regla | Dónde |
|---|---|
| Una flecha puede tener un extremo suelto, o los dos | `lib/documento.js` |
| Al eliminar un bloque, sus flechas quedan con ese extremo suelto; la que se queda sin ningún bloque se elimina. La que ya estaba sola no se toca | `lib/grafo.js`, `eliminar` |
| Qué se ve en un foco: sus bloques y las flechas que solo tocan bloques suyos. Una flecha sin ningún bloque solo se ve en «Todo» | `lib/focos.js`, `alcanceDe` |
| «Todo» y cada foco guardan sus posiciones. Al principio se ven acomodados solos, siempre igual con los mismos datos; lo primero que se mueve, se crea o se conecta en el mapa fija todo lo que se ve | `lib/focos.js`, `fijarPosiciones`, y `lib/disposicion.js` |
| «Ordenar» olvida las posiciones guardadas y las curvas dadas a mano | `lib/focos.js`, `reemplazarPosiciones` |
| Con un foco puesto, el bloque que se conecta desde otro del foco entra en él | `public/app.js`, `resolver` |
| Cómo se curvan las flechas, solas o a mano, y cuándo rodean a un bloque | `lib/trazos.js` |
| Qué mira la búsqueda y qué hace cada filtro | `lib/filtros.js`, `coincidencias` |
| Dos elementos de una misma lista no se llaman igual, sin mirar mayúsculas ni tildes | `lib/listas.js` |
| Un adjunto se abre en el navegador solo si es imagen, PDF o texto; lo demás se descarga | `servidor/adjuntos.js` |
| Qué cuenta como un solo paso de deshacer | `public/app.js`, los `agrupar` |

Los atajos y los gestos están en la Ayuda de la página.

## Datos

Todo está en `datos/`, que git ignora:

```
datos/dominio.json   bloques, flechas y listas
datos/adjuntos/      los archivos adjuntos
datos/copias/        una copia de dominio.json por día, las 30 más recientes
```

Para respaldar hay que llevarse `dominio.json` **y** `adjuntos/`: las copias
diarias no incluyen los archivos. Los archivos no se borran al quitar un adjunto
ni al eliminar su bloque, porque deshacer o volver a una copia puede
necesitarlos.

```json
{
  "version": 1,
  "revision": 12,
  "personas": [{ "id": "ana", "nombre": "Ana" }],
  "tags": [{ "id": "regla", "nombre": "regla" }],
  "colores": [{ "id": "validar", "nombre": "Por validar", "color": "#f59e0b" }],
  "focos": [{ "id": "prestamo", "nombre": "Préstamo", "posiciones": { "multa": { "x": 240, "y": 538 }, "f1:a": { "x": 0, "y": 0 } } }],
  "posiciones": { "multa": { "x": 0, "y": 0 }, "f1:curva": { "x": 0, "y": 60 } },
  "bloques": [{
    "id": "multa", "titulo": "Multa", "descripcion": "", "color": null,
    "tags": ["regla"], "personas": ["ana"], "focos": ["prestamo"],
    "adjuntos": [
      { "id": "a1", "tipo": "enlace", "nombre": "Reglamento", "url": "https://example.com" },
      { "id": "a2", "tipo": "archivo", "nombre": "acta.pdf", "archivo": "<uuid>.pdf", "tamano": 48213 }
    ],
    "creado": "2026-12-15T15:00:00.000Z", "editado": "2026-12-15T15:00:00.000Z"
  }],
  "flechas": [{
    "id": "f1", "frase": "depende de", "doble": false, "de": "multa", "a": null,
    "descripcion": "", "color": null, "tags": [], "personas": [],
    "creado": null, "editado": null
  }]
}
```

`posiciones` son las de «Todo»; cada foco tiene las suyas. Son el centro de cada
cosa. `f1:a` es el extremo suelto «a» de la flecha `f1`, y `f1:curva`, cuánto se
la curvó a mano, medido desde su centro: `x` a lo largo e `y` hacia un lado. Por
eso los ids no llevan dos puntos. Al escribir el archivo a mano
solo es obligatorio el `id` de bloques y flechas, y el `id` y el `nombre` (y el
`color`, en los colores) de las listas. No se pisan los cambios hechos desde
otra pestaña (`revision`) ni a mano en el archivo: la página avisa y pide volver
a cargar. Si el archivo no es válido, la página avisa y no lo toca.

## Estructura

```
server.js      punto de entrada
servidor/      HTTP, archivo de datos y adjuntos
lib/           lógica pura, compartida por el servidor, las pruebas y la página
public/        la página: app.js (estado y acciones), una vista por archivo, selector.js y dom.js
test/          pruebas con el runner de Node
ejemplo/       datos inventados
```
