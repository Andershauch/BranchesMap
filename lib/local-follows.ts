/**
 * Followed municipalities live only in the visitor's browser. Nothing here
 * identifies a person, and the server never sees the list.
 *
 * To tell when a followed municipality has changed, the browser remembers the
 * short "version" of its data that it last saw, and compares it with the
 * versions the server publishes for every municipality.
 */
export const localFollowsStorageKey = "jobvej:follows:v1";

export type LocalFollow = {
  slug: string;
  followedAt: string;
  /** The data version last seen, or null until the first versions have arrived. */
  seenVersion: string | null;
};

export type MunicipalityVersions = Record<string, string>;

const maxFollows = 60;
const slugPattern = /^[a-z0-9-]{2,64}$/;
const versionPattern = /^[a-f0-9]{8,64}$/;

/** A short, stable fingerprint of a municipality's data. */
export function toShortVersion(hash: string) {
  return hash.slice(0, 16);
}

export function parseLocalFollows(raw: string | null): LocalFollow[] {
  if (!raw) {
    return [];
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  const list = (parsed as { follows?: unknown } | null)?.follows;

  if (!Array.isArray(list)) {
    return [];
  }

  const seen = new Set<string>();
  const follows: LocalFollow[] = [];

  for (const entry of list) {
    const { slug, followedAt, seenVersion } = (entry ?? {}) as Record<string, unknown>;

    if (typeof slug !== "string" || !slugPattern.test(slug) || seen.has(slug)) {
      continue;
    }

    if (typeof followedAt !== "string" || Number.isNaN(Date.parse(followedAt))) {
      continue;
    }

    seen.add(slug);
    follows.push({
      slug,
      followedAt,
      seenVersion: typeof seenVersion === "string" && versionPattern.test(seenVersion) ? seenVersion : null,
    });
  }

  return follows.slice(0, maxFollows);
}

export function serializeLocalFollows(follows: LocalFollow[]) {
  return JSON.stringify({ follows });
}

export function addFollow(follows: LocalFollow[], slug: string, version: string | null, now = new Date()) {
  if (!slugPattern.test(slug) || follows.some((follow) => follow.slug === slug) || follows.length >= maxFollows) {
    return follows;
  }

  return [
    { slug, followedAt: now.toISOString(), seenVersion: version && versionPattern.test(version) ? version : null },
    ...follows,
  ];
}

export function removeFollow(follows: LocalFollow[], slug: string) {
  return follows.some((follow) => follow.slug === slug) ? follows.filter((follow) => follow.slug !== slug) : follows;
}

/** Records that the visitor has now seen the given version. */
export function markSeen(follows: LocalFollow[], slug: string, version: string | null | undefined) {
  if (!version || !versionPattern.test(version)) {
    return follows;
  }

  let changed = false;
  const next = follows.map((follow) => {
    if (follow.slug !== slug || follow.seenVersion === version) {
      return follow;
    }

    changed = true;
    return { ...follow, seenVersion: version };
  });

  return changed ? next : follows;
}

/**
 * A municipality followed before any versions were known has nothing to compare
 * with, so the first version it is given becomes the starting point. Returns the
 * same list when nothing needed filling in.
 */
export function applyBaseline(follows: LocalFollow[], versions: MunicipalityVersions) {
  let changed = false;
  const next = follows.map((follow) => {
    const version = versions[follow.slug];

    if (follow.seenVersion === null && version && versionPattern.test(version)) {
      changed = true;
      return { ...follow, seenVersion: version };
    }

    return follow;
  });

  return changed ? next : follows;
}

export function getUpdatedSlugs(follows: LocalFollow[], versions: MunicipalityVersions | null) {
  if (!versions) {
    return [];
  }

  return follows
    .filter((follow) => follow.seenVersion !== null && versions[follow.slug] && versions[follow.slug] !== follow.seenVersion)
    .map((follow) => follow.slug);
}
