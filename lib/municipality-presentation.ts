import type { AppLocale } from "@/lib/i18n/config";
import { formatJobindsatsPeriod } from "@/lib/jobindsats-period";
import { getDictionarySync } from "@/lib/i18n/dictionaries";
import type { Dictionary } from "@/lib/i18n/schema";

export type PresentedIndustry = {
  code: string;
  name: string;
  jobCount: number;
};

export type PresentedSources = {
  totalJobs: string;
  topIndustries: string;
};

function formatList(locale: AppLocale, items: string[]) {
  if (items.length === 0) {
    return "";
  }

  if (items.length === 1) {
    return items[0];
  }

  if (items.length === 2) {
    return locale === "da" ? `${items[0]} og ${items[1]}` : `${items[0]} and ${items[1]}`;
  }

  const head = items.slice(0, -1).join(", ");
  const tail = items.at(-1);
  return locale === "da" ? `${head} og ${tail}` : `${head}, and ${tail}`;
}

function replaceToken(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, value),
    template,
  );
}

export function buildMunicipalitySheetProfile(
  locale: AppLocale,
  municipalityName: string,
  industries: PresentedIndustry[],
  dictionaryOverride?: Dictionary,
) {
  const dictionary = dictionaryOverride ?? getDictionarySync(locale);
  const names = industries.slice(0, 3).map((industry) => industry.name);

  if (names.length === 0) {
    return replaceToken(dictionary.municipalityPage.sheetProfileEmpty, {
      municipality: municipalityName,
    });
  }

  return replaceToken(dictionary.municipalityPage.sheetProfileSummary, {
    municipality: municipalityName,
    industries: formatList(locale, names),
  });
}

export function buildMunicipalityTopIndustriesHeading(
  locale: AppLocale,
  municipalityName: string,
  dictionaryOverride?: Dictionary,
) {
  return replaceToken((dictionaryOverride ?? getDictionarySync(locale)).municipalityPage.topIndustriesHeading, {
    municipality: municipalityName,
  });
}

export function buildMunicipalityAdditionalIndustriesHeading(
  locale: AppLocale,
  municipalityName: string,
  dictionaryOverride?: Dictionary,
) {
  return replaceToken((dictionaryOverride ?? getDictionarySync(locale)).municipalityPage.additionalIndustriesHeading, {
    municipality: municipalityName,
  });
}

/** The month the Jobindsats figures are for, or null when they are not from Jobindsats. */
export function buildMunicipalityDataPeriod(
  locale: AppLocale,
  period: string | null,
  dictionaryOverride?: Dictionary,
) {
  if (!period) {
    return null;
  }

  return replaceToken((dictionaryOverride ?? getDictionarySync(locale)).municipalityPage.dataPeriod, {
    period: formatJobindsatsPeriod(period, locale),
  });
}

export function buildMunicipalityDataStatus(
  locale: AppLocale,
  sources: PresentedSources,
  dictionaryOverride?: Dictionary,
) {
  const dictionary = dictionaryOverride ?? getDictionarySync(locale);
  if (
    sources.totalJobs === "jobindsats_y25i07_import" &&
    sources.topIndustries === "jobindsats_y25i07_category_mapping"
  ) {
    return dictionary.municipalityPage.dataStatusImportedFull;
  }

  if (sources.totalJobs === "jobindsats_y25i07_import") {
    return dictionary.municipalityPage.dataStatusImportedTotalOnly;
  }

  return dictionary.municipalityPage.dataStatusFallback;
}

/**
 * One Danish word per branch that actually occurs in job ads. The branch names themselves
 * ("Teknologi", "Logistik", "Turisme") are product labels and rarely appear in ads.
 */
const JOBNET_BRANCH_KEYWORDS: Record<string, string> = {
  health: "sundhed",
  tech: "it",
  build: "byggeri",
  industry: "produktion",
  logistics: "transport",
  education: "undervisning",
  tourism: "hotel",
  food: "fødevarer",
  office: "administration",
};

/**
 * Jobnet has no documented municipality filter, so the municipality goes into the free-text
 * search together with either a concrete job title or a branch keyword. Jobnet's only other
 * documented location filter (postal code plus radius) cannot express a municipality border.
 */
export function buildJobnetIndustrySearchUrl(
  municipalityName: string,
  industry: { code: string; name: string },
  titleName?: string | null,
) {
  const subject = titleName?.trim() || JOBNET_BRANCH_KEYWORDS[industry.code] || industry.name.trim();
  const searchTerms = `${subject} ${municipalityName.trim()}`;

  return `https://jobnet.dk/find-job?searchString=${encodeURIComponent(searchTerms)}`;
}
