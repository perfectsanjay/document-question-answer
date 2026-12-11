"use client";
import { useState } from "react";
import type { Answer, Citation } from "@/lib/api";

type Msg = { role: "user"; content: string } | { role: "assistant"; answer: Answer };

/** Show the passage with the quoted part highlighted, so people can check it themselves. */
function Passage({ c }: { c: Citation }) {
  const i = c.quote ? c.passage.toLowerCase().indexOf(c.quote.toLowerCase()) : -1;
  return (
    <p className="mt-1 whitespace-pre-wrap rounded bg-stone-50 p-2 text-xs leading-relaxed text-stone-700">
      {i >= 0 ? (
        <>
          {c.passage.slice(0, i)}
          <mark className="bg-amber-200">{c.passage.slice(i, i + c.quote.length)}</mark>
          {c.passage.slice(i + c.quote.length)}
        </>
      ) : (
        c.passage
      )}
    </p>
  );
}

function Source({ c, open, toggle }: { c: Citation; open: boolean; toggle: () => void }) {
  return (
    <li id={`src-${c.n}`} className="rounded-lg border border-stone-200 px-3 py-2">
      <button onClick={toggle} className="flex w-full items-baseline gap-2 text-left text-xs">
        <span className="font-semibold">[{c.n}]</span>
        <span className="truncate text-stone-700">{c.docName}{c.page ? `, page ${c.page}` : ""}</span>
        <span className="ml-auto text-stone-400">{open ? "hide" : "show passage"}</span>
      </button>
      {open && <Passage c={c} />}
    </li>
  );
}

export default function Message({ msg }: { msg: Msg }) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  if (msg.role === "user")
    return <div className="ml-auto w-fit max-w-[80%] rounded-2xl bg-stone-900 px-4 py-2 text-sm text-white">{msg.content}</div>;

  const a = msg.answer;
  const list = a.citations.length ? a.citations : a.related ?? [];
  // answer is rendered as plain text, never as HTML: document content can't inject markup
  const parts = a.answer.split(/(\[\d+\])/g);

  return (
    <div className="max-w-[90%] text-sm leading-relaxed">
      <p className={`whitespace-pre-wrap ${a.answerable ? "" : "rounded-lg bg-amber-50 px-3 py-2 text-amber-900"}`}>
        {parts.map((p, i) => {
          const m = p.match(/^\[(\d+)\]$/);
          if (!m) return p;
          const n = Number(m[1]);
          return (
            <button key={i} onClick={() => setOpen((o) => ({ ...o, [n]: true }))}
              className="mx-0.5 rounded bg-stone-200 px-1 text-xs font-medium hover:bg-stone-300">
              {n}
            </button>
          );
        })}
      </p>
      {a.note && <p className="mt-2 text-xs text-amber-800">{a.note}</p>}
      {list.length > 0 && (
        <>
          <p className="mt-3 text-xs font-medium uppercase tracking-wide text-stone-500">
            {a.citations.length ? "Sources" : "Related passages (not used for an answer)"}
          </p>
          <ul className="mt-1 space-y-1.5">
            {list.map((c) => (
              <Source key={c.n} c={c} open={!!open[c.n]} toggle={() => setOpen((o) => ({ ...o, [c.n]: !o[c.n] }))} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
