/** Normalise for comparing a model's quote with source text (case, spacing, table pipes). */
export const norm = (s: string) => s.toLowerCase().replace(/[|\s]+/g, " ").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").trim();

/** A quote counts only if it appears verbatim (after normalisation) in the passage. */
export function quoteInPassage(quote: string, passage: string): boolean {
  const q = norm(quote);
  return q.length >= 8 && norm(passage).includes(q);
}
