"use client";
/* eslint-disable @next/next/no-img-element -- نمایش فیش واریز */

import { useEffect, useRef, useState } from "react";
import {
  cleanName,
  errorMessage,
  formatMoney,
  formatNumber,
  normalizeName,
  toPersianDigits,
  normalizeJalaliDate,
  todayJalali,
} from "@/lib/dong/format";
import {
  calculateLedger,
  canModify,
  isSecretExpense,
  personName,
  TRASH_DURATION,
  visibleExpenses,
} from "@/lib/dong/ledger";
import type {
  ExpenseDoc,
  ExpenseFilter,
  Friend,
  GroupState,
  GroupTab,
  MembershipDoc,
  PaymentDoc,
  PersonDoc,
  Settlement,
} from "@/lib/dong/types";
import {
  BackIcon,
  BalanceSpan,
  BellIcon,
  ChevronDownIcon,
  ConfirmDialog,
  DotsIcon,
  PencilIcon,
  PlusFabIcon,
} from "./Common";
import { ExpenseFormView } from "./ExpenseFormView";
import { ExportReportModal } from "./ExportReportModal";
import { ShareInviteSheet } from "./GlobalSheets";
import {
  DeclarePaymentSheet,
  ExpenseActionSheet,
  GroupContextSheet,
  ManageMemberSheet,
  RenameGroupSheet,
} from "./GroupSheets";
import { HistoryModal } from "./HistoryModal";
import type { DongActions } from "./useDongActions";

const dayKey = (date?: string) => normalizeJalaliDate(date) || "";

function dayLabel(day: string) {
  if (!day) return "بدون تاریخ";
  return day === normalizeJalaliDate(todayJalali()) ? `امروز · ${toPersianDigits(day)}` : toPersianDigits(day);
}

export function GroupView({
  membership: savedMembership,
  state,
  uid,
  friends,
  unreadCount,
  pendingOutboxCount,
  actions,
  onBack,
  onLeaveOrDeleteDone,
  onOpenNotifications,
  notify,
}: {
  membership: MembershipDoc;
  state: GroupState;
  uid: string;
  friends: Friend[];
  unreadCount: number;
  pendingOutboxCount: number;
  actions: DongActions;
  onBack: () => void;
  onLeaveOrDeleteDone: () => void;
  onOpenNotifications: () => void;
  notify: (msg: string) => void;
}) {
  // پس از آزادسازی، me ذخیره‌شده روی گوشی قبلی ممکن است هنوز به همان عضو اشاره کند.
  // فقط اتصال فعلی گروه معتبر است؛ نام قبلی را خودکار ثبت یا هنگام خروج پاک نکنیم.
  const savedId = savedMembership.me;
  const claim = savedId ? state.claims[savedId] : undefined;
  const claimedByOther = Boolean(claim && claim !== uid);
  const meLedgerPerson = savedId && claim === uid
    ? state.ledgerPeople.find((person) => person.id === savedId) ?? null
    : null;
  const meLedger = meLedgerPerson?.id ?? null;
  const validMe = meLedgerPerson?.retiredAt ? null : meLedger;
  const isActiveMember = Boolean(validMe);
  const membership = { ...savedMembership, me: meLedger };
  const gid = membership.gid || "";
  const isAdmin = membership.role === "admin";

  const [tab, setTab] = useState<GroupTab>("s");
  const [membersOpen, setMembersOpen] = useState(false);
  const [newPersonName, setNewPersonName] = useState("");
  const [personBusy, setPersonBusy] = useState(false);
  const [openBals, setOpenBals] = useState<Set<string>>(new Set());
  const [expFilter, setExpFilter] = useState<ExpenseFilter>("all");
  const [expMember, setExpMember] = useState<string | null>(meLedger);
  const [openRowId, setOpenRowId] = useState<string | null>(null);

  const [expenseForm, setExpenseForm] = useState<{ open: boolean; editing?: ExpenseDoc }>({
    open: false,
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [managingPerson, setManagingPerson] = useState<PersonDoc | null>(null);
  const [declareSettlement, setDeclareSettlement] = useState<Settlement | null>(null);
  const [actionSheetDoc, setActionSheetDoc] = useState<ExpenseDoc | PaymentDoc | null>(null);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    message?: string;
    confirmLabel: string;
    positive?: boolean;
    action: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [payReqBusy, setPayReqBusy] = useState<string | null>(null);
  const [mountedAt] = useState(() => Date.now());

  const purgedIds = useRef(new Set<string>());
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const startPos = useRef({ x: 0, y: 0 });

  function requestRelease(person: PersonDoc) {
    if (!isAdmin || !gid || person._pending || !state.claims[person.id]) return;
    setManagingPerson(null);
    setConfirmState({
      title: `نام «${person.name}» آزاد شود؟`,
      message: "اتصال نام به دستگاه قبلی قطع می‌شود و نام دوباره قابل انتخاب خواهد بود. عضو، هزینه‌ها و پرداخت‌هایش در گروه می‌مانند.",
      confirmLabel: "آزاد کردن نام",
      positive: true,
      action: async () => {
        await actions.releaseMember(gid, person.id);
        notify(`نام «${person.name}» آزاد شد.`);
      },
    });
  }

  // پاک‌سازی خودکار حذف‌شده‌های قدیمی‌تر از ۷ روز
  useEffect(() => {
    const toPurge = state.old.filter((d) => d._d && !purgedIds.current.has(d._d));
    if (toPurge.length) {
      toPurge.forEach((d) => {
        if (d._d) purgedIds.current.add(d._d);
      });
      actions.purgeExpiredTrash(gid, toPurge);
    }
  }, [actions, gid, state.old]);

  const expsVisible = visibleExpenses(state, meLedger);
  const ledger = calculateLedger(state, expsVisible, state.pays);

  const involvedSet = new Set<string>(meLedger ? [meLedger] : []);
  ledger.exps.forEach((e) => {
    involvedSet.add(e.payer);
    Object.keys(e.shares || {}).forEach((k) => involvedSet.add(k));
  });
  ledger.pays.forEach((p) => {
    involvedSet.add(p.from);
    involvedSet.add(p.to);
  });

  const memberFilterChoices = state.people.length ? state.people : state.ledgerPeople;
  const activeExpMember =
    expFilter === "share" && expMember && memberFilterChoices.some((p) => p.id === expMember)
      ? expMember
      : meLedger || memberFilterChoices[0]?.id || null;

  const filteredList =
    expFilter === "paid"
      ? ledger.list.filter((i) => (i.t === "pay" ? i.from === meLedger : i.payer === meLedger))
      : expFilter === "share"
        ? ledger.list.filter(
            (i) => i.t === "exp" && Boolean(activeExpMember && i.shares?.[activeExpMember]),
          )
        : ledger.list;

  // محاسبه کارت خلاصه هزینه‌ها (دقیقاً مطابق تابع ye در نسخه اصلی)
  const expSummary = (() => {
    const allExps = ledger.list.filter((x): x is ExpenseDoc => x.t === "exp");
    let title = "خلاصه هزینه‌ها";
    let sub = "همه هزینه‌های ثبت‌شده در گروه";
    let items = allExps;
    let targetId = meLedger;
    let iconClass = "all";
    let icon = "🧾";

    if (expFilter === "paid") {
      title = "خلاصه پرداخت‌های من";
      sub = meLedger
        ? "هزینه‌هایی که شما پرداخت‌کننده آن‌ها بوده‌اید"
        : "برای مشاهده، نام خودتان را انتخاب کنید";
      items = meLedger ? allExps.filter((x) => x.payer === meLedger) : [];
      iconClass = "paid";
      icon = "💳";
    } else if (expFilter === "share") {
      const tid = activeExpMember;
      targetId = tid;
      const person = state.ledgerPeople.find((p) => p.id === tid);
      const isMe = Boolean(tid && tid === meLedger);
      title = person ? (isMe ? "خلاصه هزینه‌های من" : `خلاصه هزینه‌های ${person.name}`) : "خلاصه هزینه‌ها";
      sub = person
        ? isMe
          ? "هزینه‌هایی که شما در آن‌ها سهیم بوده‌اید"
          : `هزینه‌هایی که ${person.name} در آن‌ها سهیم بوده`
        : "برای مشاهده، یک عضو انتخاب کنید";
      items = tid ? allExps.filter((x) => Boolean(x.shares?.[tid])) : [];
      iconClass = "share";
      icon = "👤";
    }

    const finalTargetId = targetId;
    const sumTotal = items.reduce((s, x) => s + Number(x.amount || 0), 0);
    const sumShare = finalTargetId
      ? items.reduce((s, x) => s + Number(x.shares?.[finalTargetId] || 0), 0)
      : 0;
    const targetName = state.ledgerPeople.find((p) => p.id === targetId)?.name;
    const shareLabel =
      targetId === meLedger ? "جمع سهم شما" : targetName ? `جمع سهم ${targetName}` : "جمع سهم";

    return { title, sub, count: items.length, sumTotal, sumShare, shareLabel, iconClass, icon };
  })();

  const pendingInGroup =
    state.events.filter((e) => e._pending).length + pendingOutboxCount;

  // بنر راهنمای زردرنگ بالای تب‌ها (#vn)
  let noticeBanner = "";
  if (claimedByOther) {
    noticeBanner =
      "نام قبلی شما به دستگاه دیگری متصل است. از بخش بازیابی هویت در تنظیمات استفاده کنید یا از ادمین بخواهید نام را آزاد کند.";
  } else if (savedId && !claim && state.people.some((person) => person.id === savedId)) {
    noticeBanner = "اتصال قبلی شما آزاد شده است. برای ادامه، نام خودتان را دوباره انتخاب کنید.";
  } else if (!isActiveMember) {
    if (state.people.length) {
      noticeBanner = isAdmin
        ? "👤 نام خودتان را در «شما کدام عضو هستید؟» انتخاب کنید تا ثبت هزینه و پرداخت برایتان باز شود."
        : "👀 فعلاً فقط تماشاگر هستید و نمی‌توانید چیزی را در گروه تغییر دهید. برای ثبت هزینه یا پرداخت، نام خودتان را در «شما کدام عضو هستید؟» انتخاب کنید.";
    } else {
      noticeBanner = isAdmin
        ? "👋 گروه ساخته شد! برای شروع، از دکمه‌ی «👥 اعضا» بالای صفحه، اعضای گروه را اضافه کنید. بعد از آن نام خودتان را انتخاب کنید تا ثبت هزینه برایتان باز شود."
        : "هنوز عضوی در گروه نیست. ادمین باید اول اعضا را اضافه کند.";
    }
  } else if (isAdmin && state.people.length === 1 && !state.locked) {
    noticeBanner =
      "👋 گروه ساخته شد و نام شما به‌عنوان اولین عضو اضافه شده. از دکمه‌ی «👥 اعضا» بالای صفحه، بقیه‌ی اعضا را اضافه کنید.";
  }

  const pickableMePeople = state.people.filter(
    (p) => !state.claims[p.id] || state.claims[p.id] === uid,
  );
  const quickFriends = friends.filter(
    (f) => !state.people.some((p) => normalizeName(p.name) === normalizeName(f.name)),
  );

  const myPayRequests = validMe
    ? state.payRequests.filter((r) => r.from === validMe || r.to === validMe)
    : [];
  const myRejectedDecisions = validMe
    ? state.payDecisions.filter(
        (r) =>
          r.from === validMe &&
          r.status === "rejected" &&
          mountedAt - (r.decidedAt || r.at || 0) < TRASH_DURATION,
      )
    : [];

  async function handleAddPerson(raw = newPersonName) {
    if (!isAdmin || state.locked) return notify("ابتدا قفل اعضا را باز کنید.");
    const cleaned = cleanName(raw);
    if (!normalizeName(cleaned) || cleaned.length > 30) {
      return notify("یک نام بین ۱ تا ۳۰ نویسه وارد کنید.");
    }
    if (state.people.some((p) => normalizeName(p.name) === normalizeName(cleaned))) {
      return notify("این نام قبلاً در گروه ثبت شده است.");
    }
    setPersonBusy(true);
    try {
      await actions.addPerson(gid, cleaned);
      if (raw === newPersonName) setNewPersonName("");
    } catch {
      notify("افزودن عضو ممکن نشد.");
    } finally {
      setPersonBusy(false);
    }
  }

  const clearHold = () => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };

  if (expenseForm.open) {
    return (
      <ExpenseFormView
        key={expenseForm.editing?._d || "new"}
        state={state}
        me={meLedger}
        editing={expenseForm.editing}
        onCancel={() => setExpenseForm({ open: false })}
        onSave={async (input, existing) => {
          await actions.saveExpense(gid, input, meLedger, existing);
          setExpenseForm({ open: false });
        }}
        notify={notify}
      />
    );
  }

  const meSelectControl = (prominent: boolean) => (
    <select
      id="me"
      value={validMe || ""}
      onChange={(e) => {
        actions
          .claimMember(membership, e.target.value || null)
          .catch((err) => notify(errorMessage(err)));
      }}
    >
      <option value="">{prominent ? "شما کدام عضو هستید؟" : "انتخاب کنید…"}</option>
      {pickableMePeople.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );

  const shareTabMemberObj = memberFilterChoices.find((p) => p.id === activeExpMember);
  const shareTabLabel =
    expFilter === "share" && shareTabMemberObj
      ? shareTabMemberObj.id === meLedger
        ? "هزینه‌های من"
        : `هزینه‌های ${shareTabMemberObj.name}`
      : "هزینه‌های من";

  return (
    <>
      <div id="gmain">
        <div className="sh" id="gh">
          <button type="button" className="icon-btn" id="bk" aria-label="بازگشت" onClick={onBack}>
            <BackIcon />
          </button>

          <span className="dg-hdr-center" id="dgHdrCenter">
            <button
              type="button"
              className={`mb${isAdmin && state.people.length < 2 ? " hint" : ""}`}
              id="mb"
              onClick={() => setMembersOpen((o) => !o)}
            >
              👥 اعضا{" "}
              <span id="mc">
                {state.people.length ? `(${formatNumber(state.people.length)})` : ""}
              </span>
              <span className={`ar2${membersOpen ? " open" : ""}`} id="mar">
                <ChevronDownIcon />
              </span>
            </button>
          </span>

          <div className="dg-hdr-actions">
            <button
              type="button"
              className="icon-btn dg-notif-btn"
              id="dgNotifBtn"
              aria-label="اعلان‌ها"
              title="اعلان‌ها"
              onClick={onOpenNotifications}
            >
              <BellIcon />
              <span id="dgNotifCount" className="dg-notif-badge" hidden={unreadCount === 0}>
                {unreadCount > 0 ? formatNumber(unreadCount) : ""}
              </span>
            </button>
            <button
              type="button"
              className="icon-btn"
              id="mn"
              aria-label="منو"
              onClick={() => setMenuOpen(true)}
            >
              <DotsIcon />
            </button>
          </div>
        </div>

        <div className="th">
          <h1 id="gt">{state.name}</h1>
          <div className="mr">
            {meLedgerPerson && (
              <span
                id="dgMeName"
                title={
                  meLedgerPerson.retiredAt
                    ? "این عضو از فهرست فعال حذف شده است."
                    : `شما در این گروه: ${meLedgerPerson.name}`
                }
                style={meLedgerPerson.retiredAt ? { opacity: 0.75 } : undefined}
              >
                {meLedgerPerson.retiredAt
                  ? `عضو سابق: ${meLedgerPerson.name.replace(" (عضو سابق)", "")}`
                  : meLedgerPerson.name}
              </span>
            )}
          </div>
        </div>

        {!isActiveMember && state.people.length > 0 && (
          <div id="dgMePickRow" className="dg-me-picker">
            <div className="lab">شما کدام عضو هستید؟</div>
            <span id="dgMePick">{meSelectControl(true)}</span>
          </div>
        )}

        {membersOpen && (
          <div className="c" id="mp">
            {(isActiveMember || state.people.length === 0) && (
              <div id="mel">
                <div className="lab">شما کدام عضو هستید؟</div>
                <span id="mep">{meSelectControl(false)}</span>
              </div>
            )}

            {isAdmin && (
              <>
                <div className="chips" id="plist">
                  {state.people.length ? (
                    state.people.map((p) => {
                      const claimed = Boolean(state.claims[p.id]);
                      if (state.locked && !claimed) {
                        return <span key={p.id} className="chip">{p.name}</span>;
                      }
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className="chip dg-member"
                          aria-label={state.locked ? `آزاد کردن نام ${p.name}` : `مدیریت ${p.name}`}
                          onClick={() => {
                            if (!p._d || p._pending) {
                              notify("ابتدا منتظر همگام‌سازی عضو بمانید.");
                              return;
                            }
                            if (state.locked) requestRelease(p);
                            else setManagingPerson(p);
                          }}
                        >
                          {p.name}
                          {claimed && <span aria-label="متصل به دستگاه">🔒</span>}
                          {!state.locked && <PencilIcon />}
                        </button>
                      );
                    })
                  ) : (
                    <span className="s">هنوز عضوی اضافه نشده است.</span>
                  )}
                </div>

                <p id="dgRosterNote" className="s">
                  {!state.people.length
                    ? ""
                    : state.locked
                      ? "برای آزاد کردن نام روی 🔒 بزنید. برای تغییر فهرست، «ویرایش» را انتخاب کنید."
                      : "برای ویرایش، آزاد کردن نام یا حذف عضو روی نام او بزنید."}
                </p>

                {!state.locked && (
                  <>
                    <div className="r" id="addp">
                      <input
                        type="text"
                        id="pn"
                        maxLength={30}
                        value={newPersonName}
                        onChange={(e) => setNewPersonName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleAddPerson();
                        }}
                        placeholder="نام عضو جدید"
                      />
                      <button
                        type="button"
                        id="addP"
                        disabled={personBusy}
                        onClick={() => handleAddPerson()}
                      >
                        افزودن
                      </button>
                    </div>

                    {quickFriends.length > 0 && (
                      <div id="dgQuickFriends" className="dg-quick-friends">
                        <div className="lab">افزودن سریع از دوستان من:</div>
                        <div className="chips">
                          {quickFriends.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              className="chip dg-qf-chip"
                              disabled={personBusy}
                              onClick={() => handleAddPerson(f.name)}
                            >
                              + {f.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {state.people.length > 0 && (
                      <button
                        type="button"
                        id="lockb"
                        style={{ width: "100%", marginTop: 4 }}
                        onClick={() => actions.toggleLock(gid, true).catch(() => undefined)}
                      >
                        تایید
                      </button>
                    )}
                  </>
                )}

                {state.locked && (
                  <button
                    type="button"
                    className="g"
                    id="unlk"
                    style={{ width: "100%", marginTop: 4 }}
                    onClick={() => actions.toggleLock(gid, false).catch(() => undefined)}
                  >
                    ویرایش
                  </button>
                )}
              </>
            )}
          </div>
        )}

        <div className="sub" id="rl">
          {isAdmin ? "👑 شما ادمین هستید" : ""}
        </div>

        {noticeBanner && (
          <div className="s" id="vn">
            {noticeBanner}
          </div>
        )}

        {meLedger && meLedger in ledger.balances && (
          <div id="mine">
            <span className="s" style={{ fontWeight: 600 }}>
              وضع شما
            </span>
            <span>
              <BalanceSpan value={ledger.balances[meLedger]} />
            </span>
          </div>
        )}

        {pendingInGroup > 0 && (
          <div id="obn" className="s">
            ⏳ {formatNumber(pendingInGroup)} مورد ارسال نشده؛ با برقراری اینترنت خودکار ارسال
            می‌شود.
          </div>
        )}

        <div className="tabs" role="tablist">
          <button
            type="button"
            id="tbS"
            role="tab"
            className={tab === "s" ? "on" : ""}
            aria-selected={tab === "s"}
            onClick={() => setTab("s")}
          >
            تسویه حساب
          </button>
          <button
            type="button"
            id="tbL"
            role="tab"
            className={tab === "l" ? "on" : ""}
            aria-selected={tab === "l"}
            onClick={() => setTab("l")}
          >
            هزینه‌ها
          </button>
        </div>

        {tab === "l" && (
          <div className="dg-exp-filters" id="dgExpFilters" role="tablist" aria-label="فیلتر هزینه‌ها">
            <button
              type="button"
              className={expFilter === "all" ? "on" : ""}
              role="tab"
              aria-selected={expFilter === "all"}
              onClick={() => setExpFilter("all")}
            >
              همه
            </button>
            <button
              type="button"
              className={expFilter === "paid" ? "on" : ""}
              role="tab"
              aria-selected={expFilter === "paid"}
              onClick={() => setExpFilter("paid")}
            >
              پرداخت من
            </button>
            <button
              type="button"
              className={expFilter === "share" ? "on" : ""}
              role="tab"
              aria-selected={expFilter === "share"}
              onClick={() => {
                setExpFilter("share");
                if (!expMember) setExpMember(meLedger);
              }}
            >
              {shareTabLabel}
            </button>
          </div>
        )}

        <div id="dgPager">
          <div id="dgTrack">
            <div className={`dg-pane${tab === "s" ? "" : " is-off"}`} id="paneS">
              <div className="c" id="pS">
                <div id="bal">
                  {!meLedger && state.people.length ? (
                    <div className="s">
                      برای دیدن وضع حساب، اول نام خودتان را از بخش «اعضا» انتخاب کنید.
                    </div>
                  ) : state.people.length ? (
                    state.ledgerPeople
                      .filter((p) => involvedSet.has(p.id))
                      .map((p) => {
                        const row = ledger.rows.find((r) => r.id === p.id) || {
                          paid: 0,
                          share: 0,
                          sent: 0,
                          recv: 0,
                          bal: Number(ledger.balances[p.id] || 0),
                        };
                        const isMeRow = p.id === meLedger;
                        const isOpen = openBals.has(p.id);
                        const toggleBal = () => {
                          setOpenBals((prev) => {
                            const next = new Set(prev);
                            if (next.has(p.id)) next.delete(p.id);
                            else next.add(p.id);
                            return next;
                          });
                        };

                        return (
                          <div key={p.id} className={`dg-bal-item${isOpen ? " open" : ""}`}>
                            <div
                              className="row dg-bal-row"
                              role="button"
                              tabIndex={0}
                              aria-expanded={isOpen}
                              onClick={toggleBal}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  toggleBal();
                                }
                              }}
                            >
                              <span>
                                <b>{p.name}</b>
                              </span>
                              <span className="dg-bal-right">
                                <BalanceSpan value={ledger.balances[p.id] || 0} />
                                <span className={`ar2${isOpen ? " open" : ""}`}>
                                  <ChevronDownIcon />
                                </span>
                              </span>
                            </div>
                            <div className="dg-acc">
                              <div className="dg-acc-in">
                                <div className="det dg-bal-det">
                                  <div className="row">
                                    <span>
                                      {isMeRow
                                        ? "جمع پرداختی شما برای هزینه‌ها"
                                        : "جمع پرداختی برای هزینه‌ها"}
                                    </span>
                                    <span>
                                      <b>{formatMoney(row.paid)}</b>
                                    </span>
                                  </div>
                                  <div className="row">
                                    <span>
                                      {isMeRow ? "جمع سهم شما از هزینه‌ها" : "جمع سهم از هزینه‌ها"}
                                    </span>
                                    <span>
                                      <b>{formatMoney(row.share)}</b>
                                    </span>
                                  </div>
                                  {row.sent > 0 && (
                                    <div className="row">
                                      <span>پرداخت‌های تسویه</span>
                                      <span>
                                        <b>{formatMoney(row.sent)}</b>
                                      </span>
                                    </div>
                                  )}
                                  {row.recv > 0 && (
                                    <div className="row">
                                      <span>دریافت‌های تسویه</span>
                                      <span>
                                        <b>{formatMoney(row.recv)}</b>
                                      </span>
                                    </div>
                                  )}
                                  <div className="row">
                                    <span>{isMeRow ? "وضع شما" : "وضع حساب"}</span>
                                    <span>
                                      <BalanceSpan value={ledger.balances[p.id] || 0} />
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                  ) : (
                    <div className="s">هنوز عضوی نیست.</div>
                  )}
                </div>

                <div id="dgPayRequests" aria-live="polite">
                  {(myPayRequests.length > 0 || myRejectedDecisions.length > 0) && (
                    <div className="dg-pay-requests">
                      <div className="lab">درخواست‌های پرداخت</div>
                      {myPayRequests.map((req) => {
                        const incoming = req.to === validMe;
                        const label = `${personName(state, req.from)} به ${personName(state, req.to)}`;
                        const reqKey = req._d || req.id;
                        return (
                          <div className="dg-pay-request" key={reqKey}>
                            <div className="dg-pay-request-info">
                              <b>{label}</b>
                              <span>{formatMoney(req.amount)}</span>
                              <small>{toPersianDigits(req.date || "")}</small>
                              <small>
                                {req._pending
                                  ? "در حال ارسال درخواست"
                                  : incoming
                                    ? "آیا این مبلغ را دریافت کرده‌اید؟"
                                    : "در انتظار تأیید دریافت‌کننده"}
                              </small>
                            </div>
                            {incoming && req.receipt && (
                              <details className="dg-pay-proof">
                                <summary>مشاهده فیش واریز</summary>
                                <img src={req.receipt} alt="عکس فیش واریز" loading="lazy" />
                              </details>
                            )}
                            {!req._pending && (
                              <div className="dg-pay-request-actions">
                                {incoming ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={payReqBusy === reqKey}
                                      onClick={async () => {
                                        setPayReqBusy(reqKey);
                                        try {
                                          await actions.decidePayment(gid, req, "approved", validMe);
                                          notify("پرداخت با تأیید دریافت‌کننده ثبت شد.");
                                        } catch (err) {
                                          notify(errorMessage(err));
                                        } finally {
                                          setPayReqBusy(null);
                                        }
                                      }}
                                    >
                                      تأیید دریافت
                                    </button>
                                    <button
                                      type="button"
                                      className="dg-pay-reject"
                                      disabled={payReqBusy === reqKey}
                                      onClick={async () => {
                                        setPayReqBusy(reqKey);
                                        try {
                                          await actions.decidePayment(gid, req, "rejected", validMe);
                                          notify("درخواست پرداخت رد شد.");
                                        } catch (err) {
                                          notify(errorMessage(err));
                                        } finally {
                                          setPayReqBusy(null);
                                        }
                                      }}
                                    >
                                      رد درخواست
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    className="dg-pay-reject"
                                    disabled={payReqBusy === reqKey}
                                    onClick={async () => {
                                      setPayReqBusy(reqKey);
                                      try {
                                        await actions.decidePayment(gid, req, "cancelled", validMe);
                                        notify("درخواست پرداخت لغو شد.");
                                      } catch (err) {
                                        notify(errorMessage(err));
                                      } finally {
                                        setPayReqBusy(null);
                                      }
                                    }}
                                  >
                                    لغو درخواست
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {myRejectedDecisions.map((dec) => (
                        <div className="dg-pay-request dg-pay-rejected" key={dec._d || dec.id}>
                          <div className="dg-pay-request-info">
                            <b>
                              {personName(state, dec.from)} به {personName(state, dec.to)}
                            </b>
                            <span>{formatMoney(dec.amount)}</span>
                            <small>دریافت‌کننده درخواست پرداخت را رد کرد.</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div id="set">
                  {ledger.settlements.length > 0 && (
                    <>
                      <div className="lab" style={{ marginTop: 14 }}>
                        پیشنهاد پرداخت:
                      </div>
                      {ledger.settlements.map((tx, idx) => {
                        const pendingReq = state.payRequests.find(
                          (r) =>
                            r.from === tx.from &&
                            r.to === tx.to &&
                            Number(r.amount) === tx.amount,
                        );
                        return (
                          <div className="row" key={`${tx.from}-${tx.to}-${idx}`}>
                            <span>
                              <b>{personName(state, tx.from)}</b> ←{" "}
                              <b style={{ color: "var(--ac)" }}>{formatMoney(tx.amount)}</b> ←{" "}
                              <b>{personName(state, tx.to)}</b>
                            </span>
                            {pendingReq && (validMe === tx.from || validMe === tx.to) ? (
                              <span className="dg-pay-state">در انتظار تأیید</span>
                            ) : validMe === tx.to ? (
                              <button
                                type="button"
                                className="g"
                                data-pay={idx}
                                onClick={() =>
                                  setConfirmState({
                                    title: "تأیید دریافت وجه؟",
                                    message: `${personName(state, tx.from)} به ${personName(state, tx.to)} مبلغ ${formatMoney(tx.amount)}.`,
                                    confirmLabel: "بله، دریافت شد",
                                    positive: true,
                                    action: async () => {
                                      await actions.recordPayment(
                                        gid,
                                        { from: tx.from, to: tx.to, amount: tx.amount },
                                        validMe,
                                        state.payRequests,
                                      );
                                      notify("دریافت پرداخت تأیید و ثبت شد.");
                                    },
                                  })
                                }
                              >
                                ثبت دریافت
                              </button>
                            ) : validMe === tx.from ? (
                              <button
                                type="button"
                                className="g"
                                data-pay={idx}
                                onClick={() => setDeclareSettlement(tx)}
                              >
                                اعلام پرداخت
                              </button>
                            ) : null}
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>

                <button
                  type="button"
                  id="exb"
                  onClick={() => {
                    if (!meLedger) {
                      return notify("برای گرفتن خروجی، اول نام خودتان را در «اعضا» انتخاب کنید.");
                    }
                    if (!expsVisible.length) {
                      return notify("هنوز هزینه‌ای برای خروجی گرفتن نیست.");
                    }
                    setExportOpen(true);
                  }}
                >
                  📷 خروجی تصویر برای اشتراک‌گذاری
                </button>
              </div>
            </div>

            <div className={`dg-pane${tab === "l" ? "" : " is-off"}`} id="paneL">
              <div className="c" id="pL">
                {expFilter === "share" && (
                  <div className="dg-exp-member" id="dgExpMember">
                    <div className="lab">هزینه‌های کدام عضو؟</div>
                    <div className="chips" id="dgExpMemberChips">
                      {memberFilterChoices.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={`chip dg-exp-member-chip${p.id === activeExpMember ? " on" : ""}`}
                          aria-pressed={p.id === activeExpMember}
                          onClick={() => setExpMember(p.id)}
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div id="dgExpSummary" className="dg-exp-summary" aria-live="polite">
                  <div className="dg-sum-head">
                    <span className={`dg-sum-icon ${expSummary.iconClass}`} aria-hidden="true">
                      {expSummary.icon}
                    </span>
                    <span className="dg-sum-titles">
                      <b>{expSummary.title}</b>
                      <small>{expSummary.sub}</small>
                    </span>
                    <span className="dg-sum-count">{formatNumber(expSummary.count)} مورد</span>
                  </div>
                  <div className="dg-sum-main">
                    <span className="dg-sum-label">جمع کل</span>
                    <strong>{formatMoney(expSummary.sumTotal)}</strong>
                  </div>
                  <div className="dg-sum-main dg-sum-share">
                    <span className="dg-sum-label">{expSummary.shareLabel}</span>
                    <strong>{formatMoney(expSummary.sumShare)}</strong>
                  </div>
                </div>

                <div id="mlist">
                  {!meLedger ? (
                    <div className="s">
                      برای دیدن هزینه‌های خودتان، اول نام خودتان را از بخش «اعضا» انتخاب کنید.
                    </div>
                  ) : filteredList.length ? (
                    [...filteredList]
                      .sort((a, b) => dayKey(b.date).localeCompare(dayKey(a.date)))
                      .map((item, index, sorted) => {
                      const day = dayKey(item.date);
                      const isNewDay = index === 0 || dayKey(sorted[index - 1].date) !== day;
                      // جمع روز فقط هزینه‌هاست، نه پرداخت‌های تسویه
                      const dayTotal = isNewDay
                        ? sorted.reduce((sum, x) => (x.t !== "pay" && dayKey(x.date) === day ? sum + Number(x.amount || 0) : sum), 0)
                        : 0;
                      const isOpen = openRowId === item.id;
                      const isPay = item.t === "pay";
                      const editable = canModify(item, meLedger, isAdmin);
                      const shareRefId = activeExpMember || meLedger;
                      const shareRefName =
                        shareRefId === meLedger
                          ? "سهم شما"
                          : `سهم ${state.ledgerPeople.find((p) => p.id === shareRefId)?.name || ""}`;

                      return (
                        <div key={item._d || item.id} style={{ display: "contents" }}>
                          {isNewDay && (
                            <div
                              role="heading"
                              aria-level={3}
                              style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "14px 4px 6px", fontSize: 13, fontWeight: 800, color: "var(--mut)" }}
                            >
                              <span>{dayLabel(day)}</span>
                              {dayTotal > 0 && <span>{formatMoney(dayTotal)}</span>}
                            </div>
                          )}
                          <div
                            className={`row dg-exp-row${isOpen ? " is-selected" : ""}`}
                            style={{ cursor: "pointer" }}
                            onContextMenu={(e) => e.preventDefault()}
                            onPointerDown={(e) => {
                              if (e.button != null && e.button !== 0) return;
                              longPressed.current = false;
                              startPos.current = { x: e.clientX, y: e.clientY };
                              clearHold();
                              holdTimer.current = setTimeout(() => {
                                holdTimer.current = null;
                                longPressed.current = true;
                                if (!editable) {
                                  notify("فقط ثبت‌کننده یا ادمین می‌تواند این مورد را ویرایش یا حذف کند.");
                                } else {
                                  setActionSheetDoc(item);
                                }
                              }, 480);
                            }}
                            onPointerMove={(e) => {
                              if (
                                holdTimer.current &&
                                (Math.abs(e.clientX - startPos.current.x) > 10 ||
                                  Math.abs(e.clientY - startPos.current.y) > 10)
                              ) {
                                clearHold();
                              }
                            }}
                            onPointerUp={clearHold}
                            onPointerCancel={clearHold}
                            onPointerLeave={clearHold}
                            onClick={() => {
                              if (longPressed.current) {
                                longPressed.current = false;
                                return;
                              }
                              setOpenRowId((cur) => (cur === item.id ? null : item.id));
                            }}
                          >
                            {isPay ? (
                              <div>
                                <b>💸 پرداخت</b>
                                <div className="s">
                                  {toPersianDigits(item.date || "")} ·{" "}
                                  <span className="dg-payer">{personName(state, item.from)}</span> به{" "}
                                  {personName(state, item.to)}
                                </div>
                              </div>
                            ) : (
                              <div>
                                <b>
                                  {isSecretExpense(item) && (
                                    <span
                                      className="dg-sec-badge"
                                      title="این هزینه محرمانه است"
                                      aria-label="هزینهٔ محرمانه"
                                    >
                                      🔒
                                    </span>
                                  )}
                                  {item.title}
                                </b>
                                <div className="s">
                                  {toPersianDigits(item.date || "")} ·{" "}
                                  <span className="dg-payer">
                                    {item.payer === meLedger ? "شما" : personName(state, item.payer)}
                                  </span>
                                  <br />
                                  {item.payer === meLedger ? "پرداخت کردید" : "پرداخت کرد"}
                                </div>
                              </div>
                            )}

                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              {Boolean(item._pending) && <span className="b pr">⏳</span>}
                              {isPay ? (
                                <div
                                  className={item.from === meLedger ? "pos" : "neg"}
                                  style={{ whiteSpace: "nowrap" }}
                                >
                                  {item.from === meLedger ? "+" : "−"} {formatMoney(item.amount)}
                                </div>
                              ) : (
                                <div style={{ textAlign: "left", whiteSpace: "nowrap" }}>
                                  <div>
                                    <b>
                                      {shareRefName}: {formatMoney(item.shares?.[shareRefId] || 0)}
                                    </b>
                                  </div>
                                  <div className="s">از {formatMoney(item.amount)}</div>
                                </div>
                              )}
                              <span className={`ar2${isOpen ? " open" : ""}`}>
                                <ChevronDownIcon />
                              </span>
                            </div>
                          </div>

                          {isOpen && (
                            <div className="det">
                              {isPay ? (
                                <>
                                  <div className="row">
                                    <span>تاریخ</span>
                                    <span>{toPersianDigits(item.date || "")}</span>
                                  </div>
                                  <div className="row">
                                    <span>پرداخت‌کننده</span>
                                    <span className="dg-payer">{personName(state, item.from)}</span>
                                  </div>
                                  <div className="row">
                                    <span>گیرنده</span>
                                    <span>{personName(state, item.to)}</span>
                                  </div>
                                  <div className="row">
                                    <span>مبلغ</span>
                                    <span>{formatMoney(item.amount)}</span>
                                  </div>
                                  {item.to === meLedger && item.receipt && (
                                    <details className="dg-pay-proof">
                                      <summary>مشاهده فیش واریز</summary>
                                      <img src={item.receipt} alt="عکس فیش واریز" loading="lazy" />
                                    </details>
                                  )}
                                </>
                              ) : (
                                <>
                                  <div className="row">
                                    <span>تاریخ</span>
                                    <span>{toPersianDigits(item.date || "")}</span>
                                  </div>
                                  <div className="row">
                                    <span>مبلغ کل</span>
                                    <span>{formatMoney(item.amount)}</span>
                                  </div>
                                  <div className="row">
                                    <span>پرداخت‌کننده</span>
                                    <span className="dg-payer">{personName(state, item.payer)}</span>
                                  </div>
                                  {item.by && (
                                    <div className="row">
                                      <span>ثبت‌کننده</span>
                                      <span>{personName(state, item.by)}</span>
                                    </div>
                                  )}
                                  <div className="row">
                                    <span>نوع تقسیم</span>
                                    <span>{item.custom ? "دلخواه" : "مساوی"}</span>
                                  </div>
                                  <div className="row">
                                    <span>{shareRefName}</span>
                                    <span>{formatMoney(item.shares?.[shareRefId] || 0)}</span>
                                  </div>
                                  <div className="row">
                                    <span>تأثیر روی وضع شما</span>
                                    <span>
                                      <BalanceSpan
                                        value={
                                          (item.payer === shareRefId
                                            ? Object.values(item.shares || {}).reduce(
                                                (a, b) => a + Number(b || 0),
                                                0,
                                              ) || item.amount
                                            : 0) - (item.shares?.[shareRefId] || 0)
                                        }
                                      />
                                    </span>
                                  </div>
                                  <div className="lab">سهم هر نفر:</div>
                                  {Object.entries(item.shares || {}).map(([pid, val]) => (
                                    <div className="row" key={pid}>
                                      <span>{personName(state, pid)}</span>
                                      <span>{formatMoney(Number(val))}</span>
                                    </div>
                                  ))}
                                </>
                              )}

                              {editable && (
                                <div style={{ marginTop: 8, display: "flex", gap: 6 }}>
                                  {!isPay && (
                                    <button
                                      type="button"
                                      className="g"
                                      data-edit={item.id}
                                      onClick={() =>
                                        setExpenseForm({ open: true, editing: item as ExpenseDoc })
                                      }
                                    >
                                      ✏️ ویرایش
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="g"
                                    data-del={item.id}
                                    onClick={() =>
                                      setConfirmState({
                                        title: isPay
                                          ? "حذف این پرداخت؟"
                                          : `حذف «${(item as ExpenseDoc).title}»؟`,
                                        message:
                                          "تا ۷ روز در «تاریخچه» می‌ماند و می‌توانید برگردانیدش.",
                                        confirmLabel: "آره، حذف کن",
                                        action: async () => {
                                          await actions.softDelete(gid, item, true, meLedger);
                                          setOpenRowId(null);
                                        },
                                      })
                                    }
                                  >
                                    {isPay ? "حذف این پرداخت" : "حذف این هزینه"}
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="dg-exp-empty">
                      <b>
                        {expFilter === "paid"
                          ? "پرداختی از طرف شما ثبت نشده"
                          : expFilter === "share"
                            ? "برای این عضو هزینه‌ای ثبت نشده"
                            : "هنوز هزینه‌ای ثبت نشده"}
                      </b>
                      <span>با دکمهٔ «ثبت هزینه جدید» اولین هزینه را اضافه کنید.</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {isActiveMember && (
        <button
          type="button"
          id="fab"
          aria-label="ثبت هزینه جدید"
          onClick={() => setExpenseForm({ open: true })}
        >
          <PlusFabIcon />
          ثبت هزینه جدید
        </button>
      )}

      {menuOpen && (
        <GroupContextSheet
          groupName={state.name}
          inviteCode={state.vc}
          isAdmin={isAdmin}
          fromList={false}
          onShareInvite={() => {
            setMenuOpen(false);
            setInviteOpen(true);
          }}
          onRenameGroup={() => {
            setMenuOpen(false);
            setRenameOpen(true);
          }}
          onHistory={() => {
            setMenuOpen(false);
            setHistoryOpen(true);
          }}
          onExportImage={() => {
            setMenuOpen(false);
            if (!meLedger) {
              notify("برای گرفتن خروجی، اول نام خودتان را در «اعضا» انتخاب کنید.");
              return;
            }
            if (!expsVisible.length) {
              notify("هنوز هزینه‌ای برای خروجی گرفتن نیست.");
              return;
            }
            setExportOpen(true);
          }}
          onDeleteOrLeave={() => {
            setMenuOpen(false);
            setConfirmState({
              title: isAdmin ? `حذف گروه «${state.name}»؟` : `ترک گروه «${state.name}»؟`,
              message: isAdmin
                ? "اطلاعات گروه برای همه‌ی اعضا پاک می‌شود و برگشت ندارد."
                : "فقط از لیست گروه‌های شما حذف می‌شود.",
              confirmLabel: isAdmin ? "آره، حذف کن" : "آره، ترک کن",
              action: async () => {
                if (isAdmin) await actions.deleteGroup(membership);
                else await actions.leaveGroup(membership);
                onLeaveOrDeleteDone();
              },
            });
          }}
          onClose={() => setMenuOpen(false)}
        />
      )}

      {inviteOpen && state.vc && (
        <ShareInviteSheet
          groupName={state.name}
          inviteCode={state.vc}
          onClose={() => setInviteOpen(false)}
        />
      )}

      {renameOpen && (
        <RenameGroupSheet
          currentName={state.name}
          onSave={async (newName) => {
            await actions.renameGroup(gid, state.metaId, membership._d, newName);
            notify("نام گروه تغییر کرد.");
          }}
          onClose={() => setRenameOpen(false)}
        />
      )}

      {historyOpen && (
        <HistoryModal
          state={state}
          me={meLedger}
          isAdmin={isAdmin}
          onClose={() => setHistoryOpen(false)}
          onRestore={async (doc) => {
            await actions.softDelete(gid, doc, false, meLedger);
            notify("بازگردانی شد ✓");
          }}
        />
      )}

      {exportOpen && (
        <ExportReportModal
          state={state}
          me={meLedger}
          onClose={() => setExportOpen(false)}
          notify={notify}
        />
      )}

      {isAdmin && !state.locked && managingPerson && (
        <ManageMemberSheet
          state={state}
          person={managingPerson}
          claimed={Boolean(state.claims[managingPerson.id])}
          onRequestRelease={() => requestRelease(managingPerson)}
          onRename={async (name) => {
            await actions.updatePerson(gid, managingPerson, { name });
            notify("نام عضو تغییر کرد.");
          }}
          onRequestRemove={() => {
            const target = managingPerson;
            setManagingPerson(null);
            setConfirmState({
              title: "حذف این عضو؟",
              message: `«${target.name}» از فهرست اعضا و هزینه‌های جدید کنار می‌رود. هزینه‌ها، پرداخت‌ها و مانده‌حساب قبلی او حفظ می‌شوند.`,
              confirmLabel: "حذف عضو",
              action: async () => {
                await actions.updatePerson(gid, target, { retire: true });
                notify("عضو از فهرست فعال حذف شد.");
              },
            });
          }}
          onClose={() => setManagingPerson(null)}
        />
      )}

      {declareSettlement && (
        <DeclarePaymentSheet
          settlement={declareSettlement}
          fromName={personName(state, declareSettlement.from)}
          toName={personName(state, declareSettlement.to)}
          onSubmit={async (receipt) => {
            await actions.recordPayment(
              gid,
              {
                from: declareSettlement.from,
                to: declareSettlement.to,
                amount: declareSettlement.amount,
                receipt,
              },
              validMe,
              state.payRequests,
            );
            notify("درخواست تأیید به دریافت‌کننده ارسال شد.");
          }}
          onClose={() => setDeclareSettlement(null)}
        />
      )}

      {actionSheetDoc && (
        <ExpenseActionSheet
          doc={actionSheetDoc}
          onEdit={
            actionSheetDoc.t === "exp"
              ? () => {
                  const exp = actionSheetDoc as ExpenseDoc;
                  setActionSheetDoc(null);
                  setExpenseForm({ open: true, editing: exp });
                }
              : undefined
          }
          onDelete={() => {
            const target = actionSheetDoc;
            setActionSheetDoc(null);
            setConfirmState({
              title: target.t === "pay" ? "حذف این پرداخت؟" : `حذف «${target.title}»؟`,
              confirmLabel: "آره، حذف کن",
              action: async () => {
                await actions.softDelete(gid, target, true, meLedger);
                setOpenRowId(null);
              },
            });
          }}
          onClose={() => setActionSheetDoc(null)}
        />
      )}

      {confirmState && (
        <ConfirmDialog
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          positive={confirmState.positive}
          busy={confirmBusy}
          onConfirm={async () => {
            setConfirmBusy(true);
            try {
              await confirmState.action();
              setConfirmState(null);
            } catch (err) {
              notify(errorMessage(err));
            } finally {
              setConfirmBusy(false);
            }
          }}
          onClose={() => setConfirmState(null)}
        />
      )}
    </>
  );
}
