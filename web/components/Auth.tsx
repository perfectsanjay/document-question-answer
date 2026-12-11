"use client";
import { useState } from "react";
import { api } from "@/lib/api";

export default function Auth({ onDone }: { onDone: (email: string) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const u = await (mode === "signup" ? api.signup : api.login)(email, password);
      onDone(u.email);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid place-items-center px-4">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Ask your documents</h1>
        <p className="mt-1 text-sm text-stone-600">
          Upload your files. Get answers that point to the exact passage. Your documents stay yours.
        </p>
        <div
          className="mt-6 space-y-3"
          onKeyDown={(e) => e.key === "Enter" && !busy && submit()}
        >
          <input
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-500"
            placeholder="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
          />
          <input
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-500"
            placeholder="Password (8+ characters)" type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password} onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p className="text-sm text-red-700">{error}</p>}
          <button
            onClick={submit} disabled={busy}
            className="w-full rounded-lg bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
          >
            {busy ? "One moment…" : mode === "signup" ? "Create account" : "Sign in"}
          </button>
        </div>
        <button
          className="mt-4 text-sm text-stone-600 underline underline-offset-2"
          onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setError(""); }}
        >
          {mode === "signup" ? "I already have an account" : "Create an account"}
        </button>
      </div>
    </main>
  );
}
