// Comparación de textos. Módulo puro.

/** Minúsculas y sin tildes, para comparar textos sin fijarse en cómo están escritos. */
export function normalizarTexto(texto) {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}
