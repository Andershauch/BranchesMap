"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import {
  addFollow,
  applyBaseline,
  getUpdatedSlugs,
  localFollowsStorageKey,
  markSeen,
  parseLocalFollows,
  removeFollow,
  serializeLocalFollows,
  type LocalFollow,
  type MunicipalityVersions,
} from "@/lib/local-follows";

const changeEvent = "jobvej:follows-changed";
const noFollows: LocalFollow[] = [];

let lastRaw: string | null | undefined;
let lastFollows: LocalFollow[] = noFollows;
let versionsRequest: Promise<MunicipalityVersions | null> | null = null;

function readRaw() {
  try {
    return window.localStorage.getItem(localFollowsStorageKey);
  } catch {
    return null;
  }
}

/** The same array is returned until the stored text changes, which React requires. */
function readFollows() {
  const raw = readRaw();

  if (raw !== lastRaw) {
    lastRaw = raw;
    lastFollows = raw ? parseLocalFollows(raw) : noFollows;
  }

  return lastFollows;
}

function writeFollows(next: LocalFollow[]) {
  if (next === readFollows()) {
    return;
  }

  try {
    window.localStorage.setItem(localFollowsStorageKey, serializeLocalFollows(next));
  } catch {
    // The browser may refuse storage, for example in a private window. The list then stays empty.
  }

  window.dispatchEvent(new Event(changeEvent));
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(changeEvent, onChange);

  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(changeEvent, onChange);
  };
}

function subscribeNever() {
  return () => {};
}

function loadVersions() {
  versionsRequest ??= fetch("/api/municipality-versions", { credentials: "omit" })
    .then(async (response) => {
      if (!response.ok) {
        return null;
      }

      const payload = (await response.json()) as { ok?: boolean; versions?: MunicipalityVersions };

      return payload.ok && payload.versions ? payload.versions : null;
    })
    .catch(() => null)
    .then((versions) => {
      // A failed request may be tried again the next time something asks.
      if (!versions) {
        versionsRequest = null;
      }

      return versions;
    });

  return versionsRequest;
}

/** Whether the browser lets this page keep the list at all. */
function canStore() {
  try {
    const probe = "jobvej:probe";
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

/**
 * The visitor's followed municipalities, kept in this browser only. `versions`
 * are the server's current data versions, used to tell what has changed.
 */
export function useLocalFollows() {
  const follows = useSyncExternalStore(subscribe, readFollows, () => noFollows);
  const [versions, setVersions] = useState<MunicipalityVersions | null>(null);
  const storageAvailable = useSyncExternalStore(subscribeNever, canStore, () => true);

  useEffect(() => {
    let active = true;

    loadVersions().then((loaded) => {
      if (active && loaded) {
        setVersions(loaded);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (versions) {
      writeFollows(applyBaseline(readFollows(), versions));
    }
  }, [versions, follows]);

  const follow = useCallback(
    (slug: string, version?: string | null) => {
      writeFollows(addFollow(readFollows(), slug, version ?? versions?.[slug] ?? null));
    },
    [versions],
  );
  const unfollow = useCallback((slug: string) => writeFollows(removeFollow(readFollows(), slug)), []);
  const markAsSeen = useCallback(
    (slug: string, version?: string | null) => {
      writeFollows(markSeen(readFollows(), slug, version ?? versions?.[slug]));
    },
    [versions],
  );
  const clearAll = useCallback(() => {
    try {
      window.localStorage.removeItem(localFollowsStorageKey);
    } catch {
      // Nothing was stored if the browser refuses storage.
    }

    window.dispatchEvent(new Event(changeEvent));
  }, []);

  return {
    follows,
    followedSlugs: follows.map((entry) => entry.slug),
    updatedSlugs: getUpdatedSlugs(follows, versions),
    storageAvailable,
    follow,
    unfollow,
    markAsSeen,
    clearAll,
  };
}
