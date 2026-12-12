/** Palavras-chave com dica no jogo podem vir marcadas: "[Faster|faster]" → "faster", "[Faster]" → "Faster". */
export function cleanKeywordMarkup(text: string): string {
  return text.replace(/\[([^\]|\n]+)\|([^\]\n]+)\]/g, '$2').replace(/\[([^\]|\n]+)\]/g, '$1')
}
