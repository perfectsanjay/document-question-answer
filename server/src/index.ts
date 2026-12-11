import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env") });

import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { db, deleteDocument } from "./db";
import { authRouter, requireAuth } from "./auth";
import { HttpError, ingest } from "./ingest";
import { ask } from "./chat";

const app = express();
// Hops between the user and Express: platform proxy + Next.js proxy = 2 in production.
// Locally there is only 1. Without this, every user would share one rate-limit bucket.
app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 1));
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024, files: 1 } });
const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
const chatLimit = rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const uploadLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false });

const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

// Simple liveness check for hosting platforms
app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.use("/api/auth", authLimit, authRouter);

app.get("/api/documents", requireAuth, (req, res) => {
  res.json(
    db
      .prepare("select id,name,version,pages,created_at as createdAt from documents where user_id=? order by created_at desc")
      .all(req.userId)
  );
});

app.post(
  "/api/documents",
  requireAuth,
  uploadLimit,
  upload.single("file"),
  wrap(async (req, res) => {
    if (!req.file) throw new HttpError(400, "No file received.");
    res.status(201).json(await ingest(req.userId!, req.file.originalname, req.file.buffer));
  })
);

app.delete("/api/documents/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || !deleteDocument(req.userId!, id)) return res.status(404).json({ error: "Not found." });
  res.json({ ok: true });
});

const ChatBody = z.object({
  question: z.string().trim().min(2).max(1000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) }))
    .max(6)
    .default([]),
});

app.post(
  "/api/chat",
  requireAuth,
  chatLimit,
  wrap(async (req, res) => {
    const p = ChatBody.safeParse(req.body);
    if (!p.success) throw new HttpError(400, "Ask a question (2 to 1000 characters).");
    res.json(await ask(req.userId!, p.data.question, p.data.history));
  })
);

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err?.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: "File is over the 25 MB limit." });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our side." });
});

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => console.log(`api on :${port}`));