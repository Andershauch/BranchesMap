import "server-only";

import { unstable_cache } from "next/cache";

import {
  getMunicipalityHomeMapConfig,
  type MunicipalityHomeMapConfig,
  type MunicipalityHomeMapLabelMode,
  type MunicipalityHomeMapRegionTag,
} from "@/lib/config/home-map-display";
import { mockMunicipalities, type MunicipalityRecord as MockMunicipalityRecord } from "@/lib/mock/poc-data";
import {
  JOBINDSATS_OPEN_POSITIONS_TABLE,
  JOBINDSATS_SOURCE,
  type MunicipalityImportedTopIndustriesSource,
  type MunicipalityTopIndustriesSource,
  type MunicipalityTotalJobsSource,
} from "@/lib/server/jobindsats-imports";
import {
  classifyJobindsatsTitle,
  rankJobindsatsRepresentativeTitle,
  shouldHideRepresentativeTitleFromUi,
} from "@/lib/server/jobindsats-category-mapping";
import { prisma } from "@/lib/server/prisma";
import type { AppLocale } from "@/lib/i18n/config";

export type LocalizedText = {
  da: string;
  en: string;
} & Partial<Record<Exclude<AppLocale, "da" | "en">, string>>;

export type MunicipalityIndustrySummary = {
  code: string;
  slug: string;
  name: string;
  icon: string;
  accentColor: string;
  jobCount: number;
  representativeTitles?: string[];
};

export type MunicipalityJobSummary = {
  id: string;
  title: LocalizedText;
  employerName: LocalizedText;
  locationLabel: LocalizedText;
  summary: LocalizedText;
  applyUrl: string;
};

export type MunicipalityRecord = {
  code: string;
  slug: string;
  name: string;
  teaser: string;
  totalJobs: number;
  topIndustries: MunicipalityIndustrySummary[];
  /** Jobindsats period the figures are for, for example "2026M10". Null when they are not from Jobindsats. */
  dataPeriod: string | null;
  industryOverview: MunicipalityIndustrySummary[];
  jobsByIndustry: Array<{
    industry: MunicipalityIndustrySummary;
    jobs: MunicipalityJobSummary[];
  }>;
  sources: MunicipalityDataSources;
};

export type MunicipalitySummary = {
  code: string;
  slug: string;
  name: string;
  teaser: string;
  topIndustries: MunicipalityIndustrySummary[];
  totalJobs: number;
  dataPeriod: string | null;
  homeMap: MunicipalityHomeMapConfig;
  sources: MunicipalityDataSources;
};

export type MunicipalityHomeMapAdminRow = {
  code: string;
  slug: string;
  name: string;
  isActive: boolean;
  homeMap: MunicipalityHomeMapConfig;
};

type DatabaseHomeMapRow = {
  slug: string;
  isActive: boolean;
  homeMapVisible: boolean;
  homeMapAttractMode: boolean;
  homeMapPriority: number;
  homeMapLabelMode: string;
  homeMapRegionTag: string;
};

type DatabaseIndustryRow = {
  code: string;
  slug: string;
  nameDa: string;
  icon: string | null;
  accentColor: string | null;
};

type DatabaseIndustryStatRow = {
  jobCount: number;
  industry: DatabaseIndustryRow;
};

type DatabaseJobRow = {
  id: string;
  title: string;
  employerName: string;
  locationLabel: string | null;
  summary: string | null;
  applyUrl: string | null;
  industry: DatabaseIndustryRow;
};

type DatabaseImportedTopTitleRow = {
  rank: number;
  titleKey: string;
  titleLabel: string;
  openPositions: number;
};

type DatabaseImportedJobSnapshotRow = {
  source: string;
  sourceTable: string;
  period: string;
  totalOpenPositions: number;
  dailyAverageOpenPositions: number;
  newlyPostedPositions: number;
  fetchedAt: Date;
  categories: Array<{
    rank: number;
    openPositions: number;
    industry: DatabaseIndustryRow;
  }>;
  topTitles: DatabaseImportedTopTitleRow[];
};

type DatabaseMunicipalitySummaryRow = DatabaseHomeMapRow & {
  code: string;
  name: string;
  teaser: string | null;
  _count: {
    jobs: number;
  };
  industryStats: DatabaseIndustryStatRow[];
  jobSourceSnapshots: DatabaseImportedJobSnapshotRow[];
};

type DatabaseMunicipalityDetailRow = {
  code: string;
  slug: string;
  name: string;
  teaser: string | null;
  isActive: boolean;
  industryStats: DatabaseIndustryStatRow[];
  jobs: DatabaseJobRow[];
  jobSourceSnapshots: DatabaseImportedJobSnapshotRow[];
};

export type MunicipalityDataSources = {
  totalJobs: MunicipalityTotalJobsSource;
  topIndustries: MunicipalityTopIndustriesSource | MunicipalityImportedTopIndustriesSource;
  jobCards: "mock_or_db_for_now_extend_with_star_later";
};

const defaultIndustryIcon = "*";
const defaultIndustryColor = "#64748b";
const mockMunicipalityMap = new Map(mockMunicipalities.map((municipality) => [municipality.slug, municipality]));
const municipalityPublicDataTag = "municipality-public-data";
const municipalityAdminDataTag = "municipality-admin-data";
function normalizeLabelMode(value: string): MunicipalityHomeMapLabelMode {
  return value === "name-only" || value === "name-icons" ? value : "auto";
}

function normalizeRegionTag(value: string): MunicipalityHomeMapRegionTag {
  switch (value) {
    case "west":
    case "south":
    case "central":
    case "north":
    case "metro":
      return value;
    default:
      return "other";
  }
}

function createHomeMapConfig(slug: string, dbRow?: DatabaseHomeMapRow): MunicipalityHomeMapConfig {
  const fallback = getMunicipalityHomeMapConfig(slug);

  if (!dbRow) {
    return fallback;
  }

  return {
    isPrimary: dbRow.homeMapVisible,
    useInAttractMode: dbRow.homeMapAttractMode,
    priority: dbRow.homeMapPriority,
    labelMode: normalizeLabelMode(dbRow.homeMapLabelMode),
    regionTag: normalizeRegionTag(dbRow.homeMapRegionTag),
  };
}

function createIndustrySummaryFromDatabase(industry: DatabaseIndustryRow, jobCount: number): MunicipalityIndustrySummary {
  return {
    code: industry.code,
    slug: industry.slug,
    name: industry.nameDa,
    icon: industry.icon ?? defaultIndustryIcon,
    accentColor: industry.accentColor ?? defaultIndustryColor,
    jobCount,
  };
}

function getHistoricalIndustryMetrics(
  importedSnapshots: DatabaseImportedJobSnapshotRow[],
  industryCode: string,
  currentOpenPositions: number,
) {
  const historicalCounts = importedSnapshots
    .slice(1)
    .map((snapshot) => snapshot.categories.find((entry) => entry.industry.code === industryCode)?.openPositions ?? 0)
    .filter((count) => count > 0);

  const appearances = historicalCounts.length;
  const averageCount = appearances > 0 ? historicalCounts.reduce((sum, count) => sum + count, 0) / appearances : 0;

  return {
    appearances,
    averageCount,
    consistencyRatio: averageCount > 0 ? Math.min(1, averageCount / Math.max(1, currentOpenPositions)) : 0,
  };
}

function createImportedIndustryPresentationModel(importedSnapshots: DatabaseImportedJobSnapshotRow[]) {
  const importedSnapshot = importedSnapshots[0] ?? null;

  if (!importedSnapshot || importedSnapshot.categories.length === 0) {
    return null;
  }

  const titlesByCode = new Map<
    string,
    Array<{
      title: string;
      score: number;
      openPositions: number;
      rank: number;
    }>
  >();

  for (const title of importedSnapshot.topTitles) {
    const rankedTitle = rankJobindsatsRepresentativeTitle({
      titleLabel: title.titleLabel,
      openPositions: title.openPositions,
      rank: title.rank,
    });

    if (!rankedTitle) {
      continue;
    }

    const existing = titlesByCode.get(rankedTitle.industryCode) ?? [];
    if (!existing.some((entry) => entry.title === rankedTitle.normalizedTitle)) {
      existing.push({
        title: rankedTitle.normalizedTitle,
        score: rankedTitle.score,
        openPositions: rankedTitle.openPositions,
        rank: rankedTitle.rank,
      });
      titlesByCode.set(rankedTitle.industryCode, existing);
    }
  }

  return importedSnapshot.categories
    .map((entry) => {
      const rankedTitles =
        titlesByCode
          .get(entry.industry.code)
          ?.sort((left, right) => {
            if (left.score !== right.score) {
              return right.score - left.score;
            }

            if (left.openPositions !== right.openPositions) {
              return right.openPositions - left.openPositions;
            }

            if (left.rank !== right.rank) {
              return left.rank - right.rank;
            }

            return left.title.localeCompare(right.title, "da");
          }) ?? [];

      const nonGenericTitles = rankedTitles.filter((title) => !classifyJobindsatsTitle(title.title).isGeneric);
      const uiSuitableTitles = nonGenericTitles.filter((title) => !shouldHideRepresentativeTitleFromUi(title.title));
      const selectedTitles = (
        uiSuitableTitles.length > 0 ? uiSuitableTitles : nonGenericTitles.length > 0 ? nonGenericTitles : rankedTitles
      ).slice(0, 10);
      const representativeTitles = selectedTitles.map((title) => title.title);
      const bestTitleScore = rankedTitles[0]?.score ?? 0;
      const titleCoverage = rankedTitles.reduce((sum, title) => sum + title.openPositions, 0);
      const history = getHistoricalIndustryMetrics(importedSnapshots, entry.industry.code, entry.openPositions);
      const presentationScore =
        entry.openPositions * 100 +
        representativeTitles.length * 20 +
        bestTitleScore +
        Math.min(titleCoverage, entry.openPositions) +
        history.appearances * 35 +
        Math.round(history.averageCount) * 10 +
        Math.round(history.consistencyRatio * 25);

      return {
        rank: entry.rank,
        presentationScore,
        industry: {
          ...createIndustrySummaryFromDatabase(entry.industry, entry.openPositions),
          representativeTitles,
        } satisfies MunicipalityIndustrySummary,
      };
    })
    .sort((left, right) => {
      if (left.presentationScore !== right.presentationScore) {
        return right.presentationScore - left.presentationScore;
      }

      if (left.industry.jobCount !== right.industry.jobCount) {
        return right.industry.jobCount - left.industry.jobCount;
      }

      if (left.rank !== right.rank) {
        return left.rank - right.rank;
      }

      return left.industry.name.localeCompare(right.industry.name, "da");
    });
}

function buildFallbackTeaser(name: string, topIndustries: MunicipalityIndustrySummary[]) {
  if (topIndustries.length < 3) {
    return name;
  }

  return `${name} er lige nu staerkest repraesenteret inden for ${topIndustries[0].name.toLowerCase()}, ${topIndustries[1].name.toLowerCase()} og ${topIndustries[2].name.toLowerCase()}.`;
}

function createDefaultSources(): MunicipalityDataSources {
  return {
    totalJobs: "mock_or_db",
    topIndustries: "mock_or_db",
    jobCards: "mock_or_db_for_now_extend_with_star_later",
  };
}

function resolveImportedTopIndustries(importedSnapshots: DatabaseImportedJobSnapshotRow[]) {
  const presentationModel = createImportedIndustryPresentationModel(importedSnapshots);

  if (!presentationModel || presentationModel.length === 0) {
    return null;
  }

  return {
    topIndustries: presentationModel.slice(0, 3).map((entry) => entry.industry),
    source: "jobindsats_y25i07_category_mapping" as const,
  };
}

// Only imported Jobindsats figures are shown. Without an import the lists are empty and the
// source stays "mock_or_db", which now means "no official data" — never invented numbers.
function resolveIndustryOverview(importedSnapshots: DatabaseImportedJobSnapshotRow[]): MunicipalityIndustrySummary[] {
  const presentationModel = createImportedIndustryPresentationModel(importedSnapshots);

  return presentationModel ? presentationModel.map((entry) => entry.industry) : [];
}

function resolveTopIndustries(importedSnapshots: DatabaseImportedJobSnapshotRow[]) {
  return (
    resolveImportedTopIndustries(importedSnapshots) ?? {
      topIndustries: [] as MunicipalityIndustrySummary[],
      source: "mock_or_db" as const,
    }
  );
}

function getLatestImportedJobSnapshot(snapshots: DatabaseImportedJobSnapshotRow[]) {
  return snapshots[0] ?? null;
}

function resolveTotalJobs(importedSnapshot?: DatabaseImportedJobSnapshotRow | null) {
  if (!importedSnapshot) {
    return {
      totalJobs: 0,
      source: "mock_or_db" as const,
    };
  }

  return {
    totalJobs:
      importedSnapshot.dailyAverageOpenPositions > 0
        ? importedSnapshot.dailyAverageOpenPositions
        : importedSnapshot.totalOpenPositions,
    source: "jobindsats_y25i07_import" as const,
  };
}

/** A municipality without an import: real name and code, but no figures. */
function createEmptySummary(municipality: MockMunicipalityRecord, dbRow?: DatabaseHomeMapRow): MunicipalitySummary {
  return {
    code: municipality.code,
    slug: municipality.slug,
    name: municipality.name,
    teaser: municipality.name,
    topIndustries: [],
    totalJobs: 0,
    dataPeriod: null,
    homeMap: createHomeMapConfig(municipality.slug, dbRow),
    sources: createDefaultSources(),
  };
}

function createEmptyDetail(municipality: MockMunicipalityRecord): MunicipalityRecord {
  return {
    code: municipality.code,
    slug: municipality.slug,
    name: municipality.name,
    teaser: municipality.name,
    totalJobs: 0,
    topIndustries: [],
    industryOverview: [],
    dataPeriod: null,
    jobsByIndustry: [],
    sources: createDefaultSources(),
  };
}

function createSummaryFromDatabase(row: DatabaseMunicipalitySummaryRow): MunicipalitySummary {
  const importedSnapshot = getLatestImportedJobSnapshot(row.jobSourceSnapshots);
  const resolvedTopIndustries = resolveTopIndustries(row.jobSourceSnapshots);
  const resolvedTotalJobs = resolveTotalJobs(importedSnapshot);

  return {
    code: row.code,
    slug: row.slug,
    name: row.name,
    teaser: buildFallbackTeaser(row.name, resolvedTopIndustries.topIndustries),
    topIndustries: resolvedTopIndustries.topIndustries,
    totalJobs: resolvedTotalJobs.totalJobs,
    dataPeriod: resolvedTotalJobs.source === "jobindsats_y25i07_import" ? importedSnapshot?.period ?? null : null,
    homeMap: createHomeMapConfig(row.slug, row),
    sources: {
      totalJobs: resolvedTotalJobs.source,
      topIndustries: resolvedTopIndustries.source,
      jobCards: "mock_or_db_for_now_extend_with_star_later",
    },
  };
}

function createDetailFromDatabase(row: DatabaseMunicipalityDetailRow): MunicipalityRecord {
  const importedSnapshot = getLatestImportedJobSnapshot(row.jobSourceSnapshots);
  const resolvedTopIndustries = resolveTopIndustries(row.jobSourceSnapshots);
  const resolvedTotalJobs = resolveTotalJobs(importedSnapshot);

  return {
    code: row.code,
    slug: row.slug,
    name: row.name,
    teaser: buildFallbackTeaser(row.name, resolvedTopIndustries.topIndustries),
    totalJobs: resolvedTotalJobs.totalJobs,
    topIndustries: resolvedTopIndustries.topIndustries,
    industryOverview: resolveIndustryOverview(row.jobSourceSnapshots),
    dataPeriod: resolvedTotalJobs.source === "jobindsats_y25i07_import" ? importedSnapshot?.period ?? null : null,
    jobsByIndustry: [],
    sources: {
      totalJobs: resolvedTotalJobs.source,
      topIndustries: resolvedTopIndustries.source,
      jobCards: "mock_or_db_for_now_extend_with_star_later",
    },
  };
}

const getCachedDatabaseMunicipalityMap = unstable_cache(
  async () => {
    try {
      const rows = await prisma.municipality.findMany({
        select: {
          slug: true,
          isActive: true,
          homeMapVisible: true,
          homeMapAttractMode: true,
          homeMapPriority: true,
          homeMapLabelMode: true,
          homeMapRegionTag: true,
        },
      });

      return rows satisfies DatabaseHomeMapRow[];
    } catch (error) {
      console.error("Failed to read municipality home map configuration from Prisma.", error);
      return [] as DatabaseHomeMapRow[];
    }
  },
  ["municipality-home-map-config"],
  { revalidate: 60 * 60, tags: [municipalityAdminDataTag, municipalityPublicDataTag] },
);

async function getDatabaseMunicipalityMap() {
  const rows = await getCachedDatabaseMunicipalityMap();
  return new Map(rows.map((row) => [row.slug, row satisfies DatabaseHomeMapRow]));
}

const getCachedDatabaseMunicipalitySummaryRows = unstable_cache(
  async () => {
    try {
      return (await prisma.municipality.findMany({
        select: {
          code: true,
          slug: true,
          name: true,
          teaser: true,
          isActive: true,
          homeMapVisible: true,
          homeMapAttractMode: true,
          homeMapPriority: true,
          homeMapLabelMode: true,
          homeMapRegionTag: true,
          _count: {
            select: {
              jobs: true,
            },
          },
          industryStats: {
            orderBy: [{ rank: "asc" }, { jobCount: "desc" }],
            take: 3,
            select: {
              jobCount: true,
              industry: {
                select: {
                  code: true,
                  slug: true,
                  nameDa: true,
                  icon: true,
                  accentColor: true,
                },
              },
            },
          },
          jobSourceSnapshots: {
            where: {
              source: JOBINDSATS_SOURCE,
              sourceTable: JOBINDSATS_OPEN_POSITIONS_TABLE,
            },
            orderBy: [{ period: "desc" }, { fetchedAt: "desc" }],
            take: 3,
            include: {
              categories: {
                orderBy: [{ rank: "asc" }],
                take: 10,
                include: {
                  industry: {
                    select: {
                      code: true,
                      slug: true,
                      nameDa: true,
                      icon: true,
                      accentColor: true,
                    },
                  },
                },
              },
              topTitles: {
                orderBy: [{ rank: "asc" }],
                take: 5,
                select: {
                  rank: true,
                  titleKey: true,
                  titleLabel: true,
                  openPositions: true,
                },
              },
            },
          },
        },
      })) satisfies DatabaseMunicipalitySummaryRow[];
    } catch (error) {
      console.error("Failed to read municipality summaries from Prisma.", error);
      return [] as DatabaseMunicipalitySummaryRow[];
    }
  },
  ["municipality-summary-rows"],
  { revalidate: 10 * 60, tags: [municipalityPublicDataTag] },
);

async function getDatabaseMunicipalitySummaryRows() {
  return getCachedDatabaseMunicipalitySummaryRows();
}

const getCachedDatabaseMunicipalityDetailRow = unstable_cache(
  async (slug: string) => {
    try {
      return (await prisma.municipality.findUnique({
        where: { slug },
        select: {
          code: true,
          slug: true,
          name: true,
          teaser: true,
          isActive: true,
          industryStats: {
            orderBy: [{ rank: "asc" }, { jobCount: "desc" }],
            select: {
              jobCount: true,
              industry: {
                select: {
                  code: true,
                  slug: true,
                  nameDa: true,
                  icon: true,
                  accentColor: true,
                },
              },
            },
          },
          jobs: {
            orderBy: [{ industryId: "asc" }, { title: "asc" }],
            select: {
              id: true,
              title: true,
              employerName: true,
              locationLabel: true,
              summary: true,
              applyUrl: true,
              industry: {
                select: {
                  code: true,
                  slug: true,
                  nameDa: true,
                  icon: true,
                  accentColor: true,
                },
              },
            },
          },
          jobSourceSnapshots: {
            where: {
              source: JOBINDSATS_SOURCE,
              sourceTable: JOBINDSATS_OPEN_POSITIONS_TABLE,
            },
            orderBy: [{ period: "desc" }, { fetchedAt: "desc" }],
            take: 3,
            include: {
              categories: {
                orderBy: [{ rank: "asc" }],
                take: 10,
                include: {
                  industry: {
                    select: {
                      code: true,
                      slug: true,
                      nameDa: true,
                      icon: true,
                      accentColor: true,
                    },
                  },
                },
              },
              topTitles: {
                orderBy: [{ rank: "asc" }],
                take: 50,
                select: {
                  rank: true,
                  titleKey: true,
                  titleLabel: true,
                  openPositions: true,
                },
              },
            },
          },
        },
      })) satisfies DatabaseMunicipalityDetailRow | null;
    } catch (error) {
      console.error(`Failed to read municipality ${slug} from Prisma.`, error);
      return null;
    }
  },
  ["municipality-detail-row"],
  { revalidate: 10 * 60, tags: [municipalityPublicDataTag] },
);

async function getDatabaseMunicipalityDetailRow(slug: string) {
  return getCachedDatabaseMunicipalityDetailRow(slug);
}

function sortSummaries(items: MunicipalitySummary[]) {
  return [...items].sort((left, right) => {
    if (left.homeMap.isPrimary !== right.homeMap.isPrimary) {
      return left.homeMap.isPrimary ? -1 : 1;
    }

    if (left.homeMap.priority !== right.homeMap.priority) {
      return left.homeMap.priority - right.homeMap.priority;
    }

    return left.name.localeCompare(right.name, "da");
  });
}
export async function getMunicipalitySummaries(): Promise<MunicipalitySummary[]> {
  const databaseRows = await getDatabaseMunicipalitySummaryRows();
  const databaseMap = new Map(databaseRows.map((row) => [row.slug, row]));
  const visibleMunicipalities = mockMunicipalities.filter((municipality) => databaseMap.get(municipality.slug)?.isActive !== false);

  return sortSummaries(
    visibleMunicipalities.map((municipality) => {
      const databaseRow = databaseMap.get(municipality.slug);
      return databaseRow ? createSummaryFromDatabase(databaseRow) : createEmptySummary(municipality);
    }),
  );
}

export async function getMunicipalityHomeMapAdminRows(): Promise<MunicipalityHomeMapAdminRow[]> {
  const databaseMap = await getDatabaseMunicipalityMap();

  return mockMunicipalities
    .map((municipality) => {
      const dbRow = databaseMap.get(municipality.slug);

      return {
        code: municipality.code,
        slug: municipality.slug,
        name: municipality.name,
        isActive: dbRow?.isActive ?? true,
        homeMap: createHomeMapConfig(municipality.slug, dbRow),
      } satisfies MunicipalityHomeMapAdminRow;
    })
    .sort((left, right) => {
      if (left.homeMap.isPrimary !== right.homeMap.isPrimary) {
        return left.homeMap.isPrimary ? -1 : 1;
      }

      if (left.homeMap.priority !== right.homeMap.priority) {
        return left.homeMap.priority - right.homeMap.priority;
      }

      return left.name.localeCompare(right.name, "da");
    });
}

export async function getMunicipalityBySlug(slug: string) {
  const fallback = mockMunicipalityMap.get(slug) ?? null;
  const databaseRow = await getDatabaseMunicipalityDetailRow(slug);

  if (databaseRow) {
    return databaseRow.isActive ? createDetailFromDatabase(databaseRow) : null;
  }

  return fallback ? createEmptyDetail(fallback) : null;
}
