# AI setup

**Tool:** Claude (chat) generated most of the first draft; I reviewed, ran and adjusted it. Standing rules are in `CLAUDE.md`.

**Main prompts (summary):** (1) the brief, asking for the full repo; (2) architecture choices I steered: local embeddings, hybrid search, server-side quote verification, replace-on-same-name versioning, hard delete.

## Where the AI was wrong, and how it was caught

1. **Chunk size bug.** The chunker carried the previous line into the next chunk as overlap. When a line was already near the size cap, overlap + new line produced chunks of almost 2x the limit. Nothing crashed, retrieval would just quietly degrade (the embedding model truncates long input). I caught it because I wrote a test asserting every prose chunk stays under the cap. It failed, and the fix was to only carry overlap when the line is short.
2. **API options that don't exist.** The first draft passed `temperature` to the Anthropic SDK call and `isEvalSupported` / `doc.destroy()` to pdf.js, written from memory of older versions. `tsc` rejected all three against the installed versions. Fixed against the real types instead of trusting recall.
3. **Not caught by tests, so I'm flagging it:** the first draft's "is this a scanned PDF" check had a nonsensical threshold (`30 * pages * 0.2`). I noticed it on read-through and replaced it with "under ~20 characters per page on average."

> Replace/extend this list with what you personally hit while running the app with real documents. The checks above are real, but a reviewer will trust your own account most.
