import type { PageText } from "./pdf";

export type Chunk = { page: number; text: string };

const MAX = 900; // prose chunk size (chars); MiniLM truncates around 1000
const TABLE_MAX = 1400;
const isTableLine = (l: string) => l.includes(" | ");

function splitLong(line: string, max: number): string[] {
  if (line.length <= max) return [line];
  const parts: string[] = [];
  let rest = line;
  while (rest.length > max) {
    let cut = rest.lastIndexOf(" ", max);
    if (cut < max * 0.5) cut = max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/**
 * Chunk per page (so every citation has a real page number). Prose is packed
 * up to MAX with a one-line overlap. Runs of table rows are kept together, and
 * when a table is too long to fit, each piece repeats the header row so a
 * number is never separated from its column name.
 */
export function chunkPages(pages: PageText[]): Chunk[] {
  const out: Chunk[] = [];
  for (const { page, text } of pages) {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    const blocks: { table: boolean; lines: string[] }[] = [];
    for (const l of lines) {
      const t = isTableLine(l);
      const b = blocks[blocks.length - 1];
      if (b && b.table === t) b.lines.push(l);
      else blocks.push({ table: t, lines: [l] });
    }

    let buf: string[] = [];
    const size = () => buf.reduce((n, l) => n + l.length + 1, 0);
    const flush = () => {
      if (buf.join("").trim()) out.push({ page, text: buf.join("\n") });
      buf = [];
    };

    for (const b of blocks) {
      if (b.table) {
        flush();
        const header = b.lines[0];
        let cur: string[] = [];
        for (const row of b.lines) {
          const len = cur.reduce((n, l) => n + l.length + 1, 0);
          if (cur.length > 1 && len + row.length > TABLE_MAX) {
            out.push({ page, text: cur.join("\n") });
            cur = [header];
          }
          cur.push(...splitLong(row, TABLE_MAX));
        }
        if (cur.length) out.push({ page, text: cur.join("\n") });
      } else {
        for (const raw of b.lines) {
          for (const l of splitLong(raw, MAX)) {
            if (size() + l.length > MAX && buf.length) {
              // carry the last line into the next chunk for context, but only if it's short
              // (otherwise overlap + new line would blow past the size cap)
              const last = buf[buf.length - 1];
              flush();
              buf = last.length <= MAX / 4 ? [last] : [];
            }
            buf.push(l);
          }
        }
      }
    }
    flush();
  }
  return out;
}
