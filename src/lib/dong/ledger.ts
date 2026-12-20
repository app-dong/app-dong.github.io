import type {
  BalanceRow,
  ExpenseDoc,
  GroupDoc,
  GroupState,
  Ledger,
  MembershipDoc,
  PaymentDoc,
  PersonDoc,
  Settlement,
  StoredDoc,
} from "./types";

export const TRASH_DURATION = 7 * 24 * 60 * 60 * 1000;

const eventKey = (doc: GroupDoc) => doc.id || doc._d || "";
const isMoneyDoc = (doc: GroupDoc): doc is ExpenseDoc | PaymentDoc => doc.t === "exp" || doc.t === "pay";

function withDocumentId(doc: GroupDoc, documentId: string): GroupDoc {
  return { ...doc, _d: documentId } as GroupDoc;
}

function normalizeEqualExpense(expense: ExpenseDoc): ExpenseDoc {
  if (expense.custom || !expense.shares) return expense;
  const ids = Object.keys(expense.shares);
  if (!ids.length) return expense;
  const share = Math.ceil(Number(expense.amount || 0) / ids.length);
  return {
    ...expense,
    shares: Object.fromEntries(ids.map((id) => [id, share])),
  };
}

export function buildGroupState(storedDocs: Array<StoredDoc<GroupDoc>>): GroupState {
  const events = storedDocs
    .map((stored) => withDocumentId(stored.data, stored.id))
    .sort((a, b) => Number(a.at || 0) - Number(b.at || 0));
  const deleted = new Set(
    events.filter((doc): doc is Extract<GroupDoc, { t: "del" }> => doc.t === "del").map((doc) => doc.ref),
  );
  const meta = events.find((doc): doc is Extract<GroupDoc, { t: "meta" }> => doc.t === "meta");
  const locks = events.filter((doc): doc is Extract<GroupDoc, { t: "lock" }> => doc.t === "lock");
  const lastLock = locks.at(-1);
  const claims: Record<string, string> = {};
  events.forEach((doc) => {
    if (doc.t === "claim") claims[doc.pid] = doc.by;
  });

  const isActive = (doc: GroupDoc) => !deleted.has(eventKey(doc)) && !(isMoneyDoc(doc) && doc.delAt);
  const allPeople = events.filter((doc): doc is PersonDoc => doc.t === "person" && isActive(doc));
  const people = allPeople.filter((person) => !person.retiredAt);
  const ledgerPeople = allPeople.map((person) =>
    person.retiredAt ? { ...person, name: `${person.name} (عضو سابق)` } : person,
  );

  const expenses = events
    .filter((doc): doc is ExpenseDoc => doc.t === "exp" && isActive(doc))
    .map(normalizeEqualExpense);
  const moneyDocs = events.filter(isMoneyDoc);
  const byId = new Map(moneyDocs.map((doc) => [eventKey(doc), doc]));
  const decidedRequests = new Set(
    moneyDocs
      .filter((doc): doc is PaymentDoc => doc.t === "pay" && Boolean(doc.reqId && doc.status && doc.status !== "pending"))
      .map((doc) => doc.reqId as string),
  );

  const activePayments = moneyDocs
    .filter((doc): doc is PaymentDoc => doc.t === "pay" && isActive(doc))
    .filter((payment) => {
      if (payment.status === "pending" && decidedRequests.has(eventKey(payment))) return false;
      if (payment.reqId) {
        const request = byId.get(payment.reqId);
        if (request?.t === "pay" && request.status !== "pending") return false;
      }
      return true;
    })
    .map((payment) => {
      if (payment.reqId && payment.status === "approved" && !payment.receipt) {
        const request = byId.get(payment.reqId);
        if (request?.t === "pay" && request.receipt) return { ...payment, receipt: request.receipt };
      }
      return payment;
    });

  const isTrashed = (doc: GroupDoc): doc is ExpenseDoc | PaymentDoc =>
    isMoneyDoc(doc) && Boolean(doc.delAt) && !deleted.has(eventKey(doc));
  const now = Date.now();
  const trash = events.filter(isTrashed);

  return {
    people,
    ledgerPeople,
    exps: expenses,
    pays: activePayments.filter(
      (payment) => !payment.status || !["pending", "rejected", "cancelled"].includes(payment.status),
    ),
    payRequests: activePayments.filter((payment) => payment.status === "pending"),
    payDecisions: activePayments.filter(
      (payment) => payment.status === "rejected" || payment.status === "cancelled",
    ),
    trash: trash.filter((doc) => now - Number(doc.delAt || 0) <= TRASH_DURATION),
    old: trash.filter((doc) => now - Number(doc.delAt || 0) > TRASH_DURATION),
    events,
    name: meta?.name || "گروه",
    metaId: meta?._d,
    vc: meta?.vc,
    ac: meta?.ac,
    locked: Boolean(lastLock?.v),
    claims,
  };
}

export function isSecretExpense(expense: ExpenseDoc | undefined | null): boolean {
  return Boolean(expense && (expense.sec === 1 || expense.sec === true));
}

export function visibleExpenses(state: GroupState, me: string | null): ExpenseDoc[] {
  return state.exps.filter((expense) => {
    if (!isSecretExpense(expense)) return true;
    if (!me) return true;
    return (
      expense.payer === me ||
      expense.by === me ||
      Object.prototype.hasOwnProperty.call(expense.shares || {}, me)
    );
  });
}

export function calculateBalances(
  state: GroupState,
  expenses = state.exps,
  payments = state.pays,
): Record<string, number> {
  const balances: Record<string, number> = {};
  state.ledgerPeople.forEach((person) => {
    balances[person.id] = 0;
  });
  expenses.forEach((expense) => {
    const entries = Object.entries(expense.shares || {});
    const sharedTotal = entries.length
      ? entries.reduce((sum, [, amount]) => sum + Number(amount || 0), 0)
      : Number(expense.amount || 0);
    if (expense.payer in balances) {
      balances[expense.payer] += sharedTotal;
      entries.forEach(([personId, amount]) => {
        if (personId in balances) balances[personId] -= Number(amount || 0);
      });
    }
  });
  payments.forEach((payment) => {
    if (payment.from in balances) balances[payment.from] += Number(payment.amount || 0);
    if (payment.to in balances) balances[payment.to] -= Number(payment.amount || 0);
  });
  return balances;
}

export function suggestSettlements(people: PersonDoc[], balances: Record<string, number>): Settlement[] {
  const creditors: Array<{ id: string; v: number }> = [];
  const debtors: Array<{ id: string; v: number }> = [];
  people.forEach((person) => {
    const value = Math.round(Number(balances[person.id] || 0));
    if (value > 0) creditors.push({ id: person.id, v: value });
    else if (value < 0) debtors.push({ id: person.id, v: -value });
  });
  creditors.sort((a, b) => b.v - a.v);
  debtors.sort((a, b) => b.v - a.v);
  const result: Settlement[] = [];
  let di = 0;
  let ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const amount = Math.min(debtors[di].v, creditors[ci].v);
    if (amount > 0) result.push({ from: debtors[di].id, to: creditors[ci].id, amount });
    debtors[di].v -= amount;
    creditors[ci].v -= amount;
    if (!debtors[di].v) di += 1;
    if (!creditors[ci].v) ci += 1;
  }
  return result;
}

export function calculateLedger(
  state: GroupState,
  expenses = state.exps,
  payments = state.pays,
): Ledger {
  const balances = calculateBalances(state, expenses, payments);
  const involved = new Set<string>();
  expenses.forEach((expense) => {
    involved.add(expense.payer);
    Object.keys(expense.shares || {}).forEach((id) => involved.add(id));
  });
  payments.forEach((payment) => {
    involved.add(payment.from);
    involved.add(payment.to);
  });

  const rows: BalanceRow[] = state.ledgerPeople
    .filter((person) => involved.has(person.id))
    .map((person) => {
      let paid = 0;
      let share = 0;
      let sent = 0;
      let recv = 0;
      expenses.forEach((expense) => {
        share += Number(expense.shares?.[person.id] || 0);
        if (expense.payer === person.id) paid += Number(expense.amount || 0);
      });
      payments.forEach((payment) => {
        if (payment.from === person.id) sent += Number(payment.amount || 0);
        if (payment.to === person.id) recv += Number(payment.amount || 0);
      });
      return {
        id: person.id,
        name: person.name,
        retired: Boolean(person.retiredAt),
        paid,
        share,
        sent,
        recv,
        bal: Number(balances[person.id] || 0),
      };
    });

  return {
    exps: expenses,
    pays: payments,
    balances,
    rows,
    settlements: suggestSettlements(state.ledgerPeople, balances),
    total: expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0),
    list: [...expenses, ...payments].sort(
      (a, b) =>
        String(b.date || "").localeCompare(String(a.date || "")) ||
        Number(b.at || 0) - Number(a.at || 0),
    ),
  };
}

export function personName(state: GroupState, id: string | null | undefined): string {
  if (!id) return "یکی از اعضا";
  return state.ledgerPeople.find((item) => item.id === id)?.name || "؟";
}

export function canModify(doc: ExpenseDoc | PaymentDoc, me: string | null, isAdmin: boolean): boolean {
  return Boolean(!doc._pending && (isAdmin || (doc.by && doc.by === me)));
}

export function isDemoGroup(state: GroupState | null): boolean {
  if (
    !state ||
    state.name !== "سفر شمال" ||
    state.vc !== "4829" ||
    state.people.length !== 4 ||
    state.exps.length !== 2 ||
    state.pays.length !== 0 ||
    state.trash.length !== 0
  ) {
    return false;
  }
  const byId: Record<string, ExpenseDoc> = {};
  state.exps.forEach((exp) => {
    byId[exp.id] = exp;
  });
  return Boolean(
    byId.exp1 &&
      byId.exp2 &&
      byId.exp1.amount === 2_400_000 &&
      byId.exp2.amount === 980_000 &&
      byId.exp1.payer === "p_amir" &&
      byId.exp2.payer === "p_sara",
  );
}

export function activeMemberships(docs: Array<StoredDoc<MembershipDoc>>) {
  const deleted = new Set(
    docs
      .filter((stored) => stored.data.t === "del")
      .map((stored) => stored.data.ref)
      .filter(Boolean),
  );
  return docs
    .map((stored) => ({ ...stored.data, _d: stored.id }))
    .filter((doc) => doc.t === "joined" && doc.v === 2 && doc.gid && !deleted.has(doc.id || doc._d))
    .sort((a, b) => Number(b.at || 0) - Number(a.at || 0));
}
