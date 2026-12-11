import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

export type PageText = { page: number; text: string };

type Item = { str: string; x: number; y: number; w: number; h: number };

/**
 * pdf.js hands back loose text fragments with coordinates. Plain concatenation
 * destroys tables, so we rebuild rows by y-position and mark wide horizontal
 * gaps as cell boundaries (" | "). Not perfect on ruled/merged-cell tables,
 * but a row stays a row, which is what retrieval and quoting need.
 */
export function itemsToText(raw: any[]): string {
  const items: Item[] = raw
    .filter((i) => typeof i.str === "string" && i.str.trim() !== "")
    .map((i) => ({
      str: i.str as string,
      x: i.transform[4],
      y: i.transform[5],
      w: i.width ?? 0,
      h: Math.abs(i.transform[3]) || 10,
    }));
  items.sort((a, b) => b.y - a.y || a.x - b.x);

  const rows: Item[][] = [];
  for (const it of items) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last[0].y - it.y) < Math.max(2, it.h * 0.5)) last.push(it);
    else rows.push([it]);
  }

  return rows
    .map((row) => {
      row.sort((a, b) => a.x - b.x);
      let line = "";
      let prevEnd = 0;
      for (const it of row) {
        if (line === "") line = it.str;
        else {
          const gap = it.x - prevEnd;
          if (gap > it.h * 1.5) line += " | " + it.str;
          else if (gap > it.h * 0.15) line += " " + it.str;
          else line += it.str;
        }
        prevEnd = it.x + it.w;
      }
      return line;
    })
    .join("\n");
}

export async function extractPdf(buf: Buffer): Promise<PageText[]> {
  const task = pdfjs.getDocument({
    data: new Uint8Array(buf),
    useSystemFonts: true,
    disableFontFace: true,
  });
  const doc = await task.promise;
  const pages: PageText[] = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      pages.push({ page: p, text: itemsToText(content.items as any[]) });
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  return pages;
}
