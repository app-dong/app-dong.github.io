declare global {
  interface Window {
    DONG_API?: string;
    DONG_SCAN_API?: string;
  }
}

export interface DocBase {
  t: string;
  id?: string;
  at?: number;
  _d?: string;
  _pending?: number;
}

export interface MetaDoc extends DocBase {
  t: "meta";
  name: string;
  vc?: string;
  ac?: string;
  owner?: string;
}

export interface PersonDoc extends DocBase {
  t: "person";
  id: string;
  name: string;
  retiredAt?: number;
}

export type HistoryEntry = [timestamp: number, action: "c" | "e" | "d" | "r", actorId: string | null];

export interface ExpenseDoc extends DocBase {
  t: "exp";
  id: string;
  title: string;
  amount: number;
  payer: string;
  shares: Record<string, number>;
  date: string;
  custom: boolean;
  by?: string;
  sec?: 0 | 1 | boolean;
  delAt?: number;
  h?: HistoryEntry[];
}

export type PaymentStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface PaymentDoc extends DocBase {
  t: "pay";
  id: string;
  from: string;
  to: string;
  amount: number;
  date: string;
  status?: PaymentStatus;
  by?: string;
  reqId?: string;
  receipt?: string | null;
  approvedBy?: string;
  approvedAt?: number;
  decidedBy?: string;
  decidedAt?: number;
  delAt?: number;
  h?: HistoryEntry[];
}

export interface ClaimDoc extends DocBase {
  t: "claim";
  pid: string;
  by: string;
}

export interface LockDoc extends DocBase {
  t: "lock";
  v: boolean;
}

export interface DeleteDoc extends DocBase {
  t: "del";
  ref: string;
}

export type GroupDoc =
  | MetaDoc
  | PersonDoc
  | ExpenseDoc
  | PaymentDoc
  | ClaimDoc
  | LockDoc
  | DeleteDoc;

export interface StoredDoc<T> {
  id: string;
  data: T;
}

export interface MembershipDoc extends DocBase {
  t: "joined" | "del";
  v?: number;
  id?: string;
  ref?: string;
  gid?: string;
  role?: "admin" | "member";
  name?: string;
  me?: string | null;
}

export interface OutboxItem {
  path: string;
  gid: string;
  data: GroupDoc;
}

export interface GroupState {
  people: PersonDoc[];
  ledgerPeople: PersonDoc[];
  exps: ExpenseDoc[];
  pays: PaymentDoc[];
  payRequests: PaymentDoc[];
  payDecisions: PaymentDoc[];
  trash: Array<ExpenseDoc | PaymentDoc>;
  old: Array<ExpenseDoc | PaymentDoc>;
  events: GroupDoc[];
  name: string;
  metaId?: string;
  vc?: string;
  ac?: string;
  locked: boolean;
  claims: Record<string, string>;
}

export interface BalanceRow {
  id: string;
  name: string;
  retired: boolean;
  paid: number;
  share: number;
  sent: number;
  recv: number;
  bal: number;
}

export interface Settlement {
  from: string;
  to: string;
  amount: number;
}

export interface Ledger {
  exps: ExpenseDoc[];
  pays: PaymentDoc[];
  balances: Record<string, number>;
  rows: BalanceRow[];
  settlements: Settlement[];
  total: number;
  list: Array<ExpenseDoc | PaymentDoc>;
}

export interface Friend {
  id: string;
  name: string;
}

export interface ScanItem {
  k: string;
  name: string;
  qty: number;
  unit: number;
  lineTotal: number;
  pids: string[];
}

export interface ScanDraft {
  title: string;
  dateText: string;
  items: ScanItem[];
  tax: number;
  svc: number;
  disc: number;
  total: number;
  printedTotal: number;
  currency: "IRR" | "IRT";
  origCurrency: "IRR" | "IRT";
  scaled: 0 | 1;
  mismatch: boolean;
  splitMode: "items" | "total";
  totalIds: string[];
  src: "ai" | "txt" | "img";
  applied: boolean;
  rawText: string;
  thumb?: string;
}

export type ThemeMode = "system" | "light" | "dark";
export type AppView = "main" | "groups" | "group";
export type GroupTab = "s" | "l";
export type ExpenseFilter = "all" | "paid" | "share";
