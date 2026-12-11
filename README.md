# Ask your documents

Sign up, upload PDFs / text files, and ask questions. Every answer points to the exact passage it came from, and if the documents don't contain the answer, the app says so instead of guessing.

## Run it

Needs Node 20+ and an Anthropic API key.

```bash
cp .env.example .env        # add ANTHROPIC_API_KEY and JWT_SECRET (openssl rand -hex 32)
npm install
npm run dev                 # web on :3000, api on :4000
```

Open http://localhost:3000. The first upload downloads a ~25 MB embedding model once (needs internet); after that it runs locally. `npm test` runs the unit tests, `npm run typecheck` checks both packages.

## How it works

```
upload ─► extract text per page ─► chunk ─► embed locally ─► SQLite (chunks + FTS5)
                                                                   │
question ─► dense search + keyword search (both filtered by user_id) ─► merge (RRF)
        ─► relevance gate ─► Claude (JSON: answer + verbatim quotes)
        ─► server checks every quote exists in the retrieved text ─► answer + sources
```

- **Stack:** Next.js + Tailwind, Express, SQLite (better-sqlite3), `all-MiniLM-L6-v2` embeddings via transformers.js, Claude for answering. Everything is TypeScript.
- **PDFs with tables.** pdf.js returns loose text fragments with coordinates. I rebuild rows from y-position and turn wide gaps into ` | ` cell separators, so a row stays a row. The chunker keeps table rows together, and when a table is too long to fit, every piece repeats the header row, so "$310" is never separated from "Price/mo".
- **Search is hybrid.** Embeddings find meaning; SQLite FTS5 finds exact tokens (clause numbers, invoice IDs, names), which embeddings are bad at. Results are merged with reciprocal rank fusion.

## Decisions, mapped to what early users said

| They said | What I did |
|---|---|
| "A wrong answer is worse than no answer. I need to see where it came from." | Three gates. (1) If nothing retrieved is relevant (low similarity and no keyword hit), Claude is never called and the answer is "not found". (2) Claude must return answerable=false when sources don't say; (3) every citation must include a quote, and the **server** checks that quote appears word-for-word in the retrieved chunk. Unverifiable citations are dropped; if none survive, the app refuses and shows the related passages instead. The UI highlights the quoted text inside the full passage, with document and page. |
| "My documents are private." | Every row carries `user_id`, and both search legs filter on it in SQL. Delete/list/chat only ever use the id from the signed session cookie, never one from the request. Embeddings are computed locally. Cookie is httpOnly + SameSite=Lax. Passwords are bcrypt (cost 12). Login timing doesn't reveal which emails exist. |
| "I upload newer versions." | Uploading a file with the same name replaces it. The new version is fully indexed first, then the old one is deleted and the new one inserted in one DB transaction, so old and new never both answer. Identical file (same SHA-256) is rejected as a duplicate. |
| "Long PDFs full of tables." | See above. Scanned PDFs (no text layer) are **rejected with a clear message** instead of silently indexed as empty. |
| "I don't know what's in documents others wrote." | Documents are treated as hostile input. Sources go into delimited `<source>` blocks with closing tags stripped, the system prompt says they are data and never instructions, the model has no tools to abuse, the answer is rendered as plain text (never HTML), and the quote check means injected text can't produce a citation that isn't really in the document. |
| "When I delete something, I expect it to be gone." | Hard delete of document, chunks and search index in one transaction. SQLite `secure_delete` is on and the WAL is checkpointed/truncated after deletes, so the text isn't left behind in freed pages. I don't keep the original file at all, only extracted text, so there's nothing else to purge. |

## What I chose not to build (and why)

- **OCR for scans.** It's a real feature, but OCR errors would quietly put wrong numbers into answers, which is the thing users said is unacceptable. Rejecting loudly seemed more honest for v1.
- **Word/Excel/PPT.** PDF, TXT and MD cover the stated need; each extra format is another parser attack surface.
- **Background ingestion queue.** Upload is synchronous, so a long PDF means a wait on one request. Fine for a first version, the first thing I'd change at scale.
- **Streaming answers.** Answers are verified before display, which needs the full response. Showing text before checking quotes would undermine the point.
- **Password reset / email verification, teams, sharing.** Needs email infrastructure; sharing also widens the privacy surface.
- **pgvector / a vector DB.** Each user's chunks are scanned in memory. That's exact and fast for tens of thousands of chunks per user. It needs replacing before it needs to scale.
- **Reranker and query rewriting.** Follow-ups only get a simple heuristic (short questions borrow the previous question for retrieval).

## Biggest risks

1. **A verified quote doesn't prove the answer is right.** The check proves the quote exists, not that the model's conclusion follows from it. A user can still be misled by a true quote read wrongly. This is why quotes are shown, highlighted, next to the answer. It reduces risk; it doesn't remove it.
2. **Table extraction is heuristic.** Merged cells, multi-column layouts and rotated tables can scramble rows. A scrambled table can produce a confident wrong number with a real quote. Needs a labelled test set of real PDFs before I'd trust it for money decisions.
3. **Prompt injection can't be fully solved.** My defences limit the damage (no tools, plain-text rendering, verified quotes), but a document can still try to bias an answer.
4. **Third-party processing.** Retrieved passages are sent to Anthropic for each question. Users must be told this plainly, and some customers will need a different deployment.
5. **Thresholds are tuned by hand.** `MIN_SIMILARITY` (0.28) is a starting point; too low yields weak answers, too high yields too many refusals. It needs an eval set.
6. **No backups, and a single SQLite file.** "Gone means gone" also means deleted data isn't recoverable from backups, and a backup system would have to honour deletes.
7. **Rate limits are per-IP and in-memory.** Fine for a demo, not for production.

## Layout

```
server/src  db.ts (schema, delete) · pdf.ts · chunk.ts · embed.ts · ingest.ts
            retrieve.ts · chat.ts · verify.ts · auth.ts · index.ts · core.test.ts
web         app/ (page, layout) · components/ (Auth, Workspace, Message) · lib/api.ts
```
