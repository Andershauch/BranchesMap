import Link from "next/link";
import { unstable_noStore as noStore } from "next/cache";
import { notFound } from "next/navigation";

import { AdminShell } from "@/components/admin/admin-shell";
import { getMunicipalityHomeMapAdminRows } from "@/lib/data/municipalities";
import { intlLocaleMap, isValidLocale, type AppLocale } from "@/lib/i18n/config";
import { getRuntimeDictionary } from "@/lib/i18n/runtime-dictionaries";
import { requireAdminUser } from "@/lib/server/auth";
import { listAppTextTranslations } from "@/lib/server/app-text-translations";
import { formatJobindsatsPeriod } from "@/lib/jobindsats-period";
import { listRecentSecurityAuditEvents } from "@/lib/server/audit";
import { getJobindsatsImportStatus } from "@/lib/server/import-status";
import { countUsersByRole } from "@/lib/server/users";

export const dynamic = "force-dynamic";

type AdminDashboardPageProps = {
  params: Promise<{ locale: string }>;
};

type DashboardCardProps = {
  href: string;
  eyebrow: string;
  title: string;
  body: string;
  metrics: Array<{ label: string; value: string }>;
  action: string;
};

function dashboardCopy(locale: AppLocale) {
  if (locale === "da") {
    return {
      title: "Admin: overblik",
      intro:
        "Brug admin-forsiden som indgang til brugere, kortstyring, sikkerhed og oversættelser. De vigtigste værktøjer er delt op efter opgave i stedet for at være samlet på én side.",
      usersTitle: "Brugere",
      usersBody:
        "Gennemgå konti og styr, hvem der har almindelig admin-adgang. Superadmin-konti styres separat og kan ikke ændres fra denne side.",
      homeMapTitle: "Kortstyring",
      homeMapBody:
        "Styr, hvilke kommuner der vises på forsidekortet, deres prioritet, og hvilke kommuner der indgår i attract mode.",
      securityTitle: "Sikkerhed",
      securityBody:
        "Gennemgå de seneste sikkerhedshændelser, og brug siden som første stop ved throttling, origin-fejl eller uautoriserede requests.",
      appTextsTitle: "Systemtekster",
      appTextsBody:
        "Ret brugerrettede frontend-tekster direkte i runtime-laget med placeholder-validering, reset til filværdi og audit logging.",
      jobindsatsTitle: "Titeloversættelser",
      jobindsatsBody:
        "Vedligehold Jobindsats-titeloversættelser pr. sprog uden at røre versionsfilerne.",
      importTitle: "Jobindsats-import",
      importBody: "Det daglige job henter nye tal fra Jobindsats. Her kan du se, om det kører, og hvilken måned tallene gælder for.",
      importLastRun: "Seneste vellykkede import",
      importPeriod: "Tal for",
      importNone: "Ingen",
      importOpen: "Manuel kørsel i GitHub",
      importStale: "Jobindsats-importen har ikke kørt vellykket i over 3 døgn. Sidste vellykkede import: {when}. Kommunesiderne viser derfor ældre tal. Tjek loggen på importserveren.",
      importNever: "Der er aldrig kørt en vellykket Jobindsats-import. Kommunesiderne viser derfor ikke officielle tal. Tjek loggen på importserveren.",
      importLastFailed: "Det seneste forsøg mislykkedes.",
      open: "Åbn",
      totalUsers: "Brugere",
      admins: "Admins",
      visibleCount: "Synlige kommuner",
      attractCount: "Attract-kommuner",
      securityEvents: "Seneste hændelser",
      appTextOverrides: "Afviger fra fil",
      appTextTotal: "Redigerbare tekster",
      recentWindow: "Hændelsesvindue",
      titleLocales: "Sprog",
      storage: "Kilde",
    };
  }

  return {
    title: "Admin: overview",
    intro:
      "Use the admin home page as the entry point for users, map management, security, and translations. The tools are split by task instead of being crowded onto one page.",
    usersTitle: "Users",
    usersBody:
      "Review accounts and control who has regular admin access. Superadmin accounts are managed separately and cannot be changed from this page.",
    homeMapTitle: "Map manager",
    homeMapBody:
      "Control which municipalities appear on the home map, their priority, and which municipalities are used in attract mode.",
    securityTitle: "Security",
    securityBody:
      "Review the latest security events and use the page as the first stop for throttling, origin failures, or unauthorized requests.",
    appTextsTitle: "System texts",
    appTextsBody:
      "Edit user-facing frontend text directly in the runtime layer with placeholder validation, reset to file value, and audit logging.",
    jobindsatsTitle: "Title translations",
    jobindsatsBody:
      "Maintain Jobindsats title translations per language without editing versioned files.",
    importTitle: "Jobindsats import",
    importBody: "The daily job fetches new figures from Jobindsats. See whether it is running and which month the figures are for.",
    importLastRun: "Last successful import",
    importPeriod: "Figures for",
    importNone: "None",
    importOpen: "Manual run in GitHub",
    importStale: "The Jobindsats import has not run successfully for more than 3 days. Last successful import: {when}. The municipality pages therefore show older figures. Check the log on the import server.",
    importNever: "No Jobindsats import has ever completed successfully, so the municipality pages show no official figures. Check the log on the import server.",
    importLastFailed: "The latest attempt failed.",
    open: "Open",
    totalUsers: "Users",
    admins: "Admins",
    visibleCount: "Visible municipalities",
    attractCount: "Attract municipalities",
    securityEvents: "Recent events",
    appTextOverrides: "Overrides",
    appTextTotal: "Editable texts",
    recentWindow: "Event window",
    titleLocales: "Locales",
    storage: "Source",
  };
}

function DashboardCard({ href, eyebrow, title, body, metrics, action }: DashboardCardProps) {
  return (
    <article className="rounded-[1.5rem] border border-slate-900/10 bg-white p-5 shadow-[0_14px_40px_rgba(15,23,42,0.05)]">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{eyebrow}</p>
      <h2 className="mt-2 text-xl font-semibold tracking-tight text-slate-900">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">{body}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded-[1.1rem] border border-slate-200 bg-slate-50/80 px-3 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">{metric.label}</p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{metric.value}</p>
          </div>
        ))}
      </div>
      <div className="mt-5">
        <Link
          href={href}
          className="inline-flex rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700"
        >
          {action}
        </Link>
      </div>
    </article>
  );
}

export default async function AdminDashboardPage({ params }: AdminDashboardPageProps) {
  noStore();

  const { locale } = await params;
  if (!isValidLocale(locale)) {
    notFound();
  }

  const language = locale as AppLocale;
  const dictionary = await getRuntimeDictionary(language);
  const shellText = dictionary.adminHomeMap;
  const text = dashboardCopy(language);
  const loginPath = `/${locale}/login?redirectTo=${encodeURIComponent(`/${locale}/admin`)}`;
  const currentUser = await requireAdminUser(loginPath);
  const displayName = currentUser.name?.trim() ? currentUser.name : currentUser.email;

  const [municipalities, securityEvents, appTextOverview, appTextOverrides, usersOverview, importStatus] =
    await Promise.all([
      getMunicipalityHomeMapAdminRows(),
      listRecentSecurityAuditEvents(20),
      listAppTextTranslations({ locale: "da", page: 1, pageSize: 1 }),
      listAppTextTranslations({ locale: "da", page: 1, pageSize: 1, filter: "overridden" }),
      countUsersByRole(),
      getJobindsatsImportStatus(),
    ]);

  const visibleCount = municipalities.filter((municipality) => municipality.homeMap.isPrimary).length;
  const attractCount = municipalities.filter((municipality) => municipality.homeMap.useInAttractMode).length;

  const formatWhen = (date: Date) =>
    new Intl.DateTimeFormat(intlLocaleMap[language], {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Europe/Copenhagen",
    }).format(date);
  const importWarning =
    importStatus.freshness === "never"
      ? text.importNever
      : importStatus.freshness === "stale" && importStatus.lastCompletedAt
        ? text.importStale.replace("{when}", formatWhen(importStatus.lastCompletedAt))
        : null;

  return (
    <AdminShell
      locale={language}
      currentSection="dashboard"
      title={text.title}
      intro={text.intro}
      displayName={displayName}
      copyOverride={shellText}
    >
      {importWarning ? (
        <div role="alert" className="rounded-[1.35rem] border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          {importWarning}
          {importStatus.lastRunStatus === "failed" ? ` ${text.importLastFailed}` : ""}
        </div>
      ) : null}

      <section className="grid gap-4 xl:grid-cols-2">
        <DashboardCard
          href={`/${locale}/admin/users`}
          eyebrow={text.usersTitle}
          title={text.usersTitle}
          body={text.usersBody}
          action={text.open}
          metrics={[
            { label: text.totalUsers, value: String(usersOverview.total) },
            { label: text.admins, value: String(usersOverview.admin) },
          ]}
        />

        <DashboardCard
          href={`/${locale}/admin/home-map`}
          eyebrow={text.homeMapTitle}
          title={text.homeMapTitle}
          body={text.homeMapBody}
          action={text.open}
          metrics={[
            { label: text.visibleCount, value: String(visibleCount) },
            { label: text.attractCount, value: String(attractCount) },
          ]}
        />

        <DashboardCard
          href={`/${locale}/admin/security`}
          eyebrow={text.securityTitle}
          title={text.securityTitle}
          body={text.securityBody}
          action={text.open}
          metrics={[
            { label: text.securityEvents, value: String(securityEvents.length) },
            { label: text.recentWindow, value: "20" },
          ]}
        />

        <DashboardCard
          href={`/${locale}/admin/app-texts`}
          eyebrow={text.appTextsTitle}
          title={text.appTextsTitle}
          body={text.appTextsBody}
          action={text.open}
          metrics={[
            { label: text.appTextTotal, value: String(appTextOverview.total) },
            { label: text.appTextOverrides, value: String(appTextOverrides.total) },
          ]}
        />

        <DashboardCard
          href="https://github.com/Andershauch/BranchesMap/actions/workflows/jobindsats-daily.yml"
          eyebrow={text.importTitle}
          title={text.importTitle}
          body={text.importBody}
          action={text.importOpen}
          metrics={[
            {
              label: text.importLastRun,
              value: importStatus.lastCompletedAt ? formatWhen(importStatus.lastCompletedAt) : text.importNone,
            },
            {
              label: text.importPeriod,
              value: importStatus.latestPeriod ? formatJobindsatsPeriod(importStatus.latestPeriod, language) : text.importNone,
            },
          ]}
        />

        <DashboardCard
          href={`/${locale}/admin/jobindsats-titles`}
          eyebrow={text.jobindsatsTitle}
          title={text.jobindsatsTitle}
          body={text.jobindsatsBody}
          action={text.open}
          metrics={[
            { label: text.titleLocales, value: "8" },
            { label: text.storage, value: "DB" },
          ]}
        />
      </section>
    </AdminShell>
  );
}
