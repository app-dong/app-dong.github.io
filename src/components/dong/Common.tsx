"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { formatMoney } from "@/lib/dong/format";
import { useBackEntry } from "./useBackEntry";

export function ChevronDownIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function ChevronLeftIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

export function BackIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

export function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M10 21h4" />
    </svg>
  );
}

export function GearIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.4 13.7 4.4 15.5 4.1 16.5 5.9 18.3 6.8 18.2 8.8 19.6 10.3 19 12.2 19.6 14.1 18.2 15.6 18.3 17.6 16.5 18.5 15.5 20.3 13.7 20 12 21 10.3 20 8.5 20.3 7.5 18.5 5.7 17.6 5.8 15.6 4.4 14.1 5 12.2 4.4 10.3 5.8 8.8 5.7 6.8 7.5 5.9 8.5 4.1 10.3 4.4Z" />
      <circle cx="12" cy="12.2" r="3" />
    </svg>
  );
}

export function DotsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="5" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="12" cy="19" r="2" />
    </svg>
  );
}

export function PencilIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m15 5 4 4M4 20l4.6-.9L20 7.7a2.8 2.8 0 0 0-4-4L4.8 15.3z" />
    </svg>
  );
}

export function DongMarkIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect x="10" y="8" width="27" height="32" rx="5" stroke="currentColor" strokeWidth="2.6" />
      <path d="M16 17h15M16 23h8M16 29h10" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="31" cy="29" r="7" fill="#8198ff" stroke="white" strokeWidth="2.2" />
      <path d="M28.7 29h4.6" stroke="white" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function UsersHomeIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3" />
      <path d="M3.8 19v-1.1A5 5 0 0 1 8.8 13h.4a5 5 0 0 1 5 4.9V19H3.8Z" />
      <path d="M16 5.4a2.8 2.8 0 0 1 0 5.3M16.7 13.2a4.8 4.8 0 0 1 3.5 4.7V19h-3" />
    </svg>
  );
}

export function SettingsHomeIcon() {
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.2l1.7 1 1.8-.3 1 1.8 1.8.9v2l1.3 1.5-.7 1.9.7 1.9-1.3 1.5v2l-1.8.9-1 1.8-1.8-.3-1.7 1-1.7-1-1.8.3-1-1.8-1.8-.9v-2L4.4 14l.7-1.9-.7-1.9L5.7 8.7v-2l1.8-.9 1-1.8 1.8.3 1.7-1Z" />
      <circle cx="12" cy="12" r="3.1" />
    </svg>
  );
}

export function HelpHomeIcon() {
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M9.4 9a2.7 2.7 0 1 1 4.1 2.3c-.9.6-1.5 1-1.5 2.3v.5" />
      <path d="M12 17.2h.01" />
    </svg>
  );
}

export function PlusSmallIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function PlusFabIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function ScanFrameIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="M4 12h16" />
    </svg>
  );
}

export function BalanceSpan({ value }: { value: number }) {
  if (Math.abs(value) < 0.5) return <span className="settled">تسویه‌شده ✓</span>;
  if (value > 0) return <span className="pos">بستانکار {formatMoney(value)}</span>;
  return <span className="neg">بدهکار {formatMoney(-value)}</span>;
}

export function Sheet({
  title,
  centered = false,
  hideTitle = false,
  sheetClassName = "",
  onClose,
  children,
}: {
  title: string;
  centered?: boolean;
  hideTitle?: boolean;
  sheetClassName?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  // دکمهٔ بک گوشی فقط همین پنجره را می‌بندد
  useBackEntry(true, onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (document.getElementById("cfb")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (prevFocus && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  // کشیدن پنل به پایین برای بستن + هماهنگی با کیبورد گوشی
  useEffect(() => {
    const sheet = sheetRef.current;
    const back = sheet?.parentElement;
    if (!sheet || !back) return;
    let x = 0, y = 0, t = 0, dy = 0;
    let state: "idle" | "maybe" | "drag" = "idle";
    const start = (e: TouchEvent) => {
      state = "idle";
      if (centered || e.touches.length !== 1) return;
      let el = e.target as HTMLElement | null;
      if (el?.closest("input,textarea,select,[data-noswipe]")) return;
      // اگر محتوا اسکرول شده، اول باید به بالا برگردد
      for (; el && el !== back; el = el.parentElement) if (el.scrollTop > 0) return;
      x = e.touches[0].clientX;
      y = e.touches[0].clientY;
      t = e.timeStamp;
      dy = 0;
      state = "maybe";
    };
    const move = (e: TouchEvent) => {
      if (state === "idle") return;
      dy = e.touches[0].clientY - y;
      if (state === "maybe") {
        const dx = Math.abs(e.touches[0].clientX - x);
        if (dy < -6 || dx > Math.max(8, dy)) state = "idle";
        else if (dy > 8) state = "drag";
        if (state !== "drag") return;
      }
      if (e.cancelable) e.preventDefault();
      sheet.style.animation = "none";
      sheet.style.transition = "none";
      sheet.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };
    const end = (e: TouchEvent) => {
      if (state !== "drag") return;
      state = "idle";
      sheet.style.transition = "transform .2s ease";
      const fast = dy > 40 && dy / Math.max(1, e.timeStamp - t) > 0.5;
      if (e.type === "touchend" && (dy > 110 || fast)) {
        sheet.style.transform = "translateY(100%)";
        setTimeout(() => {
          closeRef.current();
          // اگر بستن فقط به مرحله‌ی قبل برگشت، پنل دوباره دیده شود
          sheet.style.transform = "";
        }, 180);
      } else sheet.style.transform = "";
    };
    const vv = window.visualViewport;
    const fit = () => {
      if (!vv) return;
      const kb = vv.height < window.innerHeight - 60 && Math.abs(vv.scale - 1) < 0.05;
      back.style.top = kb ? `${vv.offsetTop}px` : "";
      back.style.height = kb ? `${vv.height}px` : "";
      back.style.bottom = kb ? "auto" : "";
      const a = document.activeElement;
      if (kb && a && sheet.contains(a)) a.scrollIntoView({ block: "nearest" });
    };
    sheet.addEventListener("touchstart", start, { passive: true });
    sheet.addEventListener("touchmove", move, { passive: false });
    sheet.addEventListener("touchend", end);
    sheet.addEventListener("touchcancel", end);
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    fit();
    return () => {
      sheet.removeEventListener("touchstart", start);
      sheet.removeEventListener("touchmove", move);
      sheet.removeEventListener("touchend", end);
      sheet.removeEventListener("touchcancel", end);
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
    };
  }, [centered]);

  return (
    <div
      id="shb"
      className={centered ? "ct" : ""}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="shs"
        ref={sheetRef}
        className={`dg-sheet ${sheetClassName}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={!hideTitle ? titleId : undefined}
        aria-label={hideTitle ? title || "پنجره" : undefined}
      >
        {!centered && <div className="dg-drag" onClick={onClose} aria-hidden="true" />}
        {!hideTitle && title && (
          <div className="shn" id={titleId}>
            {title}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "آره",
  positive = false,
  busy = false,
  onConfirm,
  onClose,
}: {
  title: string;
  message?: string;
  confirmLabel?: string;
  positive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  useBackEntry(true, () => {
    if (!busy) onClose();
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <div
      id="cfb"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div id="cfd" role="alertdialog" aria-modal="true">
        <div className="cfT">{title}</div>
        {message ? <div className="s">{message}</div> : null}
        <div className="cfR">
          <button type="button" className={`cfYes${positive ? " ok" : ""}`} id="cfy" disabled={busy} onClick={onConfirm}>
            {confirmLabel}
          </button>
          <button type="button" className="cfNo" id="cfn" disabled={busy} onClick={onClose}>
            بیخیال
          </button>
        </div>
      </div>
    </div>
  );
}

export function Toast({ message }: { message: string }) {
  return (
    <div id="tst" role="status" aria-live="polite">
      {message}
    </div>
  );
}
