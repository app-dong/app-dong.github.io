/**
 * مدیریت دکمهٔ «بازگشت» گوشی/مرورگر.
 *
 * هر صفحه یا پنجره‌ی بازِ برنامه (گروه‌ها، داخل گروه، فرم هزینه، شیت‌ها، دیالوگ‌ها…) یک «ورودی»
 * در این پشته ثبت می‌کند و عمق history مرورگر همیشه با طول پشته هم‌گام می‌شود:
 *  - باز شدن ورودی جدید  ← یک pushState
 *  - بسته شدن ورودی با دکمه‌های داخل برنامه ← یک history.go(-n) (بدون فعال‌شدن onBack)
 *  - زدن دکمهٔ بک گوشی ← popstate ← onBack ورودیِ بالای پشته صدا زده می‌شود
 * فقط وقتی پشته خالی باشد (صفحهٔ اصلی) دکمهٔ بک از برنامه خارج می‌شود.
 */

interface Entry {
  id: number;
  onBack: () => void;
}

const stack: Entry[] = [];
let nextId = 1;
let browserDepth = 0;
let ignoreCount = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let initialized = false;

function depthOf(state: unknown): number {
  const value = (state as { dongDepth?: unknown } | null)?.dongDepth;
  return typeof value === "number" && value > 0 ? value : 0;
}

function schedule() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    reconcile();
  }, 0);
}

function reconcile() {
  // تا زمانی که popstate مربوط به go() نرسیده، history را دست نمی‌زنیم.
  if (ignoreCount > 0) return;
  if (stack.length > browserDepth) {
    while (browserDepth < stack.length) {
      browserDepth += 1;
      try {
        window.history.pushState({ ...(window.history.state || {}), dongDepth: browserDepth }, "");
      } catch {
        // اگر مرورگر اجازه ندهد، پشته فقط منطقی کار می‌کند
      }
    }
  } else if (stack.length < browserDepth) {
    const diff = browserDepth - stack.length;
    browserDepth = stack.length;
    ignoreCount += 1;
    try {
      window.history.go(-diff);
    } catch {
      ignoreCount -= 1;
    }
  }
}

function onPopState(event: PopStateEvent) {
  const target = depthOf(event.state);
  if (ignoreCount > 0) {
    ignoreCount -= 1;
    browserDepth = target;
    if (ignoreCount === 0) schedule();
    return;
  }
  // کاربر خودش بک زده است (یا forward)
  while (browserDepth > target && stack.length) {
    browserDepth -= 1;
    const top = stack.pop();
    top?.onBack();
  }
  browserDepth = target;
  schedule();
}

export function initBackStack() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  // بعد از reload ممکن است history هنوز روی یک مرحلهٔ ثبت‌شده باشد؛ به عمق صفر برمی‌گردیم.
  browserDepth = depthOf(window.history.state);
  window.addEventListener("popstate", onPopState);
  if (browserDepth > 0) schedule();
}

export function registerBackEntry(onBack: () => void): number {
  initBackStack();
  const id = nextId++;
  stack.push({ id, onBack });
  schedule();
  return id;
}

export function removeBackEntry(id: number) {
  const index = stack.findIndex((entry) => entry.id === id);
  if (index >= 0) {
    stack.splice(index, 1);
    schedule();
  }
}
