"use client";
import { useEffect, useRef, useState } from "react";
import { api, type Answer, type Doc } from "@/lib/api";
import Message from "./Message";

type Msg = { role: "user"; content: string } | { role: "assistant"; answer: Answer };

export default function Workspace({ email, onLogout }: { email: string; onLogout: () => void }) {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState(false);
  const [status, setStatus] = useState("");
  const [uploading, setUploading] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = () => api.docs().then(setDocs).catch(() => {});
  useEffect(() => { refresh(); }, []);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, asking]);

  async function upload(files: FileList | File[]) {
    setUploading(true);
    for (const f of Array.from(files)) {
      setStatus(`Reading and indexing ${f.name}… long PDFs can take a minute.`);
      try {
        const r = await api.upload(f);
        setStatus(r.replaced ? `${r.name} updated to version ${r.version}. The old version is gone.` : `${r.name} is ready.`);
      } catch (e: any) {
        setStatus(`${f.name}: ${e.message}`);
        break;
      }
    }
    setUploading(false);
    refresh();
  }

  async function remove(d: Doc) {
    if (!confirm(`Delete "${d.name}" permanently? This can't be undone.`)) return;
    await api.remove(d.id);
    setStatus(`${d.name} deleted.`);
    refresh();
  }

  async function send() {
    const question = q.trim();
    if (!question || asking) return;
    const history = msgs
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.role === "user" ? m.content : m.answer.answer }));
    setMsgs((m) => [...m, { role: "user", content: question }]);
    setQ("");
    setAsking(true);
    try {
      const answer = await api.chat(question, history);
      setMsgs((m) => [...m, { role: "assistant", answer }]);
    } catch (e: any) {
      setMsgs((m) => [...m, { role: "assistant", answer: { answerable: false, answer: e.message, citations: [] } }]);
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="mx-auto flex h-screen max-w-6xl gap-6 px-4 py-4">
      <aside className="flex w-72 shrink-0 flex-col">
        <div className="flex items-center justify-between">
          <h1 className="font-semibold tracking-tight">Your documents</h1>
          <button onClick={onLogout} className="text-xs text-stone-500 underline underline-offset-2" title={email}>Sign out</button>
        </div>
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}
          onClick={() => fileInput.current?.click()}
          className="mt-3 cursor-pointer rounded-lg border border-dashed border-stone-300 bg-white px-3 py-5 text-center text-sm text-stone-600 hover:border-stone-500"
        >
          {uploading ? "Working…" : "Drop PDF, TXT or MD here, or click"}
          <input ref={fileInput} type="file" multiple accept=".pdf,.txt,.md" hidden
            onChange={(e) => e.target.files && upload(e.target.files)} />
        </div>
        {status && <p className="mt-2 text-xs text-stone-600">{status}</p>}
        <ul className="mt-3 flex-1 space-y-1 overflow-y-auto">
          {docs.map((d) => (
            <li key={d.id} className="group flex items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-stone-100">
              <span className="min-w-0">
                <span className="block truncate">{d.name}</span>
                <span className="text-xs text-stone-500">v{d.version}{d.pages ? ` · ${d.pages} pages` : ""}</span>
              </span>
              <button onClick={() => remove(d)} className="ml-2 text-xs text-stone-400 hover:text-red-700">Delete</button>
            </li>
          ))}
          {!docs.length && <li className="px-2 text-sm text-stone-500">Nothing uploaded yet.</li>}
        </ul>
        <p className="mt-2 text-xs text-stone-500">
          Re-uploading a file with the same name replaces the old version.
        </p>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col rounded-xl border border-stone-200 bg-white">
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {!msgs.length && (
            <p className="text-sm text-stone-500">
              {docs.length ? "Ask something about your documents." : "Upload a document to get started."}
            </p>
          )}
          {msgs.map((m, i) => <Message key={i} msg={m} />)}
          {asking && <p className="text-sm text-stone-500">Searching your documents…</p>}
          <div ref={bottom} />
        </div>
        <div className="border-t border-stone-200 p-3">
          <div className="flex gap-2">
            <input
              value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
              maxLength={1000} disabled={!docs.length}
              placeholder={docs.length ? "Ask a question…" : "Upload a document first"}
              className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-500 disabled:bg-stone-50"
            />
            <button onClick={send} disabled={asking || !q.trim()}
              className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-40">
              Ask
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
