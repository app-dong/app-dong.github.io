"use client";
/* eslint-disable @next/next/no-img-element -- پیش‌نمایش محلی تصویر گزارش */

import { useEffect, useMemo, useRef, useState } from "react";
import { buildExportData, renderReportBlob } from "@/lib/dong/exportImage";
import { formatMoney, formatNumber, toPersianDigits } from "@/lib/dong/format";
import type { GroupState } from "@/lib/dong/types";
import { Sheet } from "./Common";

export function ExportReportModal({
  state,
  me,
  onClose,
  notify,
}: {
  state: GroupState;
  me: string | null;
  onClose: () => void;
  notify: (msg: string) => void;
}) {
  const initialData = useMemo(() => buildExportData(state, me, null), [me, state]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set((initialData?.all || []).map((e) => e.id)),
  );
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ url: string; file: File } | null>(null);
  const pinchRef = useRef<{ d: number; s: number } | null>(null);
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  if (!initialData) return null;

  const setBoundedZoom = (nextScale: number, nx: number, ny: number) => {
    const s = Math.min(6, Math.max(1, nextScale));
    const maxPan = 120 * s;
    setZoom({
      s,
      x: s === 1 ? 0 : Math.max(-maxPan, Math.min(maxPan, nx)),
      y: s === 1 ? 0 : Math.max(-maxPan, Math.min(maxPan, ny)),
    });
  };

  async function generateImage() {
    if (!selectedIds.size || busy) return;
    const exportData = buildExportData(state, me, new Set(selectedIds));
    if (!exportData) return;
    setBusy(true);
    notify("در حال ساخت تصویر…");
    try {
      const blob = await renderReportBlob(exportData);
      const url = URL.createObjectURL(blob);
      const file = new File([blob], `dong-${Date.now()}.png`, { type: "image/png" });
      setPreview({ url, file });
      setZoom({ s: 1, x: 0, y: 0 });
    } catch {
      notify("ساخت تصویر ممکن نشد.");
    } finally {
      setBusy(false);
    }
  }

  function downloadFile() {
    if (!preview) return;
    const a = document.createElement("a");
    a.href = preview.url;
    a.download = preview.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function shareFile() {
    if (!preview) return;
    try {
      if (navigator.canShare && navigator.canShare({ files: [preview.file] })) {
        await navigator.share({ files: [preview.file], title: state.name });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
    downloadFile();
  }

  if (preview) {
    return (
      <Sheet title="تصویر خروجی" onClose={onClose}>
        <div className="dg-zoom-hint">
          برای دیدن جزئیات، تصویر را بزرگ‌نمایی کنید یا روی آن بزنید.
        </div>
        <div
          className={`dg-zoom-wrap${zoom.s > 1 ? " is-zoomed" : ""}`}
          id="dgZoomWrap"
          onWheel={(e) => {
            e.preventDefault();
            setBoundedZoom(zoom.s * (e.deltaY < 0 ? 1.18 : 0.85), zoom.x, zoom.y);
          }}
          onDoubleClick={() => setBoundedZoom(zoom.s > 1 ? 1 : 2.2, zoom.x, zoom.y)}
          onClick={() => {
            if (zoom.s === 1) setBoundedZoom(2.2, 0, 0);
          }}
          data-noswipe
          onTouchStart={(e) => {
            if (e.touches.length !== 2) return;
            const [a, b] = [e.touches[0], e.touches[1]];
            pinchRef.current = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, s: zoom.s };
            dragRef.current = null;
          }}
          onTouchMove={(e) => {
            const p = pinchRef.current;
            if (!p || e.touches.length !== 2) return;
            const [a, b] = [e.touches[0], e.touches[1]];
            dragRef.current = null;
            setBoundedZoom((p.s * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) / p.d, zoom.x, zoom.y);
          }}
          onTouchEnd={() => (pinchRef.current = null)}
          onPointerDown={(e) => {
            if (zoom.s > 1) {
              dragRef.current = { x: e.clientX, y: e.clientY, px: zoom.x, py: zoom.y };
            }
          }}
          onPointerMove={(e) => {
            if (dragRef.current) {
              setBoundedZoom(
                zoom.s,
                dragRef.current.px + e.clientX - dragRef.current.x,
                dragRef.current.py + e.clientY - dragRef.current.y,
              );
            }
          }}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
        >
          <img
            id="dgZoomImg"
            src={preview.url}
            alt="تصویر خروجی حساب گروه"
            style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})` }}
          />
        </div>
        <div className="dg-zoom-acts">
          <button
            className="sb dg-zoom-btn"
            id="imZoomOut"
            type="button"
            aria-label="کوچک‌تر"
            onClick={() => setBoundedZoom(zoom.s / 1.5, zoom.x, zoom.y)}
          >
            −
          </button>
          <button
            className="sb dg-zoom-btn"
            id="imZoomReset"
            type="button"
            onClick={() => setBoundedZoom(1, 0, 0)}
          >
            {zoom.s > 1
              ? `بازگشت به حالت اولیه (${formatNumber(zoom.s * 100)}٪)`
              : "بازگشت به حالت اولیه"}
          </button>
          <button
            className="sb dg-zoom-btn"
            id="imZoomIn"
            type="button"
            aria-label="بزرگ‌تر"
            onClick={() => setBoundedZoom(zoom.s * 1.5, zoom.x, zoom.y)}
          >
            +
          </button>
        </div>
        <button className="sb primary" id="imS" type="button" onClick={shareFile}>
          اشتراک‌گذاری
        </button>
        <button className="sb" id="imD" type="button" onClick={downloadFile}>
          ذخیره در گوشی
        </button>
        <button className="sb" id="sx" type="button" onClick={onClose}>
          بستن
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet title="کدام هزینه‌ها در تصویر باشند؟" onClose={onClose}>
      <div className="s" style={{ textAlign: "center", marginBottom: 8 }}>
        به‌طور پیش‌فرض همه هزینه‌ها انتخاب شده‌اند تا تصویر با تب تسویه حساب یکسان باشد. در صورت حذف
        هزینه‌ها، تسویه‌های ثبت‌شده در حساب لحاظ نمی‌شوند.
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
        <button
          type="button"
          className="g"
          id="pkA"
          onClick={() => setSelectedIds(new Set(initialData.all.map((e) => e.id)))}
        >
          انتخاب همه
        </button>
        <button type="button" className="g" id="pkN" onClick={() => setSelectedIds(new Set())}>
          هیچ‌کدام
        </button>
      </div>

      <div
        id="pkL"
        style={{
          maxHeight: "40vh",
          overflow: "auto",
          border: "1px solid var(--bd)",
          borderRadius: 14,
          padding: "0 12px",
          background: "var(--inp)",
        }}
      >
        {initialData.all.map((exp) => {
          const checked = selectedIds.has(exp.id);
          return (
            <label className="row" style={{ cursor: "pointer" }} key={exp.id}>
              <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => {
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(exp.id);
                      else next.delete(exp.id);
                      return next;
                    });
                  }}
                  style={{
                    width: 19,
                    height: 19,
                    margin: 0,
                    flex: "0 0 auto",
                    accentColor: "var(--ac)",
                  }}
                />
                <span style={{ minWidth: 0 }}>
                  <b>{exp.title}</b>
                  <div className="s">
                    {toPersianDigits(exp.date || "")} · {initialData.nm(exp.payer)}
                  </div>
                </span>
              </span>
              <b style={{ whiteSpace: "nowrap" }}>{formatMoney(exp.amount)}</b>
            </label>
          );
        })}
      </div>

      <button
        type="button"
        className="sb primary"
        id="pkGo"
        disabled={!selectedIds.size || busy}
        onClick={generateImage}
      >
        {selectedIds.size
          ? `ساخت تصویر (${formatNumber(selectedIds.size)} هزینه)`
          : "حداقل یک هزینه را انتخاب کنید"}
      </button>
      <button type="button" className="sb" id="sx" onClick={onClose}>
        انصراف
      </button>
    </Sheet>
  );
}
