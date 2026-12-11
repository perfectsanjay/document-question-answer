import Anthropic from "@anthropic-ai/sdk";
import { HttpError } from "./ingest";

/**
 * One function the rest of the app calls. Gemini is used when GEMINI_API_KEY is set
 * (it has a free tier); otherwise Anthropic. Nothing else in the app knows which.
 */
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-3.7-flash";
const GEMINI_BASE =
  process.env.GEMINI_BASE_URL ??
  "https://generativelanguage.googleapis.com/v1beta";
const CLAUDE_MODEL = process.env.CLAUDE_MODEL ?? "claude-sonnet-4-6";

let claude: Anthropic | null = null;

export function providerName() {
  return process.env.GEMINI_API_KEY
    ? `gemini:${GEMINI_MODEL}`
    : `anthropic:${CLAUDE_MODEL}`;
}

export async function generate(system: string, user: string): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (key) return generateGemini(key, system, user);
  if (!process.env.ANTHROPIC_API_KEY)
    throw new HttpError(
      503,
      "No AI key configured. Set GEMINI_API_KEY or ANTHROPIC_API_KEY in .env.",
    );
  try {
    claude ??= new Anthropic();
    const res = await claude.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 1200,
      system,
      messages: [{ role: "user", content: user }],
    });
    return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  } catch (e: any) {
    console.error("[llm] anthropic error:", e?.message ?? e);
    throw new HttpError(
      503,
      "The AI service is unavailable right now (check the API key and credits).",
    );
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const FALLBACKS = (process.env.GEMINI_FALLBACK_MODELS ?? "gemini-3.6-flash")
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);

/** Free-tier models are often busy (503). Retry with a short backoff, then try the fallback models. */
async function generateGemini(
  key: string,
  system: string,
  user: string,
): Promise<string> {
  const models = [GEMINI_MODEL, ...FALLBACKS.filter((m) => m !== GEMINI_MODEL)];
  let last: HttpError = new HttpError(
    503,
    "The AI service is unavailable right now.",
  );
  for (const model of models) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await callGemini(key, model, system, user);
      if (r.ok) return r.text;
      last = r.err;
      if (!r.retry) break; // bad key / bad model name: retrying won't help
      await sleep(1000 * (attempt + 1) ** 2); // 1s, 4s
    }
  }
  throw last;
}

async function callGemini(
  key: string,
  model: string,
  system: string,
  user: string,
) {
  type R =
    | { ok: true; text: string }
    | { ok: false; retry: boolean; err: HttpError };
  let res: Response;
  try {
    res = await fetch(`${GEMINI_BASE}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: {
          responseMimeType: "application/json",
          maxOutputTokens: 2048,
        },
      }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e: any) {
    console.error("[llm] gemini network error:", e?.message ?? e);
    return {
      ok: false,
      retry: true,
      err: new HttpError(503, "Couldn't reach the AI service. Try again."),
    } as R;
  }
  if (!res.ok) {
    console.error(
      `[llm] gemini ${model} -> ${res.status}`,
      (await res.text()).slice(0, 300),
    );
    if (res.status === 429)
      return {
        ok: false,
        retry: false,
        err: new HttpError(
          429,
          "The free AI quota is used up for now. Wait a minute and try again.",
        ),
      } as R;
    if (res.status >= 500)
      return {
        ok: false,
        retry: true,
        err: new HttpError(
          503,
          "The AI model is busy right now. Please try again in a moment.",
        ),
      } as R;
    return {
      ok: false,
      retry: false,
      err: new HttpError(
        503,
        "The AI service rejected the request (check GEMINI_API_KEY and GEMINI_MODEL).",
      ),
    } as R;
  }
  const data: any = await res.json();
  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .map((p: any) => p.text ?? "")
    .join("");
  return { ok: true, text } as R;
}
