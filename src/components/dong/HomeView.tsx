"use client";

import { formatMoney, formatNumber } from "@/lib/dong/format";
import type { DongNotification } from "@/lib/dong/notifications";
import type { GroupState, MembershipDoc } from "@/lib/dong/types";
import {
  BellIcon,
  ChevronLeftIcon,
  DongMarkIcon,
  HelpHomeIcon,
  SettingsHomeIcon,
  UsersHomeIcon,
} from "./Common";

export interface GroupSummary {
  membership: MembershipDoc;
  state: GroupState | null;
  balance: number | null;
  total: number;
}

export function HomeView({
  activeGroupsCount,
  friendsCount,
  unreadCount,
  pendingRequests,
  onGoGroups,
  onOpenFriends,
  onOpenSettings,
  onOpenHelp,
  onOpenNotifications,
  onReviewPayments,
}: {
  activeGroupsCount: number;
  friendsCount: number;
  unreadCount: number;
  pendingRequests: DongNotification[];
  onGoGroups: () => void;
  onOpenFriends: () => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  onOpenNotifications: () => void;
  onReviewPayments: () => void;
}) {
  const firstRequest = pendingRequests[0];
  const inboxLabel = firstRequest
    ? pendingRequests.length === 1
      ? `${firstRequest.actor} · ${formatMoney(firstRequest.amount || 0)}`
      : `${formatNumber(pendingRequests.length)} درخواست در انتظار تأیید`
    : "";

  return (
    <div className="dg-home">
      <header className="dg-home-header">
        <button
          type="button"
          className="dg-home-bell dg-notif-btn"
          id="dgNotifHome"
          aria-label="اعلان‌ها"
          title="اعلان‌ها"
          onClick={onOpenNotifications}
        >
          <BellIcon />
          <span id="dgNotifHomeBadge" className="dg-notif-badge" hidden={unreadCount === 0}>
            {unreadCount > 0 ? formatNumber(unreadCount) : ""}
          </span>
        </button>
        <div className="dg-home-mark" aria-hidden="true">
          <DongMarkIcon />
        </div>
        <h1>دونگ</h1>
        <p>حساب‌ها را ساده و دوستانه تسویه کنید.</p>
      </header>

      <main className="dg-home-actions">
        <div id="dgPaymentInbox" aria-live="polite">
          {firstRequest ? (
            <button type="button" id="dgReviewPayments" onClick={onReviewPayments}>
              <span>
                <b>تأیید دریافت پرداخت</b>
                <small>{inboxLabel}</small>
              </span>
              <span>بررسی</span>
            </button>
          ) : null}
        </div>

        <button type="button" className="dg-home-group" id="mGoGroups" onClick={onGoGroups}>
          <span className="dg-home-action-icon">
            <UsersHomeIcon />
          </span>
          <span className="dg-home-action-text">
            <strong>گروه‌های من</strong>
            <small id="dgMainGroupsSub">
              {activeGroupsCount > 0
                ? `${formatNumber(activeGroupsCount)} گروه فعال`
                : "گروه‌ها و هزینه‌های خودتان را ببینید"}
            </small>
          </span>
          <span className="dg-home-group-end">
            {activeGroupsCount > 0 && (
              <span id="dgMainGroupsCnt" className="dg-home-count">
                {formatNumber(activeGroupsCount)}
              </span>
            )}
            <ChevronLeftIcon />
          </span>
        </button>

        <div className="dg-home-secondary">
          <button type="button" className="dg-home-link" id="mFriends" onClick={onOpenFriends}>
            <span className="dg-home-link-icon">
              <UsersHomeIcon />
            </span>
            <span>دوستان من</span>
            {friendsCount > 0 && (
              <span className="dg-home-link-cnt" id="dgFriendsCnt">
                {formatNumber(friendsCount)} نفر
              </span>
            )}
            <ChevronLeftIcon />
          </button>

          <button type="button" className="dg-home-link" id="mSettings" onClick={onOpenSettings}>
            <span className="dg-home-link-icon">
              <SettingsHomeIcon />
            </span>
            <span>تنظیمات</span>
            <ChevronLeftIcon />
          </button>

          <button type="button" className="dg-home-link" id="mHelp" onClick={onOpenHelp}>
            <span className="dg-home-link-icon">
              <HelpHomeIcon />
            </span>
            <span>راهنما</span>
            <ChevronLeftIcon />
          </button>
        </div>
      </main>
    </div>
  );
}
