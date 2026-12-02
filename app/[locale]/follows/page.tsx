import { unstable_noStore as noStore } from "next/cache";
import { notFound } from "next/navigation";

import { LocalFollowsList } from "@/components/follows/local-follows-list";
import { getMunicipalitySummaries } from "@/lib/data/municipalities";
import { getFollowsCopy } from "@/lib/i18n/follows-copy";
import { isRtlLocale, isValidLocale, type AppLocale } from "@/lib/i18n/config";

type FollowsPageProps = {
  params: Promise<{
    locale: string;
  }>;
};

/**
 * Followed municipalities are kept in the visitor's own browser, so this page needs no
 * account and the server never learns who follows what. It only supplies the names.
 */
export default async function FollowsPage({ params }: FollowsPageProps) {
  noStore();

  const { locale } = await params;

  if (!isValidLocale(locale)) {
    notFound();
  }

  const activeLocale = locale as AppLocale;
  const copy = getFollowsCopy(activeLocale);
  const municipalities = (await getMunicipalitySummaries()).map(({ slug, name }) => ({ slug, name }));

  return (
    <main
      dir={isRtlLocale(activeLocale) ? "rtl" : "ltr"}
      className="min-h-screen bg-[linear-gradient(180deg,#f7f5ef_0%,#eef4f3_100%)] px-4 py-8 text-slate-900 sm:px-6 sm:py-12"
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <section className="rounded-[2rem] border border-slate-900/10 bg-white/92 p-6 shadow-[0_24px_80px_rgba(15,23,42,0.08)] sm:p-8">
          <div className="text-start">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-teal-700">{copy.eyebrow}</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">{copy.title}</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">{copy.intro}</p>
          </div>
        </section>

        <LocalFollowsList locale={activeLocale} municipalities={municipalities} copy={copy} />
      </div>
    </main>
  );
}
