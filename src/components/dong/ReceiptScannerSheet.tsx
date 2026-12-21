"use client";

import { useRef, useState, useEffect } from "react";
import {
  formatMoney,
  formatNumber,
  parseDigits,
  todayJalali,
  toEnglishDigits,
  toPersianDigits,
} from "@/lib/dong/format";
import {
  buildDraftFromParsed,
  computeScanSplit,
  getActiveScanBackend,
  parseReceiptText,
  readAiConfig,
  saveAiConfig,
  scanWithAiBackend,
  type AiProvider,
} from "@/lib/dong/receipt";
import { ocrReceipt, prepareAiImage } from "@/lib/dong/ocr";
import type { PersonDoc, ScanDraft } from "@/lib/dong/types";
import { Sheet } from "./Common";

type CropRect = { x0: number; y0: number; x1: number; y1: number };
type ScanOpts = { rot?: number; high?: boolean; crop?: CropRect | null };

// کشیدن روی عکس، کادر برش را می‌سازد
function CropBox({ src, onDone, onCancel }: { src: string; onDone: (c: CropRect) => void; onCancel: () => void }) {
  const [rect, setRect] = useState<CropRect>({ x0: 0.08, y0: 0.08, x1: 0.92, y1: 0.92 });
  const start = useRef<{ x: number; y: number } | null>(null);
  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    return { x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) };
  };
  const pct = (n: number) => `${n * 100}%`;
  return (
    <>
      <div className="s" style={{ textAlign: "center", marginBottom: 8 }}>انگشت را روی عکس بکشید تا فقط متن و قیمت‌ها داخل کادر بمانند.</div>
      <div style={{ textAlign: "center" }} dir="ltr" data-noswipe>
        <div
          style={{ position: "relative", display: "inline-block", maxWidth: "100%", touchAction: "none", overflow: "hidden" }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            start.current = point(e);
          }}
          onPointerMove={(e) => {
            const a = start.current;
            if (!a) return;
            const b = point(e);
            setRect({ x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) });
          }}
          onPointerUp={() => (start.current = null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="فاکتور" draggable={false} style={{ display: "block", maxWidth: "100%", maxHeight: "50vh" }} />
          <div style={{ position: "absolute", left: pct(rect.x0), top: pct(rect.y0), width: pct(rect.x1 - rect.x0), height: pct(rect.y1 - rect.y0), border: "2px solid #fff", boxShadow: "0 0 0 999px rgba(0,0,0,.5)", pointerEvents: "none" }} />
        </div>
      </div>
      <button type="button" className="sb primary" disabled={rect.x1 - rect.x0 < 0.1 || rect.y1 - rect.y0 < 0.1} onClick={() => onDone(rect)}>اسکن ناحیه‌ی انتخاب‌شده</button>
      <button type="button" className="sb" onClick={onCancel}>بازگشت</button>
    </>
  );
}

export function ReceiptScannerSheet({
  people,
  initialDraft,
  fallbackTitle,
  fallbackDate,
  onApply,
  onClose,
}: {
  people: PersonDoc[];
  initialDraft: ScanDraft | null;
  fallbackTitle: string;
  fallbackDate: string;
  onApply: (draft: ScanDraft) => void;
  onClose: () => void;
}) {
  const allIds = people.map((p) => p.id);
  const [step, setStep] = useState<"pick" | "busy" | "review" | "ai">(
    initialDraft ? "review" : "pick",
  );
  const [tab, setTab] = useState<"img" | "man">("img");
  const [rawText, setRawText] = useState(initialDraft?.rawText || "");
  const [draft, setDraft] = useState<ScanDraft | null>(initialDraft);
  const [showExt, setShowExt] = useState(
    Boolean(initialDraft && (initialDraft.tax || initialDraft.svc || initialDraft.disc)),
  );
  const [showRaw, setShowRaw] = useState(false);
  const [error, setError] = useState("");
  const [statusMsg, setStatusMsg] = useState("در حال خواندن فاکتور…");

  const aiCfg = readAiConfig();
  const [aiProvider, setAiProvider] = useState<AiProvider>(aiCfg.active || "gemini");
  const [aiKey, setAiKey] = useState(aiCfg.profiles[aiCfg.active || "gemini"]?.key || "");
  const [aiBaseUrl, setAiBaseUrl] = useState(aiCfg.profiles[aiCfg.active || "gemini"]?.baseUrl || "");

  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const backend = getActiveScanBackend();
  const isSiteProxy = backend?.from === "site";

  const fileRef = useRef<File | null>(null);
  const [preview, setPreview] = useState("");
  const [showBig, setShowBig] = useState(false);
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);
  const [scanOpts, setScanOpts] = useState<ScanOpts>({});
  const [aiFailed, setAiFailed] = useState(false);
  const [cropping, setCropping] = useState(false);
  const rescan = (patch: ScanOpts) => handleImageFile(fileRef.current || undefined, { ...scanOpts, ...patch });

  const closeAll = () => {
    abortRef.current?.abort();
    onClose();
  };

  async function handleImageFile(file: File | undefined, opts: ScanOpts = {}, forceOcr = false) {
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) return setError("فقط فایل تصویر پشتیبانی می‌شود.");
    if (file.size > 15 * 1024 * 1024) return setError("حجم عکس زیاد است (حداکثر ۱۵ مگابایت).");
    fileRef.current = file;
    setPreview(URL.createObjectURL(file));
    setScanOpts(opts);
    setError("");
    setAiFailed(false);
    setStep("busy");
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const useAi = Boolean(backend) && !forceOcr;
    try {
      let nextDraft: ScanDraft;
      if (useAi) {
        setStatusMsg("✨ در حال خواندن فاکتور با هوش مصنوعی…");
        const { thumb, aiUrl } = await prepareAiImage(file, opts.rot || 0, opts.crop || null);
        const parsed = await scanWithAiBackend({ image: aiUrl }, ctrl.signal);
        nextDraft = buildDraftFromParsed(parsed, allIds, "ai", fallbackTitle, fallbackDate, thumb);
      } else {
        setStatusMsg("آماده‌سازی تصویر…");
        const { text, thumb } = await ocrReceipt(file, opts, (_: string, p: number) => {
          if (!ctrl.signal.aborted) setStatusMsg(`در حال خواندن فاکتور… ${formatNumber(p * 100)}٪`);
        });
        const parsed = parseReceiptText(text);
        nextDraft = buildDraftFromParsed(parsed, allIds, "txt", fallbackTitle, fallbackDate, thumb);
        setRawText(text);
        if (!ctrl.signal.aborted && !parsed.items.length && !parsed.total) {
          setError("مبلغی تشخیص داده نشد؛ «برش» یا «کنتراست بالا» را امتحان کنید یا دستی وارد کنید.");
        }
      }
      if (ctrl.signal.aborted) return;
      setDraft(nextDraft);
      setShowExt(Boolean(nextDraft.tax || nextDraft.svc || nextDraft.disc));
      setStep("review");
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setError(err instanceof Error ? err.message : "خطا در اسکن تصویر فاکتور.");
      setAiFailed(useAi);
      setStep("pick");
    }
  }

  async function handleAnalyzeText(forceOffline = false) {
    const trimmed = rawText.trim();
    if (trimmed.length < 4) {
      setError("متن فاکتور خیلی کوتاه است.");
      return;
    }
    setError("");
    if (backend && !forceOffline) {
      setStep("busy");
      setStatusMsg("✨ در حال تحلیل متن با هوش مصنوعی…");
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const parsed = await scanWithAiBackend({ text: trimmed }, ctrl.signal);
        const nextDraft = buildDraftFromParsed(parsed, allIds, "ai", fallbackTitle, fallbackDate);
        setDraft(nextDraft);
        setShowExt(Boolean(nextDraft.tax || nextDraft.svc || nextDraft.disc));
        setStep("review");
        return;
      } catch {
        if (ctrl.signal.aborted) return;
        // در صورت خطای شبکه، خودکار به تحلیل محلی برمی‌گردد
      } finally {
        abortRef.current = null;
      }
    }
    const parsed = parseReceiptText(trimmed);
    const nextDraft = buildDraftFromParsed(parsed, allIds, "txt", fallbackTitle, fallbackDate);
    if (!parsed.items.length && !parsed.total) {
      setError("مبلغی در متن پیدا نشد؛ می‌توانید مبلغ یا اقلام را دستی وارد کنید.");
    }
    setDraft(nextDraft);
    setShowExt(Boolean(nextDraft.tax || nextDraft.svc || nextDraft.disc));
    setStep("review");
  }

  function scaleDraft(factor: number) {
    if (!draft) return;
    const scaleNum = (n: number) => Math.round((n || 0) * factor);
    setDraft({
      ...draft,
      tax: scaleNum(draft.tax),
      svc: scaleNum(draft.svc),
      disc: scaleNum(draft.disc),
      total: scaleNum(draft.total),
      printedTotal: scaleNum(draft.printedTotal),
      items: draft.items.map((it) => ({
        ...it,
        unit: scaleNum(it.unit),
        lineTotal: scaleNum(it.lineTotal),
      })),
      scaled: factor < 1 ? 1 : 0,
    });
  }

  if (step === "busy") {
    return (
      <Sheet title="🧾 اسکن فاکتور" onClose={closeAll}>
        <div className="s" style={{ textAlign: "center", padding: "18px 8px" }}>
          <b style={{ display: "block", color: "var(--tx)", marginBottom: 8 }}>{statusMsg}</b>
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="فاکتور" style={{ display: "block", margin: "0 auto 8px", maxWidth: "100%", maxHeight: 260, borderRadius: 10 }} />
          )}
          <span>چند لحظه صبر کنید… (مدل فارسی فقط بار اول دریافت می‌شود)</span>
          <button
            type="button"
            className="sb"
            onClick={() => {
              abortRef.current?.abort();
              setStep("pick");
            }}
          >
            انصراف
          </button>
        </div>
        <button type="button" className="sb" id="sx" onClick={closeAll}>
          لغو
        </button>
      </Sheet>
    );
  }

  if (step === "ai") {
    return (
      <Sheet title="✨ تنظیمات هوش مصنوعی" onClose={() => setStep("pick")}>
        <div className="lab">سرویس‌دهنده</div>
        <select
          value={aiProvider}
          onChange={(e) => {
            const p = e.target.value as AiProvider;
            setAiProvider(p);
            const c = readAiConfig();
            setAiKey(c.profiles[p]?.key || "");
            setAiBaseUrl(c.profiles[p]?.baseUrl || "");
          }}
        >
          <option value="gemini">Google Gemini</option>
          <option value="openrouter">OpenRouter</option>
          <option value="openai">OpenAI / سرویس ایرانی</option>
          <option value="proxy">سرور اختصاصی (Proxy)</option>
        </select>

        {aiProvider !== "proxy" && (
          <>
            <div className="lab">کلید API</div>
            <input
              className="scn-pw"
              type="password"
              value={aiKey}
              onChange={(e) => setAiKey(e.target.value)}
              placeholder="API Key..."
            />
          </>
        )}

        {(aiProvider === "openai" || aiProvider === "proxy") && (
          <>
            <div className="lab">آدرس سرور (Base URL)</div>
            <input
              className="scn-pw"
              type="text"
              value={aiBaseUrl}
              onChange={(e) => setAiBaseUrl(e.target.value)}
              placeholder="https://..."
            />
          </>
        )}

        <p className="s dg-note">کلید فقط در مرورگر همین دستگاه ذخیره می‌شود.</p>
        <button
          type="button"
          className="sb primary"
          onClick={() => {
            const next = readAiConfig();
            next.active = aiProvider;
            next.profiles[aiProvider] = { key: aiKey.trim(), baseUrl: aiBaseUrl.trim() };
            saveAiConfig(next);
            setStep("pick");
          }}
        >
          ذخیره تنظیمات
        </button>
        <button type="button" className="sb" id="sx" onClick={() => setStep("pick")}>
          بازگشت
        </button>
      </Sheet>
    );
  }

  if (cropping && draft?.thumb) {
    return (
      <Sheet title="✂ برش محدوده‌ی فاکتور" onClose={closeAll}>
        <CropBox
          src={draft.thumb}
          onCancel={() => setCropping(false)}
          onDone={(crop) => {
            setCropping(false);
            rescan({ crop });
          }}
        />
      </Sheet>
    );
  }

  if (step === "review" && draft) {
    const split = computeScanSplit(draft, people);
    const fmtIn = (n: number) => (n > 0 ? formatNumber(n) : "");
    const nameOf = (id: string) => people.find((p) => p.id === id)?.name || "؟";

    return (
      <Sheet
        title={`بازبینی فاکتور${draft.src === "ai" ? " ✨" : ""}`}
        onClose={closeAll}
      >
        {error && (
          <div className="scn-warn" style={{ background: "var(--no-bg)", borderColor: "transparent", color: "var(--no)" }}>
            <span>{error}</span>
          </div>
        )}

        {draft.thumb && (
          <div style={{ textAlign: "center", marginBottom: 8 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={draft.thumb}
              alt="فاکتور (برای بزرگ‌نمایی بزنید)"
              onClick={() => setShowBig((v) => !v)}
              style={{ maxHeight: showBig ? "none" : 180, maxWidth: "100%", borderRadius: 10, cursor: "pointer" }}
            />
            <div style={{ display: fileRef.current ? "flex" : "none", gap: 6, justifyContent: "center", flexWrap: "wrap", marginTop: 6 }}>
              <button type="button" className="scn-mini" onClick={() => setCropping(true)}>✂ برش</button>
              <button type="button" className="scn-mini" onClick={() => rescan({ rot: ((scanOpts.rot || 0) + 90) % 360, crop: null })}>↻ چرخش</button>
              {draft.src !== "ai" && (
                <button type="button" className="scn-mini" onClick={() => rescan({ high: !scanOpts.high })}>
                  {scanOpts.high ? "حالت عادی" : "کنتراست بالا"}
                </button>
              )}
            </div>
          </div>
        )}

        <div className="r" style={{ marginBottom: 8 }}>
          <input
            type="text"
            id="scnTt"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            placeholder="بابت / نام فروشگاه"
            style={{ flex: 1.65 }}
          />
          <input
            type="text"
            id="scnDt"
            dir="ltr"
            style={{ textAlign: "center", flex: 1 }}
            value={draft.dateText}
            onChange={(e) => setDraft({ ...draft, dateText: e.target.value })}
            placeholder="۱۴۰۴/۰۹/۱۲"
          />
        </div>

        <div className="seg" id="scnMSeg">
          <div
            className={draft.splitMode === "items" ? "on" : ""}
            onClick={() => {
              const items = draft.items.length
                ? draft.items
                : [{ k: `i_${Date.now()}`, name: "", qty: 1, unit: 0, lineTotal: 0, pids: [...allIds] }];
              setDraft({ ...draft, splitMode: "items", items });
            }}
          >
            تقسیم بر اساس اقلام
          </div>
          <div
            className={draft.splitMode === "total" ? "on" : ""}
            onClick={() => {
              const total = draft.total > 0 ? draft.total : split.total;
              setDraft({ ...draft, splitMode: "total", total });
            }}
          >
            فقط مبلغ کل (مساوی)
          </div>
        </div>

        {draft.splitMode === "items" ? (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "2px 0 6px", gap: 6, flexWrap: "wrap" }}>
              <span className="lab" style={{ margin: 0 }}>
                اقلام فاکتور ({formatNumber(draft.items.length)})
              </span>
              <span style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="scn-mini"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      items: draft.items.map((it) => ({ ...it, pids: [...allIds] })),
                    })
                  }
                >
                  همه برای همه
                </button>
                <button
                  type="button"
                  className="scn-mini"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      items: draft.items.map((it) => ({ ...it, pids: [] })),
                    })
                  }
                >
                  پاک‌کردن سهیم‌ها
                </button>
                <button
                  type="button"
                  className="scn-mini"
                  onClick={() => scaleDraft(draft.scaled ? 10 : 0.1)}
                >
                  {draft.scaled ? "بازگشت (×۱۰)" : "ریال ← تومان (÷۱۰)"}
                </button>
              </span>
            </div>

            <div id="scnIts">
              {draft.items.map((item) => (
                <div className="scn-it" key={item.k}>
                  <div className="scn-it-top">
                    <input
                      type="text"
                      value={item.name}
                      placeholder="نام کالا یا غذا"
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          items: draft.items.map((x) => (x.k === item.k ? { ...x, name: e.target.value } : x)),
                        })
                      }
                    />
                    <button
                      type="button"
                      className="scn-del"
                      aria-label="حذف قلم"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          items: draft.items.filter((x) => x.k !== item.k),
                        })
                      }
                    >
                      ×
                    </button>
                  </div>

                  <div className="scn-it-num">
                    <div>
                      <label>تعداد</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={toPersianDigits(item.qty)}
                        onChange={(e) => {
                          const q = Number.parseFloat(toEnglishDigits(e.target.value).replace(/[^0-9.]/g, "")) || 0;
                          setDraft({
                            ...draft,
                            items: draft.items.map((x) =>
                              x.k === item.k ? { ...x, qty: q, lineTotal: Math.round(q * x.unit) } : x,
                            ),
                          });
                        }}
                      />
                    </div>
                    <div>
                      <label>فی (تومان)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={fmtIn(item.unit)}
                        placeholder="۰"
                        onChange={(e) => {
                          const u = parseDigits(e.target.value);
                          setDraft({
                            ...draft,
                            items: draft.items.map((x) =>
                              x.k === item.k ? { ...x, unit: u, lineTotal: Math.round((x.qty || 1) * u) } : x,
                            ),
                          });
                        }}
                      />
                    </div>
                    <div>
                      <label>جمع (تومان)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={fmtIn(item.lineTotal)}
                        placeholder="۰"
                        onChange={(e) => {
                          const tot = parseDigits(e.target.value);
                          setDraft({
                            ...draft,
                            items: draft.items.map((x) =>
                              x.k === item.k
                                ? { ...x, lineTotal: tot, unit: x.qty > 0 ? Math.round(tot / x.qty) : tot }
                                : x,
                            ),
                          });
                        }}
                      />
                    </div>
                  </div>

                  <div className="scn-chips">
                    {people.map((p) => {
                      const on = item.pids.includes(p.id);
                      return (
                        <span
                          key={p.id}
                          className={`chip${on ? " on" : ""}`}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              items: draft.items.map((x) =>
                                x.k === item.k
                                  ? {
                                      ...x,
                                      pids: on ? x.pids.filter((id) => id !== p.id) : [...x.pids, p.id],
                                    }
                                  : x,
                              ),
                            })
                          }
                        >
                          {p.name}
                        </span>
                      );
                    })}
                    {!item.pids.length && (
                      <span className="s" style={{ fontSize: 11, color: "var(--pv)" }}>
                        (بین همه تقسیم می‌شود)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="scn-add"
              onClick={() =>
                setDraft({
                  ...draft,
                  items: [
                    ...draft.items,
                    { k: `i_${Date.now()}`, name: "", qty: 1, unit: 0, lineTotal: 0, pids: [...allIds] },
                  ],
                })
              }
            >
              + افزودن قلم جدید
            </button>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <button
                type="button"
                className="g"
                style={{ fontSize: 12.5, padding: "4px 6px" }}
                onClick={() => setShowExt((v) => !v)}
              >
                {showExt ? "▾" : "◂"} مالیات، حق سرویس / پیک و تخفیف
              </button>
              {!showExt && (draft.tax || draft.svc || draft.disc) ? (
                <span className="s">{formatMoney(draft.tax + draft.svc - draft.disc)}</span>
              ) : null}
            </div>

            {showExt && (
              <>
                <div className="scn-ext">
                  <div>
                    <label>مالیات</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={fmtIn(draft.tax)}
                      placeholder="۰"
                      onChange={(e) => setDraft({ ...draft, tax: parseDigits(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label>سرویس / پیک</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={fmtIn(draft.svc)}
                      placeholder="۰"
                      onChange={(e) => setDraft({ ...draft, svc: parseDigits(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label>تخفیف</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={fmtIn(draft.disc)}
                      placeholder="۰"
                      onChange={(e) => setDraft({ ...draft, disc: parseDigits(e.target.value) })}
                    />
                  </div>
                </div>
                <div className="s" style={{ marginTop: 4, fontSize: 11.5 }}>
                  به نسبت جمع اقلام هر نفر بین سهیم‌ها پخش می‌شود.
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <span className="lab" style={{ margin: 0 }}>
                مبلغ کل فاکتور (تومان)
              </span>
              <button
                type="button"
                className="scn-mini"
                onClick={() => scaleDraft(draft.scaled ? 10 : 0.1)}
              >
                {draft.scaled ? "بازگشت (×۱۰)" : "ریال ← تومان (÷۱۰)"}
              </button>
            </div>
            <input
              type="text"
              inputMode="numeric"
              value={fmtIn(draft.total)}
              placeholder="مبلغ کل (تومان)"
              onChange={(e) => setDraft({ ...draft, total: parseDigits(e.target.value) })}
            />
            <div className="lab">سهیم‌ها (تقسیم مساوی)</div>
            <div className="chips">
              {people.map((p) => {
                const on = draft.totalIds.includes(p.id);
                return (
                  <span
                    key={p.id}
                    className={`chip${on ? " on" : ""}`}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        totalIds: on ? draft.totalIds.filter((id) => id !== p.id) : [...draft.totalIds, p.id],
                      })
                    }
                  >
                    {p.name}
                  </span>
                );
              })}
              {!draft.totalIds.length && (
                <span className="s" style={{ fontSize: 11, color: "var(--pv)" }}>
                  (بین همه تقسیم می‌شود)
                </span>
              )}
            </div>
          </>
        )}

        <div className="scn-sum">
          {draft.splitMode === "items" && draft.items.some((i) => i.lineTotal > 0) && (draft.tax || draft.svc || draft.disc) ? (
            <>
              <div className="row">
                <span className="s">جمع اقلام</span>
                <span>{formatMoney(split.itemsSum)}</span>
              </div>
              {draft.tax > 0 && (
                <div className="row">
                  <span className="s">مالیات</span>
                  <span>+ {formatMoney(draft.tax)}</span>
                </div>
              )}
              {draft.svc > 0 && (
                <div className="row">
                  <span className="s">سرویس / پیک</span>
                  <span>+ {formatMoney(draft.svc)}</span>
                </div>
              )}
              {draft.disc > 0 && (
                <div className="row">
                  <span className="s">تخفیف</span>
                  <span className="pos">− {formatMoney(draft.disc)}</span>
                </div>
              )}
            </>
          ) : null}

          <div className="row">
            <b>مبلغ کل</b>
            <span className="scn-tot">{formatMoney(split.total)}</span>
          </div>

          {split.total > 0 && split.targets.length > 0 && (
            <>
              <div className="lab" style={{ marginTop: 8 }}>
                سهم هر نفر ({split.custom ? "دلخواه" : "مساوی"}):
              </div>
              {split.targets.map((id) => (
                <div className="row" key={id} style={{ padding: "3px 0", fontSize: 12.5 }}>
                  <span>{nameOf(id)}</span>
                  <b>{formatMoney(split.shares[id] || 0)}</b>
                </div>
              ))}
              {people.length > 1 && split.targets.length < people.length && (
                <div className="s" style={{ color: "var(--pv)", marginTop: 5 }}>
                  🔒 فقط برای {formatNumber(split.targets.length)} نفر انتخاب‌شده ثبت می‌شود (هزینه خصوصی).
                </div>
              )}
            </>
          )}
        </div>

        {draft.rawText ? (
          <div style={{ marginTop: 4 }}>
            <button
              type="button"
              className="g"
              style={{ fontSize: 12, padding: "3px 6px" }}
              onClick={() => setShowRaw((v) => !v)}
            >
              {showRaw ? "▾ بستن متن خام" : "◂ نمایش / ویرایش متن خوانده‌شده"}
            </button>
            {showRaw && (
              <div style={{ marginTop: 6 }}>
                <textarea
                  className="scn-ta"
                  style={{ minHeight: 96, fontSize: 12 }}
                  value={draft.rawText}
                  onChange={(e) => {
                    setDraft({ ...draft, rawText: e.target.value });
                    setRawText(e.target.value);
                  }}
                />
                <button
                  type="button"
                  className="scn-mini"
                  style={{ width: "100%", padding: 7 }}
                  onClick={() => handleAnalyzeText(true)}
                >
                  تحلیل مجدد متن
                </button>
              </div>
            )}
          </div>
        ) : null}

        <button
          type="button"
          className="sb primary"
          id="scnApply"
          disabled={!(split.total > 0 && split.targets.length > 0)}
          onClick={() => onApply({ ...draft, applied: true })}
        >
          {split.total > 0 ? `اعمال در فرم هزینه (${formatMoney(split.total)})` : "مبلغ یا اقلام را وارد کنید"}
        </button>
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <button
            type="button"
            className="sb"
            style={{ marginTop: 0, flex: 1 }}
            onClick={() => {
              setError("");
              setStep("pick");
            }}
          >
            اسکن جدید
          </button>
          <button type="button" className="sb" id="sx" style={{ marginTop: 0, flex: 1 }} onClick={closeAll}>
            انصراف
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="🧾 اسکن فاکتور" onClose={closeAll}>
      <div className={`scn-aibar${backend ? " on" : ""}`}>
        <span>
          {backend ? (
            <>
              ✨ <b>{isSiteProxy ? "هوش مصنوعی فعال است" : `هوش مصنوعی فعال (${backend.provider})`}</b>
            </>
          ) : (
            <>
              موتور فعلی: <b>تشخیص متن آفلاین</b>
            </>
          )}
        </span>
        {!isSiteProxy && (
          <button type="button" className="scn-aibtn" id="scnAiOpen" onClick={() => setStep("ai")}>
            {backend ? "تنظیمات" : "✨ فعال‌سازی هوش مصنوعی"}
          </button>
        )}
      </div>

      {error && (
        <div className="scn-warn" style={{ background: "var(--no-bg)", borderColor: "transparent", color: "var(--no)" }}>
          <span>{error}</span>
        </div>
      )}

      {aiFailed && (
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <button type="button" className="sb primary" style={{ marginTop: 0 }} onClick={() => rescan({})}>تلاش مجدد</button>
          <button type="button" className="sb" style={{ marginTop: 0 }} onClick={() => handleImageFile(fileRef.current || undefined, scanOpts, true)}>ادامه با OCR ساده</button>
        </div>
      )}

      <div className="seg" id="scnSeg">
        <div className={tab === "img" ? "on" : ""} onClick={() => { setError(""); setTab("img"); }}>
          عکس فاکتور
        </div>
        <div className={tab === "man" ? "on" : ""} onClick={() => { setError(""); setTab("man"); }}>
          ورود دستی
        </div>
      </div>

      {tab === "img" ? (
        <div className="scn-drop" id="scnDp">
          <div className="scn-grid2">
            <button type="button" className="scn-tile pr" id="scnCam" onClick={() => camRef.current?.click()}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
              <span>عکس با دوربین</span>
            </button>
            <button type="button" className="scn-tile" id="scnGal" onClick={() => galRef.current?.click()}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <path d="M21 15l-5-5L5 21" />
              </svg>
              <span>انتخاب از گالری</span>
            </button>
          </div>
          <div className="s" style={{ marginTop: 10, lineHeight: 1.7 }}>
            {backend
              ? "از فاکتور چاپی، دست‌نویس یا رسید کارتخوان عکس بگیرید تا هوش مصنوعی اقلام، مالیات و مبلغ کل را استخراج کند."
              : "عکس فاکتور داخل همین مرورگر خوانده می‌شود. برای دقت بالاتر، هوش مصنوعی را فعال کنید."}
          </div>
          <input
            ref={camRef}
            type="file"
            accept="image/*"
            capture="environment"
            style={{ display: "none" }}
            onChange={(e) => handleImageFile(e.target.files?.[0])}
          />
          <input
            ref={galRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={(e) => handleImageFile(e.target.files?.[0])}
          />

          <details className="dg-paste">
            <summary>چسباندن متن فاکتور</summary>
            <div className="dg-paste-body">
              <textarea
                className="scn-ta"
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={"متن فاکتور، پیامک بانکی یا خروجی Google Lens را اینجا بچسبانید…\nمثلاً:\nرستوران شمشک\nتاریخ: ۱۴۰۴/۰۹/۱۲\nکباب کوبیده ۲ ۳۲۰,۰۰۰ ۶۴۰,۰۰۰\nمالیات: ۶۳,۴۵۰\nقابل پرداخت: ۷۰۳,۴۵۰"}
              />
              <button type="button" className="sb primary" onClick={() => handleAnalyzeText(false)}>
                تحلیل متن
              </button>
            </div>
          </details>
        </div>
      ) : (
        <>
          <textarea
            className="scn-ta"
            id="scnTa"
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={"متن فاکتور، پیامک بانکی یا خروجی Google Lens را اینجا بچسبانید…\nمثلاً:\nرستوران شمشک\nتاریخ: ۱۴۰۴/۰۹/۱۲\nکباب کوبیده ۲ ۳۲۰,۰۰۰ ۶۴۰,۰۰۰\nسالاد شیرازی ۱ ۶۵,۰۰۰\nمالیات: ۶۳,۴۵۰\nقابل پرداخت: ۷۶۸,۴۵۰"}
          />
          <button type="button" className="sb primary" id="scnGoTxt" onClick={() => handleAnalyzeText(false)}>
            {backend ? "✨ تحلیل متن با هوش مصنوعی" : "تحلیل متن فاکتور"}
          </button>
        </>
      )}

      <button type="button" className="sb" id="sx" onClick={closeAll}>
        انصراف
      </button>
    </Sheet>
  );
}
