"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  errorMessage,
  evalPartialExpression,
  formatExpression,
  formatMoney,
  formatNumber,
  normalizeJalaliDate,
  parseDigits,
  stepKeypadExpression,
  todayJalali,
  toPersianDigits,
} from "@/lib/dong/format";
import { computeScanSplit } from "@/lib/dong/receipt";
import type { ExpenseDoc, GroupState, ScanDraft } from "@/lib/dong/types";
import { BackIcon, PlusSmallIcon, ScanFrameIcon } from "./Common";
import { ReceiptScannerSheet } from "./ReceiptScannerSheet";
import { useBackEntry } from "./useBackEntry";
import type { ExpenseInput } from "./useDongActions";

export function ExpenseFormView({
  state,
  me,
  editing,
  onCancel,
  onSave,
  notify,
}: {
  state: GroupState;
  me: string | null;
  editing?: ExpenseDoc;
  onCancel: () => void;
  onSave: (input: ExpenseInput, existing?: ExpenseDoc) => Promise<void>;
  notify: (msg: string) => void;
}) {
  const formPeople = useMemo(() => {
    if (!editing) return state.people;
    const orig = new Set([editing.payer, ...Object.keys(editing.shares || {})]);
    return state.ledgerPeople.filter((p) => !p.retiredAt || orig.has(p.id));
  }, [editing, state.ledgerPeople, state.people]);

  const [title, setTitle] = useState(editing?.title || "");
  const [amountNum, setAmountNum] = useState(editing?.amount || 0);
  const [amountFocused, setAmountFocused] = useState(false);
  const [dateText, setDateText] = useState(toPersianDigits(editing?.date || todayJalali()));
  const [payer, setPayer] = useState(
    editing?.payer || formPeople.find((p) => p.id === me)?.id || formPeople[0]?.id || "",
  );
  const [sel, setSel] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    formPeople.forEach((p) => {
      map[p.id] = editing ? p.id in (editing.shares || {}) : true;
    });
    return map;
  });
  const [mode, setMode] = useState<"equal" | "custom">(editing?.custom ? "custom" : "equal");
  const [exprs, setExprs] = useState<Record<string, string>>(() => {
    if (!editing?.custom) return {};
    return Object.fromEntries(
      Object.entries(editing.shares || {}).map(([id, v]) => [id, String(v)]),
    );
  });
  const [autoId, setAutoId] = useState<string | null>(null);
  const [focusedShare, setFocusedShare] = useState<string | null>(null);
  const [secret, setSecret] = useState(Boolean(editing?.sec));
  const [scanDraft, setScanDraft] = useState<ScanDraft | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const holdTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  // بک گوشی: اول کیپد بسته می‌شود، بعد فرم هزینه
  useBackEntry(true, onCancel);
  useBackEntry(Boolean(focusedShare), () => setFocusedShare(null));

  const selectedIds = useMemo(
    () => formPeople.filter((p) => sel[p.id] !== false).map((p) => p.id),
    [formPeople, sel],
  );

  // محاسبه خودکار سهم نفر آخر در حالت مبلغ دلخواه (مانند تابع E6 در نسخه اصلی)
  const computedShares = useMemo(() => {
    const manual: Record<string, number> = {};
    selectedIds.forEach((id) => {
      if (id === autoId) manual[id] = 0;
      else manual[id] = evalPartialExpression(exprs[id] || "");
    });
    const filled = selectedIds.filter((id) => id !== autoId && manual[id] > 0);
    const empty = selectedIds.filter((id) => !filled.includes(id));

    let currentAuto: string | null = null;
    if (mode === "custom" && amountNum > 0 && empty.length === 1 && filled.length === selectedIds.length - 1) {
      currentAuto = empty[0];
      const used = filled.reduce((s, id) => s + manual[id], 0);
      manual[currentAuto] = Math.max(0, amountNum - used);
    }
    return { values: manual, autoTarget: currentAuto };
  }, [amountNum, autoId, exprs, mode, selectedIds]);

  const customTotal = selectedIds.reduce((sum, id) => sum + (computedShares.values[id] || 0), 0);
  const remainder = amountNum - customTotal;

  const stopBackspaceHold = () => {
    if (holdTimeout.current) clearTimeout(holdTimeout.current);
    if (holdInterval.current) clearInterval(holdInterval.current);
    holdTimeout.current = null;
    holdInterval.current = null;
  };

  useEffect(() => () => stopBackspaceHold(), []);

  function pressKeypad(key: string) {
    if (!focusedShare) return;
    if (key === "ok") {
      setFocusedShare(null);
      return;
    }
    setExprs((prev) => {
      const isAutoRow = computedShares.autoTarget === focusedShare;
      const cur = isAutoRow ? String(computedShares.values[focusedShare] || "") : prev[focusedShare] || "";
      const next = stepKeypadExpression(cur, key, isAutoRow);
      if (isAutoRow) setAutoId(null);
      return { ...prev, [focusedShare]: next };
    });
  }

  function applyScanDraft(nextDraft: ScanDraft) {
    const split = computeScanSplit(nextDraft, formPeople);
    const nextTitle = nextDraft.title.trim() || title.trim() || "خرید از فاکتور";
    setTitle(nextTitle);
    setAmountNum(split.total);
    const normDate = normalizeJalaliDate(nextDraft.dateText);
    if (normDate) setDateText(toPersianDigits(normDate));

    const targetSet = new Set(split.targets);
    const nextSel: Record<string, boolean> = {};
    formPeople.forEach((p) => {
      nextSel[p.id] = targetSet.has(p.id);
    });
    setSel(nextSel);
    setAutoId(null);

    if (nextDraft.splitMode === "items" && split.custom) {
      setMode("custom");
      const nextExprs: Record<string, string> = {};
      split.targets.forEach((id) => {
        nextExprs[id] = String(split.shares[id] || 0);
      });
      setExprs(nextExprs);
    } else {
      setMode("equal");
      setExprs({});
    }
    setScanDraft(nextDraft);
    setScannerOpen(false);
    notify("اطلاعات فاکتور در فرم قرار گرفت ✓");
  }

  async function handleSubmit() {
    if (busy) return;
    setError("");
    const trimmedTitle = title.trim();
    const normDate = normalizeJalaliDate(dateText);
    if (!trimmedTitle) return setError("عنوان را وارد کنید.");
    if (!amountNum) return setError("مبلغ را وارد کنید.");
    if (!normDate) return setError("تاریخ را مثل ۱۴۰۵/۰۸/۱۸ بنویسید.");
    if (!payer) return setError("پرداخت‌کننده را انتخاب کنید.");
    if (!selectedIds.length) return setError("حداقل یک سهیم انتخاب کنید.");

    const shares: Record<string, number> = {};
    if (mode === "equal") {
      const each = Math.ceil(amountNum / selectedIds.length);
      selectedIds.forEach((id) => {
        shares[id] = each;
      });
    } else {
      let sum = 0;
      selectedIds.forEach((id) => {
        const val = computedShares.values[id] || 0;
        shares[id] = val;
        sum += val;
      });
      if (sum !== amountNum) {
        return setError("مجموع سهم‌ها با مبلغ برابر نیست.");
      }
    }

    setBusy(true);
    try {
      await onSave(
        {
          title: trimmedTitle,
          amount: amountNum,
          payer,
          shares,
          date: normDate,
          custom: mode === "custom",
          sec: secret,
        },
        editing,
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const amountDisplay = amountNum > 0
    ? amountFocused
      ? formatNumber(amountNum)
      : formatMoney(amountNum)
    : "";

  const focusedPersonName = formPeople.find((p) => p.id === focusedShare)?.name || "";
  const validScannedItemsCount =
    scanDraft?.items.filter((i) => i.name.trim() && i.lineTotal > 0).length || 0;

  return (
    <div id="sf" style={focusedShare ? { paddingBottom: 340 } : undefined}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <button
          type="button"
          className="icon-btn"
          id="fbk"
          aria-label="بازگشت"
          onClick={() => {
            setFocusedShare(null);
            onCancel();
          }}
        >
          <BackIcon />
        </button>
        <h2 style={{ flex: 1, margin: 0 }}>
          <span className="plc">
            <PlusSmallIcon />
          </span>
          ثبت هزینه جدید
        </h2>
        <span style={{ flex: "0 0 38px" }} />
      </div>

      <div className="c">
        {editing && (
          <div id="editb" className="s">
            <span>✏️ در حال ویرایش هزینه</span>
            <button type="button" className="g" id="cancelE" onClick={onCancel}>
              انصراف
            </button>
          </div>
        )}

        <button
          type="button"
          id="scnBtn"
          className="scn-btn"
          onClick={() => {
            if (!formPeople.length) {
              notify("اول اعضای گروه را اضافه کنید.");
              return;
            }
            setFocusedShare(null);
            setScannerOpen(true);
          }}
        >
          <ScanFrameIcon />
          <span>اسکن فاکتور</span>
        </button>

        {scanDraft?.applied && (
          <div id="scnInfo" className="scn-info">
            <span>
              {scanDraft.splitMode === "items" && validScannedItemsCount > 0
                ? `🧾 ${formatNumber(validScannedItemsCount)} قلم از فاکتور محاسبه شد`
                : "🧾 مبلغ از فاکتور پر شد"}
            </span>
            <span className="scn-acts">
              <button type="button" id="scnRe" onClick={() => setScannerOpen(true)}>
                ویرایش اقلام
              </button>
              <button
                type="button"
                className="scn-x"
                id="scnCl"
                aria-label="بستن"
                onClick={() => setScanDraft(null)}
              >
                ×
              </button>
            </span>
          </div>
        )}

        <input
          type="text"
          id="tt"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onFocus={() => setFocusedShare(null)}
          placeholder="بابت (مثلاً شام)"
        />

        <div className="r">
          <input
            type="text"
            id="am"
            inputMode="numeric"
            value={amountDisplay}
            onFocus={() => {
              setFocusedShare(null);
              setAmountFocused(true);
            }}
            onBlur={() => setAmountFocused(false)}
            onChange={(e) => setAmountNum(parseDigits(e.target.value))}
            placeholder="مبلغ (تومان)"
          />
          <input
            type="text"
            id="dt"
            dir="ltr"
            style={{ textAlign: "center" }}
            value={dateText}
            onFocus={() => setFocusedShare(null)}
            onChange={(e) => setDateText(e.target.value)}
          />
        </div>

        <div className="lab">پرداخت‌کننده</div>
        <select
          id="py"
          value={payer}
          onFocus={() => setFocusedShare(null)}
          onChange={(e) => setPayer(e.target.value)}
        >
          {formPeople.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <div className="lab">سهیم‌ها</div>
        <div className="chips dg-shares-chips" id="pp">
          {formPeople.map((p) => {
            const on = sel[p.id] !== false;
            return (
              <button
                key={p.id}
                type="button"
                className={`chip dg-share-chip${on ? " on" : ""}`}
                role="checkbox"
                aria-checked={on}
                onClick={() => {
                  setAutoId(null);
                  setSel((prev) => ({ ...prev, [p.id]: prev[p.id] === false }));
                }}
              >
                <span className="dg-share-tick" aria-hidden="true">
                  {on ? "✓" : ""}
                </span>
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>

        <div className="seg" id="mseg">
          <div
            className={mode === "equal" ? "on" : ""}
            onClick={() => {
              setMode("equal");
              setFocusedShare(null);
              setAutoId(null);
            }}
          >
            تقسیم مساوی
          </div>
          <div
            className={mode === "custom" ? "on" : ""}
            onClick={() => {
              setMode("custom");
              setAutoId(null);
            }}
          >
            مبلغ دلخواه
          </div>
        </div>

        {mode === "custom" && (
          <div id="shr">
            <div className="s shr-hint">
              روی کادر هر نفر بزنید و با صفحه‌کلید پایین صفحه محاسبه کنید.
            </div>
            {selectedIds.map((pid) => {
              const person = formPeople.find((p) => p.id === pid);
              const isFocused = focusedShare === pid;
              const isAuto = computedShares.autoTarget === pid;
              const rawExpr = isAuto
                ? computedShares.values[pid] > 0
                  ? String(computedShares.values[pid])
                  : ""
                : exprs[pid] || "";
              const plainDigits = /^\d+$/.test(rawExpr);
              const evalVal = computedShares.values[pid] || 0;

              let boxValue = "";
              let boxDir: "rtl" | "ltr" = "rtl";
              let boxAlign: "right" | "left" = "right";
              if (rawExpr) {
                if (!isFocused && plainDigits) {
                  boxValue = Number(rawExpr) > 0 ? formatMoney(Number(rawExpr)) : "";
                } else if (!isFocused && !plainDigits && evalVal > 0) {
                  boxValue = formatMoney(evalVal);
                } else {
                  boxValue = formatExpression(rawExpr).text;
                  boxDir = "ltr";
                  boxAlign = "left";
                }
              } else if (isFocused) {
                boxDir = "ltr";
                boxAlign = "left";
              }

              let previewText = "";
              if (!isFocused && rawExpr && !plainDigits && evalVal > 0) {
                previewText = formatExpression(rawExpr).text;
              } else if (!isFocused && isAuto && evalVal > 0) {
                previewText = "باقیمانده (محاسبه خودکار)";
              } else if ((rawExpr && isFocused) || (rawExpr && !plainDigits)) {
                previewText = `= ${formatMoney(evalVal)}`;
              }

              return (
                <div key={pid} className={`sh${isFocused ? " is-focused" : ""}`}>
                  <span className="sh-name" onClick={() => setFocusedShare(pid)}>
                    {person?.name || ""}
                  </span>
                  <div className="sh-box">
                    <textarea
                      className="xb"
                      rows={1}
                      readOnly
                      inputMode="none"
                      spellCheck={false}
                      dir={boxDir}
                      style={{ textAlign: boxAlign }}
                      value={boxValue}
                      placeholder="سهم (تومان)"
                      onFocus={() => setFocusedShare(pid)}
                      onClick={() => setFocusedShare(pid)}
                    />
                    <div className="s pv">{previewText}</div>
                  </div>
                </div>
              );
            })}

            <div id="rem" className={`s ${remainder === 0 ? "pos" : "neg"}`}>
              {remainder === 0
                ? "✓ مجموع سهم‌ها برابر مبلغ است"
                : `${remainder > 0 ? "باقی‌مانده: " : "اضافه: "}${formatMoney(Math.abs(remainder))}`}
            </div>
          </div>
        )}

        <label className="dg-sec-row" id="dgSecRow">
          <span className="dg-sec-text">
            <b>هزینهٔ محرمانه</b>
            <small>فقط شما، پرداخت‌کننده و افراد سهیم این هزینه را می‌بینند</small>
          </span>
          <input
            type="checkbox"
            id="dgSec"
            role="switch"
            aria-label="هزینهٔ محرمانه"
            checked={secret}
            onChange={(e) => setSecret(e.target.checked)}
          />
          <span className="dg-switch" aria-hidden="true" />
        </label>

        <button
          type="button"
          id="addE"
          style={{ width: "100%" }}
          disabled={busy}
          onClick={handleSubmit}
        >
          {editing ? "ذخیره تغییرات" : "ثبت هزینه"}
        </button>

        <div className="s err" id="err">
          {error}
        </div>
      </div>

      {focusedShare && (
        <div id="kp">
          <div className="kh">
            <span id="kpn" className="s">
              سهم {focusedPersonName}
            </span>
            <button
              type="button"
              className="kp-close"
              aria-label="بستن"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setFocusedShare(null)}
            >
              تایید ⌄
            </button>
          </div>
          <div className="kg">
            <button type="button" className="cc" data-k="c" onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad("c")}>
              C
            </button>
            <button type="button" data-k="(" onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad("(")}>
              (
            </button>
            <button type="button" data-k=")" onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad(")")}>
              )
            </button>
            <button
              type="button"
              data-k="b"
              aria-label="delete"
              onMouseDown={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                stopBackspaceHold();
                pressKeypad("b");
                holdTimeout.current = setTimeout(() => {
                  holdInterval.current = setInterval(() => pressKeypad("b"), 70);
                }, 380);
              }}
              onPointerUp={stopBackspaceHold}
              onPointerCancel={stopBackspaceHold}
              onPointerLeave={stopBackspaceHold}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" />
                <path d="M13 9.5l5 5M18 9.5l-5 5" />
              </svg>
            </button>

            {["7", "8", "9"].map((n) => (
              <button key={n} type="button" data-k={n} onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad(n)}>
                {n}
              </button>
            ))}
            <button type="button" className="o" data-k="/" onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad("/")}>
              ÷
            </button>

            {["4", "5", "6"].map((n) => (
              <button key={n} type="button" data-k={n} onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad(n)}>
                {n}
              </button>
            ))}
            <button type="button" className="o" data-k="*" onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad("*")}>
              ×
            </button>

            {["1", "2", "3"].map((n) => (
              <button key={n} type="button" data-k={n} onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad(n)}>
                {n}
              </button>
            ))}
            <button type="button" className="o" data-k="-" onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad("-")}>
              −
            </button>

            <button
              type="button"
              className="ok"
              data-k="ok"
              aria-label="ok"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setFocusedShare(null)}
            >
              <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </button>
            <button type="button" data-k="0" onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad("0")}>
              0
            </button>
            <button type="button" data-k="%" onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad("%")}>
              %
            </button>
            <button type="button" className="o" data-k="+" onMouseDown={(e) => e.preventDefault()} onClick={() => pressKeypad("+")}>
              +
            </button>
          </div>
        </div>
      )}

      {scannerOpen && (
        <ReceiptScannerSheet
          people={formPeople}
          initialDraft={scanDraft}
          fallbackTitle={title}
          fallbackDate={dateText}
          onApply={applyScanDraft}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
