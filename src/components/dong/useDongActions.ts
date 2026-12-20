"use client";

import { useMemo } from "react";
import {
  deleteDocument,
  getDocument,
  groupCollection,
  isNetworkError,
  listCollection,
  setDocument,
  updateDocument,
  userCollection,
  wipeGroup,
} from "@/lib/dong/client";
import {
  cleanName,
  makeId,
  normalizeJalaliDate,
  normalizeName,
  todayJalali,
  toEnglishDigits,
} from "@/lib/dong/format";
import type {
  ClaimDoc,
  ExpenseDoc,
  GroupDoc,
  MembershipDoc,
  OutboxItem,
  PaymentDoc,
  PaymentStatus,
  PersonDoc,
} from "@/lib/dong/types";

export interface ExpenseInput {
  title: string;
  amount: number;
  payer: string;
  shares: Record<string, number>;
  date: string;
  custom: boolean;
  sec: boolean;
}

export interface PaymentInput {
  from: string;
  to: string;
  amount: number;
  date?: string;
  receipt?: string;
}

interface CreateGroupInput {
  name: string;
  myName: string;
  members: string[];
}

type RefreshMany = (collections: string[]) => Promise<void>;
type EnqueueOutbox = (item: OutboxItem) => void;

export function useDongActions(uid: string, refreshMany: RefreshMany, enqueueOutbox: EnqueueOutbox) {
  return useMemo(() => {
    const ownCollection = uid ? userCollection(uid) : "";

    async function uniqueInviteCode() {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const code = String(1000 + Math.floor(Math.random() * 9000));
        const existing = await getDocument("codes", code);
        if (!existing.exists) return code;
      }
      throw new Error("ساخت کد دعوت ممکن نشد.");
    }

    async function writeGroupEvent(gid: string, doc: GroupDoc & { id: string }) {
      const collection = groupCollection(gid);
      const path = `${collection}/${doc.id}`;
      try {
        await setDocument(collection, doc.id, doc);
        await refreshMany([collection]);
      } catch (err) {
        if (isNetworkError(err)) {
          enqueueOutbox({ path, gid, data: doc });
          return;
        }
        throw err;
      }
    }

    async function createGroup(input: CreateGroupInput): Promise<MembershipDoc> {
      const name = cleanName(input.name).slice(0, 40);
      const myName = cleanName(input.myName).slice(0, 30);
      if (!name) throw new Error("نام گروه را بنویسید.");
      if (!normalizeName(myName)) throw new Error("نام خودتان را بنویسید.");
      const gid = makeId();
      const code = await uniqueInviteCode();
      const now = Date.now();
      const personId = makeId();
      const membershipId = makeId();
      const metaId = makeId();
      const collection = groupCollection(gid);

      await setDocument("codes", code, { gid });
      await setDocument(collection, metaId, { t: "meta", name, vc: code, owner: uid, at: now });

      const membership: MembershipDoc = {
        t: "joined",
        v: 2,
        id: membershipId,
        gid,
        role: "admin",
        name,
        me: personId,
        at: now,
        _d: membershipId,
      };
      await setDocument(ownCollection, membershipId, membership);
      await setDocument(collection, personId, { t: "person", id: personId, name: myName, at: now }).catch(() => undefined);
      await setDocument(collection, `claim_${personId}`, { t: "claim", pid: personId, by: uid, at: now }).catch(() => undefined);

      const seen = new Set([normalizeName(myName)]);
      const others = input.members.map(cleanName).filter((m) => {
        const key = normalizeName(m);
        if (!key || m.length > 30 || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (others.length) {
        await Promise.all(
          others.map((member, idx) => {
            const pid = makeId();
            return setDocument(collection, pid, { t: "person", id: pid, name: member, at: now + idx + 1 }).catch(
              () => undefined,
            );
          }),
        );
      }

      try {
        localStorage.setItem("dong_name", myName);
      } catch {
        // ignore
      }
      await refreshMany([ownCollection, collection]);
      return membership;
    }

    async function joinGroup(
      rawCode: string,
      existingMemberships: MembershipDoc[],
      fromQrInvite = false,
    ): Promise<MembershipDoc> {
      const code = toEnglishDigits(rawCode).replace(/\D/g, "");
      if (code.length !== 4) throw new Error("کد باید ۴ رقم باشد.");
      const codeDoc = await getDocument<{ gid: string }>("codes", code);
      if (!codeDoc.exists || !codeDoc.data?.gid) throw new Error("کد نامعتبر است.");
      const gid = codeDoc.data.gid;
      const existing = existingMemberships.find((m) => m.gid === gid);
      if (existing) {
        if (fromQrInvite) return existing;
        throw new Error("قبلاً عضو این گروه هستید.");
      }
      const collection = groupCollection(gid);
      const group = await listCollection<GroupDoc>(collection);
      if (!group.docs.length) throw new Error("کد نامعتبر است.");
      const meta = group.docs.map((d) => d.data).find((d) => d.t === "meta");
      const id = makeId();
      const membership: MembershipDoc = {
        t: "joined",
        v: 2,
        id,
        gid,
        role: "member",
        name: meta?.t === "meta" ? meta.name : "گروه",
        at: Date.now(),
        _d: id,
      };
      await setDocument(ownCollection, id, membership);
      await refreshMany([ownCollection, collection]);
      return membership;
    }

    async function claimMember(membership: MembershipDoc, personId: string | null) {
      if (!membership.gid || !membership._d) return;
      const collection = groupCollection(membership.gid);
      const prev = membership.me || null;
      if (personId) {
        const claimId = `claim_${personId}`;
        const existing = await getDocument<ClaimDoc>(collection, claimId);
        if (existing.exists && existing.data && existing.data.by !== uid) {
          await refreshMany([collection]);
          return;
        }
        await setDocument(collection, claimId, { t: "claim", pid: personId, by: uid, at: Date.now() });
      }
      if (prev && prev !== personId) {
        await deleteDocument(collection, `claim_${prev}`).catch(() => undefined);
      }
      await updateDocument(ownCollection, membership._d, { me: personId });
      await refreshMany([ownCollection, collection]);
    }

    /** آزاد کردن نام یک عضو توسط ادمین تا دوباره قابل انتخاب شود (مثلاً بعد از تعویض گوشی) */
    async function releaseMember(gid: string, personId: string) {
      const collection = groupCollection(gid);
      await deleteDocument(collection, `claim_${personId}`);
      await refreshMany([collection]);
    }

    async function ensureClaim(gid: string, personId: string) {
      await setDocument(groupCollection(gid), `claim_${personId}`, {
        t: "claim",
        pid: personId,
        by: uid,
        at: Date.now(),
      }).catch(() => undefined);
    }

    async function addPerson(gid: string, rawName: string): Promise<PersonDoc> {
      const name = cleanName(rawName).slice(0, 30);
      if (!normalizeName(name)) throw new Error("یک نام بین ۱ تا ۳۰ نویسه وارد کنید.");
      const id = makeId();
      const person: PersonDoc = { t: "person", id, name, at: Date.now() };
      await writeGroupEvent(gid, person);
      return person;
    }

    async function updatePerson(gid: string, person: PersonDoc, patch: { name?: string; retire?: boolean }) {
      if (!person._d || person._pending) throw new Error("ابتدا منتظر همگام‌سازی عضو بمانید.");
      const data: Record<string, unknown> = {};
      if (patch.name !== undefined) {
        const name = cleanName(patch.name).slice(0, 30);
        if (!normalizeName(name)) throw new Error("نام عضو را بین ۱ تا ۳۰ نویسه وارد کنید.");
        data.name = name;
      }
      if (patch.retire) data.retiredAt = Date.now();
      const collection = groupCollection(gid);
      await updateDocument(collection, person._d, data);
      await refreshMany([collection]);
    }

    async function toggleLock(gid: string, locked: boolean) {
      const collection = groupCollection(gid);
      await setDocument(collection, "lock", { t: "lock", v: locked, at: Date.now() });
      await refreshMany([collection]);
    }

    async function renameGroup(gid: string, metaId: string | undefined, membershipId: string | undefined, rawName: string) {
      const name = cleanName(rawName).slice(0, 40);
      if (!normalizeName(name) || !metaId) throw new Error("نام گروه را وارد کنید.");
      const collection = groupCollection(gid);
      await updateDocument(collection, metaId, { name });
      if (membershipId) {
        await updateDocument(ownCollection, membershipId, { name }).catch(() => undefined);
      }
      await refreshMany([collection, ownCollection]);
    }

    async function saveExpense(gid: string, input: ExpenseInput, me: string | null, existing?: ExpenseDoc) {
      const title = cleanName(input.title);
      const date = normalizeJalaliDate(input.date);
      const shareEntries = Object.entries(input.shares || {});
      if (!existing && !me) throw new Error("برای ثبت هزینه، اول نام خودتان را از بخش «اعضا» انتخاب کنید.");
      if (!title) throw new Error("عنوان را وارد کنید.");
      if (!input.amount || input.amount <= 0) throw new Error("مبلغ را وارد کنید.");
      if (!date) throw new Error("تاریخ را مثل ۱۴۰۵/۰۸/۱۸ بنویسید.");
      if (!input.payer) throw new Error("پرداخت‌کننده را انتخاب کنید.");
      if (!shareEntries.length) throw new Error("حداقل یک سهیم انتخاب کنید.");
      if (input.custom) {
        const sum = shareEntries.reduce((s, [, v]) => s + v, 0);
        if (sum !== input.amount) throw new Error("مجموع سهم‌ها با مبلغ برابر نیست.");
      }

      const id = existing ? existing.id : makeId();
      const now = Date.now();
      const doc: ExpenseDoc = {
        t: "exp",
        id,
        title,
        amount: input.amount,
        payer: input.payer,
        shares: input.shares,
        date,
        custom: input.custom,
        sec: input.sec ? 1 : 0,
        at: existing?.at || now,
      };
      const by = existing ? existing.by : me || undefined;
      if (by) doc.by = by;
      if (existing) {
        doc.h = [...(existing.h || []), [now, "e", me || null]];
        const collection = groupCollection(gid);
        await setDocument(collection, existing._d || id, doc);
        await refreshMany([collection]);
      } else {
        await writeGroupEvent(gid, doc);
      }
    }

    async function softDelete(gid: string, doc: ExpenseDoc | PaymentDoc, trashIt: boolean, me: string | null) {
      if (!doc._d) return;
      const copy = { ...doc } as Record<string, unknown>;
      delete copy._d;
      delete copy._pending;
      const now = Date.now();
      if (trashIt) copy.delAt = now;
      else delete copy.delAt;
      copy.h = [...(doc.h || []), [now, trashIt ? "d" : "r", me || null]];
      const collection = groupCollection(gid);
      await setDocument(collection, doc._d, copy);
      await refreshMany([collection]);
    }

    async function recordPayment(
      gid: string,
      input: PaymentInput,
      me: string | null,
      existingRequests: PaymentDoc[] = [],
    ): Promise<PaymentStatus> {
      if (!me) throw new Error("ابتدا نام خودتان را از بخش اعضا انتخاب کنید.");
      if (!input.from || !input.to || input.from === input.to) {
        throw new Error("پرداخت‌کننده و دریافت‌کننده را درست انتخاب کنید.");
      }
      if (me !== input.from && me !== input.to) {
        throw new Error("فقط پرداخت‌کننده یا دریافت‌کننده می‌تواند این پرداخت را ثبت کند.");
      }
      if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
        throw new Error("مبلغ معتبر وارد کنید.");
      }
      const matchingReq = existingRequests.find(
        (r) => r.from === input.from && r.to === input.to && Number(r.amount) === input.amount,
      );
      if (matchingReq) {
        if (me === input.to) {
          await decidePayment(gid, matchingReq, "approved", me);
          return "approved";
        }
        throw new Error("این پرداخت قبلاً ارسال شده و در انتظار تأیید دریافت‌کننده است.");
      }

      const status: PaymentStatus = me === input.to ? "approved" : "pending";
      const now = Date.now();
      const id = makeId();
      const doc: PaymentDoc = {
        t: "pay",
        id,
        from: input.from,
        to: input.to,
        amount: input.amount,
        date: normalizeJalaliDate(input.date || todayJalali()) || todayJalali(),
        status,
        by: me,
        at: now,
      };
      if (status === "approved") {
        doc.approvedBy = me;
        doc.approvedAt = now;
      } else if (input.receipt) {
        doc.receipt = input.receipt;
      }
      await writeGroupEvent(gid, doc);
      return status;
    }

    async function decidePayment(
      gid: string,
      payment: PaymentDoc,
      decision: "approved" | "rejected" | "cancelled",
      me: string | null,
    ) {
      if (!payment._d || payment._pending) {
        throw new Error("درخواست هنوز همگام نشده است. کمی بعد دوباره تلاش کنید.");
      }
      const expected = decision === "cancelled" ? payment.from : payment.to;
      if (!me || me !== expected) {
        throw new Error(
          decision === "cancelled"
            ? "فقط پرداخت‌کننده می‌تواند درخواست را لغو کند."
            : "فقط دریافت‌کننده می‌تواند پرداخت را تأیید یا رد کند.",
        );
      }
      const now = Date.now();
      const patch: Record<string, unknown> =
        decision === "approved"
          ? { status: "approved", approvedBy: me, approvedAt: now }
          : { status: decision, decidedBy: me, decidedAt: now, receipt: null };

      const collection = groupCollection(gid);
      try {
        await updateDocument(collection, payment._d, patch);
      } catch (err) {
        if (isNetworkError(err)) throw err;
        // در api.php اگر گیرنده ادمین گروه نباشد update روی سند دیگران forbidden می‌دهد؛
        // سند تصمیم dec_ دقیقاً مطابق منطق نسخه اصلی ثبت می‌شود.
        const decId = `dec_${payment.id}`;
        const existingDec = await getDocument(collection, decId);
        if (existingDec.exists) {
          throw new Error("این درخواست دیگر در انتظار تأیید نیست. صفحه را تازه کنید.");
        }
        const decDoc: PaymentDoc = {
          t: "pay",
          id: decId,
          reqId: payment.id,
          from: payment.from,
          to: payment.to,
          amount: payment.amount,
          date: payment.date,
          status: decision,
          by: payment.by || payment.from,
          at: now,
          ...(decision === "approved"
            ? { approvedBy: me, approvedAt: now }
            : { decidedBy: me, decidedAt: now }),
        };
        await setDocument(collection, decId, decDoc);
      }
      await refreshMany([collection]);
      return decision;
    }

    async function purgeExpiredTrash(gid: string, expiredDocs: Array<ExpenseDoc | PaymentDoc>) {
      const collection = groupCollection(gid);
      await Promise.allSettled(
        expiredDocs.filter((d) => d._d).map((d) => deleteDocument(collection, d._d!)),
      );
    }

    async function leaveGroup(membership: MembershipDoc) {
      if (!membership._d || !membership.gid) return;
      const collection = groupCollection(membership.gid);
      if (membership.me) {
        await deleteDocument(collection, `claim_${membership.me}`).catch(() => undefined);
      }
      await deleteDocument(ownCollection, membership._d);
      await refreshMany([ownCollection]);
    }

    async function deleteGroup(membership: MembershipDoc) {
      if (!membership._d || !membership.gid) return;
      await wipeGroup(membership.gid);
      await deleteDocument(ownCollection, membership._d).catch(() => undefined);
      await refreshMany([ownCollection]);
    }

    return {
      createGroup,
      joinGroup,
      claimMember,
      releaseMember,
      ensureClaim,
      addPerson,
      updatePerson,
      toggleLock,
      renameGroup,
      saveExpense,
      softDelete,
      recordPayment,
      decidePayment,
      purgeExpiredTrash,
      leaveGroup,
      deleteGroup,
    };
  }, [enqueueOutbox, refreshMany, uid]);
}

export type DongActions = ReturnType<typeof useDongActions>;
