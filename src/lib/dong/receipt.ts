import { normalizeJalaliDate, parseDigits, todayJalali, toEnglishDigits, toPersianDigits } from "./format";
import type { PersonDoc, ScanDraft, ScanItem } from "./types";

export interface ParsedReceiptData {
  merchant: string;
  date: string;
  currency: "IRR" | "IRT";
  items: Array<{ name: string; qty: number; unitPrice: number; lineTotal: number }>;
  tax: number;
  svc: number;
  disc: number;
  printedTotal: number;
  total: number;
  rawText: string;
}

export type AiProvider = "gemini" | "openrouter" | "openai" | "proxy";

export interface AiConfigState {
  v: 2;
  active: AiProvider | "";
  profiles: Partial<Record<AiProvider, { key: string; baseUrl: string }>>;
}

const AI_CFG_KEY = "dong_ai_cfg";

const RECEIPT_PROMPT = `Extract Iranian/Persian or English receipt, invoice, POS card slip, or bank SMS data from the input (printed or handwritten).
Return ONLY a single valid JSON object with no markdown or extra text:
{"merchant":"","date":"","currency":"IRT","items":[{"name":"","qty":1,"unitPrice":0,"lineTotal":0}],"tax":0,"svc":0,"disc":0,"total":0}
Rules:
- merchant: concise store/restaurant name in original language (Persian if Persian), or "" if missing.
- date: Jalali (Shamsi) date as "YYYY/MM/DD" in Latin digits (e.g. "1405/09/17"). If absent, "".
- currency: "IRR" if amounts are in Rial, "IRT" if in Toman. Keep ALL numbers EXACTLY as written; do NOT divide Rial by 10.
- items: ONLY purchased goods/food/services. For a POS slip or bank SMS with no product rows, return "items":[].
- tax: total VAT / مالیات + عوارض (0 if none).
- svc: sum of حق سرویس + بسته‌بندی + ارسال / پیک (0 if none).
- disc: receipt-level total discount as positive integer (0 if none).
- total: final amount payable (مبلغ قابل پرداخت / جمع نهایی).`;

export function readAiConfig(): AiConfigState {
  try {
    const raw = localStorage.getItem(AI_CFG_KEY);
    if (!raw) return { v: 2, active: "", profiles: {} };
    const parsed = JSON.parse(raw) as Partial<AiConfigState>;
    if (parsed && parsed.v === 2 && parsed.profiles && typeof parsed.profiles === "object") {
      return {
        v: 2,
        active: parsed.active || "",
        profiles: parsed.profiles,
      };
    }
  } catch {
    // ignore
  }
  return { v: 2, active: "", profiles: {} };
}

export function saveAiConfig(cfg: AiConfigState) {
  try {
    localStorage.setItem(AI_CFG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function getSiteScanApi(): string {
  if (typeof window !== "undefined" && typeof window.DONG_SCAN_API === "string") {
    const url = window.DONG_SCAN_API.trim();
    if (/^https?:\/\//.test(url)) return url;
  }
  return "";
}

export function getActiveScanBackend():
  | { from: "site" | "local"; provider: AiProvider; baseUrl: string; key: string }
  | null {
  const cfg = readAiConfig();
  const providers: AiProvider[] = ["gemini", "openrouter", "openai", "proxy"];
  const valid = (p: AiProvider) => {
    const prof = cfg.profiles[p];
    if (!prof) return false;
    return p === "proxy" ? /^https?:\/\//.test(prof.baseUrl || "") : (prof.key || "").trim().length >= 8;
  };
  const chosen = cfg.active && valid(cfg.active) ? cfg.active : providers.find(valid);
  if (chosen) {
    const prof = cfg.profiles[chosen]!;
    return { from: "local", provider: chosen, baseUrl: (prof.baseUrl || "").trim(), key: (prof.key || "").trim() };
  }
  const siteUrl = getSiteScanApi();
  if (siteUrl) return { from: "site", provider: "proxy", baseUrl: siteUrl, key: "" };
  return null;
}

/** تقسیم متناسب اعداد صحیح به روش بزرگ‌ترین باقی‌مانده */
export function distributeProportionally(totalAmount: number, weights: number[]): number[] {
  const total = Math.round(totalAmount);
  if (!weights.length) return [];
  const safe = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const sum = safe.reduce((acc, v) => acc + v, 0);
  if (sum <= 0) {
    const base = Math.floor(total / safe.length);
    const out = safe.map(() => base);
    let rem = total - base * safe.length;
    for (let i = 0; i < out.length && rem > 0; i += 1, rem -= 1) out[i] += 1;
    return out;
  }
  const exact = safe.map((w) => (total * w) / sum);
  const floored = exact.map((v) => Math.floor(v));
  let rem = total - floored.reduce((acc, v) => acc + v, 0);
  exact
    .map((v, i) => ({ i, fr: v - floored[i] }))
    .sort((a, b) => b.fr - a.fr)
    .forEach((entry) => {
      if (rem > 0) {
        floored[entry.i] += 1;
        rem -= 1;
      }
    });
  return floored;
}

/** محاسبه سهم هر عضو از پیش‌نویس فاکتور (اقلام + مالیات + سرویس − تخفیف) */
export function computeScanSplit(draft: ScanDraft, people: PersonDoc[]) {
  const allIds = people.map((p) => p.id);
  const idSet = new Set(allIds);
  const validItems = (draft.items || []).filter((it) => it.lineTotal > 0);
  const itemsSum = validItems.reduce((acc, it) => acc + Math.round(it.lineTotal), 0);
  const tax = Math.max(0, Math.round(draft.tax || 0));
  const svc = Math.max(0, Math.round(draft.svc || 0));
  const disc = Math.max(0, Math.round(draft.disc || 0));

  if (draft.splitMode === "total" || !validItems.length) {
    const total = Math.max(0, Math.round(draft.total || 0));
    let targets = (draft.totalIds || []).filter((id) => idSet.has(id));
    if (!targets.length) targets = allIds;
    const perPerson = targets.length ? Math.ceil(total / targets.length) : 0;
    const shares: Record<string, number> = {};
    targets.forEach((id) => {
      shares[id] = perPerson;
    });
    return { total, itemsSum, extras: tax + svc - disc, shares, custom: false, targets };
  }

  const subtotals = new Map<string, number>();
  for (const item of validItems) {
    let targets = (item.pids || []).filter((id) => idSet.has(id));
    if (!targets.length) targets = allIds;
    if (!targets.length) continue;
    const parts = distributeProportionally(
      Math.round(item.lineTotal),
      targets.map(() => 1),
    );
    targets.forEach((id, idx) => {
      subtotals.set(id, (subtotals.get(id) || 0) + parts[idx]);
    });
  }

  const extras = tax + svc - disc;
  const grandTotal = Math.max(0, itemsSum + extras);
  const participants = [...subtotals.keys()];
  const shares: Record<string, number> = {};

  if (participants.length && grandTotal > 0) {
    const weights = participants.map((id) => subtotals.get(id) || 0);
    const allocated = extras === 0 ? weights.map(Math.round) : distributeProportionally(grandTotal, weights);
    participants.forEach((id, idx) => {
      if (allocated[idx] > 0) shares[id] = allocated[idx];
    });
    const sumAllocated = Object.values(shares).reduce((a, b) => a + b, 0);
    if (sumAllocated !== grandTotal && participants.length) {
      const first = Object.keys(shares)[0] || participants[0];
      shares[first] = Math.max(0, (shares[first] || 0) + (grandTotal - sumAllocated));
    }
  }

  const targets = allIds.filter((id) => shares[id] > 0);
  const vals = targets.map((id) => shares[id]);
  const equalEnough = vals.length > 0 && Math.max(...vals) - Math.min(...vals) <= 1;
  return { total: grandTotal, itemsSum, extras, shares, custom: !equalEnough, targets };
}

function extractJsonObject(raw: string): Record<string, unknown> {
  let text = String(raw || "").trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced) text = fenced[1].trim();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    // scan braces
  }
  const start = text.indexOf("{");
  if (start < 0) throw new Error("پاسخ هوش مصنوعی قابل خواندن نبود.");
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return JSON.parse(text.slice(start, i + 1)) as Record<string, unknown>;
    }
  }
  throw new Error("پاسخ هوش مصنوعی ناقص بود؛ دوباره تلاش کنید.");
}

function numVal(v: unknown, allowFloat = false): number {
  if (typeof v === "number") {
    return Number.isFinite(v) && v > 0 ? (allowFloat ? Number(v.toFixed(2)) : Math.round(v)) : 0;
  }
  const clean = toEnglishDigits(v).replace(/[٬،,]/g, "").replace(/[^0-9.]/g, "");
  if (!clean) return 0;
  const parsed = allowFloat ? Number.parseFloat(clean) : Math.round(Number.parseFloat(clean));
  return Number.isFinite(parsed) && parsed > 0 ? (allowFloat ? Number(parsed.toFixed(2)) : parsed) : 0;
}

export function normalizeAiReceipt(obj: Record<string, unknown>, rawText = ""): ParsedReceiptData {
  if (obj.error) {
    const msg = typeof obj.error === "string" ? obj.error : "خطا در سرویس هوش مصنوعی";
    throw new Error(msg);
  }
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items = rawItems
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const rec = entry as Record<string, unknown>;
      const name = String(rec.name || rec.title || "").trim().slice(0, 80);
      const qty = numVal(rec.qty ?? rec.quantity, true) || 1;
      let lineTotal = numVal(rec.lineTotal ?? rec.total ?? rec.amount);
      let unitPrice = numVal(rec.unitPrice ?? rec.price);
      if (!lineTotal && unitPrice) lineTotal = Math.round(unitPrice * qty);
      if (!unitPrice && lineTotal) unitPrice = Math.round(lineTotal / qty);
      return name && lineTotal > 0 ? { name, qty, unitPrice, lineTotal } : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const tax = numVal(obj.tax ?? obj.vat);
  const svc = numVal(obj.svc ?? obj.service ?? obj.serviceCharge);
  const disc = numVal(obj.disc ?? obj.discount);
  const printedTotal = numVal(obj.total ?? obj.payable);
  const itemsSum = items.reduce((s, i) => s + i.lineTotal, 0);
  const computed = Math.max(0, itemsSum + tax + svc - disc);
  const total = printedTotal || computed;
  const currency = String(obj.currency || "").toUpperCase() === "IRR" ? "IRR" : "IRT";
  const rawDate = String(obj.date || "").trim();
  const date = normalizeJalaliDate(rawDate) || "";

  return {
    merchant: String(obj.merchant || "").trim().slice(0, 60),
    date,
    currency,
    items,
    tax,
    svc,
    disc,
    printedTotal,
    total,
    rawText,
  };
}

/** تحلیل آفلاین متن فاکتور فارسی و انگلیسی */
export function parseReceiptText(raw: string): ParsedReceiptData {
  const normalized = toEnglishDigits(raw).replace(/\r\n?/g, "\n");
  const lines = normalized
    .split("\n")
    .map((l) => l.replace(/\s{2,}/g, " ").trim())
    .filter(Boolean);

  const currency: "IRR" | "IRT" = /ریال|irr/i.test(normalized) && !/تومان|تومن|irt/i.test(normalized) ? "IRR" : "IRT";
  let merchant = "";
  let date = "";
  let tax = 0;
  let svc = 0;
  let disc = 0;
  let finalTotal = 0;
  let sumTotal = 0;
  const items: Array<{ name: string; qty: number; unitPrice: number; lineTotal: number }> = [];

  const ignored = /^(?:جمع|مجموع|مبلغ|قابل|پرداخت|مالیات|عوارض|ارزش|تخفیف|حق|هزینه|شماره|کد|تاریخ|ساعت|کارت|شبا|تلفن|همراه|فروشنده|پذیرنده|مشتری|رسید|فاکتور|صورت|تراکنش|رهگیری|مرجع|ردیف|شرح|تعداد|فی|total|subtotal|tax|vat|discount|service|delivery|date|time|phone|card|invoice|receipt)/i;

  for (const line of lines) {
    if (!date) {
      const m = line.match(/(\d{4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})/);
      if (m) {
        const y = Number(m[1]);
        if (y >= 1380 && y <= 1460) date = normalizeJalaliDate(`${m[1]}/${m[2]}/${m[3]}`) || "";
      }
    }
    const nums = Array.from(line.matchAll(/\d{1,3}(?:[,٬]\d{3})+|\d+/g))
      .map((m) => parseDigits(m[0]))
      .filter((v) => v > 0);
    const lastNum = nums.at(-1) || 0;

    if (/(?:قابل\s*پرداخت|مبلغ\s*نهایی|پرداخت\s*نهایی|جمع\s*نهایی|مبلغ\s*پرداختی|grand\s*total|amount\s*due)/i.test(line) && lastNum) {
      finalTotal = lastNum;
      continue;
    }
    if (/^(?:جمع\s*کل|مبلغ\s*کل|مجموع\s*کل|مجموع|total)\b/i.test(line) && lastNum) {
      sumTotal = lastNum;
      continue;
    }
    if (/(?:مالیات|ارزش\s*افزوده|عوارض|\bvat\b|\btax\b)/i.test(line) && lastNum) {
      tax += lastNum;
      continue;
    }
    if (/(?:حق\s*سرویس|هزینه\s*سرویس|بسته\s*بندی|هزینه\s*ارسال|هزینه\s*پیک|service|delivery)/i.test(line) && lastNum) {
      svc += lastNum;
      continue;
    }
    if (/(?:تخفیف|سود\s*شما|discount)/i.test(line) && lastNum) {
      disc += lastNum;
      continue;
    }

    if (!merchant && !nums.length && line.length >= 2 && line.length <= 50 && !ignored.test(line)) {
      merchant = line.replace(/^[:\-–—\s]+|[:\-–—\s]+$/g, "");
      continue;
    }

    if (!ignored.test(line) && nums.length && lastNum >= 100) {
      const name = line
        .replace(/\d{1,3}(?:[,٬]\d{3})+|\d+/g, " ")
        .replace(/(?:تومان|تومن|ریال|عدد|پرس|کیلو)/gi, " ")
        .replace(/[|:：،,.\-–—_*×]+/g, " ")
        .replace(/\s{2,}/g, " ")
        .trim();
      if (name.length >= 2 && name.length <= 75) {
        const qty = nums.length >= 3 && nums[0] <= 50 ? nums[0] : 1;
        const unitPrice = nums.length >= 2 && nums[nums.length - 2] >= 100 ? nums[nums.length - 2] : Math.round(lastNum / qty);
        items.push({ name, qty, unitPrice, lineTotal: lastNum });
      }
    }
  }

  const itemsSum = items.reduce((s, i) => s + i.lineTotal, 0);
  const printedTotal = finalTotal || sumTotal;
  const total = printedTotal || Math.max(0, itemsSum + tax + svc - disc);
  return { merchant, date, currency, items, tax, svc, disc, printedTotal, total, rawText: raw };
}

export async function prepareScanImage(file: File): Promise<{ thumb: string; dataUrl: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("تصویر خوانده نشد."));
      el.src = url;
    });
    const makeUrl = (maxSide: number, quality: number) => {
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("خطا در آماده‌سازی تصویر.");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", quality);
    };
    const thumb = makeUrl(720, 0.78);
    let dataUrl = makeUrl(1500, 0.84);
    if (dataUrl.length > 1_400_000) dataUrl = makeUrl(1200, 0.72);
    return { thumb, dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function scanWithAiBackend(
  input: { image?: string; text?: string },
  signal?: AbortSignal,
): Promise<ParsedReceiptData> {
  const backend = getActiveScanBackend();
  if (!backend) throw new Error("سرویس هوش مصنوعی فعال نیست.");

  if (backend.provider === "proxy") {
    const res = await fetch(backend.baseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input.image ? { image: input.image } : { text: input.text }),
      signal,
    });
    const raw = await res.text();
    if (!res.ok) throw new Error("خطا در سرور اسکن فاکتور؛ می‌توانید متن فاکتور را وارد کنید.");
    return normalizeAiReceipt(extractJsonObject(raw), input.text || "");
  }

  if (backend.provider === "gemini") {
    const parts: Array<Record<string, unknown>> = [{ text: RECEIPT_PROMPT }];
    if (input.image) {
      const m = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(input.image);
      if (!m) throw new Error("فرمت تصویر نامعتبر است.");
      parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
    } else {
      parts.push({ text: `Receipt text:\n${input.text || ""}` });
    }
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(backend.key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: "application/json" },
        }),
        signal,
      },
    );
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    if (!res.ok) throw new Error("خطا در ارتباط با Gemini. کلید یا اتصال را بررسی کنید.");
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return normalizeAiReceipt(extractJsonObject(text), input.text || "");
  }

  const baseUrl =
    backend.provider === "openrouter"
      ? "https://openrouter.ai/api/v1/chat/completions"
      : `${(backend.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "")}/chat/completions`;
  const model = backend.provider === "openrouter" ? "google/gemini-2.0-flash-001" : "gpt-4o-mini";
  const content = input.image
    ? [
        { type: "text", text: RECEIPT_PROMPT },
        { type: "image_url", image_url: { url: input.image } },
      ]
    : `${RECEIPT_PROMPT}\n\nReceipt text:\n${input.text || ""}`;

  const res = await fetch(baseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${backend.key}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content }],
    }),
    signal,
  });
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  if (!res.ok) throw new Error("خطا در ارتباط با سرویس هوش مصنوعی.");
  return normalizeAiReceipt(extractJsonObject(json.choices?.[0]?.message?.content || ""), input.text || "");
}

export function buildDraftFromParsed(
  parsed: ParsedReceiptData,
  peopleIds: string[],
  src: "ai" | "txt" | "img",
  fallbackTitle = "",
  fallbackDate = "",
  thumb = "",
): ScanDraft {
  const items: ScanItem[] = parsed.items.map((item, idx) => ({
    k: `i${idx + 1}_${Date.now()}`,
    name: item.name,
    qty: item.qty,
    unit: item.unitPrice,
    lineTotal: item.lineTotal,
    pids: [...peopleIds],
  }));
  const isRial = parsed.currency === "IRR";
  const scale = isRial ? 0.1 : 1;
  const scaleMoney = (n: number) => Math.round((n || 0) * scale);
  const scaledItems = isRial
    ? items.map((it) => ({ ...it, unit: scaleMoney(it.unit), lineTotal: scaleMoney(it.lineTotal) }))
    : items;

  return {
    title: parsed.merchant || fallbackTitle || "",
    dateText: toPersianDigits(parsed.date || fallbackDate || todayJalali()),
    items: scaledItems,
    tax: scaleMoney(parsed.tax),
    svc: scaleMoney(parsed.svc),
    disc: scaleMoney(parsed.disc),
    total: scaleMoney(parsed.total),
    printedTotal: scaleMoney(parsed.printedTotal),
    currency: "IRT",
    origCurrency: parsed.currency,
    scaled: isRial ? 1 : 0,
    mismatch: false,
    splitMode: scaledItems.length ? "items" : "total",
    totalIds: [...peopleIds],
    src,
    applied: false,
    rawText: parsed.rawText,
    thumb,
  };
}
