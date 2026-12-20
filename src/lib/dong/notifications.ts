import { visibleExpenses } from "./ledger";
import type { GroupState, MembershipDoc, PaymentDoc } from "./types";

export interface NotificationGroup {
  membership: MembershipDoc;
  state: GroupState | null;
}

export interface DongNotification {
  id: string;
  membership: MembershipDoc;
  gid: string;
  groupName: string;
  ts: number;
  icon: string;
  kind: string;
  title: string;
  actor: string;
  meta: string;
  amount?: number;
  request?: PaymentDoc;
}

const SEEN_STORAGE_KEY = "dong_notif_seen_v1";

export function readSeenMap(): Record<string, string[]> {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_STORAGE_KEY) || "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, string[]>)
      : {};
  } catch {
    return {};
  }
}

export function writeSeenMap(seen: Record<string, string[]>) {
  try {
    localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(seen));
  } catch {
    // ignore
  }
}

export function buildNotifications(groups: NotificationGroup[], uid: string): DongNotification[] {
  const result: DongNotification[] = [];

  groups.forEach(({ membership, state }) => {
    if (!state || !membership.gid) return;
    const gid = membership.gid;
    const me = membership.me || null;
    const claims = state.claims || {};
    const groupName = state.name || membership.name || "گروه";
    const nameOf = (pid: string | null | undefined) =>
      state.ledgerPeople.find((p) => p.id === pid)?.name || "یکی از اعضا";
    const isSelf = (pid: string | null | undefined) =>
      Boolean(pid && (pid === me || claims[pid] === uid));
    const push = (item: Omit<DongNotification, "membership" | "gid" | "groupName">) =>
      result.push({ ...item, membership, gid, groupName });

    visibleExpenses(state, me).forEach((exp) => {
      const last = exp.h?.at(-1);
      const edited = last?.[1] === "e";
      const ts = edited ? last[0] : exp.at || 0;
      const actorId = edited ? last[2] : exp.by;
      if (isSelf(actorId)) return;
      push({
        id: `exp-${exp.id}-${ts}`,
        ts,
        icon: edited ? "✏️" : "🧾",
        kind: edited ? "ویرایش هزینه" : "هزینه جدید",
        title: exp.title || "هزینه",
        amount: exp.amount,
        actor: nameOf(actorId || exp.payer),
        meta: edited ? `توسط ${nameOf(actorId || exp.payer)}` : `${nameOf(exp.payer)} پرداخت کرد`,
      });
    });

    state.pays.forEach((pay) => {
      const last = pay.h?.at(-1);
      const edited = last?.[1] === "e";
      const ts = edited ? last[0] : pay.approvedAt || pay.at || 0;
      const actorId = edited ? last[2] : pay.approvedBy || pay.by;
      if (isSelf(actorId)) return;
      const confirmed = Boolean(pay.approvedAt && pay.by !== pay.approvedBy);
      push({
        id: `pay-${pay.id}-${ts}`,
        ts,
        icon: "💸",
        kind: confirmed ? "تأیید دریافت" : "پرداخت",
        title: `${nameOf(pay.from)} به ${nameOf(pay.to)}`,
        amount: pay.amount,
        actor: nameOf(actorId || pay.from),
        meta: confirmed ? "دریافت‌کننده پرداخت را تأیید کرد" : "تسویه بین اعضا",
      });
    });

    state.payRequests.forEach((req) => {
      if (
        req.to !== me ||
        !me ||
        !state.people.some((p) => p.id === me) ||
        (claims[me] && claims[me] !== uid) ||
        !req._d ||
        req._pending
      ) {
        return;
      }
      push({
        id: `pay-request-${req.id}`,
        ts: req.at || 0,
        icon: "⌛",
        kind: "درخواست تأیید پرداخت",
        title: `${nameOf(req.from)} به ${nameOf(req.to)}`,
        amount: req.amount,
        actor: nameOf(req.from),
        meta: "منتظر تأیید دریافت شما",
        request: req,
      });
    });

    state.payDecisions.forEach((dec) => {
      if (dec.status !== "rejected" || dec.from !== me) return;
      push({
        id: `pay-rejected-${dec.id}`,
        ts: dec.decidedAt || dec.at || 0,
        icon: "×",
        kind: "رد درخواست پرداخت",
        title: `${nameOf(dec.from)} به ${nameOf(dec.to)}`,
        amount: dec.amount,
        actor: nameOf(dec.to),
        meta: "دریافت‌کننده این پرداخت را تأیید نکرد",
      });
    });

    state.trash.forEach((doc) => {
      if (isSelf(doc.by)) return;
      push({
        id: `del-${doc.id}`,
        ts: doc.delAt || 0,
        icon: "🗑️",
        kind: "حذف",
        title: doc.t === "exp" ? doc.title || "هزینه" : "پرداخت",
        amount: doc.amount,
        actor: nameOf(doc.by),
        meta: `توسط ${nameOf(doc.by)}`,
      });
    });
  });

  return result.sort((a, b) => b.ts - a.ts);
}
