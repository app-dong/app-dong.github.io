"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { groupCollection } from "@/lib/dong/client";
import { errorMessage, toEnglishDigits } from "@/lib/dong/format";
import {
  activeMemberships,
  buildGroupState,
  calculateLedger,
  isDemoGroup,
  visibleExpenses,
} from "@/lib/dong/ledger";
import {
  buildNotifications,
  readSeenMap,
  writeSeenMap,
  type DongNotification,
} from "@/lib/dong/notifications";
import type { AppView, MembershipDoc, ThemeMode } from "@/lib/dong/types";
import { ConfirmDialog, Toast } from "./Common";
import {
  CreateJoinGroupSheet,
  FriendsSheet,
  GroupsGearSheet,
  HelpSheet,
  IdentityRecoverySheet,
  InstallGuideSheet,
  NotificationsSheet,
  PaymentReviewSheet,
  ShareInviteSheet,
  SettingsSheet,
  type GroupModalMode,
} from "./GlobalSheets";
import { GroupContextSheet, RenameGroupSheet } from "./GroupSheets";
import { GroupsView } from "./GroupsView";
import { GroupView } from "./GroupView";
import { HomeView, type GroupSummary } from "./HomeView";
import { useBackEntry } from "./useBackEntry";
import { useDongActions } from "./useDongActions";
import { useDongData } from "./useDongData";
import { useFriends } from "./useFriends";
import { usePWA } from "./usePWA";

export default function DongApp() {
  const data = useDongData();
  const friendsStore = useFriends();
  const pwa = usePWA();
  const actions = useDongActions(data.uid, data.refreshMany, data.enqueueOutbox);

  const setWatched = data.setWatched;
  const getGroupDocs = data.getGroupDocs;
  const getSnapshot = data.getSnapshot;
  const syncFromGroups = friendsStore.syncFromGroups;

  const [view, setView] = useState<AppView>("main");
  const [returnView, setReturnView] = useState<"main" | "groups">("main");
  const [selectedMembershipId, setSelectedMembershipId] = useState<string | null>(null);

  const [groupModal, setGroupModal] = useState<GroupModalMode | null>(null);
  const [listContextGroup, setListContextGroup] = useState<MembershipDoc | null>(null);
  const [renamingGroup, setRenamingGroup] = useState<{
    membership: MembershipDoc;
    metaId?: string;
    currentName: string;
  } | null>(null);
  const [leaveDeleteTarget, setLeaveDeleteTarget] = useState<{
    membership: MembershipDoc;
    name: string;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [friendsOpen, setFriendsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [gearOpen, setGearOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [shareSheet, setShareSheet] = useState<{ name?: string; code?: string } | null>(null);
  const [reviewRequests, setReviewRequests] = useState<DongNotification[] | null>(null);

  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [theme, setTheme] = useState<ThemeMode>("system");
  const [themeReady, setThemeReady] = useState(false);
  const [savedName, setSavedName] = useState("");
  const [seenMap, setSeenMap] = useState<Record<string, string[]>>({});

  const cleanedGroups = useRef(new Set<string>());
  const autoShownRequests = useRef(new Set<string>());

  // دکمهٔ بک گوشی: داخل گروه ← فهرست گروه‌ها ← صفحهٔ اصلی ← خروج از برنامه
  useBackEntry(view === "groups" || (view === "group" && returnView === "groups"), () =>
    setView("main"),
  );
  useBackEntry(view === "group", () => setView(returnView));

  const notify = useCallback((text: string) => {
    setToast({ id: Date.now(), text });
  }, []);

  const memberships = useMemo(() => activeMemberships(data.userDocs), [data.userDocs]);
  const groupCols = useMemo(
    () => memberships.flatMap((m) => (m.gid ? [groupCollection(m.gid)] : [])),
    [memberships],
  );

  useEffect(() => {
    setWatched((cur) => {
      if (cur.length === groupCols.length && cur.every((c, i) => c === groupCols[i])) return cur;
      return groupCols;
    });
  }, [groupCols, setWatched]);

  const allSummaries = useMemo<GroupSummary[]>(
    () =>
      memberships.map((membership) => {
        const gid = membership.gid || "";
        const snap = gid ? getSnapshot(groupCollection(gid)) : undefined;
        if (!snap || !gid) return { membership, state: null, balance: null, total: 0 };
        const state = buildGroupState(getGroupDocs(gid));
        const me =
          membership.me && state.ledgerPeople.some((p) => p.id === membership.me)
            ? membership.me
            : null;
        const ledger = calculateLedger(state, visibleExpenses(state, me), state.pays);
        return {
          membership,
          state,
          balance: me ? Number(ledger.balances[me] || 0) : null,
          total: ledger.total,
        };
      }),
    [getGroupDocs, getSnapshot, memberships],
  );

  const visibleSummaries = useMemo(
    () => allSummaries.filter((s) => !isDemoGroup(s.state)),
    [allSummaries],
  );

  const selectedSummary = useMemo(
    () =>
      visibleSummaries.find(
        (s) => (s.membership._d || s.membership.id) === selectedMembershipId,
      ) || null,
    [selectedMembershipId, visibleSummaries],
  );

  const notifications = useMemo(
    () => buildNotifications(visibleSummaries, data.uid),
    [data.uid, visibleSummaries],
  );

  const unseenKeys = useMemo(() => {
    const keys = new Set<string>();
    notifications.forEach((n) => {
      if (!(seenMap[n.gid] || []).includes(n.id)) keys.add(`${n.id}:${n.gid}`);
    });
    return keys;
  }, [notifications, seenMap]);

  const pendingPaymentNotifs = useMemo(
    () => notifications.filter((n) => Boolean(n.request)),
    [notifications],
  );

  // بارگذاری تنظیمات اولیه مرورگر و پارامتر لینک دعوت ?join=XXXX
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const storedTheme = localStorage.getItem("dong_theme");
        if (storedTheme === "light" || storedTheme === "dark") setTheme(storedTheme);
        setSavedName((localStorage.getItem("dong_name") || "").trim());
        setSeenMap(readSeenMap());
      } catch {
        // ignore
      }
      setThemeReady(true);

      const url = new URL(window.location.href);
      if (url.searchParams.has("join")) {
        const raw = url.searchParams.get("join") || "";
        const digits = toEnglishDigits(raw).trim();
        url.searchParams.delete("join");
        window.history.replaceState(window.history.state, "", url.href);
        if (/^\d{4}$/.test(digits)) {
          setGroupModal({ mode: "join", initialCode: digits, fromQr: true });
        } else {
          notify("کد دعوت در لینک معتبر نیست.");
        }
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [notify]);

  // اعمال تم روشن / تاریک / سیستم دقیقاً مانند تابع C6 در نسخه اصلی
  useEffect(() => {
    if (!themeReady) return;
    const root = document.documentElement;
    if (theme === "light" || theme === "dark") root.setAttribute("data-theme", theme);
    else root.removeAttribute("data-theme");
    try {
      if (theme === "system") localStorage.removeItem("dong_theme");
      else localStorage.setItem("dong_theme", theme);
    } catch {
      // ignore
    }
    const isDark =
      theme === "dark" ||
      (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    root.style.colorScheme = isDark ? "dark" : "light";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", isDark ? "#0c1018" : "#2563eb");
  }, [theme, themeReady]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  // همگام‌سازی خودکار هم‌گروهی‌ها با «دوستان من»
  useEffect(() => {
    const names: string[] = [];
    visibleSummaries.forEach(({ membership, state }) => {
      if (!state || !membership.me) return;
      if (!state.people.some((p) => p.id === membership.me)) return;
      if (state.claims[membership.me] && state.claims[membership.me] !== data.uid) return;
      state.people.forEach((p) => {
        if (p.id !== membership.me && state.claims[p.id] !== data.uid) {
          names.push(p.name);
        }
      });
    });
    if (names.length) syncFromGroups(names);
  }, [data.uid, syncFromGroups, visibleSummaries]);

  // حذف عضویت گروه‌هایی که توسط ادمین برای همه پاک شده‌اند
  useEffect(() => {
    visibleSummaries.forEach(({ membership }) => {
      const key = membership._d || membership.id || "";
      const snap = membership.gid ? getSnapshot(groupCollection(membership.gid)) : undefined;
      if (!key || !snap || snap.fromCache || snap.docs.length !== 0 || cleanedGroups.current.has(key)) {
        return;
      }
      cleanedGroups.current.add(key);
      actions.leaveGroup(membership).catch(() => cleanedGroups.current.delete(key));
    });
  }, [actions, getSnapshot, visibleSummaries]);

  // نمایش خودکار پاپ‌آپ درخواست تأیید دریافت پرداخت در صفحه اصلی
  useEffect(() => {
    if (view !== "main" || !pendingPaymentNotifs.length) return;
    const fresh = pendingPaymentNotifs.filter(
      (n) => n.request && !autoShownRequests.current.has(`${n.gid}/${n.request.id}`),
    );
    if (!fresh.length) return;
    const timer = setTimeout(() => {
      fresh.forEach((n) => {
        if (n.request) autoShownRequests.current.add(`${n.gid}/${n.request.id}`);
      });
      setReviewRequests(pendingPaymentNotifs);
    }, 200);
    return () => clearTimeout(timer);
  }, [pendingPaymentNotifs, view]);

  const markAllNotificationsSeen = useCallback(() => {
    setSeenMap((prev) => {
      const next = { ...prev };
      notifications.forEach((n) => {
        const set = new Set(next[n.gid] || []);
        set.add(n.id);
        next[n.gid] = [...set].slice(-500);
      });
      writeSeenMap(next);
      return next;
    });
  }, [notifications]);

  const openGroup = useCallback(
    (membership: MembershipDoc) => {
      if (view === "main" || view === "groups") setReturnView(view);
      setSelectedMembershipId(membership._d || membership.id || null);
      setView("group");
      window.scrollTo(0, 0);
    },
    [view],
  );

  async function handleInstallClick() {
    if (pwa.installed) {
      notify("دونگ از قبل نصب شده است.");
      return;
    }
    if (!pwa.installAvailable) {
      setSettingsOpen(false);
      setInstallGuideOpen(true);
      return;
    }
    try {
      await pwa.install();
      notify("در حال نصب دونگ…");
    } catch {
      notify("نصب ممکن نشد. از منوی مرورگر گزینهٔ «نصب برنامه» را انتخاب کنید.");
    }
  }

  const contextGroupSummary = listContextGroup
    ? visibleSummaries.find(
        (s) => (s.membership._d || s.membership.id) === (listContextGroup._d || listContextGroup.id),
      ) || null
    : null;

  return (
    <div className="w" id="app">
      {data.initialLoading ? (
        <div className="msg">در حال بارگذاری…</div>
      ) : view === "main" ? (
        <HomeView
          activeGroupsCount={visibleSummaries.length}
          friendsCount={friendsStore.friends.length}
          unreadCount={unseenKeys.size}
          pendingRequests={pendingPaymentNotifs}
          onGoGroups={() => {
            setView("groups");
            window.scrollTo(0, 0);
          }}
          onOpenFriends={() => setFriendsOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenHelp={() => setHelpOpen(true)}
          onOpenNotifications={() => setNotificationsOpen(true)}
          onReviewPayments={() => setReviewRequests(pendingPaymentNotifs)}
        />
      ) : view === "groups" ? (
        <GroupsView
          summaries={visibleSummaries}
          unreadCount={unseenKeys.size}
          onBack={() => {
            setView("main");
            window.scrollTo(0, 0);
          }}
          onCreate={() => setGroupModal({ mode: "create" })}
          onJoin={() => setGroupModal({ mode: "join" })}
          onOpenGroup={openGroup}
          onGroupMenu={(m) => setListContextGroup(m)}
          onOpenGear={() => setGearOpen(true)}
          onOpenNotifications={() => setNotificationsOpen(true)}
        />
      ) : selectedSummary?.state ? (
        <GroupView
          key={selectedSummary.membership._d || selectedSummary.membership.id}
          membership={selectedSummary.membership}
          state={selectedSummary.state}
          uid={data.uid}
          friends={friendsStore.friends}
          unreadCount={unseenKeys.size}
          pendingOutboxCount={
            data.outbox.filter((o) => o.gid === selectedSummary.membership.gid).length
          }
          actions={actions}
          onBack={() => {
            setView(returnView);
            window.scrollTo(0, 0);
          }}
          onLeaveOrDeleteDone={() => {
            setView(returnView);
            window.scrollTo(0, 0);
          }}
          onOpenNotifications={() => setNotificationsOpen(true)}
          notify={notify}
        />
      ) : (
        <div className="msg">در حال بارگذاری…</div>
      )}

      {groupModal && (
        <CreateJoinGroupSheet
          config={groupModal}
          savedName={savedName}
          friends={friendsStore.friends}
          onClose={() => setGroupModal(null)}
          onCreate={async (input) => {
            const m = await actions.createGroup(input);
            setSavedName(input.myName);
            if (input.members.length) friendsStore.syncFromGroups(input.members);
            openGroup(m);
          }}
          onJoin={async (code, fromQr) => {
            const m = await actions.joinGroup(code, memberships, fromQr);
            openGroup(m);
          }}
        />
      )}

      {listContextGroup && (
        <GroupContextSheet
          groupName={contextGroupSummary?.state?.name || listContextGroup.name || "گروه"}
          inviteCode={contextGroupSummary?.state?.vc}
          isAdmin={listContextGroup.role === "admin"}
          fromList
          onOpenGroup={() => {
            const target = listContextGroup;
            setListContextGroup(null);
            openGroup(target);
          }}
          onShareInvite={() => {
            const name = contextGroupSummary?.state?.name || listContextGroup.name || "گروه";
            const code = contextGroupSummary?.state?.vc;
            setListContextGroup(null);
            if (code) setShareSheet({ name, code });
          }}
          onRenameGroup={() => {
            const target = listContextGroup;
            const name = contextGroupSummary?.state?.name || target.name || "گروه";
            const metaId = contextGroupSummary?.state?.metaId;
            setListContextGroup(null);
            setRenamingGroup({ membership: target, metaId, currentName: name });
          }}
          onDeleteOrLeave={() => {
            const target = listContextGroup;
            const name = contextGroupSummary?.state?.name || target.name || "گروه";
            setListContextGroup(null);
            setLeaveDeleteTarget({ membership: target, name });
          }}
          onClose={() => setListContextGroup(null)}
        />
      )}

      {renamingGroup && (
        <RenameGroupSheet
          currentName={renamingGroup.currentName}
          onSave={async (newName) => {
            if (!renamingGroup.membership.gid) return;
            await actions.renameGroup(
              renamingGroup.membership.gid,
              renamingGroup.metaId,
              renamingGroup.membership._d,
              newName,
            );
            notify("نام گروه تغییر کرد.");
          }}
          onClose={() => setRenamingGroup(null)}
        />
      )}

      {leaveDeleteTarget && (
        <ConfirmDialog
          title={
            leaveDeleteTarget.membership.role === "admin"
              ? `حذف گروه «${leaveDeleteTarget.name}»؟`
              : `ترک گروه «${leaveDeleteTarget.name}»؟`
          }
          message={
            leaveDeleteTarget.membership.role === "admin"
              ? "اطلاعات گروه برای همه‌ی اعضا پاک می‌شود و برگشت ندارد."
              : "فقط از لیست گروه‌های شما حذف می‌شود."
          }
          confirmLabel={
            leaveDeleteTarget.membership.role === "admin" ? "آره، حذف کن" : "آره، ترک کن"
          }
          busy={confirmBusy}
          onConfirm={async () => {
            setConfirmBusy(true);
            try {
              if (leaveDeleteTarget.membership.role === "admin") {
                await actions.deleteGroup(leaveDeleteTarget.membership);
              } else {
                await actions.leaveGroup(leaveDeleteTarget.membership);
              }
              setLeaveDeleteTarget(null);
            } catch (err) {
              notify(errorMessage(err));
            } finally {
              setConfirmBusy(false);
            }
          }}
          onClose={() => setLeaveDeleteTarget(null)}
        />
      )}

      {friendsOpen && (
        <FriendsSheet
          friends={friendsStore.friends}
          onAdd={friendsStore.addFriend}
          onRename={friendsStore.renameFriend}
          onRemove={friendsStore.removeFriend}
          onClose={() => setFriendsOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsSheet
          theme={theme}
          onThemeChange={setTheme}
          onInstall={handleInstallClick}
          installAvailable={pwa.installAvailable}
          installed={pwa.installed}
          onShareApp={() => {
            setSettingsOpen(false);
            setShareSheet({});
          }}
          onOpenRecovery={() => {
            setSettingsOpen(false);
            setRecoveryOpen(true);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {recoveryOpen && <IdentityRecoverySheet onClose={() => setRecoveryOpen(false)} />}

      {installGuideOpen && <InstallGuideSheet onClose={() => setInstallGuideOpen(false)} />}

      {gearOpen && (
        <GroupsGearSheet
          theme={theme}
          unreadCount={unseenKeys.size}
          onOpenNotifications={() => {
            setGearOpen(false);
            setNotificationsOpen(true);
          }}
          onOpenSettings={() => {
            setGearOpen(false);
            setSettingsOpen(true);
          }}
          onShareApp={() => {
            setGearOpen(false);
            setShareSheet({});
          }}
          onOpenHelp={() => {
            setGearOpen(false);
            setHelpOpen(true);
          }}
          onClose={() => setGearOpen(false)}
        />
      )}

      {helpOpen && <HelpSheet onClose={() => setHelpOpen(false)} />}

      {notificationsOpen && (
        <NotificationsSheet
          notifications={notifications}
          unseenKeys={unseenKeys}
          onMarkAllSeen={markAllNotificationsSeen}
          onSelectNotification={(item) => {
            setNotificationsOpen(false);
            if (item.request) {
              setReviewRequests([item]);
              return;
            }
            openGroup(item.membership);
          }}
          onClose={() => setNotificationsOpen(false)}
        />
      )}

      {shareSheet && (
        <ShareInviteSheet
          groupName={shareSheet.name}
          inviteCode={shareSheet.code}
          onClose={() => setShareSheet(null)}
        />
      )}

      {reviewRequests && (
        <PaymentReviewSheet
          requests={reviewRequests}
          onDecide={async (gid, req, decision, me) => {
            try {
              await actions.decidePayment(gid, req, decision, me);
              notify(
                decision === "approved"
                  ? "پرداخت با تأیید دریافت‌کننده ثبت شد."
                  : "درخواست پرداخت رد شد.",
              );
              setReviewRequests((prev) => {
                const rest = (prev || []).filter(
                  (x) => !(x.gid === gid && x.request?.id === req.id),
                );
                return rest.length ? rest : null;
              });
            } catch (err) {
              notify(errorMessage(err));
            }
          }}
          onClose={() => setReviewRequests(null)}
        />
      )}

      {toast && <Toast key={toast.id} message={toast.text} />}
    </div>
  );
}
