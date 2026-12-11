import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

const dir = process.env.DATA_DIR ?? path.resolve("data");
fs.mkdirSync(dir, { recursive: true });

export const db = new Database(path.join(dir, "app.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
// "Deleted means gone": overwrite freed pages instead of leaving old text on disk.
db.pragma("secure_delete = ON");

db.exec(`
create table if not exists users(
  id integer primary key,
  email text unique not null,
  password_hash text not null,
  created_at text default current_timestamp
);
create table if not exists documents(
  id integer primary key,
  user_id integer not null references users(id) on delete cascade,
  name text not null,
  version integer not null default 1,
  sha256 text not null,
  pages integer not null,
  created_at text default current_timestamp
);
create index if not exists docs_user on documents(user_id);
create table if not exists chunks(
  id integer primary key,
  doc_id integer not null references documents(id) on delete cascade,
  user_id integer not null,
  page integer not null,          -- 0 = source has no pages (txt/md)
  text text not null,
  embedding blob not null
);
create index if not exists chunks_user on chunks(user_id);
-- rowid of the fts row == chunks.id, so deletes are by primary key
create virtual table if not exists chunks_fts using fts5(text, user_id unindexed);
`);

/** Remove a document and everything derived from it. Scoped by user_id on purpose. */
export function deleteDocument(userId: number, docId: number): boolean {
  const run = db.transaction(() => {
    const doc = db.prepare("select id from documents where id=? and user_id=?").get(docId, userId);
    if (!doc) return false;
    db.prepare("delete from chunks_fts where rowid in (select id from chunks where doc_id=?)").run(docId);
    db.prepare("delete from chunks where doc_id=?").run(docId);
    db.prepare("delete from documents where id=?").run(docId);
    return true;
  });
  const ok = run();
  // flush the WAL so deleted text doesn't linger in the -wal file
  db.pragma("wal_checkpoint(TRUNCATE)");
  return ok;
}
