"use client";
/* eslint-disable @next/next/no-img-element -- پیش‌نمایش فیش محلی */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { getUserId, isValidUserId, restoreUserId } from "@/lib/dong/client";
import {
  cleanName,
  errorMessage,
  formatMoney,
  formatNumber,
  normalizeName,
  relativeTime,
  toEnglishDigits,
  toPersianDigits,
} from "@/lib/dong/format";
import type { DongNotification } from "@/lib/dong/notifications";
import type { Friend, MembershipDoc, PaymentDoc, ThemeMode } from "@/lib/dong/types";
import { PencilIcon, Sheet } from "./Common";

export type GroupModalMode =
  | { mode: "create" }
  | { mode: "join"; initialCode?: string; fromQr?: boolean };

export function CreateJoinGroupSheet({
  config,
  savedName,
  friends,
  onClose,
  onCreate,
  onJoin,
}: {
  config: GroupModalMode;
  savedName: string;
  friends: Friend[];
  onClose: () => void;
  onCreate: (input: { name: string; myName: string; members: string[] }) => Promise<void>;
  onJoin: (code: string, fromQr?: boolean) => Promise<void>;
}) {
  const isCreate = config.mode === "create";
  const [groupName, setGroupName] = useState("");
  const [myName, setMyName] = useState(savedName);
  const [memInput, setMemInput] = useState("");
  const [extraMembers, setExtraMembers] = useState<string[]>([]);
  const [code, setCode] = useState(
    config.mode === "join" && config.initialCode ? toPersianDigits(config.initialCode) : "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const addMemberName = (raw: string) => {
    const cleaned = cleanName(raw);
    const key = normalizeName(cleaned);
    if (!key) return;
    if (cleaned.length > 30) {
      setError("نام عضو را حداکثر ۳۰ نویسه بنویسید.");
      return;
    }
    if (
      key === normalizeName(myName) ||
      extraMembers.some((m) => normalizeName(m) === key)
    ) {
      setError("این نام قبلاً اضافه شده است.");
      return;
    }
    setError("");
    setExtraMembers((prev) => [...prev, cleaned]);
    setMemInput("");
  };

  async function handleSubmit() {
    if (busy) return;
    setError("");
    if (isCreate) {
      if (!groupName.trim()) return setError("نام گروه را بنویسید.");
      if (!myName.trim() && !savedName.trim()) return setError("نام خودتان را بنویسید.");
      setBusy(true);
      try {
        await onCreate({
          name: groupName.trim(),
          myName: myName.trim() || savedName.trim(),
          members: extraMembers,
        });
        onClose();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(false);
      }
    } else {
      const digits = toEnglishDigits(code).replace(/\D/g, "");
      if (digits.length !== 4) return setError("کد باید ۴ رقم باشد.");
      setBusy(true);
      try {
        await onJoin(digits, config.mode === "join" ? config.fromQr : false);
        onClose();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(false);
      }
    }
  }

  const myKey = normalizeName(myName);
  const addedKeys = new Set(extraMembers.map((m) => normalizeName(m)));
  const pickableFriends = friends.filter((f) => normalizeName(f.name) !== myKey);

  return (
    <Sheet title={isCreate ? "ساخت گروه جدید" : "ورود با کد دعوت"} centered onClose={busy ? () => undefined : onClose}>
      {isCreate ? (
        <>
          <input
            type="text"
            id="gn"
            maxLength={40}
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSubmit();
            }}
            placeholder="نام گروه (مثلاً سفر شمال)"
            autoFocus
          />
          <input
            type="text"
            id="gme"
            maxLength={30}
            value={myName}
            onChange={(e) => setMyName(e.target.value)}
            placeholder="نام شما (مثلاً علی)"
          />
          <div className="s" style={{ textAlign: "center", margin: "-4px 2px 8px" }}>
            نام شما به‌عنوان اولین عضو گروه اضافه می‌شود.
          </div>

          <div className="dg-ng-mems">
            <div className="lab">اعضای دیگر گروه (اختیاری)</div>
            <div className="r" style={{ marginBottom: 6 }}>
              <input
                type="text"
                id="gAddMemIn"
                maxLength={30}
                autoComplete="off"
                value={memInput}
                onChange={(e) => setMemInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addMemberName(memInput);
                  }
                }}
                placeholder="نام عضو جدید"
              />
              <button type="button" id="gAddMemBtn" onClick={() => addMemberName(memInput)}>
                + افزودن
              </button>
            </div>

            {extraMembers.length > 0 && (
              <div className="chips" id="gNewMems">
                {extraMembers.map((m, idx) => (
                  <button
                    key={`${m}-${idx}`}
                    type="button"
                    className="chip on dg-ng-chip"
                    aria-label={`حذف ${m}`}
                    onClick={() => setExtraMembers((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    {m} <span>×</span>
                  </button>
                ))}
              </div>
            )}

            {pickableFriends.length > 0 && (
              <div id="gFriendPickWrap">
                <div className="lab">انتخاب از دوستان من:</div>
                <div className="chips" id="gFriendPick">
                  {pickableFriends.map((f) => {
                    const selected = addedKeys.has(normalizeName(f.name));
                    return (
                      <button
                        key={f.id}
                        type="button"
                        className={`chip${selected ? " on" : ""}`}
                        onClick={() => {
                          const fKey = normalizeName(f.name);
                          if (selected) {
                            setExtraMembers((prev) => prev.filter((x) => normalizeName(x) !== fKey));
                          } else {
                            addMemberName(f.name);
                          }
                        }}
                      >
                        {selected ? "✓ " : "+ "}
                        {f.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <input
          type="text"
          id="jc"
          dir="ltr"
          inputMode="numeric"
          maxLength={4}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSubmit();
          }}
          placeholder="کد ۴ رقمی گروه"
          style={{ textAlign: "center", letterSpacing: 4, fontWeight: 700, fontSize: 17 }}
          autoFocus
        />
      )}

      <button
        type="button"
        className="sb primary"
        id={isCreate ? "g1" : "g3"}
        disabled={busy}
        onClick={handleSubmit}
      >
        {busy ? (isCreate ? "در حال ساخت…" : "…") : isCreate ? "ساخت گروه" : "ورود به گروه"}
      </button>

      <div className="s err" style={{ textAlign: "center" }}>
        {error}
      </div>

      <button type="button" className="sb" id="sx" disabled={busy} onClick={onClose}>
        انصراف
      </button>
    </Sheet>
  );
}

export function FriendsSheet({
  friends,
  onAdd,
  onRename,
  onRemove,
  onClose,
}: {
  friends: Friend[];
  onAdd: (name: string) => { added: boolean; err?: string };
  onRename: (id: string, name: string) => { ok: boolean; err?: string };
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editVal, setEditVal] = useState("");
  const [error, setError] = useState("");

  function submitNew(e: FormEvent) {
    e.preventDefault();
    const res = onAdd(input);
    if (!res.added) {
      setError(res.err || "");
      return;
    }
    setError("");
    setInput("");
  }

  return (
    <Sheet title="دوستان من" onClose={onClose}>
      <p className="s dg-note" style={{ marginTop: 0 }}>
        هم‌گروهی‌هایتان خودکار به این فهرست اضافه می‌شوند تا در گروه‌های بعدی بتوانید آن‌ها را سریع
        انتخاب کنید.
      </p>
      <form id="dgFrForm" className="r" style={{ marginBottom: 6 }} onSubmit={submitNew}>
        <input
          type="text"
          id="dgFrIn"
          maxLength={30}
          autoComplete="off"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="نام دوست جدید"
        />
        <button type="submit" id="dgFrAdd">
          افزودن
        </button>
      </form>
      <div className="s err" id="dgFrErr" style={{ marginBottom: 8 }}>
        {error}
      </div>

      <div id="dgFrList" className="dg-fr-list">
        {friends.length ? (
          friends.map((f) =>
            editingId === f.id ? (
              <form
                key={f.id}
                className="dg-fr-row is-edit"
                onSubmit={(e) => {
                  e.preventDefault();
                  const res = onRename(f.id, editVal);
                  if (!res.ok) {
                    setError(res.err || "");
                    return;
                  }
                  setError("");
                  setEditingId(null);
                }}
              >
                <input
                  type="text"
                  maxLength={30}
                  value={editVal}
                  onChange={(e) => setEditVal(e.target.value)}
                  autoComplete="off"
                  autoFocus
                />
                <button type="submit" className="dg-fr-save">
                  ذخیره
                </button>
                <button
                  type="button"
                  className="g dg-fr-cancel"
                  onClick={() => {
                    setError("");
                    setEditingId(null);
                  }}
                >
                  لغو
                </button>
              </form>
            ) : (
              <div className="dg-fr-row" key={f.id}>
                <span className="dg-fr-name">👤 {f.name}</span>
                <span className="dg-fr-acts">
                  <button
                    type="button"
                    className="icon-btn dg-fr-edit"
                    aria-label={`ویرایش ${f.name}`}
                    onClick={() => {
                      setError("");
                      setEditingId(f.id);
                      setEditVal(f.name);
                    }}
                  >
                    <PencilIcon />
                  </button>
                  <button
                    type="button"
                    className="icon-btn dg-fr-del"
                    aria-label={`حذف ${f.name}`}
                    onClick={() => {
                      setError("");
                      onRemove(f.id);
                    }}
                  >
                    ×
                  </button>
                </span>
              </div>
            ),
          )
        ) : (
          <div className="dg-fr-empty">هنوز دوستی ذخیره نشده است.</div>
        )}
      </div>

      <button type="button" className="sb" id="sx" onClick={onClose}>
        بستن
      </button>
    </Sheet>
  );
}

export function IdentityRecoverySheet({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [myCode, setMyCode] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setMyCode(getUserId()), 0);
    return () => clearTimeout(timer);
  }, []);

  const pretty = myCode.replace(/(.{4})/g, "$1 ").trim();

  async function copyMine() {
    try {
      await navigator.clipboard.writeText(myCode);
      setNotice("کد بازیابی کپی شد. آن را جای امنی نگه دارید.");
    } catch {
      setRevealed(true);
      setNotice("کپی خودکار ممکن نشد؛ کد را انتخاب و کپی کنید.");
    }
  }

  function submitRestore() {
    setError("");
    const normalized = code.replace(/[\s\-_]/g, "").toLowerCase();
    if (!isValidUserId(normalized)) {
      setError("کد بازیابی معتبر نیست. باید ۳۲ کاراکتر (عدد و حروف a تا f) باشد.");
      return;
    }
    if (normalized === myCode) {
      setError("این همان هویت فعلی همین دستگاه است.");
      return;
    }
    setConfirming(true);
  }

  function doRestore() {
    if (restoreUserId(code)) window.location.reload();
  }

  return (
    <Sheet title="هویت و بازیابی" onClose={onClose}>
      <p className="s dg-note" style={{ marginTop: 0 }}>
        نام‌هایی که در گروه‌ها انتخاب می‌کنید به «هویت این دستگاه» وصل می‌شوند. اگر گوشی‌تان را عوض
        کنید یا اطلاعات مرورگر پاک شود، با وارد کردن همین کد در دستگاه جدید، همهٔ گروه‌ها و نام‌های
        انتخاب‌شده‌تان برمی‌گردد.
      </p>

      <div className="lab">کد بازیابی این دستگاه</div>
      <div
        dir="ltr"
        className="scn-pw"
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8, userSelect: "all", wordBreak: "break-all" }}
      >
        <span>{revealed ? pretty : "•••• •••• •••• •••• •••• •••• •••• ••••"}</span>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="sb" style={{ marginTop: 0, flex: 1 }} onClick={() => setRevealed((v) => !v)}>
          {revealed ? "پنهان کردن" : "نمایش کد"}
        </button>
        <button type="button" className="sb primary" style={{ marginTop: 0, flex: 1 }} onClick={copyMine} disabled={!myCode}>
          کپی کد
        </button>
      </div>
      <p className="s dg-note">این کد مثل رمز عبور است؛ آن را برای کسی نفرستید و فقط برای خودتان نگه دارید.</p>
      {notice && <p className="s dg-note" style={{ color: "var(--ok)" }}>{notice}</p>}

      <div className="lab" style={{ marginTop: 14 }}>بازیابی در دستگاه جدید</div>
      {confirming ? (
        <>
          <p className="s dg-note">
            با این کار هویتِ همین دستگاه با هویت واردشده جایگزین می‌شود و صفحه دوباره بارگذاری
            می‌شود. ادامه می‌دهید؟
          </p>
          <button type="button" className="sb primary" onClick={doRestore}>
            بله، بازیابی کن
          </button>
          <button type="button" className="sb" onClick={() => setConfirming(false)}>
            انصراف
          </button>
        </>
      ) : (
        <>
          <input
            type="text"
            className="scn-pw"
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="کد بازیابی را اینجا بچسبانید"
            autoComplete="off"
            style={{ marginBottom: 8 }}
          />
          <button type="button" className="sb primary" onClick={submitRestore} disabled={!code.trim()}>
            بازیابی هویت
          </button>
        </>
      )}
      <div className="s err" style={{ textAlign: "center" }}>{error}</div>

      <button type="button" className="sb" id="sx" onClick={onClose}>
        بستن
      </button>
    </Sheet>
  );
}

export function SettingsSheet({
  theme,
  onThemeChange,
  onInstall,
  installAvailable,
  installed,
  onShareApp,
  onOpenRecovery,
  onClose,
}: {
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onInstall: () => void;
  installAvailable: boolean;
  installed: boolean;
  onShareApp: () => void;
  onOpenRecovery: () => void;
  onClose: () => void;
}) {
  const options: Array<[ThemeMode, string, string]> = [
    ["system", "سیستم", "هماهنگ با تنظیمات دستگاه"],
    ["light", "روشن", "نمای روشن"],
    ["dark", "تاریک", "نمای تاریک"],
  ];

  return (
    <Sheet title="تنظیمات" onClose={onClose}>
      <div className="lab">حالت نمایش</div>
      <div className="dg-theme-options">
        {options.map(([mode, label, desc]) => {
          const active = theme === mode;
          return (
            <button
              key={mode}
              className={`dg-theme-option${active ? " on" : ""}`}
              type="button"
              aria-pressed={active}
              onClick={() => onThemeChange(mode)}
            >
              <span>
                <b>{label}</b>
                <small>{desc}</small>
              </span>
              <span className="dg-theme-check" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className="sb primary"
        id="dgInstallApp"
        disabled={installed}
        onClick={onInstall}
      >
        {installed ? "دونگ نصب شده است" : "نصب دونگ روی گوشی"}
      </button>
      <p className="s dg-note" id="dgInstallHint">
        {installed
          ? "نسخهٔ نصب‌شده در فهرست برنامه‌های گوشی شماست."
          : installAvailable
            ? "برای نصب نسخهٔ مستقل، دکمه را بزنید."
            : "اگر دکمهٔ نصب فعال نبود، از منوی مرورگر گزینهٔ «نصب برنامه» را انتخاب کنید."}
      </p>

      <button type="button" className="sb" id="dgSettingsRecovery" onClick={onOpenRecovery}>
        🔑 هویت و بازیابی (تعویض گوشی)
      </button>
      <button type="button" className="sb" id="dgSettingsShare" onClick={onShareApp}>
        اشتراک‌گذاری دونگ
      </button>
      <button type="button" className="sb" id="sx" onClick={onClose}>
        بستن
      </button>
    </Sheet>
  );
}

export function InstallGuideSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="نصب دونگ روی گوشی" onClose={onClose}>
      <div className="s dg-note">
        در کروم اندروید: منوی سه‌نقطه ⋮ ← <b>نصب برنامه</b>.
        <br />
        اگر فقط «افزودن به صفحهٔ اصلی» می‌بینید، یک میان‌بر ساخته می‌شود؛ ابتدا میان‌بر قبلی را حذف
        کنید و دوباره تلاش کنید.
      </div>
      <button className="sb primary" id="sx" type="button" onClick={onClose}>
        متوجه شدم
      </button>
    </Sheet>
  );
}

export function GroupsGearSheet({
  theme,
  unreadCount,
  onOpenNotifications,
  onOpenSettings,
  onShareApp,
  onOpenHelp,
  onClose,
}: {
  theme: ThemeMode;
  unreadCount: number;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  onShareApp: () => void;
  onOpenHelp: () => void;
  onClose: () => void;
}) {
  const themeLabel = theme === "dark" ? "شب" : theme === "light" ? "روز" : "سیستم";
  return (
    <Sheet title="تنظیمات و گزینه‌ها" onClose={onClose}>
      <div className="dg-groups-menu">
        <button type="button" className="sb dg-menu-row" onClick={onOpenNotifications}>
          <span aria-hidden="true">🔔</span>
          <span>اعلان‌ها</span>
          <span className="dg-notif-badge dg-menu-badge" hidden={unreadCount === 0}>
            {unreadCount > 0 ? formatNumber(unreadCount) : ""}
          </span>
          <span aria-hidden="true">‹</span>
        </button>
        <button type="button" className="sb dg-menu-row" onClick={onOpenSettings}>
          <span aria-hidden="true">🎨</span>
          <span>حالت نمایش</span>
          <span className="dg-menu-value">{themeLabel}</span>
          <span aria-hidden="true">‹</span>
        </button>
        <button type="button" className="sb dg-menu-row" onClick={onShareApp}>
          <span aria-hidden="true">📤</span>
          <span>اشتراک‌گذاری اپ</span>
          <span aria-hidden="true">‹</span>
        </button>
        <button type="button" className="sb dg-menu-row" onClick={onOpenHelp}>
          <span aria-hidden="true">📖</span>
          <span>راهنما</span>
          <span aria-hidden="true">‹</span>
        </button>
      </div>
      <button type="button" className="sb" id="sx" onClick={onClose}>
        بستن
      </button>
    </Sheet>
  );
}

export function HelpSheet({ onClose }: { onClose: () => void }) {
  const sections: Array<[string, Array<[string, string]>]> = [
    [
      "گروه‌ها و دوستان",
      [
        [
          "ساخت گروه و دعوت",
          "از صفحهٔ اصلی به «گروه‌های من» بروید. گروه بسازید یا با کد دعوت وارد شوید. برای دعوت، در منوی سه‌نقطهٔ گروه «ارسال دعوت به گروه» را بزنید تا لینک و QR را بفرستید.",
        ],
        [
          "ویرایش نام و اعضای گروه",
          "ادمین از منوی سه‌نقطهٔ داخل گروه یا کنار آن در فهرست، گزینهٔ «ویرایش نام گروه» را دارد. برای تغییر فهرست اعضا، دکمهٔ «اعضا» را بزنید و روی «ویرایش» بزنید. در همان حالت با زدن روی نام هر عضو می‌توانید او را ویرایش، حذف یا (اگر گوشی‌اش عوض شده) «آزاد» کنید تا دوباره بتواند نام خودش را انتخاب کند.",
        ],
        [
          "دوستان من",
          "نام خودتان را در بخش اعضا انتخاب کنید. هم‌گروهی‌ها پس از همگام‌سازی خودکار در «دوستان من» ذخیره می‌شوند. هنگام ساخت گروه یا افزودن عضو، می‌توانید نامشان را از فهرست دوستان انتخاب کنید.",
        ],
      ],
    ],
    [
      "هزینه‌ها و تسویه",
      [
        [
          "ثبت هزینه",
          "عنوان، مبلغ، تاریخ، پرداخت‌کننده و افراد سهیم را مشخص کنید. سهم‌ها می‌توانند مساوی یا دلخواه باشند. برای هزینهٔ محرمانه، کلید همان هزینه را روشن کنید.",
        ],
        [
          "اسکن فاکتور",
          "در فرم هزینه روی «اسکن فاکتور» بزنید. عکس یا متن فاکتور را وارد کنید و مبلغ و اقلام خوانده‌شده را پیش از ثبت بررسی کنید.",
        ],
        [
          "فیلتر و جزئیات هزینه‌ها",
          "در تب «هزینه‌ها» بین «همه»، «پرداخت من» و هزینه‌های عضو انتخابی جابه‌جا شوید. لمس کوتاه جزئیات را باز می‌کند. ادمین یا ثبت‌کننده با نگه داشتن روی هزینه می‌تواند آن را ویرایش یا حذف کند.",
        ],
        [
          "اعلام پرداخت و تأیید دریافت",
          "در «پیشنهاد پرداخت»، پرداخت‌کننده می‌تواند پرداخت را همراه با عکس فیش اختیاری اعلام کند. درخواست هنگام ورود دریافت‌کننده نمایش داده می‌شود و فقط پس از تأیید او روی مانده‌حساب اثر می‌گذارد.",
        ],
      ],
    ],
    [
      "اعلان‌ها و گزارش",
      [
        [
          "زنگ اعلان و تنظیمات",
          "زنگ بالای صفحه را بزنید تا اعلان‌ها و درخواست‌های تأیید را ببینید. حالت روشن، تاریک یا هماهنگ با دستگاه در «تنظیمات» قابل تغییر است.",
        ],
        [
          "نصب روی گوشی",
          "در «تنظیمات» دکمهٔ «نصب دونگ روی گوشی» را بزنید تا دیالوگ رسمی نصب باز شود. در کروم اندروید می‌توانید از منوی سه‌نقطه هم گزینهٔ «نصب برنامه» را انتخاب کنید.",
        ],
        [
          "تاریخچه",
          "از منوی سه‌نقطهٔ گروه، «تاریخچه» را باز کنید. هزینه‌ها و پرداخت‌های حذف‌شده تا ۷ روز قابل بازگردانی‌اند.",
        ],
        [
          "تصویر خروجی",
          "از «خروجی تصویر» گزارش هزینه‌ها و تسویه را بسازید. با انتخاب همهٔ هزینه‌ها، گزارش با تب تسویه هم‌خوان است.",
        ],
      ],
    ],
  ];

  let stepNum = 0;
  return (
    <Sheet title="راهنمای دونگ" onClose={onClose}>
      {sections.map(([secTitle, items]) => (
        <div key={secTitle}>
          <div className="hlp-sec">{secTitle}</div>
          {items.map(([title, desc]) => {
            stepNum += 1;
            return (
              <div className="hlp-step" key={title}>
                <span className="hlp-n">{formatNumber(stepNum)}</span>
                <div>
                  <b>{title}</b>
                  <p>{desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      ))}
      <button className="sb primary" id="sx" type="button" onClick={onClose}>
        متوجه شدم
      </button>
    </Sheet>
  );
}

export function NotificationsSheet({
  notifications,
  unseenKeys,
  onMarkAllSeen,
  onSelectNotification,
  onClose,
}: {
  notifications: DongNotification[];
  unseenKeys: Set<string>;
  onMarkAllSeen: () => void;
  onSelectNotification: (item: DongNotification) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onMarkAllSeen();
    }, 300);
    return () => clearTimeout(timer);
  }, [onMarkAllSeen]);

  return (
    <Sheet title="اعلان‌ها" onClose={onClose}>
      <div className="dg-notif-intro">
        تغییرات جدید گروه‌های شما در این بخش نمایش داده می‌شود. با انتخاب هر مورد، جزئیات آن را
        می‌بینید.
      </div>
      <div className="dg-notif-list">
        {notifications.length ? (
          notifications.slice(0, 60).map((item) => {
            const isNew = unseenKeys.has(`${item.id}:${item.gid}`);
            return (
              <button
                key={`${item.gid}-${item.id}`}
                type="button"
                className={`dg-notif-item${isNew ? " is-new" : ""}`}
                onClick={() => onSelectNotification(item)}
              >
                <span className="dg-notif-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="dg-notif-main">
                  <span className="dg-notif-top">
                    <b>{item.title}</b>
                    <time>{relativeTime(item.ts)}</time>
                  </span>
                  <span className="dg-notif-meta">
                    <span className="dg-notif-group">{item.groupName}</span>
                    <span>{item.kind}</span>
                    <span>·</span>
                    <span>{item.meta || item.actor}</span>
                  </span>
                  {item.amount ? (
                    <span className="dg-notif-amount">{formatMoney(item.amount)}</span>
                  ) : null}
                </span>
                {isNew ? <span className="dg-notif-dot" aria-label="جدید" /> : null}
              </button>
            );
          })
        ) : (
          <div className="dg-notif-empty">
            <span aria-hidden="true">🔔</span>
            <b>هنوز اعلانی ندارید</b>
            <small>با ثبت اولین تغییر در گروه‌ها، اعلان‌ها اینجا نمایش داده می‌شوند.</small>
          </div>
        )}
      </div>
      <button type="button" className="sb" id="sx" onClick={onClose}>
        بستن
      </button>
    </Sheet>
  );
}

export function ShareInviteSheet({
  groupName,
  inviteCode,
  onClose,
}: {
  groupName?: string;
  inviteCode?: string;
  onClose: () => void;
}) {
  const isGroup = Boolean(inviteCode);
  const [shareUrl, setShareUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [canShareFile, setCanShareFile] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [status, setStatus] = useState("");
  const [showLinkInput, setShowLinkInput] = useState(false);
  const qrWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const url = new URL(window.location.pathname, window.location.origin);
      if (inviteCode) url.searchParams.set("join", inviteCode);
      setShareUrl(url.href);
    }, 0);
    return () => clearTimeout(timer);
  }, [inviteCode]);

  useEffect(() => {
    if (!shareUrl) return;
    const timer = setTimeout(() => {
      const canvas = qrWrapRef.current?.querySelector("canvas");
      if (!canvas) return;
      try {
        const dataUrl = canvas.toDataURL("image/png");
        setQrDataUrl(dataUrl);
        if (typeof File === "function" && typeof navigator.share === "function" && navigator.canShare) {
          const bin = Uint8Array.from(atob(dataUrl.split(",")[1]), (c) => c.charCodeAt(0));
          const file = new File([bin], inviteCode ? `dong-invite-${inviteCode}.png` : "dong-app.png", {
            type: "image/png",
          });
          setCanShareFile(navigator.canShare({ files: [file] }));
        }
      } catch {
        // ignore canvas errors
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [inviteCode, shareUrl]);

  const title = isGroup ? `دعوت به گروه «${groupName || "گروه"}» در دونگ` : "اشتراک‌گذاری دونگ";
  const shareText = isGroup
    ? `به گروه «${groupName || "گروه"}» در دونگ بپیوندید.\nکد دعوت: ${inviteCode}\n${shareUrl}`
    : `برای تقسیم هزینه‌های گروهی از دونگ استفاده کنید:\n${shareUrl}`;
  const fileName = inviteCode ? `dong-invite-${inviteCode}.png` : "dong-app.png";

  async function copyText(val: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(val);
      return true;
    } catch {
      return false;
    }
  }

  return (
    <Sheet title={title} hideTitle onClose={onClose}>
      <div className="dg-qr-preview" id="dgQrPreview" ref={qrWrapRef}>
        {shareUrl && (
          <QRCodeCanvas
            value={shareUrl}
            size={260}
            level="M"
            marginSize={3}
            bgColor="#ffffff"
            fgColor="#000000"
            style={{ width: "min(290px, 100%)", height: "auto", borderRadius: 12, border: "1px solid var(--bd)" }}
          />
        )}
      </div>

      {isGroup && inviteCode && (
        <button
          className={`sb dg-code${codeCopied ? " done" : ""}`}
          id="dgCode"
          type="button"
          onClick={async () => {
            const ok = await copyText(inviteCode);
            setCodeCopied(ok);
            if (ok) setTimeout(() => setCodeCopied(false), 1200);
          }}
        >
          {codeCopied ? (
            "کپی شد ✓"
          ) : (
            <>
              <span>شناسه گروه:</span> <bdi dir="ltr">{inviteCode}</bdi>
            </>
          )}
        </button>
      )}

      {showLinkInput && (
        <input
          className="dg-share-link"
          type="text"
          dir="ltr"
          readOnly
          value={shareUrl}
          onClick={(e) => e.currentTarget.select()}
        />
      )}

      {canShareFile && qrDataUrl && (
        <button
          className="sb primary"
          type="button"
          id="dgSendPng"
          onClick={async () => {
            try {
              const bin = Uint8Array.from(atob(qrDataUrl.split(",")[1]), (c) => c.charCodeAt(0));
              const file = new File([bin], fileName, { type: "image/png" });
              await navigator.share({ title, text: shareText, files: [file] });
            } catch (err) {
              if (!(err instanceof DOMException && err.name === "AbortError")) {
                setStatus("ارسال مستقیم فایل ممکن نشد. تصویر QR را ذخیره کنید و همراه متن کپی‌شده بفرستید.");
              }
            }
          }}
        >
          {isGroup ? "ارسال دعوت" : "اشتراک‌گذاری"}
        </button>
      )}

      <div className="dg-share-actions">
        {qrDataUrl && (
          <a className="sb" id="dgDownload" href={qrDataUrl} download={fileName}>
            ذخیره تصویر QR
          </a>
        )}
        <button
          className="sb"
          id="dgCopyInvite"
          type="button"
          onClick={async () => {
            const ok = await copyText(isGroup ? shareText : shareUrl);
            if (ok) {
              setStatus(isGroup ? "متن دعوت و لینک کپی شد." : "لینک اپ کپی شد.");
            } else {
              setShowLinkInput(true);
              setStatus("کپی خودکار ممکن نشد؛ لینک را انتخاب و کپی کنید.");
            }
          }}
        >
          {isGroup ? "کپی متن دعوت" : "کپی لینک اپ"}
        </button>
      </div>

      <p className="s dg-note" role="status" aria-live="polite">
        {status}
      </p>
      <button className="sb" type="button" id="sx" onClick={onClose}>
        بستن
      </button>
    </Sheet>
  );
}

export function PaymentReviewSheet({
  requests,
  onDecide,
  onClose,
}: {
  requests: DongNotification[];
  onDecide: (
    gid: string,
    payment: PaymentDoc,
    decision: "approved" | "rejected",
    me: string | null,
  ) => Promise<void>;
  onClose: () => void;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  if (!requests.length) return null;

  return (
    <Sheet title="تأیید دریافت پرداخت" onClose={onClose}>
      <div className="dg-pay-requests dg-pay-review">
        {requests.map((item) => {
          const req = item.request;
          if (!req) return null;
          const key = `${item.gid}/${req.id}`;
          return (
            <div className="dg-pay-request" key={key}>
              <div className="dg-pay-request-info">
                <b>{item.title}</b>
                <span>{formatMoney(req.amount)}</span>
                <small>
                  {item.groupName} · {toPersianDigits(req.date || "")}
                </small>
                <small>آیا این مبلغ را دریافت کرده‌اید؟</small>
              </div>
              {req.receipt && (
                <details className="dg-pay-proof">
                  <summary>مشاهده فیش واریز</summary>
                  <img src={req.receipt} alt="عکس فیش واریز" loading="lazy" />
                </details>
              )}
              <div className="dg-pay-request-actions">
                <button
                  type="button"
                  disabled={busyKey === key}
                  onClick={async () => {
                    setBusyKey(key);
                    try {
                      await onDecide(item.gid, req, "approved", item.membership.me || null);
                    } finally {
                      setBusyKey(null);
                    }
                  }}
                >
                  تأیید دریافت
                </button>
                <button
                  type="button"
                  className="dg-pay-reject"
                  disabled={busyKey === key}
                  onClick={async () => {
                    setBusyKey(key);
                    try {
                      await onDecide(item.gid, req, "rejected", item.membership.me || null);
                    } finally {
                      setBusyKey(null);
                    }
                  }}
                >
                  رد درخواست
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <button type="button" className="sb" id="sx" onClick={onClose}>
        بعداً
      </button>
    </Sheet>
  );
}
