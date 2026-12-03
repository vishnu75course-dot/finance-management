import fs from "fs";
import os from "os";
import path from "path";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

const BUNDLED_DATA_FILE = path.join(process.cwd(), "data.json");
const TMP_DATA_FILE = path.join(os.tmpdir(), "finflow-data.json");
const JWT_SECRET = process.env.JWT_SECRET || "finflow-local-dev-secret-key";

let memoryStore: LocalDataStore | null = null;

function getWritableDataFile(): string {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return TMP_DATA_FILE;
  }
  return BUNDLED_DATA_FILE;
}

export interface LocalUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  password: string;
  monthlyIncome: number;
  currency: string;
}

export interface LocalDataStore {
  users: LocalUser[];
  transactions: any[];
  budgets: any[];
  goals: any[];
  reminders: any[];
  insights: any[];
}

export function isSupabaseNetworkError(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || err.msg || "").toLowerCase();
  const code = String(err.code || err?.cause?.code || "").toUpperCase();
  return (
    msg.includes("fetch failed") ||
    msg.includes("enotfound") ||
    msg.includes("econnrefused") ||
    msg.includes("etimedout") ||
    msg.includes("network") ||
    err.status === 0 ||
    code === "ENOTFOUND" ||
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT"
  );
}

function normalizeStore(parsed: any): LocalDataStore {
  return {
    users: Array.isArray(parsed?.users) ? parsed.users : [],
    transactions: Array.isArray(parsed?.transactions) ? parsed.transactions : [],
    budgets: Array.isArray(parsed?.budgets) ? parsed.budgets : [],
    goals: Array.isArray(parsed?.goals) ? parsed.goals : [],
    reminders: Array.isArray(parsed?.reminders) ? parsed.reminders : [],
    insights: Array.isArray(parsed?.insights) ? parsed.insights : [],
  };
}

export function readLocalStore(): LocalDataStore {
  const targetFile = getWritableDataFile();
  try {
    if (fs.existsSync(targetFile)) {
      const parsed = JSON.parse(fs.readFileSync(targetFile, "utf8"));
      memoryStore = normalizeStore(parsed);
      return memoryStore;
    }
    if (targetFile !== BUNDLED_DATA_FILE && fs.existsSync(BUNDLED_DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(BUNDLED_DATA_FILE, "utf8"));
      memoryStore = normalizeStore(parsed);
      try {
        fs.writeFileSync(targetFile, JSON.stringify(memoryStore, null, 2), "utf8");
      } catch {
        // Ignore if tmp write fails; memoryStore is still populated
      }
      return memoryStore;
    }
    if (memoryStore) return memoryStore;
    return { users: [], transactions: [], budgets: [], goals: [], reminders: [], insights: [] };
  } catch {
    return memoryStore || { users: [], transactions: [], budgets: [], goals: [], reminders: [], insights: [] };
  }
}

export function writeLocalStore(store: LocalDataStore): void {
  memoryStore = normalizeStore(store);
  const serialized = JSON.stringify(memoryStore, null, 2);
  const targetFile = getWritableDataFile();
  try {
    fs.writeFileSync(targetFile, serialized, "utf8");
  } catch {
    // Fallback to /tmp if project directory is read-only (e.g. serverless)
    if (targetFile !== TMP_DATA_FILE) {
      try {
        fs.writeFileSync(TMP_DATA_FILE, serialized, "utf8");
      } catch {
        // Keep in-memory store if filesystem is completely read-only
      }
    }
  }
}

export function signLocalToken(user: LocalUser): string {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      isLocal: true,
    },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

export function verifyLocalToken(token: string): { id: string; email: string; name?: string; isLocal?: boolean } | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (decoded && decoded.id) {
      return decoded;
    }
    return null;
  } catch {
    return null;
  }
}

export function formatLocalUserResponse(user: LocalUser) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone || "",
    monthlyIncome: user.monthlyIncome ?? 50000,
    currency: user.currency || "₹",
    user_metadata: {
      name: user.name,
      phone: user.phone || "",
      monthly_income: user.monthlyIncome ?? 50000,
      currency: user.currency || "₹",
    },
  };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
