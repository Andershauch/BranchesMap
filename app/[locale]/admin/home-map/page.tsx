import { unstable_noStore as noStore } from "next/cache";
import { notFound } from "next/navigation";

import { AdminShell } from "@/components/admin/admin-shell";
import {
  homeMapLabelModes,
  type MunicipalityHomeMapLabelMode,
} from "@/lib/config/home-map-display";
import { getMunicipalityHomeMapAdminRows, getMunicipalitySummaries } from "@/lib/data/municipalities";
import { defaultStartMunicipalitySlug, resolveStartSlug } from "@/lib/home-start";
import { isValidLocale, type AppLocale } from "@/lib/i18n/config";
import { getRuntimeDictionary } from "@/lib/i18n/runtime-dictionaries";
import { getStartMunicipalitySlug, getStartView } from "@/lib/server/app-settings";
import { clearStartViewAction } from "@/lib/server/start-view-actions";
import { requireAdminUser } from "@/lib/server/auth";

import { updateMunicipalityHomeMapAction, updateStartMunicipalityAction } from "./actions";

export const dynamic = "force-dynamic";

type AdminHomeMapPageProps = {
  params: Promise<{
    locale: string;
  }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function startMunicipalityCopy(locale: AppLocale) {
  return locale === "da"
    ? {
        title: "Startkommune",
        intro:
          "Kortet åbner på denne kommune, og nulstil-knappen vender tilbage til den. Kioskens rejsetid regnes også herfra, medmindre koordinater er sat i driftsopsætningen. Et link med ?focus= kan give en enkelt skærm en anden start. Vil du selv placere kortet, så flyt og zoom på forsiden som administrator, og tryk Gem som startvisning.",
        label: "Startkommune",
        save: "Gem startkommune",
        saved: "Startkommunen er gemt.",
        viewSaved: "En gemt startvisning bruges for {name}.",
        viewClear: "Brug automatisk placering",
        viewCleared: "Startvisningen er nulstillet til automatisk placering.",
        errors: {
          invalid: "Kommunen kan ikke bruges som start.",
          save_failed: "Startkommunen kunne ikke gemmes. Prøv igen.",
        } as Record<string, string>,
      }
    : {
        title: "Starting municipality",
        intro:
          "The map opens on this municipality and the reset button returns to it. The kiosk travel time is also measured from here unless coordinates are set in the deployment configuration. A link with ?focus= can give a single screen another start. To place the map yourself, move and zoom it on the home page as an administrator and press Save as start view.",
        label: "Starting municipality",
        save: "Save starting municipality",
        saved: "The starting municipality has been saved.",
        viewSaved: "A saved start view is used for {name}.",
        viewClear: "Use automatic placement",
        viewCleared: "The start view has been reset to automatic placement.",
        errors: {
          invalid: "That municipality cannot be used as the start.",
          save_failed: "The starting municipality could not be saved. Try again.",
        } as Record<string, string>,
      };
}

function labelModeText(locale: AppLocale, mode: MunicipalityHomeMapLabelMode) {
  const labels = locale === "da"
    ? {
        nameOnly: "Kun navn",
        nameIcons: "Navn + ikoner",
        auto: "Auto",
      }
    : {
        nameOnly: "Name only",
        nameIcons: "Name + icons",
        auto: "Auto",
      };
  if (mode === "name-only") return labels.nameOnly;
  if (mode === "name-icons") return labels.nameIcons;
  return labels.auto;
}

function attractModeText(locale: AppLocale, value?: string) {
  return value ?? (locale === "da" ? "Brug i attract mode" : "Use in attract mode");
}

function advancedSettingsText(locale: AppLocale, value?: string) {
  return value ?? (locale === "da" ? "Avancerede visningsindstillinger" : "Advanced display settings");
}

function attractCountText(locale: AppLocale, value?: string) {
  return value ?? (locale === "da" ? "Attract-kommuner" : "Attract municipalities");
}

function inactiveCountText(locale: AppLocale, value?: string) {
  return value ?? (locale === "da" ? "Inaktive kommuner" : "Inactive municipalities");
}

export default async function AdminHomeMapPage({ params, searchParams }: AdminHomeMapPageProps) {
  noStore();

  const { locale } = await params;

  if (!isValidLocale(locale)) {
    notFound();
  }

  const language = locale as AppLocale;
  const dictionary = await getRuntimeDictionary(language);
  const text = dictionary.adminHomeMap;
  const loginPath = `/${locale}/login?redirectTo=${encodeURIComponent(`/${locale}/admin/home-map`)}`;
  const currentUser = await requireAdminUser(loginPath);
  const [municipalities, startOptions, configuredStartSlug, savedStartView, search] = await Promise.all([
    getMunicipalityHomeMapAdminRows(),
    getMunicipalitySummaries(),
    getStartMunicipalitySlug(),
    getStartView(),
    searchParams,
  ]);
  const startText = startMunicipalityCopy(language);
  const currentStartSlug =
    resolveStartSlug({
      requested: null,
      configured: configuredStartSlug,
      available: startOptions.map((option) => option.slug),
    }) ?? defaultStartMunicipalitySlug;
  const startErrorKey = typeof search.startError === "string" ? search.startError : "";
  const startError = Object.hasOwn(startText.errors, startErrorKey) ? startText.errors[startErrorKey] : null;
  const startSaved = search.startSaved === "1";
  const startViewCleared = search.startViewCleared === "1";
  const savedViewName = savedStartView
    ? startOptions.find((option) => option.slug === savedStartView.slug)?.name ?? savedStartView.slug
    : null;

  const visibleCount = municipalities.filter((municipality) => municipality.homeMap.isPrimary).length;
  const attractCount = municipalities.filter((municipality) => municipality.homeMap.useInAttractMode).length;
  const inactiveCount = municipalities.filter((municipality) => !municipality.isActive).length;
  const displayName = currentUser.name?.trim() ? currentUser.name : currentUser.email;

  return (
    <AdminShell
      locale={language}
      currentSection="home-map"
      title={text.title}
      intro={text.intro}
      displayName={displayName}
      copyOverride={text}
    >
      <section className="grid gap-3 lg:grid-cols-3">
        <article className="rounded-[1.5rem] border border-slate-900/10 bg-slate-50/80 p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{text.visibleCount}</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">{visibleCount}</p>
        </article>
        <article className="rounded-[1.5rem] border border-slate-900/10 bg-slate-50/80 p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
            {attractCountText(language, text.attractCount)}
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">{attractCount}</p>
        </article>
        <article className="rounded-[1.5rem] border border-slate-900/10 bg-slate-50/80 p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
            {inactiveCountText(language, text.inactiveCount)}
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">{inactiveCount}</p>
        </article>
      </section>

      <section
        aria-labelledby="start-municipality"
        className="grid gap-3 rounded-[1.5rem] border border-slate-900/10 bg-slate-50/80 p-4"
      >
        <h2 id="start-municipality" className="text-lg font-semibold text-slate-900">{startText.title}</h2>
        <p className="max-w-3xl text-sm leading-6 text-slate-600">{startText.intro}</p>
        {startSaved ? <p role="status" className="text-sm font-medium text-teal-700">{startText.saved}</p> : null}
        {startViewCleared ? <p role="status" className="text-sm font-medium text-teal-700">{startText.viewCleared}</p> : null}
        {startError ? (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
            {startError}
          </p>
        ) : null}
        <form action={updateStartMunicipalityAction} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="locale" value={locale} />
          <label className="flex flex-col gap-2 text-sm font-medium text-slate-700">
            <span>{startText.label}</span>
            <select
              name="startSlug"
              defaultValue={currentStartSlug}
              className="min-w-[14rem] rounded-xl border border-slate-300 bg-white px-3 py-3"
            >
              {[...startOptions]
                .sort((left, right) => left.name.localeCompare(right.name, "da"))
                .map((option) => (
                  <option key={option.slug} value={option.slug}>
                    {option.name}
                  </option>
                ))}
            </select>
          </label>
          <button type="submit" className="inline-flex rounded-full bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-700">
            {startText.save}
          </button>
        </form>
        {savedViewName ? (
          <form action={clearStartViewAction} className="flex flex-wrap items-center gap-3 text-sm text-slate-700">
            <input type="hidden" name="locale" value={locale} />
            <span>{startText.viewSaved.replace("{name}", savedViewName)}</span>
            <button type="submit" className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:border-slate-900">
              {startText.viewClear}
            </button>
          </form>
        ) : null}
      </section>

      <div className="grid gap-3">
        {municipalities.map((municipality) => (
          <form
            key={municipality.slug}
            action={updateMunicipalityHomeMapAction}
            className="rounded-[1.5rem] border border-slate-900/10 bg-white p-4 shadow-[0_14px_40px_rgba(15,23,42,0.05)]"
          >
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="slug" value={municipality.slug} />

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,30rem)] lg:items-start">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-lg font-semibold text-slate-900">{municipality.name}</h2>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                    {municipality.code}
                  </span>
                  {municipality.homeMap.isPrimary ? (
                    <span className="rounded-full bg-teal-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-teal-800">
                      {text.visible}
                    </span>
                  ) : null}
                  {municipality.homeMap.useInAttractMode ? (
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-800">
                      {attractModeText(language, text.attractMode)}
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 text-sm text-slate-500">
                  {text.active}:{" "}
                  <span className="font-semibold text-slate-700">
                    {municipality.isActive ? text.yes : text.no}
                  </span>
                </p>
              </div>

              <div className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-medium text-slate-800">
                    <input
                      type="checkbox"
                      name="visible"
                      defaultChecked={municipality.homeMap.isPrimary}
                      className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-500"
                    />
                    <span>{text.visible}</span>
                  </label>

                  <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-medium text-slate-800">
                    <input
                      type="checkbox"
                      name="attractMode"
                      defaultChecked={municipality.homeMap.useInAttractMode}
                      className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-500"
                    />
                    <span>{attractModeText(language, text.attractMode)}</span>
                  </label>

                  <label className="flex flex-col gap-2 text-sm font-medium text-slate-700">
                    <span>{text.priority}</span>
                    <input
                      type="number"
                      name="priority"
                      min="1"
                      max="999"
                      defaultValue={municipality.homeMap.priority}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-3 outline-none transition focus:border-teal-500"
                    />
                  </label>
                </div>

                <div className="grid gap-2 rounded-[1.2rem] border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                    {advancedSettingsText(language, text.advancedSettings)}
                  </p>
                  <label className="flex flex-col gap-2 text-sm font-medium text-slate-700">
                    <span>{text.labelMode}</span>
                    <select
                      name="labelMode"
                      defaultValue={municipality.homeMap.labelMode}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-3 outline-none transition focus:border-teal-500"
                    >
                      {homeMapLabelModes.map((mode) => (
                        <option key={municipality.slug + "-mode-" + mode} value={mode}>
                          {labelModeText(language, mode)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            </div>

            <div className="mt-4 flex justify-stretch sm:justify-end">
              <button
                type="submit"
                className="w-full rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700 sm:w-auto"
              >
                {text.save}
              </button>
            </div>
          </form>
        ))}
      </div>
    </AdminShell>
  );
}
