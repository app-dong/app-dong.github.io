"use client";

import { useCallback, useEffect, useState } from "react";
import { cleanName, makeId, normalizeName } from "@/lib/dong/format";
import type { Friend } from "@/lib/dong/types";

const STORAGE_KEY = "dong_friends_v1";
const SKIP_KEY = "dong_friends_v1_skip";

function readFriends(): Friend[] {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]") as unknown;
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    return value.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const candidate = item as Partial<Friend>;
      const name = cleanName(candidate.name);
      const key = normalizeName(name);
      if (!key || name.length > 30 || seen.has(key)) return [];
      seen.add(key);
      return [{ id: String(candidate.id || makeId()), name }];
    });
  } catch {
    return [];
  }
}

function readSkipped(): Set<string> {
  try {
    const arr = JSON.parse(localStorage.getItem(SKIP_KEY) || "[]") as unknown;
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function addSkippedName(name: string | undefined) {
  const key = normalizeName(name);
  if (!key) return;
  const skipped = readSkipped();
  skipped.add(key);
  try {
    localStorage.setItem(SKIP_KEY, JSON.stringify([...skipped]));
  } catch {
    // ignore
  }
}

export function useFriends() {
  const [friends, setFriends] = useState<Friend[]>([]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFriends(readFriends());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const persist = useCallback((next: Friend[]) => {
    setFriends(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const addFriend = useCallback(
    (rawName: string): { added: boolean; err?: string } => {
      const name = cleanName(rawName);
      const key = normalizeName(name);
      if (!key || name.length > 30) {
        return { added: false, err: "نام را بین ۱ تا ۳۰ نویسه وارد کنید." };
      }
      if (friends.some((f) => normalizeName(f.name) === key)) {
        return { added: false, err: "این نام قبلاً در لیست دوستان ثبت شده است." };
      }
      persist([...friends, { id: makeId(), name }]);
      return { added: true };
    },
    [friends, persist],
  );

  const syncFromGroups = useCallback(
    (names: string[]) => {
      const current = readFriends();
      const seen = readSkipped();
      current.forEach((f) => seen.add(normalizeName(f.name)));
      let added = 0;
      const next = [...current];
      names.forEach((raw) => {
        const name = cleanName(raw);
        const key = normalizeName(name);
        if (!key || name.length > 30 || seen.has(key)) return;
        seen.add(key);
        next.push({ id: makeId(), name });
        added += 1;
      });
      if (added > 0) persist(next);
    },
    [persist],
  );

  const renameFriend = useCallback(
    (id: string, rawName: string): { ok: boolean; err?: string } => {
      const name = cleanName(rawName);
      const key = normalizeName(name);
      if (!key || name.length > 30) {
        return { ok: false, err: "نام دوست را بین ۱ تا ۳۰ نویسه وارد کنید." };
      }
      if (friends.some((f) => f.id !== id && normalizeName(f.name) === key)) {
        return { ok: false, err: "دوستی با این نام از قبل وجود دارد." };
      }
      const next = friends.map((f) => {
        if (f.id !== id) return f;
        if (normalizeName(f.name) !== key) addSkippedName(f.name);
        return { ...f, name };
      });
      persist(next);
      return { ok: true };
    },
    [friends, persist],
  );

  const removeFriend = useCallback(
    (id: string) => {
      addSkippedName(friends.find((f) => f.id === id)?.name);
      persist(friends.filter((f) => f.id !== id));
    },
    [friends, persist],
  );

  return { friends, addFriend, syncFromGroups, renameFriend, removeFriend };
}
