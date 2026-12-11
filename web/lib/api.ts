export type Doc = { id: number; name: string; version: number; pages: number; createdAt: string };
export type Citation = { n: number; docName: string; page: number; quote: string; passage: string };
export type Answer = {
  answerable: boolean;
  answer: string;
  citations: Citation[];
  related?: Citation[];
  note?: string;
};

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: "same-origin", ...init });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body as T;
}

const json = (data: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(data),
});

export const api = {
  me: () => call<{ email: string }>("/api/auth/me"),
  signup: (email: string, password: string) => call<{ email: string }>("/api/auth/signup", json({ email, password })),
  login: (email: string, password: string) => call<{ email: string }>("/api/auth/login", json({ email, password })),
  logout: () => call("/api/auth/logout", { method: "POST" }),
  docs: () => call<Doc[]>("/api/documents"),
  upload: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return call<{ id: number; name: string; version: number; replaced: boolean }>("/api/documents", { method: "POST", body: fd });
  },
  remove: (id: number) => call(`/api/documents/${id}`, { method: "DELETE" }),
  chat: (question: string, history: { role: string; content: string }[]) =>
    call<Answer>("/api/chat", json({ question, history })),
};
