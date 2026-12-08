import {
  parseInvoiceText,
  computeItemShares,
  equalShares,
  computeBalances,
  settleUp,
  formatToman,
  formatMoney,
  faDigits,
  formatJalali,
  formatJalaliNumeric,
  todayISO,
  initials,
  categoryMeta,
  parseFlexibleDate,
  SAMPLE_INVOICES,
} from "./engine.js";

/* ------------------------------------------------------------------ i18n/icons */
const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const ICONS = {
  scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" stroke-linecap="round"/><path d="M4 12h16" stroke-linecap="round"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3.5 8.5a2 2 0 0 1 2-2h1.9l1.2-2h6.8l1.2 2h1.9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" stroke-linejoin="round"/><circle cx="12" cy="12.5" r="3.2"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.2"/><path d="M3.6 19a5.6 5.6 0 0 1 10.8 0" stroke-linecap="round"/><path d="M16.5 5.4a3 3 0 0 1 0 5.7M18 14.4a5.3 5.3 0 0 1 2.6 4.6" stroke-linecap="round"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.2" y="6" width="17.6" height="13" rx="3"/><path d="M3.2 10h17.6M16.5 14.5h1.5" stroke-linecap="round"/></svg>',
  receipt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3.5h12v17l-2.5-1.6-2.5 1.6-2.5-1.6L8 20.5l-2-1.4z" stroke-linejoin="round"/><path d="M9 8h6M9 12h6" stroke-linecap="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M4.5 12.5l5 5 10-11" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 5l-7 7 7 7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 6.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v6.5A2.5 2.5 0 0 0 6 15h.5" stroke-linecap="round"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" stroke-linejoin="round"/><path d="M18.5 16.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" stroke-linejoin="round"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l7 3v6c0 4.2-2.9 7.5-7 9-4.1-1.5-7-4.8-7-9V6z" stroke-linejoin="round"/><path d="M9 12l2.2 2.2L15.5 10" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M13.5 2.5L5 13.5h5l-1 8 8.5-11h-5z" stroke-linejoin="round"/></svg>',
};
const icon = (name) => ICONS[name] || "";

const TONES = {
  blue: ["#eff6ff", "#1d4ed8"],
  emerald: ["#ecfdf5", "#047857"],
  amber: ["#fffbeb", "#b45309"],
  rose: ["#fff1f2", "#be123c"],
  violet: ["#f5f3ff", "#6d28d9"],
  cyan: ["#ecfeff", "#0e7490"],
};
const PALETTE = Object.keys(TONES);
const toneOf = (color) => TONES[color] || TONES.blue;

function avatar(name, color, size = "") {
  const [bg, fg] = toneOf(color);
  return `<span class="avatar ${size}" style="background:${bg};color:${fg}">${esc(initials(name || "؟"))}</span>`;
}

/* ------------------------------------------------------------------ storage */
const STORE_KEY = "dong_static_v1";
let db = null;

const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

function emptyDb() {
  return { nextId: 1, groups: [], members: [], expenses: [], shares: [], settlements: [], invoices: [], items: [] };
}
const nextId = () => db.nextId++;

function persist() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch (error) {
    console.warn("ذخیره‌سازی ممکن نشد", error);
  }
}

function buildSeed() {
  const next = emptyDb();
  const newId = () => next.nextId++;

  const tripId = newId();
  next.groups.push({ id: tripId, code: "4829", name: "سفر شمال", description: "حساب‌کتاب سه‌روزه با بچه‌ها — ویلا، جاده و کلی خوراکی" });
  const names = [
    ["آرش", "blue"],
    ["سارا", "emerald"],
    ["رضا", "amber"],
    ["مینا", "rose"],
  ];
  const people = names.map(([name, color]) => {
    const member = { id: newId(), groupId: tripId, name, color };
    next.members.push(member);
    return member;
  });
  const everyone = people.map((person) => person.id);

  const tripExpenses = [
    ["اجاره ویلا", 4800000, people[0].id, "stay", daysAgo(3)],
    ["بنزین و عوارض جاده", 950000, people[2].id, "transport", daysAgo(3)],
    ["شام رستوران", 3100000, people[1].id, "food", daysAgo(2)],
    ["بلیت آبشار", 400000, people[0].id, "fun", daysAgo(2)],
  ];
  for (const [title, amount, payerId, category, spentAt] of tripExpenses) {
    const expenseId = newId();
    next.expenses.push({ id: expenseId, groupId: tripId, title, amount, payerId, category, spentAt, note: "", splitMode: "equal", source: "manual", invoiceId: null });
    for (const share of equalShares(amount, everyone)) {
      next.shares.push({ id: newId(), expenseId, memberId: share.memberId, amount: share.amount });
    }
  }

  const invoiceId = newId();
  const scannedItems = [
    ["سینه مرغ تازه", 2, 390000, 780000, [people[0].id, people[1].id]],
    ["برنج طارم ۵ کیلویی", 1, 620000, 620000, everyone],
    ["سبزیجات و صیفی", 1, 240000, 240000, [people[2].id, people[3].id]],
    ["نوشیدنی و یخ", 1, 180000, 180000, everyone],
    ["زغال و لوازم پیک‌نیک", 1, 95000, 95000, everyone],
  ];
  const subtotal = scannedItems.reduce((sum, item) => sum + item[3], 0);
  const taxAmount = 160000;
  const discount = 20000;
  const total = subtotal + taxAmount - discount;
  next.invoices.push({
    id: invoiceId,
    groupId: tripId,
    merchant: "هایپر پروتئین شمال",
    invoiceNumber: "00482517",
    issuedAt: daysAgo(2),
    subtotal,
    taxAmount,
    serviceCharge: 0,
    discount,
    total,
    splitMode: "items",
    confidence: 91,
    source: "image",
    rawText: "هایپر پروتئین شمال\nسینه مرغ تازه ۲ ۳۹۰,۰۰۰\nبرنج طارم ۵ کیلویی ۶۲۰,۰۰۰\nسبزیجات و صیفی ۲۴۰,۰۰۰\nنوشیدنی و یخ ۱۸۰,۰۰۰\nزغال و لوازم پیک‌نیک ۹۵,۰۰۰\nمالیات ۱۶۰,۰۰۰\nتخفیف ۲۰,۰۰۰",
    imageThumb: null,
    createdBy: people[3].id,
  });
  for (const [name, qty, unitPrice, lineTotal, memberIds] of scannedItems) {
    next.items.push({ id: newId(), invoiceId, name, qty, unitPrice, lineTotal, memberIds: [...memberIds] });
  }
  const { shares } = computeItemShares({
    items: scannedItems.map((item) => ({ lineTotal: item[3], memberIds: item[4] })),
    taxAmount,
    serviceCharge: 0,
    discount,
    fallbackMemberIds: everyone,
  });
  const scannedExpenseId = newId();
  next.expenses.push({
    id: scannedExpenseId,
    groupId: tripId,
    title: "خرید هایپر (اسکن فاکتور)",
    amount: total,
    payerId: people[3].id,
    category: "groceries",
    spentAt: daysAgo(2),
    note: "از اسکن فاکتور شناسایی شد؛ تقسیم بر اساس اقلام.",
    splitMode: "items",
    source: "invoice",
    invoiceId,
  });
  for (const share of shares) next.shares.push({ id: newId(), expenseId: scannedExpenseId, memberId: share.memberId, amount: share.amount });
  next.settlements.push({ id: newId(), groupId: tripId, fromMemberId: people[2].id, toMemberId: people[0].id, amount: 500000, paidAt: daysAgo(1) });

  const homeId = newId();
  next.groups.push({ id: homeId, code: "7711", name: "خانه مشترک", description: "هزینه‌های مشترک آپارتمان بچه‌ها" });
  const homePeople = [
    ["نیما", "violet"],
    ["الهام", "cyan"],
    ["پویا", "emerald"],
  ].map(([name, color]) => {
    const member = { id: newId(), groupId: homeId, name, color };
    next.members.push(member);
    return member;
  });
  const homeExpenses = [
    ["اینترنت فیبر", 720000, homePeople[1].id, "other", daysAgo(6)],
    ["خرید میوه و لبنیات", 1240000, homePeople[2].id, "groceries", daysAgo(4)],
  ];
  for (const [title, amount, payerId, category, spentAt] of homeExpenses) {
    const expenseId = newId();
    next.expenses.push({ id: expenseId, groupId: homeId, title, amount, payerId, category, spentAt, note: "", splitMode: "equal", source: "manual", invoiceId: null });
    for (const share of equalShares(amount, homePeople.map((person) => person.id))) {
      next.shares.push({ id: newId(), expenseId, memberId: share.memberId, amount: share.amount });
    }
  }
  return next;
}

function loadDb() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    db = raw ? JSON.parse(raw) : null;
  } catch {
    db = null;
  }
  if (!db || !Array.isArray(db.groups) || db.groups.length === 0) {
    db = buildSeed();
    persist();
  }
}

/* ------------------------------------------------------------------ selectors */
const membersOf = (groupId) => db.members.filter((member) => member.groupId === groupId);
const sharesOf = (expenseId) => db.shares.filter((share) => share.expenseId === expenseId);
const itemsOf = (invoiceId) => db.items.filter((item) => item.invoiceId === invoiceId);

function expensesOf(groupId) {
  return db.expenses
    .filter((expense) => expense.groupId === groupId)
    .slice()
    .sort((a, b) => String(b.spentAt).localeCompare(String(a.spentAt)) || b.id - a.id);
}
function invoicesOf(groupId) {
  return db.invoices.filter((invoice) => invoice.groupId === groupId).slice().sort((a, b) => b.id - a.id);
}
function settlementsOf(groupId) {
  return db.settlements.filter((settlement) => settlement.groupId === groupId).slice().sort((a, b) => b.id - a.id);
}
const groupByCode = (code) => db.groups.find((group) => group.code === String(code)) || null;

function bundle(code) {
  const group = groupByCode(code);
  if (!group) return null;
  const members = membersOf(group.id);
  const expenses = expensesOf(group.id).map((expense) => ({ ...expense, shares: sharesOf(expense.id) }));
  const invoices = invoicesOf(group.id).map((invoice) => {
    const items = itemsOf(invoice.id);
    return {
      ...invoice,
      items,
      itemCount: items.length,
      itemNames: items.map((item) => item.name),
      assignedMemberIds: [...new Set(items.flatMap((item) => item.memberIds || []))],
    };
  });
  const settlements = settlementsOf(group.id);
  const balances = computeBalances({ members, expenses, settlements });
  const transfers = settleUp(balances);
  const spent = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
  return {
    group,
    members,
    expenses,
    invoices,
    settlements,
    balances,
    transfers,
    totals: {
      spent,
      expenseCount: expenses.length,
      scanCount: invoices.length,
      perMemberAverage: members.length ? Math.round(spent / members.length) : 0,
    },
  };
}

/* ------------------------------------------------------------------ UI state */
let ui = {
  homeTab: "create",
  expenseOpen: false,
  participants: [],
  message: null,
  error: null,
};
let flash = null;
let scan = null;

function resetUi() {
  ui = { homeTab: "create", expenseOpen: false, participants: [], message: null, error: null };
}
function navigate(hash, message) {
  if (message) flash = message;
  location.hash = hash;
}

function toast(text) {
  const holder = document.getElementById("toast");
  if (!holder) return;
  holder.innerHTML = `<span>${esc(text)}</span>`;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => (holder.innerHTML = ""), 2600);
}

/* ------------------------------------------------------------------ shared bits */
function tabs(code, active) {
  const items = [
    ["expenses", `#/g/${code}`, "هزینه‌ها", "receipt"],
    ["balances", `#/g/${code}/balances`, "حساب‌ها و تسویه", "wallet"],
    ["scan", `#/g/${code}/scan`, "اسکن فاکتور", "scan"],
  ];
  return `<nav class="tabs">${items
    .map(
      ([key, href, label, ico]) =>
        `<a href="${href}" class="${active === key ? "active" : ""}">${icon(ico)}${label}${
          key === "scan" ? '<span class="chip green" style="padding:1px 5px;font-size:8px">جدید</span>' : ""
        }</a>`,
    )
    .join("")}</nav>`;
}

function headerStats(bundleData) {
  const { totals, members } = bundleData;
  const stats = [
    ["مجموع هزینه‌ها", formatToman(totals.spent), "wallet"],
    ["تعداد هزینه", `${faDigits(totals.expenseCount)} مورد`, "receipt"],
    ["اعضا", `${faDigits(members.length)} نفر`, "users"],
    ["فاکتور اسکن‌شده", `${faDigits(totals.scanCount)} فاکتور`, "scan"],
  ];
  return `<div class="stats">${stats
    .map(
      ([label, value, ico]) =>
        `<div class="stat"><span>${icon(ico)}${label}</span><b>${value}</b></div>`,
    )
    .join("")}</div>`;
}

function copyCode(code) {
  return `<button type="button" class="chip line" data-act="copy-code" data-code="${esc(code)}">${icon(
    "copy",
  )} کد دعوت: <b style="letter-spacing:.2em;color:var(--brand)">${faDigits(code)}</b></button>`;
}

function balanceChip(balance) {
  const cls = balance.net > 0 ? "green" : balance.net < 0 ? "red" : "";
  const label =
    balance.net === 0
      ? "تسویه"
      : `${balance.net > 0 ? "طلبکار" : "بدهکار"} ${formatToman(Math.abs(balance.net))}`;
  return `<span class="chip ${cls}">${label}</span>`;
}

/* ------------------------------------------------------------------ home view */
function viewHome() {
  const groups = db.groups
    .map((group) => bundle(group.code))
    .filter(Boolean)
    .sort((a, b) => b.group.id - a.group.id);
  const totalTracked = groups.reduce((sum, item) => sum + item.totals.spent, 0);
  const totalScans = groups.reduce((sum, item) => sum + item.totals.scanCount, 0);

  const features = [
    ["camera", "اسکن فاکتور با دوربین", "از رسید عکس بگیرید؛ اقلام، مالیات، حق سرویس و تخفیف خودکار خوانده می‌شود.", "خواندن متن فارسی و انگلیسی"],
    ["users", "تقسیم بر اساس اقلام", "هر قلم را به همان کسی بدهید که خورده است؛ هزینه‌های اضافی به نسبت پخش می‌شود.", "دقیق‌تر از تقسیم مساوی"],
    ["bolt", "تسویه با کمترین انتقال", "بدهی‌ها ساده می‌شوند و می‌بینید چه کسی چقدر به چه کسی بدهد.", "بدون ماشین‌حساب"],
  ];

  return `
  <section class="hero">
    <div>
      <div class="row wrap" style="gap:6px">
        <span class="chip green">${icon("spark")} قابلیت جدید: اسکن فاکتور</span>
        <span class="chip line">${icon("shield")} بدون سرور، بدون ثبت‌نام</span>
      </div>
      <h1 style="margin-top:14px">هزینه‌های گروهی را <em>دونگ</em> کنید</h1>
      <p class="lead">
        فاکتور رستوران را با دوربین اسکن کنید، اقلام را بین دوستانتان تقسیم کنید و بدانید دقیقاً چه کسی
        چقدر بدهکار است. همه‌ی داده‌ها در مرورگر خودتان ذخیره می‌شوند.
      </p>

      <div class="hero-cta">
        <div class="card pad">
          <div class="tabs" style="margin-bottom:12px">
            <button type="button" class="${ui.homeTab === "create" ? "active" : ""}" data-act="home-tab" data-tab="create">ساخت گروه جدید</button>
            <button type="button" class="${ui.homeTab === "join" ? "active" : ""}" data-act="home-tab" data-tab="join">ورود با کد دعوت</button>
          </div>
          ${
            ui.homeTab === "create"
              ? `<form data-form="create-group" class="stack">
                  <div><label class="label" for="gname">نام گروه</label><input id="gname" name="name" class="field" placeholder="مثلاً سفر شمال" required minlength="2"></div>
                  <div class="grid-2" style="gap:10px">
                    <div><label class="label" for="oname">نام شما (اولین عضو)</label><input id="oname" name="ownerName" class="field" placeholder="مثلاً آرش" required minlength="2"></div>
                    <div><label class="label" for="gdesc">توضیح (اختیاری)</label><input id="gdesc" name="description" class="field" placeholder="مثلاً حساب‌کتاب خانه"></div>
                  </div>
                  ${ui.error ? `<div class="note err">${esc(ui.error)}</div>` : ""}
                  <button class="btn btn-primary" type="submit">${icon("scan")} ساخت گروه و شروع</button>
                  <p class="tiny muted center">بعد از ساخت، بلافاصله می‌توانید فاکتور اسکن کنید.</p>
                </form>`
              : `<form data-form="join-group" class="stack">
                  <div><label class="label" for="jcode">کد دعوت گروه</label><input id="jcode" name="code" class="field center" inputmode="numeric" placeholder="۴۸۲۹" style="letter-spacing:.3em;font-weight:800" required></div>
                  ${ui.error ? `<div class="note err">${esc(ui.error)}</div>` : ""}
                  <button class="btn btn-primary" type="submit">ورود به گروه</button>
                  <p class="tiny muted center">کد دعوت را از دوستتان بگیرید.</p>
                </form>`
          }
        </div>

        <div class="promo">
          <div class="row small" style="font-weight:700;color:#c7d2fe">${icon("scan")} در همین نسخه</div>
          <div>
            <div style="font-size:17px;font-weight:800;line-height:1.6">عکس فاکتور ← هزینه تقسیم‌شده</div>
            <p class="tiny" style="margin-top:6px;line-height:1.9;color:#c7d2fe">
              خواندن خودکار مبلغ کل، مالیات، حق سرویس، تخفیف و اقلام؛ بعد انتخاب اینکه هر قلم سهم چه کسانی است.
            </p>
          </div>
          <div class="row between tiny" style="background:rgba(255,255,255,.12);border-radius:12px;padding:7px 10px">
            <span class="row" style="gap:4px">${icon("check")} بازبینی قبل از ثبت</span>
            <span>${faDigits(totalScans)} فاکتور اسکن‌شده</span>
          </div>
        </div>
      </div>

      <div class="stat-inline">
        <div class="row"><span class="box">${icon("wallet")}</span><span><b>${formatToman(totalTracked)}</b>هزینه ثبت‌شده</span></div>
        <div class="row"><span class="box">${icon("users")}</span><span><b>${faDigits(groups.length)} گروه فعال</b>با اعضا و حساب‌کتاب</span></div>
      </div>
    </div>

    <div class="mock card pad">
      <div class="head">
        <div class="row small" style="font-weight:700">${icon("scan")} اسکن فاکتور</div>
        <span class="chip green"><span style="width:6px;height:6px;border-radius:9px;background:#10b981"></span> دقت ${faDigits(91)}٪</span>
      </div>
      <div class="body">
        <div class="scan-frame scanline">
          <div class="paper">
            <div class="shop">رستوران سنتی شمشک</div>
            <div class="meta">شماره فاکتور: RS-14032</div>
            <div style="margin-top:6px">
              ${[
                ["کباب کوبیده ۴", "۱٬۲۸۰٬۰۰۰"],
                ["جوجه کباب زعفرانی ۲", "۸۲۰٬۰۰۰"],
                ["سالاد شیرازی ۳", "۱۹۵٬۰۰۰"],
                ["نوشیدنی و دوغ ۴", "۱۸۰٬۰۰۰"],
              ]
                .map(([name, price]) => `<div class="line"><span>${name}</span><b>${price}</b></div>`)
                .join("")}
            </div>
            <div class="total"><span>قابل پرداخت</span><span>۳٬۱۰۰٬۰۰۰</span></div>
          </div>
        </div>
        <div class="mini-list">
          <div class="note ok" style="font-size:10px">${icon("check")} ۵ قلم شناسایی شد<br><span style="font-weight:500">مالیات ۹٪ + حق سرویس ۱۰٪</span></div>
          ${[
            ["کباب کوبیده", "آس"],
            ["جوجه کباب", "رم"],
            ["سالاد و نوشیدنی", "آسرم"],
          ]
            .map(
              ([name, letters]) => `<div class="assigned"><div><div class="tiny strong">${name}</div>
              <div class="avatars" style="margin-top:5px">${[..."‌" + letters]
                .filter(Boolean)
                .map((letter) => `<span class="avatar sm" style="background:#eff6ff;color:#1d4ed8">${letter}</span>`)
                .join("")}</div></div><span class="chip">سهم اقلام</span></div>`,
            )
            .join("")}
        </div>
      </div>
      <div class="note info" style="margin-top:10px;display:flex;justify-content:space-between;align-items:center">
        <span>ثبت هزینه: شام رستوران</span><span class="row" style="gap:4px">آماده ثبت ${icon("check")}</span>
      </div>
    </div>
  </section>

  <section class="grid-3" style="margin-top:26px">
    ${features
      .map(
        ([ico, title, body, hint]) => `<article class="card feature">
          <span class="ico">${icon(ico)}</span>
          <h3>${title}</h3>
          <p>${body}</p>
          <span class="tiny" style="font-weight:700;color:var(--green)">${icon("check")} ${hint}</span>
        </article>`,
      )
      .join("")}
  </section>

  <section id="groups" style="margin-top:30px">
    <div class="row between wrap" style="margin-bottom:12px">
      <div>
        <h2 style="font-size:19px;font-weight:800">گروه‌های شما</h2>
        <p class="tiny muted">روی هر گروه بزنید تا هزینه‌ها، حساب‌ها و ابزار اسکن فاکتور را ببینید.</p>
      </div>
      <a href="#/help" class="btn btn-ghost btn-sm">${icon("chevron")} راهنمای استفاده</a>
    </div>
    <div class="grid-2">
      ${groups
        .map(({ group, members, totals }) => {
          const people = members.slice(0, 4).map((member) => avatar(member.name, member.color)).join("");
          return `<a href="#/g/${group.code}" class="card pad group-card">
            <div class="row between" style="align-items:flex-start">
              <div class="row">
                ${avatar(group.name, "blue", "lg")}
                <div>
                  <div class="strong" style="font-size:14px">${esc(group.name)}</div>
                  <div class="tiny muted">کد دعوت: <b style="letter-spacing:.15em;color:#334155">${faDigits(group.code)}</b></div>
                </div>
              </div>
              <span class="chip">${icon("users")} ${faDigits(members.length)} نفر</span>
            </div>
            <p class="tiny muted" style="margin-top:9px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(group.description || "حساب‌کتاب هزینه‌های گروهی")}</p>
            <div class="row between" style="margin-top:11px;border-top:1px dashed var(--line);padding-top:9px">
              <div class="row" style="gap:8px">
                <div class="avatars">${people}</div>
                <span class="tiny muted">${faDigits(totals.expenseCount)} هزینه · ${faDigits(totals.scanCount)} اسکن</span>
              </div>
              <div class="right"><b style="font-size:12px;color:var(--brand)">${formatToman(totals.spent)}</b><div class="tiny muted">مجموع هزینه‌ها</div></div>
            </div>
          </a>`;
        })
        .join("")}
      <div class="card hello" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px">
        <span class="avatar lg">${icon("scan")}</span>
        <div class="strong" style="font-size:13px">گروه تازه بسازید</div>
        <p class="tiny muted" style="max-width:30ch">برای سفر، خانه مشترک یا هر خرید گروهی. کد دعوت را برای دوستانتان بفرستید.</p>
        <button type="button" class="btn btn-dark btn-sm" data-act="scroll-create">شروع کنیم ${icon("chevron")}</button>
      </div>
    </div>
  </section>

  <section class="card" style="margin-top:26px;display:grid;gap:0">
    <div class="grid-3" style="gap:0">
      ${[
        ["۱", "گروه بسازید", "اسم گروه و اسم خودتان؛ یک کد دعوت ۴ رقمی می‌گیرید."],
        ["۲", "فاکتور را اسکن کنید", "عکس بگیرید یا متن فاکتور را بچسبانید. اقلام را بازبینی کنید."],
        ["۳", "تسویه کنید", "سهم هر نفر و پیشنهاد پرداخت‌ها آماده است."],
      ]
        .map(
          ([num, title, body]) => `<div class="pad" style="border-inline-end:1px dashed var(--line)">
            <span class="avatar" style="border-radius:10px;background:var(--ink);color:#fff">${num}</span>
            <h3 style="font-size:13px;font-weight:800;margin-top:8px">${title}</h3>
            <p class="tiny muted" style="line-height:1.9">${body}</p>
          </div>`,
        )
        .join("")}
    </div>
  </section>`;
}

/* ------------------------------------------------------------------ group view */
function expenseRows(bundleData, code) {
  const { expenses, members } = bundleData;
  if (!expenses.length) {
    return `<p class="tiny muted center" style="border:1px dashed var(--line);border-radius:14px;padding:20px">هنوز هزینه‌ای ثبت نشده. اولین هزینه را اضافه کنید یا فاکتور اسکن کنید.</p>`;
  }
  return `<div>${expenses
    .map((expense) => {
      const payer = members.find((member) => member.id === expense.payerId);
      const meta = categoryMeta(expense.category);
      const shares = expense.shares
        .map((share) => {
          const member = members.find((item) => item.id === share.memberId);
          return `<div class="share"><span class="who">${avatar(member?.name || "؟", member?.color || "blue", "sm")}${esc(member?.name || "عضو حذف‌شده")}</span><b>${formatToman(share.amount)}</b></div>`;
        })
        .join("");
      return `<details class="item-details">
        <summary class="item">
          <span class="emoji">${meta.emoji}</span>
          <span class="grow">
            <span class="title">${esc(expense.title)}${expense.source === "invoice" ? '<span class="chip green" style="padding:0 5px;font-size:8px">اسکن</span>' : ""}</span>
            <span class="meta">پرداخت: ${esc(payer?.name || "—")} · ${formatJalali(expense.spentAt)} · ${faDigits(expense.shares.length)} سهم</span>
          </span>
          <span class="amount"><b>${formatToman(expense.amount)}</b><span>${expense.splitMode === "items" ? "تقسیم اقلام" : "تقسیم مساوی"}</span></span>
        </summary>
        <div class="shares">
          ${shares}
          ${expense.note ? `<div class="tiny muted" style="border-top:1px dashed var(--line);padding-top:5px">${esc(expense.note)}</div>` : ""}
          <div class="row between" style="padding-top:4px">
            ${expense.invoiceId ? `<a class="linkish" href="#/g/${code}/scan/${expense.invoiceId}">مشاهده فاکتور اسکن‌شده ${icon("chevron")}</a>` : "<span></span>"}
            <button type="button" class="btn btn-sm btn-ghost" style="color:#e11d48" data-act="delete-expense" data-id="${expense.id}" data-code="${code}">حذف</button>
          </div>
        </div>
      </details>`;
    })
    .join("")}</div>`;
}

function addExpensePanel(bundleData, code) {
  const { members } = bundleData;
  if (!ui.participants.length) ui.participants = members.map((member) => member.id);
  return `<div class="card">
    <button type="button" class="row between pad" style="width:100%;text-align:right" data-act="toggle-expense">
      <span class="row">
        <span class="avatar" style="background:var(--brand);color:#fff;border-radius:11px">${icon("plus")}</span>
        <span><b style="font-size:13px;display:block">ثبت هزینه جدید</b><span class="tiny muted">دستی وارد کنید یا از اسکن فاکتور استفاده کنید</span></span>
      </span>
      <span class="tiny" style="color:var(--brand);font-weight:700">${ui.expenseOpen ? "بستن" : "باز کردن"}</span>
    </button>
    ${
      ui.expenseOpen
        ? `<form data-form="add-expense" class="pad" style="border-top:1px solid #f1f5f9">
            <div class="grid-2" style="gap:10px">
              <div><label class="label" for="etitle">بابت چه چیزی؟</label><input id="etitle" name="title" class="field" placeholder="مثلاً شام رستوران" required minlength="2"></div>
              <div><label class="label" for="eamount">مبلغ (تومان)</label><input id="eamount" name="amount" class="field" inputmode="numeric" placeholder="۳٬۱۰۰٬۰۰۰" required data-amount></div>
              <div><label class="label" for="epayer">پرداخت‌کننده</label><select id="epayer" name="payerId" class="field">${members
                .map((member) => `<option value="${member.id}">${esc(member.name)}</option>`)
                .join("")}</select></div>
              <div class="grid-2" style="gap:8px">
                <div><label class="label" for="edate">تاریخ (شمسی)</label><input id="edate" name="dateText" class="field center" value="${formatJalaliNumeric(todayISO())}"></div>
                <div><label class="label" for="ecat">دسته</label><select id="ecat" name="category" class="field">${Object.entries({
                  food: "رستوران و کافه",
                  groceries: "خرید خواروبار",
                  transport: "حمل‌ونقل",
                  stay: "اقامت",
                  fun: "تفریح",
                  other: "سایر",
                })
                  .map(([key, label]) => `<option value="${key}">${label}</option>`)
                  .join("")}</select></div>
              </div>
            </div>
            <div style="margin-top:10px">
              <div class="row between"><span class="label" style="margin:0">سهم چه کسانی؟</span><button type="button" class="linkish" data-act="toggle-all">همه / هیچ‌کس</button></div>
              <div class="chips" style="margin-top:6px">
                ${members
                  .map((member) => {
                    const [, fg] = toneOf(member.color);
                    const active = ui.participants.includes(member.id);
                    return `<button type="button" class="mchip ${active ? "on" : ""}" data-act="participant" data-mid="${member.id}" data-name="${esc(member.name)}" data-color="${esc(member.color)}" style="${active ? `color:${fg}` : ""}">${avatar(member.name, member.color, "sm")}${esc(member.name)}${active ? icon("check") : ""}</button>`;
                  })
                  .join("")}
              </div>
            </div>
            <div class="note info" style="margin-top:9px;display:flex;justify-content:space-between">
              <span>تقسیم مساوی بین <b id="pcount">${faDigits(ui.participants.length)}</b> نفر</span>
              <b id="per-person">${formatToman(0)}</b>
            </div>
            <div style="margin-top:9px"><label class="label" for="enote">یادداشت (اختیاری)</label><input id="enote" name="note" class="field" placeholder="مثلاً فقط بچه‌های کویر"></div>
            <div id="expense-note-holder"></div>
            <button class="btn btn-primary" type="submit" style="width:100%;margin-top:11px">${icon("wallet")} ثبت هزینه</button>
          </form>`
        : ""
    }
  </div>`;
}

function viewGroup(code) {
  const data = bundle(code);
  if (!data) return viewMissing();
  const { group, members, invoices, balances, transfers, totals } = data;

  return `<div class="stack" style="gap:16px">
    <section class="card pad">
      <div class="row between wrap" style="align-items:flex-start">
        <div class="row" style="align-items:flex-start">
          <span class="avatar lg" style="border-radius:14px;background:var(--brand);color:#fff">${icon("users")}</span>
          <div>
            <h1 style="font-size:20px;font-weight:800">${esc(group.name)}</h1>
            <p class="tiny muted" style="margin-top:3px;max-width:52ch">${esc(group.description || "حساب‌کتاب هزینه‌های گروهی")}</p>
          </div>
        </div>
        <div class="row wrap" style="gap:6px">
          ${copyCode(group.code)}
          <a href="#/g/${code}/scan" class="btn btn-primary btn-sm">${icon("scan")} اسکن فاکتور</a>
        </div>
      </div>
      <div style="margin-top:14px">${headerStats(data)}</div>
      <div style="margin-top:12px">${tabs(code, "expenses")}</div>
    </section>

    <div class="split-main">
      <div class="stack" style="gap:14px">
        ${addExpensePanel(data, code)}
        <a href="#/g/${code}/scan" class="promo" style="flex-direction:row;align-items:center;justify-content:space-between;padding:14px;border-radius:20px">
          <span class="row">
            <span class="avatar" style="background:rgba(255,255,255,.15);color:#fff;border-radius:12px">${icon("scan")}</span>
            <span><b style="display:block;font-size:13px">فاکتور دارید؟ اسکن کنید</b><span class="tiny" style="color:#c7d2fe">عکس یا متن فاکتور ← اقلام، مالیات و تخفیف خودکار</span></span>
          </span>
          ${icon("chevron")}
        </a>

        <section class="card pad">
          <div class="row between">
            <h2 style="font-size:13px;font-weight:800">لیست هزینه‌ها</h2>
            <span class="tiny muted">${faDigits(totals.expenseCount)} مورد · ${formatToman(totals.spent)}</span>
          </div>
          <div style="margin-top:8px">${expenseRows(data, code)}</div>
        </section>
      </div>

      <aside class="stack" style="gap:14px">
        <section class="card pad">
          <div class="row between"><h2 style="font-size:13px;font-weight:800">اعضای گروه</h2><span class="chip">${faDigits(members.length)} نفر</span></div>
          <div style="margin-top:9px">
            ${members
              .map(
                (member) => `<div class="row between" style="padding:4px 0">
                  <span class="row">${avatar(member.name, member.color)}<b style="font-size:12px">${esc(member.name)}</b></span>
                  <button type="button" class="btn btn-sm btn-ghost" data-act="remove-member" data-mid="${member.id}" data-code="${code}" title="حذف عضو">✕</button>
                </div>`,
              )
              .join("")}
          </div>
          <div class="dashed"></div>
          <form data-form="add-member" class="row" style="gap:6px">
            <input name="name" class="field" placeholder="نام عضو جدید" required minlength="2">
            <button class="btn btn-soft btn-sm" type="submit">${icon("plus")}</button>
          </form>
        </section>

        <section class="card pad">
          <div class="row between"><h2 style="font-size:13px;font-weight:800">وضعیت حساب‌ها</h2><a class="linkish" href="#/g/${code}/balances">جزئیات</a></div>
          <div style="margin-top:9px" class="stack">
            ${balances
              .map(
                (balance) => `<div class="row between shares" style="border-radius:10px"><span class="tiny strong">${esc(balance.name)}</span>${balanceChip(balance)}</div>`,
              )
              .join("")}
          </div>
          <div class="note info" style="margin-top:9px;font-size:10.5px">${
            transfers.length ? `${faDigits(transfers.length)} پرداخت برای تسویه کافی است.` : "حساب همه تسویه است."
          }</div>
        </section>

        <section class="card pad">
          <div class="row between"><h2 style="font-size:13px;font-weight:800">آخرین اسکن‌ها</h2><a class="linkish" href="#/g/${code}/scan">همه</a></div>
          ${
            invoices.length
              ? `<div class="stack" style="margin-top:9px">${invoices
                  .slice(0, 3)
                  .map(
                    (invoice) => `<a href="#/g/${code}/scan/${invoice.id}" class="assigned">
                      <div style="min-width:0"><div class="tiny strong" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(invoice.merchant)}</div>
                      <div class="tiny muted">${faDigits(invoice.itemCount)} قلم · ${formatJalali(invoice.issuedAt, { withYear: false })}</div></div>
                      <div class="right"><span class="chip green">${faDigits(invoice.confidence)}٪</span><div class="tiny strong" style="margin-top:3px">${formatToman(invoice.total)}</div></div>
                    </a>`,
                  )
                  .join("")}</div>`
              : `<a href="#/g/${code}/scan" class="note info" style="display:block;margin-top:9px;text-align:center">اولین فاکتور را اسکن کنید</a>`
          }
        </section>
      </aside>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ balances view */
function viewBalances(code) {
  const data = bundle(code);
  if (!data) return viewMissing();
  const { group, members, balances, transfers, settlements, totals } = data;

  return `<div class="stack" style="gap:16px">
    <section class="card pad">
      <div class="row between wrap" style="align-items:flex-start">
        <div class="row" style="align-items:flex-start">
          <span class="avatar lg" style="border-radius:14px;background:#059669;color:#fff">${icon("wallet")}</span>
          <div>
            <p class="tiny muted"><a href="#/g/${code}">${esc(group.name)}</a> / حساب‌ها</p>
            <h1 style="font-size:20px;font-weight:800;margin-top:2px">حساب‌ها و تسویه</h1>
            <p class="tiny muted" style="margin-top:3px">مجموع هزینه‌ها ${formatToman(totals.spent)} · سرانه ${formatToman(totals.perMemberAverage)}</p>
          </div>
        </div>
        ${copyCode(group.code)}
      </div>
      <div style="margin-top:14px">${tabs(code, "balances")}</div>
    </section>

    <div class="split-main">
      <div class="stack" style="gap:14px">
        <section class="card">
          <div class="row between pad"><h2 style="font-size:13px;font-weight:800">تراز هر عضو</h2><span class="chip">${faDigits(members.length)} عضو</span></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>عضو</th><th>پرداخته</th><th>سهم</th><th>وضعیت</th></tr></thead>
              <tbody>
                ${balances
                  .map((balance) => {
                    const member = members.find((item) => item.id === balance.memberId);
                    return `<tr>
                      <td><span class="row" style="gap:6px">${avatar(balance.name, member?.color || "blue", "sm")}<b>${esc(balance.name)}</b></span></td>
                      <td class="muted">${formatToman(balance.paid)}</td>
                      <td class="muted">${formatToman(balance.owed)}</td>
                      <td>${balanceChip(balance)}</td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </section>

        <section class="card pad">
          <h2 style="font-size:13px;font-weight:800">تاریخچه پرداخت‌ها</h2>
          ${
            settlements.length
              ? `<div class="stack" style="margin-top:9px">${settlements
                  .map((settlement) => {
                    const from = members.find((member) => member.id === settlement.fromMemberId);
                    const to = members.find((member) => member.id === settlement.toMemberId);
                    return `<div class="row between shares" style="border:1px solid var(--line);border-radius:10px">
                      <span class="tiny muted"><b style="color:#0f172a">${esc(from?.name || "—")}</b> به <b style="color:#0f172a">${esc(to?.name || "—")}</b><span class="tiny" style="display:block;color:#94a3b8">${formatJalali(settlement.paidAt)}</span></span>
                      <b style="font-size:11px;color:var(--green)">${formatToman(settlement.amount)}</b>
                    </div>`;
                  })
                  .join("")}</div>`
              : `<p class="tiny muted" style="margin-top:9px;border:1px dashed var(--line);border-radius:12px;padding:14px;text-align:center">هنوز پرداخت تسویه‌ای ثبت نشده است.</p>`
          }
        </section>

        <a href="#/g/${code}/scan" class="note info row between" style="text-decoration:none">
          <span>فاکتور جدید دارید؟ با اسکن، هزینه و سهم‌ها خودکار ثبت می‌شود.</span>${icon("chevron")}
        </a>
      </div>

      <aside class="card pad">
        <h2 style="font-size:13px;font-weight:800">پیشنهاد تسویه</h2>
        <p class="tiny muted" style="margin-top:3px;line-height:1.9">بدهی‌ها طوری ساده می‌شوند که با کمترین تعداد انتقال همه تسویه شوند.</p>
        <div class="stack" style="margin-top:10px">
          ${
            transfers.length
              ? transfers
                  .map(
                    (transfer) => `<div class="assigned">
                      <span class="tiny"><b style="color:var(--red)">${esc(transfer.fromName)}</b> ← <b style="color:var(--green)">${esc(transfer.toName)}</b><br><b>${formatToman(transfer.amount)}</b></span>
                      <button type="button" class="btn btn-sm btn-soft" data-act="pick-transfer" data-from="${transfer.fromMemberId}" data-to="${transfer.toMemberId}" data-amount="${transfer.amount}">انتخاب</button>
                    </div>`,
                  )
                  .join("")
              : `<div class="note ok">${icon("check")} همه‌چیز تسویه است؛ بدهی باز ندارید.</div>`
          }
        </div>
        <div class="dashed"></div>
        <form data-form="add-settlement" class="stack" style="gap:8px">
          <div class="grid-2" style="gap:8px">
            <div><label class="label" for="sfrom">پرداخت‌کننده</label><select id="sfrom" name="fromMemberId" class="field">${members
              .map((member) => `<option value="${member.id}">${esc(member.name)}</option>`)
              .join("")}</select></div>
            <div><label class="label" for="sto">دریافت‌کننده</label><select id="sto" name="toMemberId" class="field">${members
              .map((member) => `<option value="${member.id}">${esc(member.name)}</option>`)
              .join("")}</select></div>
          </div>
          <div class="grid-2" style="gap:8px">
            <div><label class="label" for="samount">مبلغ (تومان)</label><input id="samount" name="amount" class="field" inputmode="numeric" placeholder="۵۰۰٬۰۰۰" required data-amount></div>
            <div><label class="label" for="sdate">تاریخ</label><input id="sdate" name="dateText" class="field center" value="${formatJalaliNumeric(todayISO())}" required></div>
          </div>
          <button class="btn btn-dark" type="submit">${icon("wallet")} ثبت پرداخت</button>
        </form>
      </aside>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ invoice view */
function viewInvoice(code, invoiceId) {
  const data = bundle(code);
  if (!data) return viewMissing();
  const invoice = data.invoices.find((item) => item.id === Number(invoiceId));
  if (!invoice) return viewMissing();
  const members = data.members;
  const expense = data.expenses.find((item) => item.invoiceId === invoice.id) || null;
  const payer = expense ? members.find((member) => member.id === expense.payerId) : null;

  return `<div class="stack" style="gap:14px">
    <div class="row between wrap">
      <a href="#/g/${code}/scan" class="btn btn-ghost btn-sm">${icon("chevron")} بازگشت به اسکن فاکتور</a>
      <a href="#/g/${code}" class="linkish">${esc(data.group.name)} / هزینه‌ها</a>
    </div>
    <div class="split-main">
      <article class="card">
        <div class="receipt-head">
          <div class="badge">${icon("receipt")}</div>
          <h1 style="font-size:17px;font-weight:800">${esc(invoice.merchant)}</h1>
          <p class="tiny muted" style="margin-top:3px">تاریخ فاکتور: ${formatJalali(invoice.issuedAt)} (${formatJalaliNumeric(invoice.issuedAt)})</p>
          <div class="row wrap" style="justify-content:center;margin-top:7px;gap:5px">
            ${invoice.invoiceNumber ? `<span class="chip">شماره فاکتور ${esc(invoice.invoiceNumber)}</span>` : ""}
            <span class="chip green">${icon("shield")} اطمینان ${faDigits(invoice.confidence)}٪</span>
            <span class="chip brand">${invoice.splitMode === "items" ? "تقسیم بر اساس اقلام" : "تقسیم مساوی"}</span>
          </div>
        </div>
        <div class="receipt-list">
          ${
            invoice.items.length
              ? `<div class="receipt-line head"><span>قلم</span><span class="c">تعداد</span><span class="c">قیمت واحد</span><span class="l">جمع</span></div>
                 ${invoice.items
                   .map(
                     (item) => `<div class="receipt-line">
                      <span class="strong">${esc(item.name)}</span>
                      <span class="c">${faDigits(item.qty)}</span>
                      <span class="c">${formatToman(item.unitPrice)}</span>
                      <span class="l">${formatToman(item.lineTotal)}</span>
                    </div>
                    <div class="row wrap" style="gap:4px;margin-bottom:5px"><span class="tiny muted">سهم:</span>${
                      (item.memberIds || []).length
                        ? item.memberIds
                            .map((memberId) => {
                              const member = members.find((entry) => entry.id === memberId);
                              const [bg, fg] = toneOf(member?.color || "blue");
                              return `<span class="chip" style="background:${bg};color:${fg}">${esc(member?.name || "عضو")}</span>`;
                            })
                            .join("")
                        : '<span class="tiny muted">به همه اعضا</span>'
                    }</div>`,
                   )
                   .join("")}`
              : `<p class="tiny muted center" style="padding:14px">قلمی ثبت نشده؛ مبلغ کل مساوی تقسیم شده است.</p>`
          }
        </div>
        <div class="totals">
          <div class="r"><span>جمع اقلام</span><b>${formatToman(invoice.subtotal)}</b></div>
          ${invoice.taxAmount ? `<div class="r"><span>مالیات</span><b>${formatToman(invoice.taxAmount)}</b></div>` : ""}
          ${invoice.serviceCharge ? `<div class="r"><span>حق سرویس</span><b>${formatToman(invoice.serviceCharge)}</b></div>` : ""}
          ${invoice.discount ? `<div class="r" style="color:var(--green)"><span>تخفیف</span><b style="color:var(--green)">− ${formatToman(invoice.discount)}</b></div>` : ""}
          <div class="grand"><span>مبلغ نهایی</span><span>${formatToman(invoice.total)}</span></div>
        </div>
      </article>

      <aside class="stack" style="gap:14px">
        ${
          invoice.imageThumb
            ? `<section class="card"><div class="row between pad" style="padding-bottom:6px"><b style="font-size:12px">${icon("scan")} تصویر اسکن‌شده</b><span class="chip">ذخیره‌شده</span></div><img src="${invoice.imageThumb}" alt="فاکتور" style="max-height:280px;object-fit:contain;width:100%;background:#f8fafc"></section>`
            : ""
        }
        <section class="card pad">
          <h2 class="row" style="font-size:13px;font-weight:800;gap:6px">${icon("users")} سهم هر عضو</h2>
          <p class="tiny muted" style="margin-top:3px">پرداخت‌کننده: <b style="color:#334155">${esc(payer?.name || "—")}</b></p>
          <div class="stack" style="margin-top:7px">
            ${
              expense
                ? expense.shares
                    .map((share) => {
                      const member = members.find((entry) => entry.id === share.memberId);
                      return `<div class="row between shares" style="border-radius:10px"><span class="row tiny strong">${avatar(member?.name || "؟", member?.color || "blue", "sm")}${esc(member?.name || "عضو")}</span><b style="font-size:11px">${formatToman(share.amount)}</b></div>`;
                    })
                    .join("")
                : `<div class="note warn">هزینه‌ای به این فاکتور متصل نیست.</div>`
            }
          </div>
          ${
            expense
              ? `<div class="note info row between" style="margin-top:9px"><span>جمع سهم‌ها</span><b>${formatToman(expense.shares.reduce((sum, share) => sum + share.amount, 0))} از ${formatToman(invoice.total)}</b></div>`
              : ""
          }
        </section>
        ${
          invoice.rawText
            ? `<section class="card pad"><details><summary class="tiny strong" style="cursor:pointer">متن خوانده‌شده از فاکتور</summary><pre class="tiny muted" style="white-space:pre-wrap;margin-top:7px;background:#f8fafc;border-radius:10px;padding:9px;max-height:220px;overflow:auto">${esc(invoice.rawText)}</pre></details></section>`
            : ""
        }
        <a href="#/g/${code}/scan" class="promo" style="flex-direction:row;align-items:center;justify-content:space-between;padding:13px;border-radius:18px">
          <b style="font-size:12px">فاکتور دیگری اسکن کنید</b>${icon("chevron")}
        </a>
        ${expense ? `<button type="button" class="btn btn-ghost btn-sm" style="color:#e11d48" data-act="delete-expense" data-id="${expense.id}" data-code="${code}" data-redirect="#/g/${code}/scan">حذف این فاکتور و هزینه</button>` : ""}
      </aside>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ scan view */
let tesseractPromise = null;
const OCR_LABELS = {
  "loading tesseract core": "آماده‌سازی موتور تشخیص متن…",
  "initializing tesseract": "راه‌اندازی موتور تشخیص…",
  "loading language traineddata": "دریافت بسته زبان فارسی…",
  "initializing api": "آماده‌سازی تحلیل‌گر متن…",
  "recognizing text": "خواندن متن فاکتور…",
};

function initScan(code) {
  if (scan && scan.code === code) return;
  const data = bundle(code);
  scan = {
    code,
    step: "source",
    tab: "image",
    rawText: "",
    preview: null,
    status: "در حال آماده‌سازی…",
    progress: 0,
    error: null,
    message: null,
    draft: null,
    payerDefault: data && data.members[0] ? data.members[0].id : 0,
  };
}

function newDraft(parsed, source, imageThumb, members) {
  const issuedAt = parsed.issuedAt || todayISO();
  return {
    merchant: parsed.merchant || "",
    invoiceNumber: parsed.invoiceNumber || "",
    issuedAt,
    dateText: formatJalaliNumeric(issuedAt),
    taxAmount: parsed.taxAmount,
    serviceCharge: parsed.serviceCharge,
    discount: parsed.discount,
    totalOverride: 0,
    items: parsed.items.map((item, index) => ({
      key: `${Date.now()}-${index}`,
      name: item.name,
      qty: item.qty,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
      memberIds: members.map((member) => member.id),
    })),
    payerId: scan.payerDefault || (members[0] ? members[0].id : 0),
    category: guessCategory(parsed.rawText),
    currency: parsed.currency,
    confidence: parsed.confidence,
    warnings: parsed.warnings || [],
    imageThumb,
    source,
    splitMode: "items",
  };
}

function guessCategory(text) {
  if (/رستوران|کافه|شام|ناهار|صبحانه|قهوه/.test(text)) return "food";
  if (/هایپر|سوپر|فروشگاه|میوه|نان|گوشت|مرغ|برنج/.test(text)) return "groceries";
  if (/تاکسی|بنزین|بلیت|اتوبوس|قطار|پارکینگ/.test(text)) return "transport";
  if (/هتل|ویلا|اقامت|سوئیت/.test(text)) return "stay";
  if (/سینما|بازی|تفریح|پارک/.test(text)) return "fun";
  return "groceries";
}

function scanTotals() {
  const items = scan.draft.items;
  const subtotal = items.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0);
  const extras = Number(scan.draft.taxAmount || 0) + Number(scan.draft.serviceCharge || 0) - Number(scan.draft.discount || 0);
  const computed = Math.max(0, subtotal + extras);
  const total = scan.draft.totalOverride > 0 ? scan.draft.totalOverride : computed;
  return { subtotal, extras, computed, total };
}

function draftShares() {
  const data = bundle(scan.code);
  const members = data ? data.members : [];
  const { subtotal } = scanTotals();
  if (scan.draft.splitMode === "equal") {
    return equalShares(scanTotals().total, members.map((member) => member.id));
  }
  return computeItemShares({
    items: scan.draft.items.map((item) => ({ lineTotal: Number(item.lineTotal || 0), memberIds: item.memberIds })),
    taxAmount: Number(scan.draft.taxAmount || 0),
    serviceCharge: Number(scan.draft.serviceCharge || 0),
    discount: Number(scan.draft.discount || 0),
    fallbackMemberIds: members.map((member) => member.id),
  }).shares.map((share) => ({ ...share, _subtotalHint: subtotal }));
}

function shareListHtml() {
  const data = bundle(scan.code);
  const members = data ? data.members : [];
  return draftShares()
    .map((share) => {
      const member = members.find((entry) => entry.id === share.memberId);
      return `<div class="share"><span class="who">${avatar(member?.name || "؟", member?.color || "blue", "sm")}${esc(member?.name || "عضو")}</span><b>${formatToman(share.amount)}</b></div>`;
    })
    .join("");
}

function refreshScanTotals() {
  const { subtotal, extras, total } = scanTotals();
  const set = (id, value) => {
    const node = document.getElementById(id);
    if (node) node.textContent = value;
  };
  set("sum-subtotal", formatToman(subtotal));
  set("sum-extras", formatToman(extras));
  set("sum-total", formatToman(total));
  set("sum-total-side", formatToman(total));
  set("sticky-total", formatToman(total));
  set("sum-items", `${faDigits(scan.draft.items.length)} قلم`);
  const list = document.getElementById("share-list");
  if (list) list.innerHTML = shareListHtml() || '<div class="note warn tiny">هنوز سهمی محاسبه نشده است.</div>';
  if (scan.draft.splitMode === "items" && Number(scan.draft.totalOverride || 0) > 0) return;
}

function scanSteps() {
  const steps = [
    ["source", "انتخاب فاکتور"],
    ["processing", "خواندن و تحلیل"],
    ["review", "بازبینی و ثبت"],
  ];
  const activeIndex = steps.findIndex(([key]) => key === scan.step);
  return `<ol class="card steps">${steps
    .map(([key, label], index) => {
      const cls = index === activeIndex ? "active" : index < activeIndex ? "done" : "";
      const num = index < activeIndex ? icon("check") : faDigits(index + 1);
      return `<li class="step ${cls}"><span class="num">${num}</span>${label}</li>`;
    })
    .join("")}</ol>`;
}

function scanSourceView(data) {
  const members = data.members;
  return `<section class="card pad">
    <div class="tabs">
      ${[
        ["image", "عکس فاکتور", "camera"],
        ["text", "متن فاکتور", "receipt"],
        ["sample", "نمونه", "spark"],
      ]
        .map(
          ([key, label, ico]) =>
            `<button type="button" class="${scan.tab === key ? "active" : ""}" data-act="scan-tab" data-tab="${key}">${icon(ico)}${label}</button>`,
        )
        .join("")}
    </div>
    <div style="margin-top:14px">
      ${
        scan.tab === "image"
          ? `<div class="drop" id="dropzone" data-drop="image">
              <span class="icon">${icon("scan")}</span>
              <div>
                <b style="font-size:13px">عکس فاکتور را انتخاب یا اینجا رها کنید</b>
                <p class="tiny muted" style="margin-top:4px;line-height:1.9">تشخیص متن روی گوشی/مرورگر شما انجام می‌شود؛ تصویر به هیچ سروری فرستاده نمی‌شود.</p>
              </div>
              <div class="row wrap" style="justify-content:center;gap:6px">
                <button type="button" class="btn btn-primary btn-sm" data-act="pick-image">${icon("camera")} انتخاب عکس</button>
                <button type="button" class="btn btn-ghost btn-sm" data-act="pick-camera">${icon("scan")} دوربین</button>
                <button type="button" class="btn btn-soft btn-sm" data-act="manual-start">ورود دستی</button>
              </div>
              <input type="file" accept="image/*" id="file-gallery" data-file="gallery" class="hidden">
              <input type="file" accept="image/*" capture="environment" id="file-camera" data-file="camera" class="hidden">
            </div>
            <div class="grid-3" style="margin-top:9px">
              ${["کل فاکتور در کادر باشد", "نور کافی و بدون سایه", "از بالا و صاف عکس بگیرید"]
                .map((tip) => `<p class="tiny muted row" style="gap:5px;background:#f8fafc;border-radius:10px;padding:7px 9px">${icon("check")} ${tip}</p>`)
                .join("")}
            </div>`
          : scan.tab === "text"
            ? `<label class="label" for="ocr-text">متن فاکتور / رسید</label>
              <textarea id="ocr-text" class="field" data-bind="rawText" placeholder="رستوران سنتی شمشک&#10;شماره فاکتور: RS-14032&#10;تاریخ: ۱۴۰۴/۰۹/۱۲&#10;کباب کوبیده ۴ ۳۲۰,۰۰۰ ۱,۲۸۰,۰۰۰&#10;مالیات ۹٪: ۲۳۹,۸۵۰&#10;مبلغ قابل پرداخت: ۳,۱۰۰,۰۰۰">${esc(scan.rawText)}</textarea>
              <div class="row between wrap" style="margin-top:9px">
                <p class="tiny muted">می‌توانید متن پیامک، ایمیل یا خروجی PDF فاکتور را بچسبانید.</p>
                <button type="button" class="btn btn-primary btn-sm" data-act="analyze-text">${icon("spark")} تحلیل متن فاکتور</button>
              </div>`
            : `<p class="tiny muted">یک نمونه واقعی را انتخاب کنید تا کل مسیر اسکن را ببینید.</p>
              <div class="stack" style="margin-top:9px">
                ${SAMPLE_INVOICES.map(
                  (sample) => `<button type="button" class="assigned" style="text-align:right" data-act="use-sample" data-id="${sample.id}">
                    <span class="row"><span class="emoji" style="width:34px;height:34px;display:grid;place-items:center;border-radius:11px;background:#f8fafc;border:1px solid var(--line);font-size:16px">${sample.emoji}</span>
                    <span><b class="tiny" style="display:block">${sample.title}</b><span class="tiny muted">${sample.subtitle}</span></span></span>
                    <span class="linkish">تحلیل</span>
                  </button>`,
                ).join("")}
              </div>`
      }
    </div>
    <div class="dashed"></div>
    <p class="tiny muted row" style="gap:5px">${icon("shield")} ${faDigits(members.length)} عضو آماده تقسیم فاکتور · همه داده‌ها در همین مرورگر ذخیره می‌شوند.</p>
  </section>`;
}

function scanProcessingView() {
  return `<section class="card pad">
    <div class="grid-2" style="gap:14px;align-items:start">
      <div class="scan-frame scanline" style="min-height:210px;display:grid;place-items:center;background:#0f172a">
        ${scan.preview ? `<img src="${scan.preview}" alt="پیش‌نمایش فاکتور" style="max-height:230px;object-fit:contain;opacity:.9">` : `<span style="color:#94a3b8">${icon("scan")}</span>`}
      </div>
      <div class="stack">
        <span class="chip brand">${icon("scan")} در حال پردازش</span>
        <h2 style="font-size:15px;font-weight:800" id="ocr-status">${esc(scan.status)}</h2>
        <p class="tiny muted" style="line-height:1.9">متن فاکتور در مرورگر خوانده می‌شود. اولین اسکن ممکن است چند ثانیه بیشتر طول بکشد (دریافت بسته زبان فارسی).</p>
        <div class="progress"><i id="ocr-bar" style="width:${Math.round(scan.progress * 100)}%"></i></div>
        <div class="row between tiny muted"><span id="ocr-pct">${faDigits(Math.round(scan.progress * 100))}٪</span>
          <button type="button" class="linkish" data-act="scan-cancel">انصراف و ورود دستی متن</button>
        </div>
      </div>
    </div>
  </section>`;
}

function scanItemHtml(item, index, members) {
  const chips = members
    .map((member) => {
      const [, fg] = toneOf(member.color);
      const active = item.memberIds.includes(member.id);
      return `<button type="button" class="dotchip ${active ? "on" : ""}" style="${active ? `background:${fg}` : ""}" data-act="item-member" data-key="${item.key}" data-mid="${member.id}" data-fg="${fg}" title="${esc(member.name)}">${esc(initials(member.name))}</button>`;
    })
    .join("");
  return `<div class="item-card" data-item-card="${item.key}">
    <div class="top">
      <span class="idx">${faDigits(index + 1)}</span>
      <input class="field" style="padding:6px 8px;font-size:12px" placeholder="نام قلم (مثلاً کباب کوبیده)" value="${esc(item.name)}" data-item="${item.key}" data-field="name">
      <button type="button" class="del" data-act="remove-item" data-key="${item.key}" title="حذف">✕</button>
    </div>
    <div class="row3">
      <div><label>تعداد</label><input class="field" inputmode="decimal" value="${item.qty}" data-item="${item.key}" data-field="qty"></div>
      <div><label>قیمت واحد (تومان)</label><input class="field" inputmode="numeric" value="${item.unitPrice || ""}" data-item="${item.key}" data-field="unitPrice"></div>
      <div><label>جمع</label><div class="field" style="padding:6px 8px;background:#f8fafc;font-weight:800;text-align:center;font-size:11px" data-line="${item.key}">${formatToman(item.lineTotal)}</div></div>
    </div>
    <div class="row wrap" style="margin-top:7px;gap:4px"><span class="tiny" style="color:#94a3b8">سهم:</span>${chips}${
      item.memberIds.length === 0 ? '<span class="tiny" style="color:#e11d48">به همه تقسیم می‌شود</span>' : ""
    }</div>
  </div>`;
}

function scanReviewView(data) {
  const draft = scan.draft;
  const members = data.members;
  const { subtotal, extras, computed, total } = scanTotals();

  return `<div class="split-main">
    <div class="stack" style="gap:14px">
      <section class="card pad">
        <div class="row between wrap">
          <h2 class="row" style="font-size:13px;font-weight:800;gap:5px">${icon("receipt")} اطلاعات فاکتور</h2>
          <div class="row wrap" style="gap:5px">
            <span class="chip ${draft.confidence >= 70 ? "green" : draft.confidence >= 45 ? "amber" : ""}">${icon("shield")} اطمینان ${faDigits(draft.confidence)}٪</span>
            <span class="chip">${draft.source === "image" ? "از عکس" : draft.source === "sample" ? "نمونه" : draft.source === "text" ? "از متن" : "دستی"}</span>
          </div>
        </div>
        <div class="grid-2" style="margin-top:10px;gap:10px">
          <div><label class="label" for="smerchant">فروشگاه / رستوران</label><input id="smerchant" class="field" value="${esc(draft.merchant)}" data-bind="merchant" placeholder="نام فروشنده"></div>
          <div class="grid-2" style="gap:8px">
            <div><label class="label" for="snumber">شماره فاکتور</label><input id="snumber" class="field" value="${esc(draft.invoiceNumber)}" data-bind="invoiceNumber" placeholder="اختیاری"></div>
            <div><label class="label" for="sdate">تاریخ (شمسی)</label><input id="sdate" class="field center" value="${esc(draft.dateText)}" data-bind="dateText" placeholder="۱۴۰۴/۰۹/۱۲"></div>
          </div>
          <div><label class="label" for="spayer">چه کسی پرداخت کرد؟</label><select id="spayer" class="field" data-bind="payerId">${members
            .map((member) => `<option value="${member.id}" ${member.id === draft.payerId ? "selected" : ""}>${esc(member.name)}</option>`)
            .join("")}</select></div>
          <div><label class="label" for="scat">دسته هزینه</label><select id="scat" class="field" data-bind="category">${Object.entries(
            categoryMeta("other") && {
              food: "رستوران و کافه",
              groceries: "خرید خواروبار",
              transport: "حمل‌ونقل",
              stay: "اقامت",
              fun: "تفریح",
              other: "سایر",
            },
          )
            .map(([key, label]) => `<option value="${key}" ${draft.category === key ? "selected" : ""}>${label}</option>`)
            .join("")}</select></div>
        </div>
        ${
          draft.currency === "IRR"
            ? `<button type="button" class="note warn row between" style="width:100%;margin-top:9px" data-act="convert-irr"><span>به نظر می‌رسد مبالغ فاکتور به ریال است.</span><b style="text-decoration:underline">تبدیل به تومان</b></button>`
            : ""
        }
        ${draft.warnings.length ? `<ul class="note warn" style="margin-top:9px">${draft.warnings.map((warning) => `<li>• ${esc(warning)}</li>`).join("")}</ul>` : ""}
      </section>

      <section class="card pad">
        <div class="row between wrap">
          <h2 class="row" style="font-size:13px;font-weight:800;gap:5px">${icon("scan")} اقلام فاکتور <span class="chip">${faDigits(draft.items.length)}</span></h2>
          <div class="row" style="gap:4px">
            <button type="button" class="chip" data-act="assign-all" data-mode="all">همه برای همه</button>
            <button type="button" class="chip" data-act="assign-all" data-mode="payer">همه برای پرداخت‌کننده</button>
          </div>
        </div>
        <div style="margin-top:10px" id="items-list">
          ${draft.items.map((item, index) => scanItemHtml(item, index, members)).join("") ||
            '<p class="tiny muted center" style="border:1px dashed var(--line);border-radius:12px;padding:14px">قلمی وجود ندارد؛ اضافه کنید.</p>'}
          <button type="button" class="btn btn-soft btn-sm" style="width:100%" data-act="add-item">${icon("plus")} افزودن قلم</button>
        </div>
      </section>

      <section class="card pad">
        <h2 style="font-size:13px;font-weight:800">مالیات، حق سرویس و تخفیف</h2>
        <div class="grid-3" style="margin-top:9px;grid-template-columns:repeat(2,1fr);gap:8px">
          <div><label class="label" for="stax">مالیات (تومان)</label><input id="stax" class="field center" inputmode="numeric" value="${draft.taxAmount || ""}" data-bind="taxAmount" data-recalc></div>
          <div><label class="label" for="sservice">حق سرویس (تومان)</label><input id="sservice" class="field center" inputmode="numeric" value="${draft.serviceCharge || ""}" data-bind="serviceCharge" data-recalc></div>
          <div><label class="label" for="sdiscount">تخفیف (تومان)</label><input id="sdiscount" class="field center" inputmode="numeric" value="${draft.discount || ""}" data-bind="discount" data-recalc></div>
          <div><label class="label" for="soverride">مبلغ نهایی (دستی)</label><input id="soverride" class="field center" inputmode="numeric" value="${draft.totalOverride || ""}" data-bind="totalOverride" data-recalc placeholder="${computed || ""}"></div>
        </div>
        <div class="note" style="background:#f8fafc;margin-top:9px">
          <div class="row between"><span>جمع اقلام</span><b id="sum-subtotal">${formatToman(subtotal)}</b></div>
          <div class="row between"><span>مالیات + حق سرویس − تخفیف</span><b id="sum-extras">${formatToman(extras)}</b></div>
          <div class="dashed" style="margin:7px 0"></div>
          <div class="row between" style="font-size:12px"><b>مبلغ نهایی ثبت‌شده</b><b style="color:var(--brand)" id="sum-total">${formatToman(total)}</b></div>
        </div>
      </section>

      <section class="card pad">
        <div class="row between">
          <h2 style="font-size:13px;font-weight:800">متن خوانده‌شده از فاکتور</h2>
          <button type="button" class="linkish" data-act="toggle-raw">نمایش / ویرایش</button>
        </div>
        <div id="raw-holder" class="${scan.showRaw ? "" : "hidden"}" style="margin-top:9px">
          <textarea class="field" style="min-height:110px;font-size:11px" data-bind="rawText" placeholder="متن فاکتور">${esc(scan.rawText)}</textarea>
          <div class="row between" style="margin-top:7px">
            <span class="tiny muted">اگر متنی اشتباه خوانده شده، اصلاح و دوباره تحلیل کنید.</span>
            <button type="button" class="btn btn-ghost btn-sm" data-act="reparse">${icon("spark")} تحلیل مجدد متن</button>
          </div>
        </div>
      </section>
    </div>

    <aside class="stack" style="gap:12px">
      <section class="card">
        ${
          draft.imageThumb
            ? `<div style="position:relative;background:#f8fafc"><img src="${draft.imageThumb}" alt="فاکتور" style="max-height:170px;object-fit:contain;width:100%"><span class="chip" style="position:absolute;top:8px;right:8px">تصویر اصلی</span></div>`
            : `<div class="scan-frame" style="height:72px;display:grid;place-items:center;border:0;border-bottom:1px solid var(--line);border-radius:0"><span style="color:#cbd5e1">${icon("receipt")}</span></div>`
        }
        <div class="pad stack">
          <div>
            <div class="tiny muted">مبلغ نهایی</div>
            <div style="font-size:19px;font-weight:800;color:var(--brand)" id="sum-total-side">${formatToman(total)}</div>
            <div class="tiny muted"><span id="sum-items">${faDigits(draft.items.length)} قلم</span> · ${esc(draft.merchant || "بدون نام")}</div>
          </div>
          <div>
            <div class="row between"><span class="tiny strong">روش تقسیم</span>
              <div class="tabs" style="padding:2px;border-radius:9px">
                <button type="button" class="${draft.splitMode === "items" ? "active" : ""}" style="padding:3px 7px;font-size:10px" data-act="split-mode" data-mode="items">بر اساس اقلام</button>
                <button type="button" class="${draft.splitMode === "equal" ? "active" : ""}" style="padding:3px 7px;font-size:10px" data-act="split-mode" data-mode="equal">مساوی</button>
              </div>
            </div>
            <div class="stack" id="share-list" style="margin-top:7px">${shareListHtml() || '<div class="note warn tiny">هنوز سهمی محاسبه نشده است.</div>'}</div>
            <p class="tiny muted" style="margin-top:6px;line-height:1.8">مالیات، حق سرویس و تخفیف به نسبت جمع اقلام هر نفر پخش می‌شود.</p>
          </div>
          <button type="button" class="btn btn-primary" style="width:100%" data-act="save-invoice">${icon("check")} ثبت فاکتور و تقسیم هزینه</button>
          <button type="button" class="btn btn-ghost btn-sm" style="width:100%" data-act="scan-reset">بازگشت و انتخاب فاکتور دیگر</button>
          <p class="tiny muted row" style="gap:5px;align-items:flex-start">${icon("shield")} هیچ چیز بدون تأیید شما ثبت نمی‌شود.</p>
        </div>
      </section>
      <section class="promo" style="padding:14px">
        <b class="row" style="font-size:12px;gap:6px">${icon("users")} تقسیم دقیق‌تر</b>
        <p class="tiny" style="color:#c7d2fe;line-height:1.9">روی حروف هر عضو در هر قلم بزنید تا فقط هزینه همان قلم به او تعلق بگیرد؛ مثلاً نوشیدنی برای همه، دسر فقط برای دو نفر.</p>
      </section>
    </aside>
  </div>
  <div class="sticky-save only-scan">
    <div class="inner">
      <div style="flex:none"><div class="tiny muted">مبلغ نهایی</div><b style="font-size:13px;color:var(--brand)" id="sticky-total">${formatToman(total)}</b></div>
      <button type="button" class="btn btn-primary" style="flex:1" data-act="save-invoice">${icon("check")} ثبت فاکتور و تقسیم</button>
    </div>
  </div>`;
}

function scanHistory(data, code) {
  const invoices = data.invoices;
  const totalScanned = invoices.reduce((sum, invoice) => sum + Number(invoice.total), 0);
  const totalItems = invoices.reduce((sum, invoice) => sum + invoice.itemCount, 0);
  const avg = invoices.length ? Math.round(invoices.reduce((sum, invoice) => sum + invoice.confidence, 0) / invoices.length) : 0;
  return `<section class="card pad">
    <div class="row between wrap">
      <h2 class="row" style="font-size:13px;font-weight:800;gap:5px">${icon("spark")} تاریخچه اسکن‌های گروه</h2>
      <div class="row wrap" style="gap:5px">
        <span class="chip">${faDigits(invoices.length)} فاکتور</span>
        <span class="chip">${faDigits(totalItems)} قلم</span>
        <span class="chip">مجموع ${formatToman(totalScanned)}</span>
        ${invoices.length ? `<span class="chip green">میانگین اطمینان ${faDigits(avg)}٪</span>` : ""}
      </div>
    </div>
    ${
      invoices.length
        ? `<div class="grid-2" style="margin-top:10px;gap:8px">${invoices
            .map(
              (invoice) => `<a class="assigned" href="#/g/${code}/scan/${invoice.id}" style="align-items:flex-start">
                <span style="min-width:0">
                  <b class="tiny" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(invoice.merchant)}</b>
                  <span class="tiny muted">${formatJalali(invoice.issuedAt)} · ${faDigits(invoice.itemCount)} قلم${invoice.invoiceNumber ? ` · ${esc(invoice.invoiceNumber)}` : ""}</span>
                  <span class="tiny muted" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(invoice.itemNames.slice(0, 3).join("، ") || "اقلام ثبت نشده")}</span>
                  <span class="avatars" style="margin-top:5px">${invoice.assignedMemberIds
                    .slice(0, 4)
                    .map((memberId) => {
                      const member = data.members.find((entry) => entry.id === memberId);
                      return avatar(member?.name || "؟", member?.color || "blue", "sm");
                    })
                    .join("")}</span>
                </span>
                <span class="right"><span class="chip green">${faDigits(invoice.confidence)}٪</span><b class="tiny" style="display:block;margin-top:3px">${formatToman(invoice.total)}</b></span>
              </a>`,
            )
            .join("")}</div>`
        : `<div class="hello" style="margin-top:10px"><div class="strong tiny">هنوز فاکتوری اسکن نشده است</div><p class="tiny muted">از بخش بالا یک نمونه را تحلیل کنید یا عکس فاکتور خودتان را اسکن کنید.</p></div>`
    }
  </section>`;
}

function viewScan(code) {
  const data = bundle(code);
  if (!data) return viewMissing();
  initScan(code);

  return `<div class="stack" style="gap:14px">
    <section class="card pad">
      <div class="row between wrap" style="align-items:flex-start">
        <div class="row" style="align-items:flex-start">
          <span class="avatar lg" style="border-radius:14px;background:#059669;color:#fff">${icon("scan")}</span>
          <div>
            <p class="tiny muted"><a href="#/g/${code}">${esc(data.group.name)}</a> / اسکن فاکتور</p>
            <h1 style="font-size:20px;font-weight:800;margin-top:2px">اسکن فاکتور</h1>
            <p class="tiny muted" style="margin-top:3px;max-width:52ch">عکس رسید بگیرید یا متن فاکتور را بچسبانید؛ اقلام، مالیات، حق سرویس و تخفیف خوانده می‌شود و سهم هر عضو حساب می‌شود.</p>
          </div>
        </div>
        <div class="row wrap" style="gap:5px">
          ${copyCode(code)}
          <span class="chip green">${icon("shield")} پردازش تصویر در مرورگر</span>
        </div>
      </div>
      <div style="margin-top:12px">${tabs(code, "scan")}</div>
    </section>

    ${data.members.length < 2 ? `<div class="note warn">برای تقسیم فاکتور حداقل دو عضو لازم است. از <a href="#/g/${code}" style="text-decoration:underline">صفحه گروه</a> عضو اضافه کنید.</div>` : ""}

    ${scanSteps()}
    ${scan.error ? `<div class="note err">${esc(scan.error)}</div>` : ""}
    ${scan.message && scan.step !== "processing" ? `<div class="note ok">${esc(scan.message)}</div>` : ""}

    ${scan.step === "source" ? scanSourceView(data) : scan.step === "processing" ? scanProcessingView() : scanReviewView(data)}
    ${scanHistory(data, code)}
  </div>`;
}

/* ------------------------------------------------------------------ help & 404 */
function viewHelp() {
  return `<div class="stack" style="gap:14px">
    <section class="card pad">
      <span class="chip brand">${icon("spark")} راهنمای استفاده</span>
      <h1 style="font-size:22px;font-weight:800;margin-top:9px">چطور فاکتور را اسکن کنم؟</h1>
      <p class="small muted" style="margin-top:6px;line-height:1.9;max-width:65ch">
        اسکن فاکتور چهار مرحله دارد: انتخاب فاکتور، خواندن و تحلیل، بازبینی اقلام و ثبت در حساب‌کتاب گروه.
        همه مقادیر قابل ویرایش‌اند و هیچ هزینه‌ای بدون تأیید شما ثبت نمی‌شود.
      </p>
      <div class="row wrap" style="margin-top:10px"><a class="btn btn-primary btn-sm" href="#/">${icon("scan")} رفتن به گروه و اسکن</a><a class="btn btn-ghost btn-sm" href="#/g/4829">گروه نمونه «سفر شمال»</a></div>
    </section>
    <div class="grid-2">
      <section class="card pad">
        <h2 style="font-size:14px;font-weight:800">${icon("camera")} مسیر اسکن</h2>
        <ol class="stack" style="margin-top:9px">
          ${[
            ["۱. فاکتور را انتخاب کنید", "از دوربین گوشی عکس بگیرید، تصویر رسید را انتخاب کنید یا متن فاکتور را بچسبانید."],
            ["۲. متن خوانده و تحلیل می‌شود", "تشخیص متن فارسی داخل مرورگر اجرا می‌شود و تصویر جایی آپلود نمی‌شود. سپس اقلام، مبلغ کل، مالیات، حق سرویس، تخفیف، تاریخ و شماره فاکتور استخراج می‌شود."],
            ["۳. بازبینی و تخصیص اقلام", "هر قلم را اصلاح کنید و مشخص کنید سهم چه کسانی است."],
            ["۴. ثبت در حساب‌کتاب", "با ثبت فاکتور یک هزینه در گروه ساخته می‌شود و سهم هر عضو دقیق محاسبه می‌شود."],
          ]
            .map(
              ([title, body]) => `<li style="background:#f8fafc;border-radius:12px;padding:9px"><b class="tiny">${title}</b><p class="tiny muted" style="margin-top:3px;line-height:1.9">${body}</p></li>`,
            )
            .join("")}
        </ol>
      </section>
      <div class="stack" style="gap:14px">
        <section class="card pad">
          <h2 style="font-size:14px;font-weight:800">${icon("receipt")} نمونه‌های آماده</h2>
          <div class="stack" style="margin-top:9px">
            ${SAMPLE_INVOICES.map(
              (sample) => `<div class="assigned"><span class="row"><span class="emoji" style="width:30px;height:30px;display:grid;place-items:center;border-radius:9px;background:#f8fafc;border:1px solid var(--line)">${sample.emoji}</span><b class="tiny">${sample.title}</b></span>${icon("check")}</div>`,
            ).join("")}
          </div>
          <p class="tiny muted" style="margin-top:9px">در صفحه اسکن، زبانه «نمونه» را انتخاب کنید.</p>
        </section>
        <section class="promo" style="padding:16px">
          <b class="row" style="font-size:13px;gap:6px">${icon("shield")} ذخیره‌سازی محلی</b>
          <p class="tiny" style="color:#c7d2fe;line-height:1.9">این نسخه برای GitHub Pages ساخته شده و داده‌ها در localStorage مرورگر خودتان ذخیره می‌شوند. برای همگام‌سازی بین چند دستگاه، از نسخه فول‌استک Next.js + PostgreSQL استفاده کنید.</p>
        </section>
      </div>
    </div>
    <section class="card pad">
      <h2 style="font-size:14px;font-weight:800">${icon("users")} پرسش‌های پرتکرار</h2>
      <div class="stack" style="margin-top:9px">
        ${[
          ["اگر عکس فاکتور خوانده نشد چه کنم؟", "از زبانه «متن فاکتور» متن رسید را وارد کنید؛ همان تحلیل روی متن انجام می‌شود. در نهایت می‌توانید «ورود دستی» را بزنید."],
          ["مالیات و تخفیف چگونه تقسیم می‌شوند؟", "به نسبت جمع اقلام هر نفر پخش می‌شوند؛ کسی که اقلام بیشتری خورده سهم بیشتری از مالیات می‌دهد."],
          ["داده‌های من کجا ذخیره می‌شوند؟", "در همین مرورگر (localStorage). با پاک کردن داده‌های مرورگر پاک می‌شوند. برای بازنشانی گروه‌های نمونه، از دکمه پایین صفحه اصلی استفاده کنید."],
          ["مبالغ به ریال است؟", "دونگ متوجه می‌شود و در بازبینی دکمه «تبدیل به تومان» را نشان می‌دهد."],
        ]
          .map(
            ([q, a]) => `<details class="card" style="padding:9px 12px"><summary class="tiny strong" style="cursor:pointer">${q}</summary><p class="tiny muted" style="margin-top:6px;line-height:1.9">${a}</p></details>`,
          )
          .join("")}
      </div>
    </section>
  </div>`;
}

function viewMissing() {
  return `<div class="card pad center" style="max-width:520px;margin:30px auto">
    <span class="avatar lg" style="margin:0 auto">${icon("receipt")}</span>
    <h1 style="font-size:19px;font-weight:800;margin-top:10px">این صفحه یا گروه پیدا نشد</h1>
    <p class="tiny muted" style="margin-top:6px;line-height:1.9">ممکن است کد دعوت اشتباه باشد. کد ۴ رقمی گروه را از دوستتان بگیرید.</p>
    <div class="row" style="justify-content:center;margin-top:12px"><a class="btn btn-primary btn-sm" href="#/">صفحه اصلی</a></div>
  </div>`;
}

/* ------------------------------------------------------------------ render */
function routeParts() {
  return location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
}

function view() {
  const parts = routeParts();
  if (!parts.length) return viewHome();
  if (parts[0] === "help") return viewHelp();
  if (parts[0] === "g" && parts[1]) {
    if (parts[2] === "balances") return viewBalances(parts[1]);
    if (parts[2] === "scan") return parts[3] ? viewInvoice(parts[1], parts[3]) : viewScan(parts[1]);
    return viewGroup(parts[1]);
  }
  return viewMissing();
}

function render() {
  const app = document.getElementById("app");
  if (!app) return;
  document.body.classList.toggle("scan-open", Boolean(scan && scan.step === "review" && routeParts()[2] === "scan" && !routeParts()[3]));
  const flashHtml = flash ? `<div class="note ok" style="margin-bottom:12px">${esc(flash)}</div>` : "";
  app.innerHTML = flashHtml + view();
  flash = null;
  const parts = routeParts();
  document.title = parts[0] === "g" ? "دونگ — گروه" : parts[0] === "help" ? "دونگ — راهنما" : "دونگ — تقسیم هزینه‌های گروهی و اسکن فاکتور";
  window.scrollTo({ top: 0, behavior: "instant" });
}

/* ------------------------------------------------------------------ actions */
function createGroup(form) {
  const name = String(form.name.value || "").trim();
  const ownerName = String(form.ownerName?.value || "").trim();
  const description = String(form.description?.value || "").trim();
  if (name.length < 2) return (ui.error = "نام گروه باید حداقل ۲ حرف باشد."), render();
  if (ownerName.length < 2) return (ui.error = "نام خودتان را وارد کنید."), render();

  let code = "";
  do {
    code = String(Math.floor(1000 + Math.random() * 9000));
  } while (db.groups.some((group) => group.code === code));

  const group = { id: nextId(), code, name, description };
  db.groups.push(group);
  db.members.push({ id: nextId(), groupId: group.id, name: ownerName, color: PALETTE[db.members.length % PALETTE.length] });
  persist();
  resetUi();
  navigate(`#/g/${code}`, `گروه «${name}» ساخته شد. کد دعوت: ${code}`);
}

function addMember(form, code) {
  const data = bundle(code);
  if (!data) return;
  const name = String(form.name.value || "").trim();
  if (name.length < 2) return toast("نام عضو باید حداقل ۲ حرف باشد.");
  if (data.members.some((member) => member.name === name)) return toast("این نام قبلاً ثبت شده است.");
  const used = new Set(data.members.map((member) => member.color));
  const color = PALETTE.find((tone) => !used.has(tone)) || PALETTE[data.members.length % PALETTE.length];
  db.members.push({ id: nextId(), groupId: data.group.id, name, color });
  persist();
  toast("عضو اضافه شد.");
  render();
}

function removeMember(code, memberId) {
  const data = bundle(code);
  if (!data) return;
  if (data.members.length <= 1) return toast("حداقل یک عضو لازم است.");
  if (!confirm("این عضو و همه سهم‌هایش از هزینه‌ها حذف شود؟")) return;
  db.members = db.members.filter((member) => member.id !== memberId);
  db.shares = db.shares.filter((share) => share.memberId !== memberId);
  db.items = db.items.map((item) => ({ ...item, memberIds: (item.memberIds || []).filter((id) => id !== memberId) }));
  db.settlements = db.settlements.filter((settlement) => settlement.fromMemberId !== memberId && settlement.toMemberId !== memberId);
  persist();
  render();
}

function addExpense(form, code) {
  const data = bundle(code);
  if (!data) return;
  const title = String(form.title.value || "").trim();
  const amount = Number(String(form.amount.value || "").replace(/\D/g, ""));
  const payerId = Number(form.payerId.value);
  const category = form.category.value;
  const spentAt = parseFlexibleDate(form.dateText.value) || todayISO();
  const note = String(form.note?.value || "").trim();
  if (title.length < 2) return toast("بابت هزینه را بنویسید.");
  if (!amount) return toast("مبلغ را وارد کنید.");
  const participants = ui.participants.filter((id) => data.members.some((member) => member.id === id));
  if (!participants.length) return toast("حداقل یک نفر باید سهیم باشد.");

  const expenseId = nextId();
  db.expenses.push({ id: expenseId, groupId: data.group.id, title, amount, payerId, category, spentAt, note, splitMode: "equal", source: "manual", invoiceId: null });
  for (const share of equalShares(amount, participants)) {
    db.shares.push({ id: nextId(), expenseId, memberId: share.memberId, amount: share.amount });
  }
  persist();
  ui.expenseOpen = false;
  ui.participants = [];
  flash = "هزینه ثبت شد.";
  render();
}

function deleteExpense(code, expenseId, redirect) {
  const expense = db.expenses.find((item) => item.id === Number(expenseId));
  if (!expense) return;
  const message = expense.invoiceId ? "این هزینه و فاکتور اسکن‌شده حذف شود؟" : "این هزینه حذف شود؟";
  if (!confirm(message)) return;
  db.expenses = db.expenses.filter((item) => item.id !== expense.id);
  db.shares = db.shares.filter((share) => share.expenseId !== expense.id);
  if (expense.invoiceId) {
    db.invoices = db.invoices.filter((invoice) => invoice.id !== expense.invoiceId);
    db.items = db.items.filter((item) => item.invoiceId !== expense.invoiceId);
  }
  persist();
  if (redirect) {
    location.hash = redirect;
    flash = "حذف شد.";
    render();
  } else {
    flash = "هزینه حذف شد.";
    render();
  }
}

function addSettlement(form, code) {
  const data = bundle(code);
  if (!data) return;
  const fromMemberId = Number(form.fromMemberId.value);
  const toMemberId = Number(form.toMemberId.value);
  const amount = Number(String(form.amount.value || "").replace(/\D/g, ""));
  const paidAt = parseFlexibleDate(form.dateText.value) || todayISO();
  if (fromMemberId === toMemberId) return toast("پرداخت‌کننده و دریافت‌کننده یکی هستند.");
  if (!amount) return toast("مبلغ پرداخت را وارد کنید.");
  db.settlements.push({ id: nextId(), groupId: data.group.id, fromMemberId, toMemberId, amount, paidAt });
  persist();
  flash = "پرداخت ثبت شد و از بدهی کم شد.";
  render();
}

/* ---------------------------------- scan actions */
async function startOcrFile(file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) return (scan.error = "فقط تصویر فاکتور (JPG/PNG) قابل اسکن است."), render();
  if (file.size > 12 * 1024 * 1024) return (scan.error = "حجم عکس بیش از ۱۲ مگابایت است."), render();
  scan.error = null;
  scan.message = null;
  scan.step = "processing";
  scan.progress = 0.03;
  scan.status = "آماده‌سازی تصویر…";
  scan.preview = null;
  render();

  try {
    scan.preview = await makeThumbnail(file);
    render();
  } catch {
    /* ignore thumbnail failure */
  }

  try {
    const text = await runOcr(file);
    if (!text || text.trim().length < 8) throw new Error("متن قابل خواندنی پیدا نشد");
    scan.rawText = text;
    await analyzeText(text, "image", scan.preview);
  } catch (error) {
    scan.error = `خواندن خودکار متن ممکن نشد (${error instanceof Error ? error.message : "خطای نامشخص"}). می‌توانید متن فاکتور را در زبانه «متن فاکتور» وارد کنید.`;
    scan.step = "source";
    scan.tab = "text";
    scan.rawText = "";
    render();
  }
}

async function makeThumbnail(file, maxSize = 960, quality = 0.72) {
  const bitmap = await new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => reject(new Error("decode"));
    image.src = url;
  });
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  return dataUrl.length > 420000 ? makeThumbnail(file, 620, 0.6) : dataUrl;
}

async function loadTesseract() {
  if (window.Tesseract) return window.Tesseract;
  if (!tesseractPromise) {
    tesseractPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      script.onload = () => resolve(window.Tesseract);
      script.onerror = () => reject(new Error("کتابخانه OCR بارگذاری نشد"));
      document.head.appendChild(script);
    });
  }
  return tesseractPromise;
}

async function runOcr(file) {
  const Tesseract = await loadTesseract();
  const setStatus = (status, progress) => {
    scan.status = OCR_LABELS[status] || "خواندن متن فاکتور…";
    scan.progress = Math.max(0.05, Math.min(0.95, progress || 0));
    const bar = document.getElementById("ocr-bar");
    const pct = document.getElementById("ocr-pct");
    const label = document.getElementById("ocr-status");
    if (bar) bar.style.width = `${Math.round(scan.progress * 100)}%`;
    if (pct) pct.textContent = `${faDigits(Math.round(scan.progress * 100))}٪`;
    if (label) label.textContent = scan.status;
  };
  const worker = await Tesseract.createWorker("fas+eng", 1, {
    langPath: "https://tessdata.projectnaptha.com/4.0.0_fast",
    logger: (message) => setStatus(message.status, message.progress),
  });
  try {
    await worker.setParameters({ preserve_interword_spaces: "1" });
    const result = await worker.recognize(file);
    return result.data.text || "";
  } finally {
    worker.terminate().catch(() => undefined);
  }
}

async function analyzeText(text, source, imageThumb) {
  const data = bundle(scan.code);
  if (!data) return;
  scan.step = "processing";
  scan.status = "در حال تحلیل متن فاکتور…";
  scan.progress = 0.97;
  scan.error = null;
  render();
  try {
    if (!text || text.trim().length < 8) throw new Error("متن فاکتور خیلی کوتاه است.");
    const parsed = parseInvoiceText(text);
    scan.draft = newDraft(parsed, source, imageThumb, data.members);
    scan.rawText = parsed.rawText || text;
    scan.step = "review";
    scan.progress = 1;
    scan.message = parsed.items.length
      ? `${faDigits(parsed.items.length)} قلم شناسایی شد؛ قبل از ثبت بازبینی کنید.`
      : "متن خوانده شد اما قلمی شناسایی نشد؛ اقلام را دستی اضافه کنید.";
  } catch (error) {
    scan.error = error instanceof Error ? error.message : "تحلیل فاکتور ممکن نشد.";
    scan.step = "source";
  }
  render();
}

function manualDraft() {
  const data = bundle(scan.code);
  if (!data) return;
  scan.draft = newDraft(
    { merchant: "", invoiceNumber: null, issuedAt: todayISO(), subtotal: 0, taxAmount: 0, serviceCharge: 0, discount: 0, total: 0, currency: "IRT", items: [], warnings: ["فاکتور دستی است؛ همه مقادیر را خودتان وارد کنید."], confidence: 0, rawText: "" },
    "manual",
    scan.preview,
    data.members,
  );
  scan.draft.items = [{ key: `${Date.now()}`, name: "", qty: 1, unitPrice: 0, lineTotal: 0, memberIds: data.members.map((member) => member.id) }];
  scan.step = "review";
  scan.message = "فاکتور دستی باز شد؛ اقلام و مبلغ را وارد کنید.";
  render();
}

function saveInvoice() {
  const data = bundle(scan.code);
  if (!data || !scan.draft) return;
  const draft = scan.draft;
  const totals = scanTotals();
  if (totals.total <= 0) return toast("مبلغ فاکتور نامشخص است.");
  const items = draft.items
    .filter((item) => String(item.name || "").trim().length >= 2 && Number(item.lineTotal) > 0)
    .map((item) => ({
      name: String(item.name).trim(),
      qty: Number(item.qty) || 1,
      unitPrice: Number(item.unitPrice) || Math.round(Number(item.lineTotal) / (Number(item.qty) || 1)),
      lineTotal: Number(item.lineTotal),
      memberIds: item.memberIds.filter((id) => data.members.some((member) => member.id === id)),
    }));
  if (draft.splitMode === "items" && !items.length) return toast("برای تقسیم اقلام، حداقل یک قلم لازم است.");

  const invoiceId = nextId();
  const invoice = {
    id: invoiceId,
    groupId: data.group.id,
    merchant: draft.merchant.trim() || "فاکتور بدون نام",
    invoiceNumber: draft.invoiceNumber || null,
    issuedAt: draft.issuedAt,
    subtotal: totals.subtotal,
    taxAmount: Number(draft.taxAmount) || 0,
    serviceCharge: Number(draft.serviceCharge) || 0,
    discount: Number(draft.discount) || 0,
    total: totals.total,
    splitMode: draft.splitMode,
    confidence: draft.confidence,
    source: draft.source,
    rawText: scan.rawText || draft.rawText || "",
    imageThumb: draft.imageThumb,
    createdBy: draft.payerId,
  };
  db.invoices.push(invoice);
  for (const item of items) {
    db.items.push({ id: nextId(), invoiceId, name: item.name, qty: item.qty, unitPrice: item.unitPrice, lineTotal: item.lineTotal, memberIds: item.memberIds });
  }

  const shares =
    draft.splitMode === "items"
      ? computeItemShares({
          items: items.map((item) => ({ lineTotal: item.lineTotal, memberIds: item.memberIds })),
          taxAmount: invoice.taxAmount,
          serviceCharge: invoice.serviceCharge,
          discount: invoice.discount,
          fallbackMemberIds: data.members.map((member) => member.id),
        }).shares
      : equalShares(totals.total, data.members.map((member) => member.id));

  const expenseId = nextId();
  db.expenses.push({
    id: expenseId,
    groupId: data.group.id,
    title: `فاکتور ${invoice.merchant}`,
    amount: totals.total,
    payerId: draft.payerId,
    category: draft.category,
    spentAt: invoice.issuedAt,
    note: invoice.invoiceNumber ? `فاکتور شماره ${invoice.invoiceNumber}` : "ثبت‌شده با اسکن فاکتور",
    splitMode: draft.splitMode,
    source: "invoice",
    invoiceId,
  });
  for (const share of shares.length ? shares : [{ memberId: draft.payerId, amount: totals.total }]) {
    db.shares.push({ id: nextId(), expenseId, memberId: share.memberId, amount: share.amount });
  }
  persist();
  const target = `#/g/${scan.code}/scan/${invoiceId}`;
  scan = null;
  navigate(target, "فاکتور ثبت شد و هزینه با تقسیم سهم‌ها به حساب‌کتاب اضافه شد.");
}

function convertIrr() {
  const draft = scan.draft;
  const divide = (value) => Math.round(Number(value || 0) / 10);
  draft.taxAmount = divide(draft.taxAmount);
  draft.serviceCharge = divide(draft.serviceCharge);
  draft.discount = divide(draft.discount);
  draft.totalOverride = draft.totalOverride ? divide(draft.totalOverride) : 0;
  draft.items = draft.items.map((item) => ({ ...item, unitPrice: divide(item.unitPrice), lineTotal: divide(item.lineTotal) }));
  draft.currency = "IRT";
  scan.message = "مبالغ از ریال به تومان تبدیل شد.";
  render();
}

/* ------------------------------------------------------------------ events */
document.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-act]");
  if (!target) return;
  const act = target.dataset.act;
  const code = routeParts()[1];

  if (act === "home-tab") {
    ui.homeTab = target.dataset.tab;
    ui.error = null;
    render();
  } else if (act === "scroll-create") {
    ui.homeTab = "create";
    render();
    document.getElementById("gname")?.focus();
  } else if (act === "copy-code") {
    const url = `${location.origin}${location.pathname}#/g/${target.dataset.code}`;
    try {
      await navigator.clipboard.writeText(url);
      toast("لینک دعوت کپی شد.");
    } catch {
      toast(`کد دعوت: ${target.dataset.code}`);
    }
  } else if (act === "toggle-expense") {
    ui.expenseOpen = !ui.expenseOpen;
    ui.participants = [];
    render();
  } else if (act === "participant") {
    const memberId = Number(target.dataset.mid);
    ui.participants = ui.participants.includes(memberId)
      ? ui.participants.filter((id) => id !== memberId)
      : [...ui.participants, memberId];
    const isOn = ui.participants.includes(memberId);
    target.classList.toggle("on", isOn);
    target.style.color = isOn ? toneOf(target.dataset.color || "blue")[1] : "";
    target.innerHTML = `${avatar(target.dataset.name || "", target.dataset.color || "blue", "sm")}${esc(target.dataset.name || "")}${isOn ? icon("check") : ""}`;
    const count = document.getElementById("pcount");
    if (count) count.textContent = faDigits(ui.participants.length);
    refreshPerPerson();
  } else if (act === "toggle-all") {
    const data = bundle(code);
    if (!data) return;
    ui.participants = ui.participants.length === data.members.length ? [] : data.members.map((member) => member.id);
    render();
  } else if (act === "delete-expense") {
    deleteExpense(target.dataset.code, target.dataset.id, target.dataset.redirect);
  } else if (act === "remove-member") {
    removeMember(code, Number(target.dataset.mid));
  } else if (act === "pick-transfer") {
    const form = document.querySelector('form[data-form="add-settlement"]');
    if (form) {
      form.fromMemberId.value = target.dataset.from;
      form.toMemberId.value = target.dataset.to;
      form.amount.value = target.dataset.amount;
      toast("مقادیر پیشنهادی در فرم قرار گرفت.");
    }
  } else if (act === "scan-tab") {
    scan.tab = target.dataset.tab;
    render();
  } else if (act === "pick-image") {
    document.getElementById("file-gallery")?.click();
  } else if (act === "pick-camera") {
    document.getElementById("file-camera")?.click();
  } else if (act === "manual-start") {
    manualDraft();
  } else if (act === "use-sample") {
    const sample = SAMPLE_INVOICES.find((item) => item.id === target.dataset.id);
    if (!sample) return;
    scan.rawText = sample.text;
    scan.preview = null;
    await analyzeText(sample.text, "sample", null);
  } else if (act === "analyze-text") {
    const textarea = document.getElementById("ocr-text");
    if (textarea) scan.rawText = textarea.value;
    await analyzeText(scan.rawText, "text", null);
  } else if (act === "scan-cancel") {
    scan.step = "source";
    scan.tab = "text";
    render();
  } else if (act === "scan-reset") {
    scan.step = "source";
    scan.draft = null;
    scan.message = null;
    scan.error = null;
    scan.preview = null;
    render();
  } else if (act === "item-member") {
    const item = scan.draft.items.find((entry) => entry.key === target.dataset.key);
    if (!item) return;
    const memberId = Number(target.dataset.mid);
    item.memberIds = item.memberIds.includes(memberId)
      ? item.memberIds.filter((id) => id !== memberId)
      : [...item.memberIds, memberId];
    const [, fg] = toneOf(target.dataset.color || "blue");
    target.classList.toggle("on", item.memberIds.includes(memberId));
    target.style.background = item.memberIds.includes(memberId) ? target.dataset.fg || "#2740ef" : "";
    refreshScanTotals();
  } else if (act === "remove-item") {
    scan.draft.items = scan.draft.items.filter((item) => item.key !== target.dataset.key);
    render();
  } else if (act === "add-item") {
    scan.draft.items.push({ key: `${Date.now()}`, name: "", qty: 1, unitPrice: 0, lineTotal: 0, memberIds: (bundle(code)?.members || []).map((member) => member.id) });
    render();
    document.querySelector(".item-card:last-of-type input")?.focus();
  } else if (act === "assign-all") {
    const members = bundle(code)?.members || [];
    const targetIds = target.dataset.mode === "payer" ? [scan.draft.payerId] : members.map((member) => member.id);
    scan.draft.items = scan.draft.items.map((item) => ({ ...item, memberIds: targetIds }));
    render();
  } else if (act === "split-mode") {
    scan.draft.splitMode = target.dataset.mode;
    render();
  } else if (act === "convert-irr") {
    convertIrr();
  } else if (act === "toggle-raw") {
    scan.showRaw = !scan.showRaw;
    document.getElementById("raw-holder")?.classList.toggle("hidden", !scan.showRaw);
  } else if (act === "reparse") {
    const textarea = document.querySelector("#raw-holder textarea");
    if (textarea) scan.rawText = textarea.value;
    await analyzeText(scan.rawText, scan.draft?.source || "text", scan.draft?.imageThumb || scan.preview);
  } else if (act === "save-invoice") {
    saveInvoice();
  } else if (act === "reset-demo") {
    if (!confirm("همه داده‌ها پاک و گروه‌های نمونه بازسازی شوند؟")) return;
    localStorage.removeItem(STORE_KEY);
    loadDb();
    navigate("#/", "داده‌های نمونه بازسازی شد.");
    render();
  }
});

document.addEventListener("submit", (event) => {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.form;
  const code = routeParts()[1];
  if (kind === "create-group") createGroup(form);
  else if (kind === "join-group") {
    const raw = String(form.code.value || "").replace(/\D/g, "");
    if (!raw) return (ui.error = "کد دعوت را وارد کنید."), render();
    if (!groupByCode(raw)) return (ui.error = "گروهی با این کد پیدا نشد."), render();
    resetUi();
    navigate(`#/g/${raw}`);
  } else if (kind === "add-member") addMember(form, code);
  else if (kind === "add-expense") addExpense(form, code);
  else if (kind === "add-settlement") addSettlement(form, code);
  else if (kind === "scan-text") {
    scan.rawText = form.text.value;
    void analyzeText(scan.rawText, "text", null);
  }
});

document.addEventListener("input", (event) => {
  const target = event.target;
  if (target.matches("[data-amount]")) {
    refreshPerPerson();
    return;
  }
  if (target.matches("[data-bind]") && scan?.draft) {
    const field = target.dataset.bind;
    if (field === "rawText") {
      scan.rawText = target.value;
      return;
    }
    if (field === "payerId" || field === "merchant" || field === "invoiceNumber") {
      scan.draft[field] = field === "payerId" ? Number(target.value) : target.value;
      return;
    }
    if (field === "dateText") {
      scan.draft.dateText = target.value;
      const iso = parseFlexibleDate(target.value);
      if (iso) scan.draft.issuedAt = iso;
      return;
    }
    if (field === "taxAmount" || field === "serviceCharge" || field === "discount" || field === "totalOverride") {
      scan.draft[field] = Number(String(target.value).replace(/\D/g, "")) || 0;
      refreshScanTotals();
      return;
    }
    if (field === "category") {
      scan.draft.category = target.value;
      return;
    }
  }
  if (target.matches("[data-item]") && scan?.draft) {
    const item = scan.draft.items.find((entry) => entry.key === target.dataset.item);
    if (!item) return;
    const field = target.dataset.field;
    if (field === "name") item.name = target.value;
    if (field === "qty") item.qty = Number(target.value.replace(/[^\d.]/g, "")) || 1;
    if (field === "unitPrice") item.unitPrice = Number(target.value.replace(/\D/g, "")) || 0;
    item.lineTotal = Math.round(Number(item.qty) * Number(item.unitPrice));
    const line = document.querySelector(`[data-line="${item.key}"]`);
    if (line) line.textContent = formatToman(item.lineTotal);
    refreshScanTotals();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && scan && (scan.step === "review" || scan.step === "processing")) {
    scan.step = "source";
    render();
  }
});

document.addEventListener("dragover", (event) => {
  const zone = event.target.closest("#dropzone");
  if (!zone) return;
  event.preventDefault();
  zone.classList.add("drag");
});
document.addEventListener("dragleave", (event) => {
  const zone = event.target.closest("#dropzone");
  if (!zone) return;
  zone.classList.remove("drag");
});
document.addEventListener("drop", (event) => {
  const zone = event.target.closest("#dropzone");
  if (!zone) return;
  event.preventDefault();
  zone.classList.remove("drag");
  const file = event.dataTransfer?.files?.[0];
  if (file) void startOcrFile(blurFile(file));
});

document.addEventListener("change", (event) => {
  if (event.target.matches("[data-file]")) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void startOcrFile(file);
  }
});

function blurFile(file) {
  return file;
}

function refreshPerPerson() {
  const form = document.querySelector('form[data-form="add-expense"]');
  if (!form) return;
  const amount = Number(String(form.amount.value || "").replace(/\D/g, ""));
  const count = ui.participants.length || 0;
  const per = count ? Math.round(amount / count) : 0;
  const node = document.getElementById("per-person");
  const countNode = document.getElementById("pcount");
  if (node) node.textContent = formatToman(per);
  if (countNode) countNode.textContent = faDigits(count);
}

window.addEventListener("hashchange", () => {
  if (routeParts()[2] !== "scan") scan = null;
  resetUi();
  render();
});

/* ------------------------------------------------------------------ boot */
export function boot() {
  loadDb();
  render();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => undefined);
  }
  const resetter = document.getElementById("reset-demo");
  if (resetter) resetter.addEventListener("click", () => undefined);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
}

export const __internals = { buildSeed, bundle, loadDb, setDb: (value) => (db = value), saveInvoice, initScan, setScan: (value) => (scan = value), getScan: () => scan, scanTotals, parseInvoiceText, view, setUi: (value) => (ui = value), getUi: () => ui };
