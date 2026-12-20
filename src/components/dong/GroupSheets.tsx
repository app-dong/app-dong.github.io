"use client";
/* eslint-disable @next/next/no-img-element -- پیش‌نمایش فیش محلی */

import { useState, type FormEvent } from "react";
import { imageFileToReceipt } from "@/lib/dong/file";
import { cleanName, errorMessage, formatMoney, normalizeName } from "@/lib/dong/format";
import type { ExpenseDoc, GroupState, PaymentDoc, PersonDoc, Settlement } from "@/lib/dong/types";
import { Sheet } from "./Common";

export function GroupContextSheet({
  groupName,
  inviteCode,
  isAdmin,
  fromList,
  onOpenGroup,
  onShareInvite,
  onRenameGroup,
  onHistory,
  onExportImage,
  onDeleteOrLeave,
  onClose,
}: {
  groupName: string;
  inviteCode?: string;
  isAdmin: boolean;
  fromList: boolean;
  onOpenGroup?: () => void;
  onShareInvite: () => void;
  onRenameGroup: () => void;
  onHistory?: () => void;
  onExportImage?: () => void;
  onDeleteOrLeave: () => void;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);

  async function copyCode() {
    if (!inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopied("کپی شد ✓");
    } catch {
      setCopied("کپی ممکن نشد");
    }
    setTimeout(() => onClose(), 700);
  }

  return (
    <Sheet title={groupName} onClose={onClose}>
      {fromList && onOpenGroup && (
        <button type="button" className="sb" id="so" onClick={onOpenGroup}>
          باز کردن گروه
        </button>
      )}

      {inviteCode && (
        <>
          <button type="button" className="sb" id="mpc" onClick={copyCode}>
            {copied || (
              <>
                کپی شناسه گروه (<bdi dir="ltr">{inviteCode}</bdi>)
              </>
            )}
          </button>
          <button type="button" className="sb" id="mps" onClick={onShareInvite}>
            ارسال دعوت به گروه · QR
          </button>
        </>
      )}

      {isAdmin && (
        <button type="button" className="sb" id="dgRenameGroup" onClick={onRenameGroup}>
          ویرایش نام گروه
        </button>
      )}

      {!fromList && onHistory && (
        <button type="button" className="sb" id="mph" onClick={onHistory}>
          🕘 تاریخچه
        </button>
      )}

      {!fromList && onExportImage && (
        <button type="button" className="sb" id="mpi" onClick={onExportImage}>
          📷 خروجی تصویر
        </button>
      )}

      <button type="button" className="sb dn" id="mpd" onClick={onDeleteOrLeave}>
        {isAdmin ? "حذف گروه" : "ترک گروه"}
      </button>

      <div className="s" style={{ textAlign: "center", marginTop: 8 }}>
        {isAdmin
          ? "با حذف گروه، اطلاعات آن برای همه‌ی اعضا پاک می‌شود."
          : "فقط از لیست گروه‌های شما حذف می‌شود."}
      </div>

      <button type="button" className="sb" id="sx" onClick={onClose}>
        انصراف
      </button>
    </Sheet>
  );
}

export function RenameGroupSheet({
  currentName,
  onSave,
  onClose,
}: {
  currentName: string;
  onSave: (newName: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(currentName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const cleaned = cleanName(name);
    if (!normalizeName(cleaned) || cleaned.length > 40) {
      setError("نام گروه را بین ۱ تا ۴۰ نویسه وارد کنید.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave(cleaned);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="ویرایش نام گروه" centered onClose={busy ? () => undefined : onClose}>
      <form id="dgRenameForm" onSubmit={handleSubmit}>
        <label className="lab" htmlFor="dgGroupName">
          نام گروه
        </label>
        <input
          type="text"
          id="dgGroupName"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          autoComplete="off"
          required
          autoFocus
        />
        <p className="s err" role="status">
          {error}
        </p>
        <button type="submit" className="sb primary" id="dgRenameSave" disabled={busy}>
          ذخیره نام
        </button>
      </form>
      <button type="button" className="sb" id="sx" disabled={busy} onClick={onClose}>
        انصراف
      </button>
    </Sheet>
  );
}

export function ManageMemberSheet({
  state,
  person,
  claimed,
  onRename,
  onRequestRelease,
  onRequestRemove,
  onClose,
}: {
  state: GroupState;
  person: PersonDoc;
  claimed: boolean;
  onRename: (name: string) => Promise<void>;
  onRequestRelease: () => void;
  onRequestRemove: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(person.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isLastMember = state.people.length <= 1;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const cleaned = cleanName(name);
    if (!normalizeName(cleaned) || cleaned.length > 30) {
      setError("نام عضو را بین ۱ تا ۳۰ نویسه وارد کنید.");
      return;
    }
    if (state.people.some((p) => p.id !== person.id && normalizeName(p.name) === normalizeName(cleaned))) {
      setError("عضوی با این نام در گروه وجود دارد.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onRename(cleaned);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="مدیریت عضو" centered onClose={busy ? () => undefined : onClose}>
      <form id="dgPersonForm" onSubmit={handleSubmit}>
        <label className="lab" htmlFor="dgPersonName">
          نام عضو
        </label>
        <input
          id="dgPersonName"
          type="text"
          maxLength={30}
          autoComplete="off"
          required
          value={name}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
        <div className="s err" role="status" aria-live="polite">
          {error}
        </div>
        <button className="sb primary" id="dgSaveName" type="submit" disabled={busy}>
          ذخیره نام
        </button>
      </form>

      {claimed && (
        <>
          <button className="sb" id="dgReleasePerson" type="button" disabled={busy} onClick={onRequestRelease}>
            🔓 آزاد کردن نام این عضو
          </button>
          <p className="s dg-note">
            این نام فعلاً به یک دستگاه وصل است. اگر صاحب نام گوشی‌اش را عوض کرده یا اطلاعات مرورگرش
            پاک شده، نام را آزاد کنید تا دوباره بتواند انتخابش کند.
          </p>
        </>
      )}

      <button
        className="sb dn"
        id="dgRemovePerson"
        type="button"
        disabled={isLastMember || busy}
        onClick={onRequestRemove}
      >
        حذف عضو از گروه
      </button>
      {isLastMember && <p className="s dg-note">آخرین عضو گروه قابل حذف نیست.</p>}

      <button className="sb" id="sx" type="button" disabled={busy} onClick={onClose}>
        انصراف
      </button>
    </Sheet>
  );
}

export function DeclarePaymentSheet({
  settlement,
  fromName,
  toName,
  onSubmit,
  onClose,
}: {
  settlement: Settlement;
  fromName: string;
  toName: string;
  onSubmit: (receipt?: string) => Promise<void>;
  onClose: () => void;
}) {
  const [receipt, setReceipt] = useState("");
  const [imgBusy, setImgBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function pickReceipt(file: File | undefined) {
    if (!file) return;
    setImgBusy(true);
    setError("");
    try {
      const dataUrl = await imageFileToReceipt(file);
      setReceipt(dataUrl);
    } catch (err) {
      setReceipt("");
      setError(errorMessage(err));
    } finally {
      setImgBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || imgBusy) return;
    setBusy(true);
    setError("");
    try {
      await onSubmit(receipt || undefined);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="اعلام پرداخت" onClose={busy ? () => undefined : onClose}>
      <p className="dg-pay-rule">
        {fromName} به {toName} · <b>{formatMoney(settlement.amount)}</b>
      </p>
      <form id="dgDeclareForm" onSubmit={handleSubmit}>
        <p className="s">پرداخت بعد از تأیید دریافت‌کننده ثبت می‌شود.</p>
        <label className="dg-receipt-pick">
          افزودن عکس فیش واریز <small>اختیاری</small>
          <input
            type="file"
            id="dgReceiptFile"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy || imgBusy}
            onChange={(e) => pickReceipt(e.target.files?.[0])}
          />
        </label>
        <p className="s">اطلاعات بانکی غیرضروری را قبل از ارسال بپوشانید.</p>

        {receipt && (
          <div className="dg-pay-proof" id="dgReceiptPreview">
            <img id="dgSelectedReceipt" src={receipt} alt="پیش‌نمایش فیش" />
            <button
              type="button"
              className="g"
              id="dgRemoveReceipt"
              disabled={busy}
              onClick={() => setReceipt("")}
            >
              حذف عکس
            </button>
          </div>
        )}

        <p className="s err" role="status">
          {error}
        </p>
        <button
          type="submit"
          className="sb primary"
          id="dgDeclareSubmit"
          disabled={busy || imgBusy}
        >
          ارسال درخواست تأیید
        </button>
      </form>
      <button type="button" className="sb" id="sx" disabled={busy} onClick={onClose}>
        انصراف
      </button>
    </Sheet>
  );
}

export function ExpenseActionSheet({
  doc,
  onEdit,
  onDelete,
  onClose,
}: {
  doc: ExpenseDoc | PaymentDoc;
  onEdit?: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const isPay = doc.t === "pay";
  const label = isPay ? "پرداخت" : doc.title || "هزینه";

  return (
    <Sheet title={label} hideTitle sheetClassName="dg-act-modal" onClose={onClose}>
      <div className="dg-act-sheet">
        <div className="dg-act-name">{label}</div>
        {!isPay && onEdit && (
          <button className="sb" id="dgActEdit" type="button" onClick={onEdit}>
            <span aria-hidden="true">✏️</span> ویرایش
          </button>
        )}
        <button className="sb dn" id="dgActDel" type="button" onClick={onDelete}>
          <span aria-hidden="true">🗑️</span> {isPay ? "حذف این پرداخت" : "حذف این هزینه"}
        </button>
        <button className="sb" id="sx" type="button" onClick={onClose}>
          انصراف
        </button>
      </div>
    </Sheet>
  );
}
