import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { db } from "./db";

declare module "express-serve-static-core" {
  interface Request {
    userId?: number;
  }
}

const secret =
  process.env.JWT_SECRET ||
  (() => {
    if (process.env.NODE_ENV === "production") throw new Error("JWT_SECRET must be set in production");
    console.warn("[auth] JWT_SECRET not set: using a random one, sessions reset on restart");
    return crypto.randomBytes(32).toString("hex");
  })();

const cookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 7 * 24 * 3600 * 1000,
  path: "/",
};

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const p = jwt.verify(req.cookies?.session ?? "", secret) as { uid: number };
    req.userId = p.uid;
    next();
  } catch {
    res.status(401).json({ error: "Please sign in." });
  }
}

const Creds = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

// Compared against when the email doesn't exist, so response time doesn't reveal which emails are registered.
const DUMMY = bcrypt.hashSync("not-a-real-password", 12);

const start = (res: Response, uid: number) =>
  res.cookie("session", jwt.sign({ uid }, secret, { expiresIn: "7d" }), cookie);

export const authRouter = Router();

authRouter.post("/signup", async (req, res) => {
  const p = Creds.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0].message });
  const { email, password } = p.data;
  if (db.prepare("select 1 from users where email=?").get(email))
    return res.status(409).json({ error: "An account with this email already exists." });
  const hash = await bcrypt.hash(password, 12);
  const id = Number(db.prepare("insert into users(email,password_hash) values(?,?)").run(email, hash).lastInsertRowid);
  start(res, id);
  res.json({ email });
});

authRouter.post("/login", async (req, res) => {
  const p = Creds.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid email or password." });
  const u = db.prepare("select id, password_hash from users where email=?").get(p.data.email) as
    | { id: number; password_hash: string }
    | undefined;
  const ok = await bcrypt.compare(p.data.password, u?.password_hash ?? DUMMY);
  if (!u || !ok) return res.status(401).json({ error: "Invalid email or password." });
  start(res, u.id);
  res.json({ email: p.data.email });
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie("session", { ...cookie, maxAge: undefined });
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, (req, res) => {
  const u = db.prepare("select email from users where id=?").get(req.userId) as { email: string } | undefined;
  if (!u) return res.status(401).json({ error: "Please sign in." });
  res.json(u);
});
