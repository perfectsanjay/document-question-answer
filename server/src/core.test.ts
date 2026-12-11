import test from "node:test";
import assert from "node:assert/strict";
import { chunkPages } from "./chunk";
import { itemsToText } from "./pdf";
import { quoteInPassage } from "./verify";

const item = (str: string, x: number, y: number, w = str.length * 5) => ({ str, width: w, transform: [10, 0, 0, 10, x, y] });

test("pdf rows are rebuilt and wide gaps become cell separators", () => {
  const text = itemsToText([
    item("Plan", 10, 700), item("Price", 200, 700),
    item("Basic", 10, 680), item("$12", 200, 680),
  ]);
  assert.equal(text, "Plan | Price\nBasic | $12");
});

test("long tables split but every piece keeps the header row", () => {
  const rows = ["Item | Qty | Cost", ...Array.from({ length: 120 }, (_, i) => `Widget ${i} | ${i} | $${i * 3}`)];
  const chunks = chunkPages([{ page: 4, text: rows.join("\n") }]);
  assert.ok(chunks.length > 1);
  for (const c of chunks) {
    assert.equal(c.page, 4);
    assert.ok(c.text.startsWith("Item | Qty | Cost"));
  }
});

test("prose chunks stay under the size cap", () => {
  const para = Array.from({ length: 200 }, (_, i) => `Sentence number ${i} says something.`).join(" ");
  for (const c of chunkPages([{ page: 1, text: para }])) assert.ok(c.text.length <= 1000, `chunk too big: ${c.text.length}`);
});

test("quote check accepts verbatim text and rejects invented text", () => {
  const passage = "Refunds are available within 30 days.\nAfter that, | store credit | only.";
  assert.ok(quoteInPassage("refunds are available within 30 days", passage));
  assert.ok(quoteInPassage("After that, store credit only", passage)); // pipes from tables ignored
  assert.equal(quoteInPassage("Refunds are available within 60 days", passage), false);
  assert.equal(quoteInPassage("30", passage), false); // too short to prove anything
});
