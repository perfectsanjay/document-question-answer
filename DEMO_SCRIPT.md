# Demo (about 3 minutes)

1. **Sign up, upload** a long PDF with a table (30s). Point out pages and version in the sidebar.
2. **Ask a table question** ("price of the Team plan?"). Open the source: quote highlighted inside the passage, with page number.
3. **Ask something the docs don't cover.** It says it can't find it. No made-up answer.
4. **Re-upload a changed file with the same name.** Sidebar shows v2; ask again, new answer, old one gone.
5. **Second account:** upload nothing, ask the same question. Nothing leaks.
6. **Delete** a document, ask about it. Gone.

## The one decision to defend hardest

Verifying citations on the server. The model is asked for a verbatim quote per source, and my code checks it actually appears in the retrieved text. If it doesn't, the citation is dropped, and if nothing survives, the app refuses. Users said "a wrong answer is worse than no answer," so the system should be able to say no, and the proof shown next to every answer should be something I checked, not something the model claims. I accept that this means more refusals, and that it proves the quote exists but not that the reasoning is right (see README risks).
