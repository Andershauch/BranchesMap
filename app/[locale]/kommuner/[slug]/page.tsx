import Link from "next/link";
import { notFound } from "next/navigation";
import { FollowButton } from "@/components/follows/follow-button";
import { getMunicipalityBySlug, getMunicipalitySummaries } from "@/lib/data/municipalities";
import { getIndustryLabel } from "@/lib/i18n/format";
import { getJobindsatsTitleTranslator } from "@/lib/i18n/jobindsats-titles";
import { isRtlLocale, isValidLocale, locales, type AppLocale } from "@/lib/i18n/config";
import { getRuntimeDictionary } from "@/lib/i18n/runtime-dictionaries";
import {
  buildJobnetIndustrySearchUrl,
  buildMunicipalityAdditionalIndustriesHeading,
  buildMunicipalityDataPeriod,
  buildMunicipalityDataStatus,
  buildMunicipalityTopIndustriesHeading,
} from "@/lib/municipality-presentation";
import { isKioskDevice } from "@/lib/server/kiosk-device";
import { getMunicipalityVersion } from "@/lib/server/municipality-versions";

export const dynamic = "force-dynamic";

type MunicipalityPageProps = {
  params: Promise<{
    locale: string;
    slug: string;
  }>;
};

export async function generateStaticParams() {
  const municipalities = await getMunicipalitySummaries();

  return locales.flatMap((locale) =>
    municipalities.map((municipality) => ({
      locale,
      slug: municipality.slug,
    })),
  );
}

export default async function MunicipalityPage({ params }: MunicipalityPageProps) {
  const { locale, slug } = await params;

  if (!isValidLocale(locale)) {
    notFound();
  }

  const [municipality, dictionary, translateJobindsatsRepresentativeTitle] = await Promise.all([
    getMunicipalityBySlug(slug),
    getRuntimeDictionary(locale as AppLocale),
    getJobindsatsTitleTranslator(),
  ]);

  if (!municipality) {
    notFound();
  }

  const [kioskDevice, followVersion] = await Promise.all([isKioskDevice(), getMunicipalityVersion(slug)]);
  const activeLocale = locale as AppLocale;
  const isRtl = isRtlLocale(activeLocale);
  const industryOverview = municipality.industryOverview.map((industry) => ({
    ...industry,
    label: getIndustryLabel(dictionary, industry.code, industry.name),
    jobnetUrl: buildJobnetIndustrySearchUrl(municipality.name, industry.name),
  }));
  const additionalIndustryOverview = industryOverview.slice(3, 10);
  const followsLabel = dictionary.municipalityPage.viewFollowing;
  const dataPeriodText = buildMunicipalityDataPeriod(activeLocale, municipality.dataPeriod, dictionary);

  return (
    <main
      dir={isRtl ? "rtl" : "ltr"}
      className="min-h-[calc(100dvh-4rem)] px-4 py-4 text-[var(--md-sys-color-on-surface)] sm:px-6 sm:py-6"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 sm:gap-6">
        <section className="rounded-[1.75rem] bg-[var(--md-sys-color-surface-container)] px-5 py-5 shadow-[0_1px_3px_var(--md-sys-color-shadow)] sm:px-6">
          <Link
            href={`/${locale}`}
            className="inline-flex rounded-full bg-[var(--md-sys-color-surface-container-high)] px-4 py-2 text-sm font-medium text-[var(--md-sys-color-on-surface)] transition hover:bg-[var(--md-sys-color-surface-container-highest)]"
          >
            {dictionary.municipality.backToMap}
          </Link>

          <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl text-start">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--md-sys-color-primary)]">
                {dictionary.municipality.kicker}
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[var(--md-sys-color-on-surface)] sm:text-5xl">
                {municipality.name}
              </h1>

              <div className={kioskDevice ? "hidden" : "mt-6 flex flex-wrap gap-3"}>
                {kioskDevice ? null : (
                  <>
                    <FollowButton
                      slug={municipality.slug}
                      version={followVersion}
                      labels={{
                        follow: dictionary.municipalityPage.followMunicipality,
                        following: dictionary.municipalityPage.following,
                      }}
                    />
                    <Link
                      href={`/${locale}/follows`}
                      className="inline-flex rounded-full bg-[var(--md-sys-color-surface-container-high)] px-4 py-3 text-sm font-medium text-[var(--md-sys-color-on-surface)] transition hover:bg-[var(--md-sys-color-surface-container-highest)]"
                    >
                      {followsLabel}
                    </Link>
                  </>
                )}
              </div>
            </div>

            <div className="w-full max-w-sm rounded-[1.5rem] bg-[var(--md-sys-color-primary-container)] p-5 text-start text-[var(--md-sys-color-on-primary-container)]">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] opacity-70">
                {dictionary.municipality.dataStatusTitle}
              </p>
              <p className="mt-3 text-sm leading-6 sm:text-base">
                {buildMunicipalityDataStatus(activeLocale, municipality.sources, dictionary)}
              </p>
              {dataPeriodText ? <p className="mt-3 text-sm font-semibold leading-6">{dataPeriodText}</p> : null}
            </div>
          </div>
        </section>

        <section className="rounded-[1.75rem] bg-[var(--md-sys-color-surface-container)] px-5 py-5 shadow-[0_1px_3px_var(--md-sys-color-shadow)] sm:px-6">
          <h2 className="text-start text-lg font-semibold text-[var(--md-sys-color-on-surface)] sm:text-xl">
            {buildMunicipalityTopIndustriesHeading(activeLocale, municipality.name, dictionary)}
          </h2>
          <p className="mt-2 max-w-3xl text-start text-sm leading-6 text-[var(--md-sys-color-on-surface-variant)]">
            {dictionary.municipalityPage.importedIndustryNote}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {municipality.topIndustries.map((industry) => {
              const industryLabel = getIndustryLabel(dictionary, industry.code, industry.name);
              const jobnetUrl = buildJobnetIndustrySearchUrl(municipality.name, industry.name);

              return (
                <article
                  key={`${municipality.slug}-${industry.slug}`}
                  className="flex h-full flex-col rounded-[1.5rem] bg-[var(--md-sys-color-surface-container)] p-5 shadow-[0_1px_3px_var(--md-sys-color-shadow)]"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className="inline-flex h-12 w-12 shrink-0 aspect-square items-center justify-center overflow-hidden rounded-full text-xl leading-none text-white"
                      style={{ backgroundColor: industry.accentColor }}
                    >
                      {industry.icon}
                    </span>
                    <div className="min-w-0 flex-1 text-start">
                      <h2 className="text-lg font-semibold text-[var(--md-sys-color-on-surface)]">
                        <a
                          href={jobnetUrl}
                          target="_blank"
                          rel="noreferrer"
                          dir="auto"
                          title={dictionary.municipalityPage.relatedJobnetSearchHint}
                          className="transition hover:text-[var(--md-sys-color-primary)]"
                        >
                          {industryLabel}
                        </a>
                      </h2>
                      {industry.representativeTitles && industry.representativeTitles.length > 0 ? (
                        <div className="mt-3 text-sm leading-6 text-[var(--md-sys-color-on-surface-variant)]">
                          <p>{dictionary.municipalityPage.representativeTitlesPrefix}</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {industry.representativeTitles.map((title) => (
                              <a
                                key={`${industry.slug}-${title}`}
                                href={buildJobnetIndustrySearchUrl(municipality.name, industry.name, title)}
                                target="_blank"
                                rel="noreferrer"
                                dir="auto"
                                title={dictionary.municipalityPage.relatedJobnetSearchHint}
                                className="inline-flex items-center rounded-full bg-[var(--md-sys-color-surface-container-high)] px-3 py-1.5 font-semibold text-[var(--md-sys-color-on-surface)] underline decoration-[var(--md-sys-color-outline)] underline-offset-2 transition hover:bg-[var(--md-sys-color-surface-container-highest)] hover:text-[var(--md-sys-color-primary)]"
                              >
                                {translateJobindsatsRepresentativeTitle(activeLocale, title)}
                              </a>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {additionalIndustryOverview.length > 0 ? (
            <div className="mt-6">
              <h3 className="text-start text-base font-semibold text-[var(--md-sys-color-on-surface)] sm:text-lg">
                {buildMunicipalityAdditionalIndustriesHeading(activeLocale, municipality.name, dictionary)}
              </h3>
              <div className="mt-4 flex flex-wrap gap-2.5">
                {additionalIndustryOverview.map((industry) => (
                  <a
                    key={`${municipality.slug}-more-${industry.slug}`}
                    href={industry.jobnetUrl}
                    target="_blank"
                    rel="noreferrer"
                    title={dictionary.municipalityPage.relatedJobnetSearchHint}
                    className="inline-flex items-center gap-2 rounded-full bg-[var(--md-sys-color-surface-container-high)] px-3 py-2 text-sm font-medium text-[var(--md-sys-color-on-surface)] transition hover:bg-[var(--md-sys-color-surface-container-highest)]"
                  >
                    <span
                      className="inline-flex h-6 w-6 shrink-0 aspect-square items-center justify-center overflow-hidden rounded-full text-xs leading-none text-white"
                      style={{ backgroundColor: industry.accentColor }}
                    >
                      {industry.icon}
                    </span>
                    <span dir="auto" className="max-w-[10rem] truncate">{industry.label}</span>
                  </a>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
