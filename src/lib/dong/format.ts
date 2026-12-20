const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function toEnglishDigits(value: unknown): string {
  return String(value ?? "")
    .replace(/[۰-۹]/g, (digit) => String(FA_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
}

export function toPersianDigits(value: unknown): string {
  return String(value ?? "").replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

export function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return safe.toLocaleString("fa-IR");
}

export function formatMoney(value: number): string {
  return `${formatNumber(value)} تومان`;
}

export function parseDigits(value: unknown): number {
  return Number(toEnglishDigits(value).replace(/[^0-9]/g, "")) || 0;
}

export function normalizeName(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u200c\s]+/g, " ")
    .trim()
    .toLowerCase();
}

export function cleanName(value: unknown): string {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function makeId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function makeUserId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function jalaliParts(date: Date) {
  const parts: Record<string, string> = {};
  new Intl.DateTimeFormat("en-u-ca-persian-nu-latn", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .formatToParts(date)
    .forEach((part) => {
      parts[part.type] = part.value;
    });
  return parts;
}

export function todayJalali(): string {
  const parts = jalaliParts(new Date());
  return `${parts.year}/${parts.month}/${parts.day}`;
}

export function normalizeJalaliDate(value: unknown): string | null {
  const match = toEnglishDigits(value)
    .trim()
    .replace(/[-.]/g, "/")
    .match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${match[1]}/${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}`;
}

export function formatDateTime(timestamp: number): string {
  const parts: Record<string, string> = {};
  new Intl.DateTimeFormat("en-u-ca-persian-nu-latn", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .formatToParts(new Date(timestamp))
    .forEach((part) => {
      parts[part.type] = part.value;
    });
  return toPersianDigits(`${parts.year}/${parts.month}/${parts.day} - ${parts.hour}:${parts.minute}`);
}

export function relativeTime(timestamp: number): string {
  const elapsed = Math.max(0, Date.now() - timestamp);
  if (elapsed < 60_000) return "همین حالا";
  if (elapsed < 3_600_000) return `${formatNumber(Math.floor(elapsed / 60_000))} دقیقه پیش`;
  if (elapsed < 86_400_000) return `${formatNumber(Math.floor(elapsed / 3_600_000))} ساعت پیش`;
  if (elapsed < 604_800_000) return `${formatNumber(Math.floor(elapsed / 86_400_000))} روز پیش`;
  return formatDateTime(timestamp);
}

/** پارسر دست‌نویس عبارت ریاضی بدون eval (جمع، تفریق، ضرب، تقسیم، پرانتز و درصد) */
export function parseAmount(value: unknown): number {
  const input = toEnglishDigits(value)
    .replace(/[٬,،\s]/g, "")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-");
  if (!input || !/^[0-9+\-*/().%]+$/.test(input)) return Number.NaN;

  let cursor = 0;
  let previousWasPercent = false;

  function primary(): number {
    previousWasPercent = false;
    let result: number;
    if (input[cursor] === "-") {
      cursor += 1;
      return -primary();
    }
    if (input[cursor] === "(") {
      cursor += 1;
      result = additive();
      if (input[cursor] !== ")") throw new Error("invalid");
      cursor += 1;
    } else {
      const start = cursor;
      while (/[0-9.]/.test(input[cursor] || "")) cursor += 1;
      if (start === cursor) throw new Error("invalid");
      result = Number.parseFloat(input.slice(start, cursor));
    }
    if (input[cursor] === "%") {
      cursor += 1;
      result /= 100;
      previousWasPercent = true;
    } else {
      previousWasPercent = false;
    }
    return result;
  }

  function multiplicative(): number {
    let result = primary();
    let percent = previousWasPercent;
    while (input[cursor] === "*" || input[cursor] === "/") {
      const op = input[cursor++];
      const rhs = primary();
      result = op === "*" ? result * rhs : result / rhs;
      percent = false;
    }
    previousWasPercent = percent;
    return result;
  }

  function additive(): number {
    let result = multiplicative();
    while (input[cursor] === "+" || input[cursor] === "-") {
      const op = input[cursor++];
      let rhs = multiplicative();
      if (previousWasPercent) rhs = result * rhs;
      result = op === "+" ? result + rhs : result - rhs;
      previousWasPercent = false;
    }
    return result;
  }

  try {
    const result = additive();
    return cursor === input.length && Number.isFinite(result) ? Math.round(result) : Number.NaN;
  } catch {
    return Number.NaN;
  }
}

/** ارزیابی عبارت ناتمام هنگام تایپ در کیپد ماشین‌حساب */
export function evalPartialExpression(raw: string): number {
  let trimmed = (raw || "").replace(/[+\-*/(]+$/, "");
  const unclosed = (trimmed.match(/\(/g) || []).length - (trimmed.match(/\)/g) || []).length;
  if (unclosed > 0) trimmed += ")".repeat(unclosed);
  if (!trimmed) return 0;
  const value = parseAmount(trimmed);
  return Number.isNaN(value) ? 0 : Math.max(value, 0);
}

/** نمایش زیبای عبارت ریاضی با ارقام فارسی و جداکننده هزارگان */
export function formatExpression(expr: string): { text: string; map: number[] } {
  let text = "";
  const remainingDigits: Record<number, number> = {};
  let idx = 0;
  const map: number[] = [0];
  while (idx < expr.length) {
    if (/\d/.test(expr[idx])) {
      let end = idx;
      while (end < expr.length && /\d/.test(expr[end])) end += 1;
      for (let k = idx; k < end; k += 1) remainingDigits[k] = end - k;
      idx = end;
    } else {
      idx += 1;
    }
  }
  const opMap: Record<string, string> = { "*": "×", "/": "÷", "-": "−" };
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    text += /\d/.test(ch) ? FA_DIGITS[Number(ch)] : opMap[ch] || ch;
    map[i + 1] = text.length;
    if (remainingDigits[i] > 1 && (remainingDigits[i] - 1) % 3 === 0) text += "٬";
  }
  return { text, map };
}

export function stepKeypadExpression(current: string, key: string, isAuto: boolean): string {
  let expr = current;
  if (isAuto && /^\d$/.test(key)) expr = "";
  let left = expr;
  const last = left.slice(-1);
  const isDigit = (c: string) => /\d/.test(c || "");
  const isOp = (c: string) => Boolean(c && "+-*/".includes(c));
  const openParens = (left.match(/\(/g) || []).length - (left.match(/\)/g) || []).length;

  let insert = "";
  if (/^\d$/.test(key)) {
    const run = (left.match(/\d+$/) || [""])[0];
    if (run.length >= 12) return current;
    if (run === "0") left = left.slice(0, -1);
    insert = ((last === ")" || last === "%") && run !== "0" ? "*" : "") + key;
  } else if (key === "b") {
    if (!left) return current;
    left = left.slice(0, -1);
  } else if (key === "c") {
    left = "";
  } else if (key === "(") {
    insert = (isDigit(last) || last === ")" || last === "%" ? "*" : "") + "(";
  } else if (key === ")") {
    if (openParens > 0 && (isDigit(last) || last === ")" || last === "%")) insert = ")";
    else return current;
  } else if (key === "%") {
    if (isDigit(last) || last === ")") insert = "%";
    else return current;
  } else {
    if (!left || last === "(") return current;
    if (isOp(last)) left = left.slice(0, -1);
    insert = key;
  }
  return left + insert;
}

export function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error || "");
  const messages: Record<string, string> = {
    forbidden: "اجازه‌ی این تغییر را ندارید.",
    "not-found": "این مورد دیگر وجود ندارد.",
    offline: "اتصال اینترنت برقرار نیست.",
    "bad-json": "درخواست نامعتبر است.",
    "too-large": "حجم اطلاعات بیشتر از حد مجاز است.",
    server: "خطای سرور؛ لطفاً دوباره تلاش کنید.",
    db: "اتصال به پایگاه‌داده برقرار نشد.",
  };
  return (
    messages[message] ||
    (message && /[\u0600-\u06ff]/.test(message)
      ? message
      : "عملیات انجام نشد؛ اتصال و دسترسی خود را بررسی کنید.")
  );
}
