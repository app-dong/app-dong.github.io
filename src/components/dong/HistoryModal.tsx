"use client";

import { useCallback, useMemo, useState } from "react";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/dong/format";
import { canModify, personName, TRASH_DURATION } from "@/lib/dong/ledger";
import type { ExpenseDoc, GroupState, PaymentDoc } from "@/lib/dong/types";
import { Sheet } from "./Common";

export function HistoryModal({
  state,
  me,
  isAdmin,
  onClose,
  onRestore,
}: {
  state: GroupState;
  me: string | null;
  isAdmin: boolean;
  onClose: () => void;
  onRestore: (doc: ExpenseDoc | PaymentDoc) => Promise<void>;
}) {
  const [tab, setTab] = useState<"a" | "x">("a");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openedAt] = useState(() => Date.now());

  const involves = useCallback(
    (doc: ExpenseDoc | PaymentDoc) =>
      Boolean(
        me &&
          (doc.t === "pay"
            ? doc.from === me || doc.to === me || doc.by === me
            : doc.payer === me || doc.by === me || me in (doc.shares || {})),
      ),
    [me],
  );

  const trash = useMemo(
    () => state.trash.filter(involves).sort((a, b) => Number(b.delAt || 0) - Number(a.delAt || 0)),
    [involves, state.trash],
  );

  const events = useMemo(() => {
    const list: Array<{
      key: string;
      at: number;
      type: "c" | "e" | "d" | "r" | "p";
      actor: string | null | undefined;
      label: string;
      amount?: number;
      isPay?: boolean;
      personName?: string;
    }> = [];

    [...state.exps, ...state.pays, ...state.trash].filter(involves).forEach((doc) => {
      const label =
        doc.t === "pay" ? `${personName(state, doc.from)} ← ${personName(state, doc.to)}` : doc.title;
      list.push({
        key: `${doc._d || doc.id}-c`,
        at: Number(doc.at || 0),
        type: "c",
        actor: doc.by,
        label,
        amount: doc.amount,
        isPay: doc.t === "pay",
      });
      (doc.h || []).forEach(([at, act, actor], idx) => {
        list.push({
          key: `${doc._d || doc.id}-${idx}`,
          at,
          type: act,
          actor,
          label,
          amount: doc.amount,
          isPay: doc.t === "pay",
        });
      });
    });

    state.ledgerPeople.forEach((p) => {
      list.push({
        key: `person-${p.id}`,
        at: Number(p.at || 0),
        type: "p",
        actor: null,
        label: p.name,
        personName: p.name,
      });
    });

    return list.sort((a, b) => b.at - a.at).slice(0, 150);
  }, [involves, state]);

  const actionVerb: Record<"c" | "e" | "d" | "r", string> = {
    c: "ثبت کرد",
    e: "ویرایش کرد",
    d: "حذف کرد",
    r: "بازگرداند",
  };
  const actionEmoji: Record<"c" | "e" | "d" | "r" | "p", string> = {
    c: "➕",
    e: "✏️",
    d: "🗑️",
    r: "♻️",
    p: "👤",
  };

  return (
    <Sheet title="🕘 تاریخچه" onClose={onClose}>
      <div className="seg" id="hseg">
        <div className={tab === "a" ? "on" : ""} onClick={() => setTab("a")}>
          فعالیت‌ها
        </div>
        <div className={tab === "x" ? "on" : ""} onClick={() => setTab("x")}>
          حذف‌شده‌ها {trash.length > 0 ? <span>({formatNumber(trash.length)})</span> : null}
        </div>
      </div>

      <div id="hsl" style={{ maxHeight: "52vh", overflow: "auto" }}>
        {!me ? (
          <div className="s" style={{ padding: "18px 0", textAlign: "center" }}>
            برای دیدن تاریخچه، اول نام خودتان را در «اعضا» انتخاب کنید.
          </div>
        ) : tab === "x" ? (
          trash.length ? (
            trash.map((doc) => {
              const title =
                doc.t === "pay"
                  ? `${personName(state, doc.from)} ← ${personName(state, doc.to)}`
                  : doc.title;
              const daysLeft = Math.max(
                1,
                Math.ceil(((doc.delAt || 0) + TRASH_DURATION - openedAt) / 86_400_000),
              );
              return (
                <div className="row" key={doc._d || doc.id}>
                  <div style={{ minWidth: 0 }}>
                    <b>{title}</b>
                    <div className="s">
                      {formatMoney(doc.amount)} · حذف: {formatDateTime(Number(doc.delAt || 0))}
                    </div>
                    <div className="s">{formatNumber(daysLeft)} روز تا پاک‌شدن دائمی</div>
                  </div>
                  {canModify(doc, me, isAdmin) && doc._d ? (
                    <button
                      type="button"
                      disabled={busyId === doc.id}
                      onClick={async () => {
                        setBusyId(doc.id);
                        try {
                          await onRestore(doc);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                    >
                      بازگردانی
                    </button>
                  ) : null}
                </div>
              );
            })
          ) : (
            <div className="s" style={{ padding: "18px 0", textAlign: "center" }}>
              چیزی حذف نشده.
            </div>
          )
        ) : events.length ? (
          events.map((ev) => (
            <div className="row" key={ev.key}>
              <div style={{ minWidth: 0 }}>
                {ev.type === "p" ? (
                  <>
                    {actionEmoji.p} عضو <b>{ev.personName}</b> اضافه شد
                  </>
                ) : (
                  <>
                    {actionEmoji[ev.type]}{" "}
                    <b>{ev.actor ? personName(state, ev.actor) : "یکی از اعضا"}</b>{" "}
                    {ev.isPay ? "پرداخت" : "هزینه"} را {actionVerb[ev.type]}
                    <div className="s">
                      {ev.label} · {formatMoney(ev.amount || 0)}
                    </div>
                  </>
                )}
              </div>
              <span className="s" style={{ whiteSpace: "nowrap" }}>
                {formatDateTime(ev.at)}
              </span>
            </div>
          ))
        ) : (
          <div className="s" style={{ padding: "18px 0", textAlign: "center" }}>
            هنوز رویدادی ثبت نشده.
          </div>
        )}
      </div>

      {tab === "x" && (
        <div className="s" id="hnt" style={{ textAlign: "center", marginTop: 8 }}>
          حذف‌شده‌ها تا ۷ روز می‌مانند و بعد برای همیشه پاک می‌شوند.
        </div>
      )}

      <button type="button" className="sb" id="sx" onClick={onClose}>
        بستن
      </button>
    </Sheet>
  );
}
