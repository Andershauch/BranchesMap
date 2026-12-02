"use client";

import Link from "next/link";
import { useState } from "react";

import { useLocalFollows } from "@/lib/client/use-local-follows";
import type { getFollowsCopy } from "@/lib/i18n/follows-copy";
import { intlLocaleMap, isRtlLocale, type AppLocale } from "@/lib/i18n/config";

/** The followed municipalities of this browser, with the means to stop following or erase everything. */
export function LocalFollowsList({
  locale,
  municipalities,
  copy,
}: {
  locale: AppLocale;
  municipalities: Array<{ slug: string; name: string }>;
  copy: ReturnType<typeof getFollowsCopy>;
}) {
  const { follows, updatedSlugs, storageAvailable, unfollow, markAsSeen, clearAll } = useLocalFollows();
  const [cleared, setCleared] = useState(false);
  const names = new Map(municipalities.map((municipality) => [municipality.slug, municipality.name]));
  // A municipality that no longer exists on the map cannot be opened, so it is not listed.
  const visible = follows.filter((follow) => names.has(follow.slug));
  const isRtl = isRtlLocale(locale);
  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(intlLocaleMap[locale], { dateStyle: "medium" }).format(new Date(value));

  return (
    <>
      {!storageAvailable ? (
        <p role="alert" className="rounded-[1.25rem] bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {copy.unavailable}
        </p>
      ) : null}

      {visible.length === 0 ? (
        <section className="rounded-[1.8rem] border border-dashed border-slate-300 bg-white/84 p-8 text-center shadow-[0_18px_60px_rgba(15,23,42,0.04)]">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">{copy.emptyTitle}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-slate-600">{copy.emptyBody}</p>
          <Link
            href={`/${locale}`}
            className="mt-6 inline-flex rounded-full bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-700"
          >
            {copy.goToMap}
          </Link>
        </section>
      ) : (
        <section className="grid gap-4">
          {visible.map((follow) => {
            const hasUpdate = updatedSlugs.includes(follow.slug);

            return (
              <article
                key={follow.slug}
                className="rounded-[1.75rem] border border-slate-900/10 bg-white/92 p-5 shadow-[0_18px_60px_rgba(15,23,42,0.06)]"
              >
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div className="text-start">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 dir="auto" className="text-xl font-semibold tracking-tight text-slate-900">
                        {names.get(follow.slug)}
                      </h2>
                      {hasUpdate ? (
                        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                          {copy.newUpdate}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-sm text-slate-600">
                      {copy.followedSince}: {formatDate(follow.followedAt)}
                    </p>
                  </div>
                  <div className={`flex flex-wrap items-center gap-2 ${isRtl ? "justify-start" : "justify-end"}`}>
                    <Link
                      href={`/${locale}/kommuner/${follow.slug}`}
                      className="inline-flex rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700"
                    >
                      {copy.openMunicipality}
                    </Link>
                    {hasUpdate ? (
                      <button
                        type="button"
                        onClick={() => markAsSeen(follow.slug)}
                        className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 transition hover:border-amber-400 hover:bg-amber-100"
                      >
                        {copy.markSeen}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => unfollow(follow.slug)}
                      className="inline-flex rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-900 hover:text-slate-900"
                    >
                      {copy.remove}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      <section className="rounded-[1.6rem] border border-slate-900/10 bg-white/88 p-5 text-start">
        <p className="text-sm leading-6 text-slate-600">{copy.storageNote}</p>
        <button
          type="button"
          onClick={() => {
            clearAll();
            setCleared(true);
          }}
          className="mt-4 inline-flex rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-900 hover:text-slate-900"
        >
          {copy.clearAll}
        </button>
        {cleared ? (
          <p role="status" className="mt-3 text-sm font-medium text-emerald-700">
            {copy.cleared}
          </p>
        ) : null}
      </section>
    </>
  );
}
