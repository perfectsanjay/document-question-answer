import crypto from "node:crypto";
import path from "node:path";
import { db } from "./db";
import { extractPdf, type PageText } from "./pdf";
import { chunkPages } from "./chunk";
import { embed, toBlob } from "./embed";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const MAX_CHUNKS = 4000;

export async function ingest(userId: number, rawName: string, buf: Buffer) {
  const name = path.basename(rawName).replace(/[\u0000-\u001f]/g, "").slice(0, 200) || "untitled";
  const ext = path.extname(name).toLowerCase();
  const sha = crypto.createHash("sha256").update(buf).digest("hex");

  const dupe = db.prepare("select name from documents where user_id=? and sha256=?").get(userId, sha) as
    | { name: string }
    | undefined;
  if (dupe) throw new HttpError(409, `This exact file is already uploaded as "${dupe.name}".`);

  let pages: PageText[];
  if (ext === ".pdf") {
    if (buf.subarray(0, 5).toString() !== "%PDF-") throw new HttpError(400, "That file isn't a valid PDF.");
    try {
      pages = await extractPdf(buf);
    } catch {
      throw new HttpError(422, "Couldn't read this PDF (corrupt or password-protected).");
    }
    const chars = pages.reduce((n, p) => n + p.text.length, 0);
    if (chars / Math.max(1, pages.length) < 20) {  // under ~20 chars per page on average
      throw new HttpError(
        422,
        "This PDF has no selectable text (probably a scan). OCR isn't supported yet, so I'd rather reject it than answer from nothing."
      );
    }
  } else if (ext === ".txt" || ext === ".md") {
    if (buf.includes(0)) throw new HttpError(400, "That doesn't look like a text file.");
    pages = [{ page: 0, text: buf.toString("utf8") }];
  } else {
    throw new HttpError(400, "Supported types: PDF, TXT, MD.");
  }

  const chunks = chunkPages(pages);
  if (!chunks.length) throw new HttpError(422, "No text found in this file.");
  if (chunks.length > MAX_CHUNKS) throw new HttpError(413, "This document is too large for now.");

  // Slow part (embedding) happens before the transaction, so the swap below is quick.
  const vectors = await embed(chunks.map((c) => c.text));

  const commit = db.transaction(() => {
    // Same name = new version. Old version is removed in the same transaction that
    // adds the new one, so there is never a moment where both can answer.
    const old = db.prepare("select id, version from documents where user_id=? and name=?").get(userId, name) as
      | { id: number; version: number }
      | undefined;
    if (old) {
      db.prepare("delete from chunks_fts where rowid in (select id from chunks where doc_id=?)").run(old.id);
      db.prepare("delete from chunks where doc_id=?").run(old.id);
      db.prepare("delete from documents where id=?").run(old.id);
    }
    const version = old ? old.version + 1 : 1;
    const docId = Number(
      db
        .prepare("insert into documents(user_id,name,version,sha256,pages) values(?,?,?,?,?)")
        .run(userId, name, version, sha, pages.length).lastInsertRowid
    );
    const insChunk = db.prepare("insert into chunks(doc_id,user_id,page,text,embedding) values(?,?,?,?,?)");
    const insFts = db.prepare("insert into chunks_fts(rowid,text,user_id) values(?,?,?)");
    chunks.forEach((c, i) => {
      const id = Number(insChunk.run(docId, userId, c.page, c.text, toBlob(vectors[i])).lastInsertRowid);
      insFts.run(id, c.text, userId);
    });
    return { id: docId, name, version, pages: pages.length, replaced: !!old };
  });
  const result = commit();
  db.pragma("wal_checkpoint(TRUNCATE)");
  return result;
}
