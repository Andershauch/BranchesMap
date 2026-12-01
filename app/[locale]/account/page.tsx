import Link from "next/link";
import { unstable_noStore as noStore } from "next/cache";
import { notFound } from "next/navigation";

import { getAccountCopy } from "@/lib/i18n/account-copy";
import { isRtlLocale, isValidLocale, type AppLocale } from "@/lib/i18n/config";
import { changePasswordAction, deleteAccountAction } from "@/lib/server/account-actions";
import { requireCurrentUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AccountPage({ params, searchParams }: Props) {
  noStore();

  const { locale } = await params;
  if (!isValidLocale(locale)) notFound();

  const activeLocale = locale as AppLocale;
  const copy = getAccountCopy(activeLocale).account;
  const user = await requireCurrentUser(
    `/${locale}/login?redirectTo=${encodeURIComponent(`/${locale}/account`)}`,
  );
  const search = await searchParams;
  const errors: Record<string, string> = {
    wrong_password: copy.wrongPassword,
    weak_password: copy.weakPassword,
    same_password: copy.samePassword,
    throttled: copy.throttled,
  };
  const errorKey = typeof search.error === "string" ? search.error : "";
  const errorMessage = Object.hasOwn(errors, errorKey) ? errors[errorKey] : null;
  const deleteErrors: Record<string, string> = {
    unconfirmed: copy.deleteUnconfirmed,
    wrong_password: copy.wrongPassword,
    throttled: copy.throttled,
    not_allowed: copy.deleteAdminNotice,
  };
  const deleteErrorKey = typeof search.deleteError === "string" ? search.deleteError : "";
  const deleteError = Object.hasOwn(deleteErrors, deleteErrorKey) ? deleteErrors[deleteErrorKey] : null;
  const inputClass = "rounded-2xl border border-slate-300 px-4 py-3 text-base";

  return (
    <main
      dir={isRtlLocale(activeLocale) ? "rtl" : "ltr"}
      className="min-h-screen bg-[linear-gradient(180deg,#f7f5ef_0%,#eef4f3_100%)] px-4 py-12 text-slate-900"
    >
      <section className="mx-auto grid w-full max-w-md gap-5 rounded-[2rem] border border-slate-900/10 bg-white p-6 text-start shadow-xl sm:p-8">
        <h1 className="text-3xl font-semibold">{copy.title}</h1>
        <p className="text-sm text-slate-600">
          {copy.email}: <span dir="auto" className="font-semibold text-slate-900">{user.email}</span>
        </p>
        <h2 className="text-lg font-semibold">{copy.passwordHeading}</h2>
        <p className="text-sm leading-6 text-slate-600">{copy.intro}</p>
        {errorMessage ? (
          <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{errorMessage}</p>
        ) : null}
        <form action={changePasswordAction} className="grid gap-4">
          <input type="hidden" name="locale" value={locale} />
          <label className="grid gap-2 text-sm font-medium">
            {copy.currentPassword}
            <input type="password" name="currentPassword" required autoComplete="current-password" className={inputClass} />
          </label>
          <label className="grid gap-2 text-sm font-medium">
            {copy.newPassword}
            <input type="password" name="newPassword" required minLength={10} autoComplete="new-password" className={inputClass} />
            <span className="text-xs text-slate-500">{copy.hint}</span>
          </label>
          <button className="rounded-full bg-slate-900 px-5 py-3 text-sm font-semibold text-white">{copy.submit}</button>
        </form>
        <section aria-labelledby="delete-account" className="grid gap-3 border-t border-slate-200 pt-5">
          <h2 id="delete-account" className="text-lg font-semibold">{copy.deleteHeading}</h2>
          {user.role !== "user" ? (
            <p className="text-sm leading-6 text-slate-600">{copy.deleteAdminNotice}</p>
          ) : (
            <>
              <p className="text-sm leading-6 text-slate-600">{copy.deleteIntro}</p>
              {deleteError ? (
                <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{deleteError}</p>
              ) : null}
              <form action={deleteAccountAction} className="grid gap-4">
                <input type="hidden" name="locale" value={locale} />
                <label className="grid gap-2 text-sm font-medium">
                  {copy.deletePassword}
                  <input type="password" name="deletePassword" required autoComplete="current-password" className={inputClass} />
                </label>
                <label className="flex items-start gap-3 text-sm">
                  <input type="checkbox" name="confirmDeletion" value="yes" required className="mt-1" />
                  <span>{copy.deleteConfirm}</span>
                </label>
                <button className="rounded-full border border-rose-300 bg-rose-50 px-5 py-3 text-sm font-semibold text-rose-800">
                  {copy.deleteSubmit}
                </button>
              </form>
            </>
          )}
        </section>
        <Link href={`/${locale}`} className="text-sm font-semibold underline">{copy.back}</Link>
      </section>
    </main>
  );
}
