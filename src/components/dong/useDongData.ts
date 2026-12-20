"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getDocument,
  getUserId,
  isNetworkError,
  listCollection,
  pollCollections,
  readCachedDocs,
  readOutbox,
  setDocument,
  userCollection,
  writeCachedDocs,
  writeOutbox,
} from "@/lib/dong/client";
import type { GroupDoc, MembershipDoc, OutboxItem, StoredDoc } from "@/lib/dong/types";

interface Snapshot {
  docs: Array<StoredDoc<unknown>>;
  version: string | null;
  fromCache: boolean;
}

export function useDongData() {
  const [uid, setUid] = useState("");
  const [snapshots, setSnapshots] = useState<Record<string, Snapshot>>({});
  const [watched, setWatched] = useState<string[]>([]);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const versions = useRef(new Map<string, string | null>());
  const snapshotsRef = useRef(snapshots);
  const polling = useRef(false);
  const flushing = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    snapshotsRef.current = snapshots;
  }, [snapshots]);

  const applySnapshot = useCallback(
    (collection: string, docs: Array<StoredDoc<unknown>>, version: string | null, fromCache = false) => {
      versions.current.set(collection, version);
      if (!fromCache) writeCachedDocs(collection, docs);
      if (!mounted.current) return;
      setSnapshots((current) => ({
        ...current,
        [collection]: { docs, version, fromCache },
      }));
    },
    [],
  );

  const refreshCollection = useCallback(
    async (collection: string) => {
      try {
        const result = await listCollection<unknown>(collection);
        applySnapshot(collection, result.docs, result.version, false);
        return result.docs;
      } catch (error) {
        if (isNetworkError(error)) {
          const cached = readCachedDocs(collection);
          if (cached) {
            applySnapshot(collection, cached, versions.current.get(collection) || null, true);
            return cached;
          }
        }
        throw error;
      }
    },
    [applySnapshot],
  );

  const refreshMany = useCallback(
    async (collections: string[]) => {
      const unique = [...new Set(collections.filter(Boolean))];
      await Promise.allSettled(unique.map((c) => refreshCollection(c)));
    },
    [refreshCollection],
  );

  const enqueueOutbox = useCallback((item: OutboxItem) => {
    setOutbox((prev) => {
      const next = [...prev, item];
      writeOutbox(next);
      return next;
    });
  }, []);

  const flushOutbox = useCallback(async () => {
    if (flushing.current || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
    const queue = readOutbox();
    if (!queue.length) return;
    flushing.current = true;
    const touched = new Set<string>();
    try {
      while (queue.length) {
        const item = queue[0];
        const slash = item.path.lastIndexOf("/");
        const col = item.path.slice(0, slash);
        const id = item.path.slice(slash + 1);
        try {
          if (item.data.t === "pay" && item.data.status === "pending") {
            const existing = await getDocument<Record<string, unknown>>(col, id);
            if (existing.exists && existing.data?.status !== "pending") {
              queue.shift();
              writeOutbox(queue);
              setOutbox([...queue]);
              continue;
            }
          }
          await setDocument(col, id, item.data);
          touched.add(col);
          queue.shift();
          writeOutbox(queue);
          setOutbox([...queue]);
        } catch (err) {
          if (isNetworkError(err)) break;
          queue.shift();
          writeOutbox(queue);
          setOutbox([...queue]);
        }
      }
    } finally {
      flushing.current = false;
      if (touched.size) {
        await refreshMany([...touched]);
      }
    }
  }, [refreshMany]);

  const subscriptions = useMemo(() => {
    if (!uid) return [];
    return [...new Set([userCollection(uid), ...watched])];
  }, [uid, watched]);

  const poll = useCallback(async () => {
    if (polling.current || !subscriptions.length || document.hidden || navigator.onLine === false) return;
    polling.current = true;
    const current = subscriptions.map((col) => ({ col, v: versions.current.get(col) ?? null }));
    try {
      const result = await pollCollections(current);
      result.changes.forEach((change) => {
        const sub = current[change.i];
        if (sub) applySnapshot(sub.col, change.docs || [], change.v, false);
      });
    } catch {
      // ignore offline poll errors
    } finally {
      polling.current = false;
    }
  }, [applySnapshot, subscriptions]);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      const id = getUserId();
      setUid(id);
      setOutbox(readOutbox());
      const own = userCollection(id);
      const cached = readCachedDocs(own);
      if (cached) applySnapshot(own, cached, null, true);
      refreshCollection(own).catch(() => undefined);
      flushOutbox().catch(() => undefined);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
      mounted.current = false;
    };
  }, [applySnapshot, flushOutbox, refreshCollection]);

  useEffect(() => {
    const timer = setTimeout(() => {
      subscriptions.forEach((collection) => {
        if (snapshotsRef.current[collection]) return;
        const cached = readCachedDocs(collection);
        if (cached) applySnapshot(collection, cached, null, true);
        refreshCollection(collection).catch(() => undefined);
      });
      poll();
    }, 0);
    return () => clearTimeout(timer);
  }, [applySnapshot, poll, refreshCollection, subscriptions]);

  useEffect(() => {
    const pollTimer = setInterval(poll, 3000);
    const flushTimer = setInterval(() => {
      flushOutbox().catch(() => undefined);
    }, 15_000);
    const onVis = () => {
      if (!document.hidden) {
        poll();
        flushOutbox().catch(() => undefined);
      }
    };
    const onOnline = () => {
      flushOutbox().catch(() => undefined);
      subscriptions.forEach((c) => refreshCollection(c).catch(() => undefined));
      poll();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onOnline);
    return () => {
      clearInterval(pollTimer);
      clearInterval(flushTimer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onOnline);
    };
  }, [flushOutbox, poll, refreshCollection, subscriptions]);

  const userDocs = useMemo(() => {
    if (!uid) return [] as Array<StoredDoc<MembershipDoc>>;
    return (snapshots[userCollection(uid)]?.docs || []) as Array<StoredDoc<MembershipDoc>>;
  }, [snapshots, uid]);

  const getGroupDocs = useCallback(
    (gid: string): Array<StoredDoc<GroupDoc>> => {
      const col = `gx_${gid}`;
      const base = (snapshots[col]?.docs || []) as Array<StoredDoc<GroupDoc>>;
      const existingIds = new Set(base.map((d) => d.data.id || d.id));
      const pending = outbox
        .filter((item) => item.gid === gid && item.data.id && !existingIds.has(item.data.id))
        .map((item) => ({
          id: item.data.id as string,
          data: { ...item.data, _pending: 1 } as GroupDoc,
        }));
      return pending.length ? [...base, ...pending] : base;
    },
    [outbox, snapshots],
  );

  const getSnapshot = useCallback((collection: string) => snapshots[collection], [snapshots]);

  return {
    uid,
    userDocs,
    outbox,
    watched,
    setWatched,
    getGroupDocs,
    getSnapshot,
    enqueueOutbox,
    refreshCollection,
    refreshMany,
    poll,
    initialLoading: Boolean(!uid || (!snapshots[userCollection(uid)] && navigator.onLine !== false)),
  };
}
