import Link from "next/link";
import { unstable_noStore as noStore } from "next/cache";
import { notFound, redirect } from "next/navigation";

import { loginAction } from "@/lib/server/auth-actions";
import { getCurrentUser } from "@/lib/server/auth";
import { getAccountCopy } from "@/lib/i18n/account-copy";
import { isRtlLocale, isValidLocale, type AppLocale } from "@/lib/i18n/config";
import { getRuntimeDictionary } from "@/lib/i18n/runtime-dictionaries";

type LoginPageProps = {
  params: Promise<{
    locale: string;
  }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function getStringParam(value: string | string[] | undefined) {
  return typeof value === "string" && value ? value : null;
}

function normalizeRedirect(locale: string, candidate: string | null, fallback: string) {
  if (candidate && candidate.startsWith(`/${locale}/`) && !candidate.startsWith("//")) {
    return candidate;
  }

  return fallback;
}

export default async function LoginPage({ params, searchParams }: LoginPageProps) {
  noStore();

  const { locale } = await params;

  if (!isValidLocale(locale)) {
    notFound();
  }

  const activeLocale = locale as AppLocale;
  const isRtl = isRtlLocale(activeLocale);
  const accountCopy = getAccountCopy(activeLocale).login;
  const [dictionary, user] = await Promise.all([getRuntimeDictionary(activeLocale), getCurrentUser()]);
  const copy = dictionary.loginPage;
  const search = await searchParams;
  const redirectTo = normalizeRedirect(locale, getStringParam(search.redirectTo), `/${locale}/admin`);

  if (user) {
    redirect(redirectTo);
  }

  const errorKey = getStringParam(search.error) as keyof typeof copy.errors | null;
  const errorMessage = errorKey ? copy.errors[errorKey] : null;
  const resetHref = `/${locale}/forgot-password`;
  const notice = getStringParam(search.superadminTransferred)
    ? accountCopy.superadminTransferred
    : getStringParam(search.passwordReset)
      ? accountCopy.accountReady
      : null;

  return (
    <main
      dir={isRtl ? "rtl" : "ltr"}
      className="min-h-screen bg-[linear-gradient(180deg,#f7f5ef_0%,#eef4f3_100%)] px-4 py-8 text-slate-900 sm:px-6 sm:py-12"
    >
      <div className="mx-auto flex w-full max-w-md flex-col gap-6">
        <Link
          href={`/${locale}`}
          className="inline-flex rounded-full border border-slate-300 bg-white/80 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-900 hover:text-slate-900"
        >
          {copy.back}
        </Link>

        <section className="rounded-[2rem] border border-slate-900/10 bg-white/92 p-6 text-start shadow-[0_24px_80px_rgba(15,23,42,0.08)] sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-teal-700">{copy.eyebrow}</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">{copy.title}</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">{copy.intro}</p>

          {notice ? (
            <p role="status" className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {notice}
            </p>
          ) : null}

          {errorMessage ? (
            <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {errorMessage}
            </div>
          ) : null}

          <form action={loginAction} className="mt-6 grid gap-4">
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="redirectTo" value={redirectTo} />

            <label className="grid gap-2 text-sm font-medium text-slate-700">
              {copy.email}
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                className="rounded-2xl border border-slate-300 bg-white px-4 py-3 text-start text-base text-slate-900 outline-none transition focus:border-teal-500"
              />
            </label>

            <Link href={resetHref} className="justify-self-start text-sm font-semibold text-slate-700 underline underline-offset-4">
              {accountCopy.forgotPassword}
            </Link>

            <label className="grid gap-2 text-sm font-medium text-slate-700">
              {copy.password}
              <input
                type="password"
                name="password"
                required
                autoComplete="current-password"
                className="rounded-2xl border border-slate-300 bg-white px-4 py-3 text-start text-base text-slate-900 outline-none transition focus:border-teal-500"
              />
            </label>

            <button
              type="submit"
              className="mt-2 inline-flex items-center justify-center rounded-full bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-700"
            >
              {copy.submit}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
