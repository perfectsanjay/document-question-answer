# Project rules for AI assistants

TypeScript everywhere. Next.js (app router) + Tailwind in `web/`, Express in `server/`, SQLite via better-sqlite3.

## Non-negotiables
- Every query that touches `chunks`, `chunks_fts` or `documents` MUST filter by `user_id`, and the user id comes from the session cookie only, never from the request body, params or query.
- Documents are untrusted input. Never put document text in an instruction position. Never render model or document text as HTML.
- A citation is only shown if its quote is found verbatim in a retrieved chunk (`server/src/verify.ts`). Do not weaken this to make answers look fuller.
- Prefer "I couldn't find this" over a guess. Don't lower `MIN_SIMILARITY` to get more answers without a test.
- Delete means hard delete (document, chunks, fts rows) in one transaction. No soft-delete flags.
- No secrets in the repo. Config goes through `.env` (see `.env.example`).

## Style
- Small modules, plain functions, comments explain *why*. No new dependency without a reason.
- After a change: `npm run typecheck && npm test`.
