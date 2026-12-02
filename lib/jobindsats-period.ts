import { intlLocaleMap, type AppLocale } from "@/lib/i18n/config";

const monthlyPeriodPattern = /^(\d{4})M(0[1-9]|1[0-2])$/;

/** Turns a Jobindsats period such as "2026M10" into a month name like "oktober 2026". */
export function formatJobindsatsPeriod(period: string, locale: AppLocale) {
  const match = monthlyPeriodPattern.exec(period);

  if (!match) {
    return period;
  }

  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));

  return new Intl.DateTimeFormat(intlLocaleMap[locale], {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * The import runs daily, but GitHub starts scheduled jobs late. Gaps of more
 * than 30 hours have been seen, so three days separates delay from failure.
 */
export const importStaleAfterHours = 72;

export type ImportFreshness = "ok" | "stale" | "never";

export function getImportFreshness({
  lastCompletedAt,
  now = new Date(),
}: {
  lastCompletedAt: Date | null;
  now?: Date;
}): ImportFreshness {
  if (!lastCompletedAt) {
    return "never";
  }

  const ageHours = (now.getTime() - lastCompletedAt.getTime()) / (60 * 60 * 1000);

  return ageHours > importStaleAfterHours ? "stale" : "ok";
}
