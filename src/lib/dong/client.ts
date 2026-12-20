import { makeUserId } from "./format";
import type { OutboxItem, StoredDoc } from "./types";

const USER_KEY = "dong_uid";
const OUTBOX_KEY = "dong_ob";

export function getApiEndpoint(): string {
  if (typeof window !== "undefined" && typeof window.DONG_API === "string") {
    const trimmed = window.DONG_API.trim();
    if (/^https?:\/\//.test(trimmed) && !/YOUR/i.test(trimmed)) return trimmed;
  }
  return process.env.NEXT_PUBLIC_DONG_API || "/api/dong";
}

const USER_ID_PATTERN = /^[a-f0-9]{32}$/;
let cachedUserId = "";

export function isValidUserId(value: string): boolean {
  return USER_ID_PATTERN.test(value);
}

function readUserCookie(): string {
  try {
    const match = document.cookie.match(/(?:^|;\s*)dong_uid=([a-f0-9]{32})/);
    return match ? match[1] : "";
  } catch {
    return "";
  }
}

function persistUserId(uid: string) {
  try {
    localStorage.setItem(USER_KEY, uid);
  } catch {
    // ignore
  }
  try {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `dong_uid=${uid}; max-age=${60 * 60 * 24 * 400}; path=/; SameSite=Lax${secure}`;
  } catch {
    // ignore
  }
}

/**
 * شناسهٔ ماندگار این دستگاه. اگر localStorage پاک شده باشد از cookie بازیابی می‌شود
 * و هر دو محل همیشه با هم هم‌گام نگه داشته می‌شوند.
 */
export function getUserId(): string {
  if (cachedUserId) return cachedUserId;
  let uid = "";
  try {
    const stored = localStorage.getItem(USER_KEY) || "";
    if (isValidUserId(stored)) uid = stored;
  } catch {
    // ignore
  }
  if (!uid) {
    const fromCookie = readUserCookie();
    if (isValidUserId(fromCookie)) uid = fromCookie;
  }
  if (!uid) uid = makeUserId();
  persistUserId(uid);
  cachedUserId = uid;
  return uid;
}

/** جایگزین‌کردن هویت این دستگاه با کد بازیابی (برای گوشی جدید یا بعد از پاک شدن اطلاعات مرورگر) */
export function restoreUserId(rawCode: string): boolean {
  const code = rawCode.replace(/[\s\-_]/g, "").toLowerCase();
  if (!isValidUserId(code)) return false;
  persistUserId(code);
  cachedUserId = code;
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith("dong_rc_v1_"))
      .forEach((key) => localStorage.removeItem(key));
    localStorage.removeItem("dong_ob");
  } catch {
    // ignore
  }
  return true;
}

export function isNetworkError(error: unknown): boolean {
  if (error === "timeout") return true;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: string; name?: string; message?: string };
  return (
    candidate.code === "unavailable" ||
    candidate.name === "AbortError" ||
    candidate.name === "TypeError" ||
    candidate.message === "offline" ||
    candidate.message === "timeout"
  );
}

export function readCachedDocs(collection: string): Array<StoredDoc<unknown>> | null {
  try {
    const raw = localStorage.getItem(`dong_rc_v1_${collection}`);
    if (raw != null) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed as Array<StoredDoc<unknown>>;
    }
  } catch {
    // ignore cache errors
  }
  return null;
}

export function writeCachedDocs(collection: string, docs: Array<StoredDoc<unknown>>) {
  const key = `dong_rc_v1_${collection}`;
  try {
    localStorage.setItem(key, JSON.stringify(docs));
  } catch {
    try {
      const lite = docs.map((item) => {
        const data = item?.data as Record<string, unknown> | undefined;
        if (!data || typeof data !== "object" || typeof data.receipt !== "string" || data.receipt.length <= 20_000) {
          return item;
        }
        const copy = { ...data };
        delete copy.receipt;
        return { id: item.id, data: copy };
      });
      localStorage.setItem(key, JSON.stringify(lite));
    } catch {
      // ignore quota errors
    }
  }
}

export function clearCachedDocs(collection: string) {
  try {
    localStorage.removeItem(`dong_rc_v1_${collection}`);
  } catch {
    // ignore
  }
}

export function readOutbox(): OutboxItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]") as unknown;
    return Array.isArray(parsed) ? (parsed as OutboxItem[]) : [];
  } catch {
    return [];
  }
}

export function writeOutbox(items: OutboxItem[]) {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export interface ApiSubscription {
  col: string;
  v: string | null;
}

export async function dongRequest<T = unknown>(
  payload: Record<string, unknown>,
  timeout = 12_000,
): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new TypeError("offline");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(getApiEndpoint(), {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ uid: getUserId(), ...payload }),
      signal: controller.signal,
      cache: "no-store",
    });
    const result = (await response.json()) as T & { error?: string };
    if (!response.ok || result.error) {
      throw new Error(result.error || "http");
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}

export async function listCollection<T>(collection: string) {
  const result = await dongRequest<{ v: string; docs: Array<StoredDoc<T>> }>({
    op: "list",
    col: collection,
  });
  return { version: result.v, docs: result.docs || [] };
}

export async function getDocument<T>(collection: string, id: string) {
  return dongRequest<{ exists: boolean; data?: T }>({ op: "get", col: collection, id });
}

export async function setDocument<T extends object>(collection: string, id: string, data: T) {
  return dongRequest<{ ok: true }>({ op: "set", col: collection, id, data });
}

export async function updateDocument(collection: string, id: string, data: Record<string, unknown>) {
  return dongRequest<{ ok: true }>({ op: "update", col: collection, id, data });
}

export async function deleteDocument(collection: string, id: string) {
  return dongRequest<{ ok: true }>({ op: "delete", col: collection, id });
}

export async function wipeGroup(gid: string) {
  const res = await dongRequest<{ ok: true }>({ op: "wipe", gid });
  clearCachedDocs(`gx_${gid}`);
  return res;
}

export async function pollCollections(subscriptions: ApiSubscription[]) {
  return dongRequest<{
    changes: Array<{ i: number; v: string; docs: Array<StoredDoc<unknown>> }>;
  }>({ op: "poll", subs: subscriptions });
}

export function userCollection(uid: string) {
  return `data/users/${uid}`;
}

export function groupCollection(gid: string) {
  return `gx_${gid}`;
}
