import { formatMoney, formatNumber, todayJalali, toPersianDigits } from "./format";
import { calculateLedger, personName, visibleExpenses } from "./ledger";
import type { BalanceRow, ExpenseDoc, GroupState, PaymentDoc, Settlement } from "./types";

export interface ExportData {
  name: string;
  all: ExpenseDoc[];
  exps: ExpenseDoc[];
  pays: PaymentDoc[];
  rows: BalanceRow[];
  tx: Settlement[];
  nm: (id: string) => string;
  part: boolean;
  total: number;
}

export function buildExportData(
  state: GroupState,
  me: string | null,
  selectedIds: Set<string> | null,
): ExportData | null {
  if (!me || !state.ledgerPeople.some((p) => p.id === me)) return null;
  const all = visibleExpenses(state, me);
  const pays = [...state.pays];
  const part = Boolean(selectedIds && selectedIds.size < all.length);
  const exps = selectedIds ? all.filter((e) => selectedIds.has(e.id)) : all;
  const ledger = calculateLedger(state, exps, part ? [] : pays);
  return {
    name: state.name,
    all,
    exps: ledger.exps,
    pays: ledger.pays,
    rows: ledger.rows,
    tx: ledger.settlements,
    nm: (id) => personName(state, id),
    part,
    total: ledger.total,
  };
}

function drawExportPass(ctx: CanvasRenderingContext2D, data: ExportData, measureOnly: boolean): number {
  const fontStack = "Vazirmatn,Tahoma,sans-serif";
  const font = (size: number, weight = 400) => `${weight} ${size}px ${fontStack}`;
  const mut = "#64748b";
  const tx = "#0f172a";
  let y = 0;

  ctx.direction = "rtl";
  ctx.textBaseline = "alphabetic";

  const text = (str: string, x: number, py: number, f: string, color: string, align: CanvasTextAlign = "right") => {
    if (measureOnly) return;
    ctx.font = f;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(str, x, py);
  };

  const box = (x: number, py: number, w: number, h: number, r: number, color: string) => {
    if (measureOnly) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, py, w, h, r);
    else ctx.rect(x, py, w, h);
    ctx.fill();
  };

  const rule = (py: number) => {
    if (!measureOnly) {
      ctx.fillStyle = "#e4e9f2";
      ctx.fillRect(48, py, 984, 2);
    }
  };

  const wrap = (str: string, f: string, maxW: number) => {
    ctx.font = f;
    const lines: string[] = [];
    let cur = "";
    str.split(" ").forEach((word) => {
      const cand = cur ? `${cur} ${word}` : word;
      if (cur && ctx.measureText(cand).width > maxW) {
        lines.push(cur);
        cur = word;
      } else {
        cur = cand;
      }
    });
    if (cur) lines.push(cur);
    return lines;
  };

  const clip = (str: string, f: string, maxW: number) => {
    ctx.font = f;
    let out = str;
    while (out.length > 1 && ctx.measureText(out).width > maxW) {
      out = `${out.slice(0, -2)}…`;
    }
    return out;
  };

  if (!measureOnly) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 1080, ctx.canvas.height);
    const grad = ctx.createLinearGradient(1080, 0, 0, 180);
    grad.addColorStop(0, "#2563eb");
    grad.addColorStop(1, "#6d28d9");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 180);
  }

  text(clip(`🧾 ${data.name}`, font(54, 800), 754), 1032, 84, font(54, 800), "#fff");
  text(toPersianDigits(todayJalali()), 48, 84, font(28), "rgba(255,255,255,.88)", "left");
  text(
    `جمع هزینه‌ها: ${formatMoney(data.total)}  •  ${formatNumber(data.rows.length)} نفر`,
    1032,
    140,
    font(30, 600),
    "rgba(255,255,255,.95)",
  );
  y = 180;

  const section = (title: string) => {
    y += 34;
    box(48, y, 984, 58, 14, "#eef2ff");
    text(title, 1010, y + 41, font(32, 800), "#3730a3");
    y += 74;
  };

  if (data.exps.length) {
    section("هزینه‌ها");
    data.exps.forEach((exp) => {
      const shareEntries = Object.entries(exp.shares || {});
      text(clip(exp.title, font(32, 600), 654), 1032, y + 40, font(32, 600), tx);
      text(formatMoney(exp.amount), 48, y + 40, font(32, 800), tx, "left");
      y += 40;
      text(`${data.nm(exp.payer)} پرداخت کرد  •  ${toPersianDigits(exp.date || "")}`, 1032, y + 36, font(26), mut);
      y += 36;
      const shareText = exp.custom
        ? shareEntries.map(([pid, val]) => `${data.nm(pid)}: ${formatMoney(Number(val))}`).join("  •  ")
        : `تقسیم مساوی (${formatNumber(shareEntries.length || 1)} نفر): ${shareEntries.map(([pid]) => data.nm(pid)).join("، ")}`;
      wrap(shareText, font(24), 984).forEach((line) => {
        text(line, 1032, y + 34, font(24), mut);
        y += 34;
      });
      y += 14;
      rule(y);
      y += 10;
    });
  }

  if (data.pays.length) {
    section("پرداخت‌های ثبت‌شده");
    data.pays.forEach((pay) => {
      text(`${data.nm(pay.from)} ← ${data.nm(pay.to)}`, 1032, y + 40, font(30, 600), tx);
      text(formatMoney(pay.amount), 48, y + 40, font(30, 800), "#059669", "left");
      y += 40;
      text(toPersianDigits(pay.date || ""), 1032, y + 34, font(24), mut);
      y += 48;
      rule(y);
      y += 10;
    });
  }

  section("سهم هر عضو");
  data.rows.forEach((row) => {
    const settled = Math.abs(row.bal) < 0.5;
    text(row.name, 1032, y + 40, font(32, 600), tx);
    text(
      settled ? "تسویه‌شده ✓" : `${row.bal > 0 ? "بستانکار " : "بدهکار "}${formatMoney(Math.abs(row.bal))}`,
      48,
      y + 40,
      font(30, 800),
      settled ? mut : row.bal > 0 ? "#059669" : "#dc2626",
      "left",
    );
    y += 40;
    text(`پرداخت هزینه: ${formatMoney(row.paid)}  •  سهم: ${formatMoney(row.share)}`, 1032, y + 36, font(26), mut);
    y += 36;
    const extras: string[] = [];
    if (row.sent) extras.push(`پرداخت تسویه: +${formatMoney(row.sent)}`);
    if (row.recv) extras.push(`دریافت تسویه: −${formatMoney(row.recv)}`);
    if (extras.length) {
      text(extras.join("  •  "), 1032, y + 34, font(24), mut);
      y += 34;
    }
    y += 16;
    rule(y);
    y += 10;
  });

  section("تسویه حساب");
  if (data.tx.length) {
    data.tx.forEach((t) => {
      text(
        `${data.nm(t.from)}  ←  ${formatMoney(t.amount)}  ←  ${data.nm(t.to)}`,
        540,
        y + 42,
        font(32, 600),
        tx,
        "center",
      );
      y += 60;
    });
  } else {
    text("همه حساب‌ها صاف است ✓", 540, y + 42, font(32, 600), "#059669", "center");
    y += 60;
  }

  if (data.part) {
    y += 14;
    wrap("توجه: محاسبات فقط بر اساس هزینه‌های انتخاب‌شده است.", font(24), 984).forEach((line) => {
      text(line, 1032, y + 34, font(24), mut);
      y += 32;
    });
  }

  y += 24;
  text("ساخته‌شده با دونگ", 540, y + 30, font(24), "#94a3b8", "center");
  return y + 64;
}

export async function renderReportBlob(data: ExportData): Promise<Blob> {
  try {
    await Promise.all(
      [400, 600, 800].map((w) =>
        document.fonts.load(`${w} 28px Vazirmatn`, "آابپتثجچحخدذرزسشصضطظعغفقکگلمنوهی۰۱۲۳۴۵۶۷۸۹"),
      ),
    );
  } catch {
    // fallback font is fine
  }
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 400;
  let ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("ساخت تصویر ممکن نشد.");
  const height = drawExportPass(ctx, data, true);
  canvas.height = Math.ceil(height);
  ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("ساخت تصویر ممکن نشد.");
  drawExportPass(ctx, data, false);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("ساخت تصویر ممکن نشد."))), "image/png"),
  );
}
