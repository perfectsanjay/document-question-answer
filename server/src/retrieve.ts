import { db } from "./db";
import { embed, fromBlob } from "./embed";

export type Hit = { id: number; docName: string; page: number; text: string; cos: number; kw: boolean };

const STOP = new Set(
  "the a an and or of to in on for is are was were be by with at as it this that what which who how when where do does did can i me my you your from about".split(" ")
);

const MIN_SIM = Number(process.env.MIN_SIMILARITY ?? 0.28);

/**
 * Hybrid search: dense (meaning) + FTS5 keyword (exact terms like "clause 7.2"
 * or "INV-2291"), merged with reciprocal rank fusion. Every query is filtered
 * by user_id in SQL, in both legs.
 */
export async function retrieve(userId: number, query: string, k = 8): Promise<Hit[]> {
  const [qv] = await embed([query]);

  const rows = db
    .prepare(
      `select c.id, d.name as docName, c.page, c.text, c.embedding
       from chunks c join documents d on d.id = c.doc_id
       where c.user_id = ? and d.user_id = ?`
    )
    .all(userId, userId) as { id: number; docName: string; page: number; text: string; embedding: Buffer }[];
  if (!rows.length) return [];

  const dense = rows
    .map((r) => {
      const v = fromBlob(r.embedding);
      let dot = 0;
      for (let i = 0; i < v.length; i++) dot += v[i] * qv[i];
      return { r, cos: dot };
    })
    .sort((a, b) => b.cos - a.cos);

  const tokens = (query.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}.\-_]*/gu) ?? []).filter(
    (t) => t.length > 1 && !STOP.has(t)
  );
  let kwIds: number[] = [];
  if (tokens.length) {
    const match = tokens.map((t) => `"${t.replace(/"/g, "")}"`).join(" OR ");
    try {
      kwIds = (
        db
          .prepare(
            `select rowid from chunks_fts where chunks_fts match ? and user_id = ? order by bm25(chunks_fts) limit 20`
          )
          .all(match, userId) as { rowid: number }[]
      ).map((x) => x.rowid);
    } catch {
      kwIds = []; // odd punctuation in the query shouldn't break chat
    }
  }

  const score = new Map<number, number>();
  const cosById = new Map<number, number>();
  dense.slice(0, 20).forEach(({ r, cos }, rank) => {
    score.set(r.id, (score.get(r.id) ?? 0) + 1 / (60 + rank));
    cosById.set(r.id, cos);
  });
  kwIds.forEach((id, rank) => score.set(id, (score.get(id) ?? 0) + 1 / (60 + rank)));
  const kwSet = new Set(kwIds);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const allCos = new Map(dense.map(({ r, cos }) => [r.id, cos]));

  return [...score.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => {
      const r = byId.get(id)!;
      return { id, docName: r.docName, page: r.page, text: r.text, cos: allCos.get(id) ?? 0, kw: kwSet.has(id) };
    })
    // The "no answer" gate: weak semantic match AND no keyword match = not relevant.
    .filter((h) => h.cos >= MIN_SIM || h.kw)
    .slice(0, k);
}
