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
 * Jobnet's own "jobområde" filter codes (the `occupationAreas` parameter), found by reading the
 * facets of Jobnet's public search API and checking which jobs sit under each code. They are not
 * officially documented, so they could change. The codes are:
 *
 * 10000 Sundhed, omsorg og personlig pleje   | 20000 Undervisning og vejledning
 * 30000 Pædagogisk, socialt og kirkeligt     | 40000 Bygge og anlæg
 * 50000 Jern, metal og auto                  | 60000 Industriel produktion
 * 80000 Kontor, administration, regnskab     | 90000 Salg, indkøb og markedsføring
 * 100000 Medie, kultur, turisme, idræt       | 110000 It og teleteknik
 * 120000 Transport, post, lager              | 130000 Hotel, restauration, køkken
 * 170000 Landbrug, skovbrug, gartneri        | 180000 Tekstil og beklædning
 * 190000 Nærings- og nydelsesmiddel          | 200000 Træ, møbel, glas og keramik
 * 210000 Akademisk arbejde                   | 220000 Ledelse   | 230000 Elever
 * (140000 Rengøring, 150000 Design and 160000 Vagt/sikkerhed are not part of any branch.)
 */
/**
 * One Jobnet job area per branch. jobnet.dk cannot filter on several areas from a link: the page
 * rewrites them to a comma list and then finds nothing (checked in a browser: Halsnæs with four
 * areas gave "Ingen stillinger", while the API finds 8 with repeated parameters). So branches that
 * cover several areas link to their largest one, by number of ads, and the job title chips cover
 * the rest:
 * - education: 30000 (not 20000 Undervisning, 230000 Elever)
 * - industry: 50000 (not 60000, 180000, 200000)
 * - office: 210000 Akademisk arbejde (not 80000 Kontor, 90000 Salg, 220000 Ledelse)
 * - tourism: 130000 Hotel, restauration (not 100000 Medie/kultur) | food: 170000 (not 190000)
 */
const JOBNET_OCCUPATION_AREA: Record<string, number> = {
  health: 10000,
  education: 30000,
  build: 40000,
  industry: 50000,
  office: 210000,
  tourism: 130000,
  tech: 110000,
  logistics: 120000,
  food: 170000,
};

/**
 * Jobnet has no municipality filter, so the municipality name goes into the free-text search
 * (in a check, about 90 % of the first 50 hits for "Næstved" were in Næstved).
 * - A job title chip searches "<title> <municipality>".
 * - A branch button searches the municipality and filters on the branch's Jobnet job area.
 */
export function buildJobnetIndustrySearchUrl(
  municipalityName: string,
  industry: { code: string; name: string },
  titleName?: string | null,
) {
  const municipality = municipalityName.trim();
  const title = titleName?.trim();

  if (title) {
    return `https://jobnet.dk/find-job?searchString=${encodeURIComponent(`${title} ${municipality}`)}`;
  }

  const area = JOBNET_OCCUPATION_AREA[industry.code];
  const areaParam = area ? `&occupationAreas=${area}` : "";

  return `https://jobnet.dk/find-job?searchString=${encodeURIComponent(municipality)}${areaParam}`;
}
