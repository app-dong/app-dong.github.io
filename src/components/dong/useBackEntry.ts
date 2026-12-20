"use client";

import { useEffect, useRef } from "react";
import { registerBackEntry, removeBackEntry } from "@/lib/dong/backStack";

/**
 * تا وقتی active=true است، یک مرحله در تاریخچهٔ بک گوشی ثبت می‌کند.
 * با زدن بک، onBack صدا زده می‌شود (معمولاً همان بستن پنجره یا برگشت به صفحهٔ قبل).
 */
export function useBackEntry(active: boolean, onBack: () => void) {
  const callback = useRef(onBack);

  useEffect(() => {
    callback.current = onBack;
  });

  useEffect(() => {
    if (!active) return;
    const id = registerBackEntry(() => callback.current());
    return () => removeBackEntry(id);
  }, [active]);
}
