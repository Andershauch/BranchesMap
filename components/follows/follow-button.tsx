"use client";

import { useEffect } from "react";

import { useLocalFollows } from "@/lib/client/use-local-follows";

/**
 * Follows a municipality in this browser only. When it is shown on the
 * municipality's own page, the visitor has now seen the current data, so any
 * "new update" marker is cleared.
 */
export function FollowButton({
  slug,
  version,
  labels,
}: {
  slug: string;
  /** The municipality's data version as the server saw it for this page. */
  version: string | null;
  labels: { follow: string; following: string };
}) {
  const { followedSlugs, follow, markAsSeen, storageAvailable } = useLocalFollows();
  const isFollowing = followedSlugs.includes(slug);

  useEffect(() => {
    if (isFollowing && version) {
      markAsSeen(slug, version);
    }
  }, [isFollowing, markAsSeen, slug, version]);

  return (
    <button
      type="button"
      disabled={isFollowing || !storageAvailable}
      onClick={() => follow(slug, version)}
      className={`inline-flex rounded-full px-4 py-3 text-sm font-semibold transition ${
        isFollowing || !storageAvailable
          ? "bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-surface)]"
          : "bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] hover:opacity-95"
      }`}
    >
      {isFollowing ? labels.following : labels.follow}
    </button>
  );
}
