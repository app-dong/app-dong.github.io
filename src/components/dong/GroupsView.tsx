"use client";

import { useRef } from "react";
import { formatNumber } from "@/lib/dong/format";
import { calculateBalances } from "@/lib/dong/ledger";
import type { MembershipDoc } from "@/lib/dong/types";
import { BackIcon, BalanceSpan, BellIcon, DotsIcon, GearIcon } from "./Common";
import type { GroupSummary } from "./HomeView";

export function GroupsView({
  summaries,
  unreadCount,
  onBack,
  onCreate,
  onJoin,
  onOpenGroup,
  onGroupMenu,
  onOpenGear,
  onOpenNotifications,
}: {
  summaries: GroupSummary[];
  unreadCount: number;
  onBack: () => void;
  onCreate: () => void;
  onJoin: () => void;
  onOpenGroup: (membership: MembershipDoc) => void;
  onGroupMenu: (membership: MembershipDoc) => void;
  onOpenGear: () => void;
  onOpenNotifications: () => void;
}) {
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const startPos = useRef({ x: 0, y: 0 });

  const clearHold = () => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };

  return (
    <>
      <div className="home-hd">
        <div className="home-title-wrap">
          <button className="icon-btn" id="gbk" aria-label="بازگشت به صفحه اصلی" onClick={onBack}>
            <BackIcon />
          </button>
          <h1>🧾 گروه‌های من</h1>
        </div>
        <div className="hd-act">
          <button
            type="button"
            className="icon-btn dg-notif-btn"
            id="dgGroupsNotif"
            aria-label="اعلان‌ها"
            title="اعلان‌ها"
            onClick={onOpenNotifications}
          >
            <BellIcon />
            <span id="dgGroupsNotifBadge" className="dg-notif-badge" hidden={unreadCount === 0}>
              {unreadCount > 0 ? formatNumber(unreadCount) : ""}
            </span>
          </button>
          <button
            className="icon-btn"
            id="dgGroupsGear"
            aria-label="تنظیمات و گزینه‌ها"
            title="تنظیمات و گزینه‌ها"
            onClick={onOpenGear}
          >
            <GearIcon />
          </button>
        </div>
      </div>

      <div id="gl">
        {summaries.length === 0 ? (
          <div className="msg">
            هنوز عضو گروهی نیستید.
            <br />
            با دکمه‌های پایین صفحه گروه بسازید یا با کد دعوت وارد شوید.
          </div>
        ) : (
          <>
            {summaries.map(({ membership, state }) => {
              const hasMe = Boolean(
                state && membership.me && state.ledgerPeople.some((p) => p.id === membership.me),
              );
              const myBal =
                state && hasMe && membership.me ? calculateBalances(state)[membership.me] || 0 : 0;

              return (
                <div
                  key={membership._d || membership.id}
                  className="row"
                  style={{ cursor: "pointer" }}
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    longPressed.current = false;
                    startPos.current = { x: e.clientX, y: e.clientY };
                    clearHold();
                    holdTimer.current = setTimeout(() => {
                      holdTimer.current = null;
                      longPressed.current = true;
                      onGroupMenu(membership);
                    }, 500);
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
                    onOpenGroup(membership);
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <b>{state?.name || membership.name || "گروه"}</b>
                    {membership.role === "admin" && <span className="b pu">👑 ادمین</span>}
                    <div className="s">
                      {!state ? (
                        "…"
                      ) : hasMe ? (
                        <BalanceSpan value={myBal} />
                      ) : (
                        <span>برای دیدن بدهی/طلب، نام خود را در گروه انتخاب کنید</span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="dt"
                    aria-label="گزینه‌ها"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      longPressed.current = false;
                      onGroupMenu(membership);
                    }}
                  >
                    <DotsIcon />
                  </button>
                </div>
              );
            })}
            <div className="s" style={{ textAlign: "center", marginTop: 8 }}>
              برای گزینه‌های بیشتر (حذف و…)، روی گروه نگه دارید
            </div>
          </>
        )}
      </div>

      <div id="hb">
        <button type="button" id="hn" onClick={onCreate}>
          ➕ ساخت گروه جدید
        </button>
        <button type="button" id="hj" onClick={onJoin}>
          🔑 ورود با کد دعوت
        </button>
      </div>
    </>
  );
}
