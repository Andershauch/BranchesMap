import "dotenv/config";

import { createHash } from "node:crypto";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import pg from "pg";

import {
  JOBINDSATS_OPEN_POSITIONS_TABLE,
  JOBINDSATS_SOURCE,
  normalizeJobindsatsText,
} from "../lib/server/jobindsats-imports";
import {
  OCCUPATIONAL_AREA_INDUSTRY,
  PRODUCT_INDUSTRY_CODES,
  isOccupationalAreaTitle,
  type ProductIndustryCode,
} from "../lib/server/jobindsats-category-mapping";
import { enJobindsatsTitleTranslations } from "../lib/i18n/generated/jobindsats-title-translations";
import { fetchJobindsatsJson } from "../lib/server/jobindsats-http";

const DEFAULT_TOP_TITLE_LIMIT = 50;
const TABLE_PATH_ID = JOBINDSATS_OPEN_POSITIONS_TABLE.toLowerCase();
const ESCO_TOTAL_LABEL = "Stillingsbetegnelse i alt";

type MunicipalityScopeRow = {
  id: string;
  code: string;
  slug: string;
  name: string;
  isActive: boolean;
};

type JobindsatsValue = { value_id: string; value_name: string };

type JobindsatsTableDetail = {
  periods?: Array<{ periodtype_id: string; values?: Array<{ period_id: string }> }>;
  dimensions?: Array<{
    dimension_id: string;
    hierarchies?: Array<{ hierarchy_id: string; levels?: Array<{ values?: JobindsatsValue[] }> }>;
  }>;
};

type JobindsatsDataResponse = {
  rows?: Array<Array<string | number | null>>;
  columns?: string[];
};

type ParsedDataRow = {
  area: string;
  period: string;
  titleLabel: string | null;
  totalOpenPositions: number;
  dailyAverageOpenPositions: number;
  newlyPostedPositions: number;
};

type MunicipalityImportPayload = {
  municipalityId: string;
  municipalitySlug: string;
  municipalityName: string;
  period: string;
  totalOpenPositions: number;
  dailyAverageOpenPositions: number;
  newlyPostedPositions: number;
  topTitles: Array<{
    rank: number;
    titleKey: string;
    titleLabel: string;
    openPositions: number;
  }>;
  categoryCounts: Array<{
    industryId: string;
    rank: number;
    openPositions: number;
  }>;
};

function parseArgs() {
  const args = process.argv.slice(2);

  let periodArg: string | null = null;
  let topTitleLimit = DEFAULT_TOP_TITLE_LIMIT;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--period") {
      periodArg = args[index + 1] ?? null;
      index += 1;
      continue;
    }

    if (arg === "--top-titles") {
      const value = Number.parseInt(args[index + 1] ?? "", 10);
      if (Number.isFinite(value) && value > 0) {
        topTitleLimit = value;
      }
      index += 1;
    }
  }

  return {
    periodArg,
    topTitleLimit,
  };
}

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is required.");
  }

  const pool = new pg.Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  return { prisma, pool };
}

function requireToken() {
  const token = process.env.JOBINDSATS_API_TOKEN?.trim();

  if (!token) {
    throw new Error("JOBINDSATS_API_TOKEN is required.");
  }

  return token;
}

/**
 * Cloud networks are sometimes cut off from api.jobindsats.dk for a while, so a failed
 * connection is retried with growing waits (about 5.5 minutes in all) before the run gives up.
 */
function requestJobindsats<T>(path: string, searchParams: URLSearchParams) {
  return fetchJobindsatsJson<T>(path, {
    token: requireToken(),
    searchParams,
    timeoutMs: 60_000,
    retryDelaysMs: [15_000, 45_000, 90_000, 180_000],
    onRetry: ({ attempt, waitMs, reason }) =>
      console.warn(`Jobindsats request failed (${reason}). Attempt ${attempt} of 5; retrying in ${waitMs / 1000} s.`),
  });
}

function findValueIds(metadata: JobindsatsTableDetail, dimensionId: string, valueName: string, hierarchyId?: string) {
  return (metadata.dimensions ?? [])
    .filter((dimension) => dimension.dimension_id === dimensionId)
    .flatMap((dimension) => dimension.hierarchies ?? [])
    .filter((hierarchy) => !hierarchyId || hierarchy.hierarchy_id === hierarchyId)
    .flatMap((hierarchy) => hierarchy.levels ?? [])
    .flatMap((level) => level.values ?? [])
    .filter((value) => value.value_name === valueName)
    .map((value) => value.value_id);
}

function createTitleKey(label: string) {
  return createHash("sha1").update(label).digest("hex").slice(0, 16);
}

function buildEnglishSeedMap() {
  return new Map(
    Object.entries(enJobindsatsTitleTranslations).map(([daKey, en]) => [normalizeJobindsatsText(daKey), en] as const),
  );
}

function parseInteger(value: string | number | null | undefined) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.trunc(value) : 0;
  }
  const trimmed = value?.trim() ?? "";

  if (!trimmed) {
    return 0;
  }

  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseDataRows(response: JobindsatsDataResponse): ParsedDataRow[] {
  const columns = response.columns ?? [];
  const periodIndex = columns.indexOf("Periode");
  const areaIndex = columns.indexOf("Område");
  const titleIndex = columns.findIndex((column) => column.toLowerCase().startsWith("stillingsbetegnelse"));
  const totalIndex = columns.indexOf("Antal stillinger");
  const averageIndex = columns.indexOf("Dagligt gennemsnitligt antal stillinger");
  const newIndex = columns.indexOf("Antal nyopslåede stillinger");

  if ([periodIndex, areaIndex, titleIndex, totalIndex, averageIndex, newIndex].some((index) => index < 0)) {
    throw new Error("Jobindsats v3 returned an unexpected Y25i07 column layout.");
  }

  return (response.rows ?? []).map((row) => ({
    area: normalizeJobindsatsText(String(row[areaIndex] ?? "")),
    period: normalizeJobindsatsText(String(row[periodIndex] ?? "")),
    titleLabel: normalizeJobindsatsText(String(row[titleIndex] ?? "")) || null,
    totalOpenPositions: parseInteger(row[totalIndex]),
    dailyAverageOpenPositions: parseInteger(row[averageIndex]),
    newlyPostedPositions: parseInteger(row[newIndex]),
  }));
}

async function getMunicipalityScope(prisma: PrismaClient) {
  return prisma.municipality.findMany({
    where: {
      isActive: true,
    },
    select: {
      id: true,
      code: true,
      slug: true,
      name: true,
      isActive: true,
    },
    orderBy: {
      name: "asc",
    },
  }) as Promise<MunicipalityScopeRow[]>;
}

async function getIndustryMap(prisma: PrismaClient) {
  // These branches were added after the first seed, so make sure they exist.
  for (const industry of [
    { code: "office", slug: "administration-salg", nameDa: "Administration, salg og akademisk", icon: "💼", accentColor: "#0891b2" },
    { code: "industry", slug: "industri", nameDa: "Industri", icon: "🏭", accentColor: "#475569" },
  ]) {
    await prisma.industry.upsert({
      where: { code: industry.code },
      update: { nameDa: industry.nameDa },
      create: industry,
    });
  }

  const industries = await prisma.industry.findMany({
    where: {
      code: {
        in: [...PRODUCT_INDUSTRY_CODES],
      },
    },
    select: {
      id: true,
      code: true,
    },
  });

  return new Map(industries.map((industry) => [industry.code, industry.id]));
}

function fetchTableMetadata() {
  return requestJobindsats<JobindsatsTableDetail>(`/table/${TABLE_PATH_ID}`, new URLSearchParams({ format: "json" }));
}

function resolveLatestPeriod(metadata: JobindsatsTableDetail, periodArg: string | null) {
  if (periodArg) {
    return periodArg;
  }

  const latestPeriod = metadata.periods?.find((period) => period.periodtype_id === "M")?.values?.[0]?.period_id;

  if (!latestPeriod || !/^\d{4}M\d{2}$/.test(latestPeriod)) {
    throw new Error(`Could not resolve latest monthly period from ${JOBINDSATS_OPEN_POSITIONS_TABLE}.`);
  }

  return latestPeriod;
}

function resolveEscoTotalId(metadata: JobindsatsTableDetail) {
  const escoTotalId = findValueIds(metadata, "_esco_uri", ESCO_TOTAL_LABEL)[0];

  if (!escoTotalId) {
    throw new Error(`Stillingsbetegnelse '${ESCO_TOTAL_LABEL}' was not found in Jobindsats v3 metadata.`);
  }

  return escoTotalId;
}

/** `escoValue` is one occupation id, or "*" for every occupation. */
function fetchMunicipalityData(metadata: JobindsatsTableDetail, period: string, municipality: MunicipalityScopeRow, escoValue: string) {
  const areaId = findValueIds(metadata, "_omrade", municipality.name, "_nykom")[0];

  if (!areaId) {
    throw new Error(`Municipality '${municipality.name}' was not found in Jobindsats v3 metadata.`);
  }

  return requestJobindsats<JobindsatsDataResponse>(
    `/data/${TABLE_PATH_ID}`,
    new URLSearchParams({
      "mgroup.*": "*",
      "period.M": period,
      "hierarchy._nykom": areaId,
      "hierarchy._esco_uri": escoValue,
      format: "json",
    }),
  );
}

function buildMunicipalityPayload(
  municipality: MunicipalityScopeRow,
  period: string,
  totalResponse: JobindsatsDataResponse,
  titleResponse: JobindsatsDataResponse,
  topTitleLimit: number,
  industryMap: Map<string, string>,
): MunicipalityImportPayload {
  const totalRows = parseDataRows(totalResponse);
  const totalRow = totalRows.find((row) => row.area === municipality.name && row.period === period);

  if (!totalRow) {
    throw new Error(`No total row found for ${municipality.name} (${period}).`);
  }

  const titleRows = parseDataRows(titleResponse)
    .filter((row) => row.area === municipality.name && row.period === period)
    .filter((row) => row.titleLabel && row.titleLabel !== "Stillingsbetegnelse i alt")
    .filter((row) => row.totalOpenPositions > 0)
    .sort((left, right) => {
      if (left.totalOpenPositions !== right.totalOpenPositions) {
        return right.totalOpenPositions - left.totalOpenPositions;
      }

      return (left.titleLabel ?? "").localeCompare(right.titleLabel ?? "", "da");
    })
    .slice(0, topTitleLimit)
    .map((row, index) => ({
      rank: index + 1,
      titleKey: createTitleKey(row.titleLabel ?? ""),
      titleLabel: row.titleLabel ?? "",
      openPositions: row.totalOpenPositions,
    }));

  const categoryTotals = new Map<ProductIndustryCode, number>();
  let areaPositions = 0;
  let mappedAreaPositions = 0;

  // Branch counts come from the 23 official occupational areas (level 1 of the ESCOSTAR
  // hierarchy). They cover about 99 % of all positions. Summing all hierarchy levels counted
  // every position about 2.5 times, and the single-occupation level hides small figures.
  for (const row of parseDataRows(titleResponse)) {
    if (row.area !== municipality.name || row.period !== period || !row.titleLabel) {
      continue;
    }

    if (!isOccupationalAreaTitle(row.titleLabel) || row.totalOpenPositions <= 0) {
      continue;
    }

    areaPositions += row.totalOpenPositions;

    const industryCode = OCCUPATIONAL_AREA_INDUSTRY[row.titleLabel];

    if (!industryCode) {
      continue;
    }

    mappedAreaPositions += row.totalOpenPositions;
    categoryTotals.set(industryCode, (categoryTotals.get(industryCode) ?? 0) + row.totalOpenPositions);
  }

  console.log(
    `${municipality.name}: occupational areas sum to ${areaPositions} of ${totalRow.totalOpenPositions} total; ` +
      `${mappedAreaPositions} shown as a branch.`,
  );

  const categoryCounts = [...categoryTotals.entries()]
    .map(([industryCode, openPositions]) => ({
      industryCode,
      industryId: industryMap.get(industryCode) ?? null,
      openPositions,
    }))
    .filter((entry): entry is { industryCode: ProductIndustryCode; industryId: string; openPositions: number } => Boolean(entry.industryId))
    .sort((left, right) => {
      if (left.openPositions !== right.openPositions) {
        return right.openPositions - left.openPositions;
      }

      return left.industryCode.localeCompare(right.industryCode, "en");
    })
    .slice(0, 10)
    .map((entry, index) => ({
      industryId: entry.industryId,
      rank: index + 1,
      openPositions: entry.openPositions,
    }));

  return {
    municipalityId: municipality.id,
    municipalitySlug: municipality.slug,
    municipalityName: municipality.name,
    period,
    totalOpenPositions: totalRow.totalOpenPositions,
    dailyAverageOpenPositions: totalRow.dailyAverageOpenPositions,
    newlyPostedPositions: totalRow.newlyPostedPositions,
    topTitles: titleRows,
    categoryCounts,
  };
}

async function persistImport(prisma: PrismaClient, runId: string, payloads: MunicipalityImportPayload[]) {
  for (const payload of payloads) {
    await prisma.municipalityJobSourceSnapshot.upsert({
      where: {
        municipalityId_source_sourceTable_period: {
          municipalityId: payload.municipalityId,
          source: JOBINDSATS_SOURCE,
          sourceTable: JOBINDSATS_OPEN_POSITIONS_TABLE,
          period: payload.period,
        },
      },
      update: {
        importRunId: runId,
        totalOpenPositions: payload.totalOpenPositions,
        dailyAverageOpenPositions: payload.dailyAverageOpenPositions,
        newlyPostedPositions: payload.newlyPostedPositions,
        fetchedAt: new Date(),
        topTitles: {
          deleteMany: {},
          createMany: {
            data: payload.topTitles.map((title) => ({
              rank: title.rank,
              titleKey: title.titleKey,
              titleLabel: title.titleLabel,
              openPositions: title.openPositions,
            })),
          },
        },
        categories: {
          deleteMany: {},
          createMany: {
            data: payload.categoryCounts.map((entry) => ({
              industryId: entry.industryId,
              rank: entry.rank,
              openPositions: entry.openPositions,
            })),
          },
        },
      },
      create: {
        municipalityId: payload.municipalityId,
        importRunId: runId,
        source: JOBINDSATS_SOURCE,
        sourceTable: JOBINDSATS_OPEN_POSITIONS_TABLE,
        period: payload.period,
        totalOpenPositions: payload.totalOpenPositions,
        dailyAverageOpenPositions: payload.dailyAverageOpenPositions,
        newlyPostedPositions: payload.newlyPostedPositions,
        fetchedAt: new Date(),
        topTitles: {
          createMany: {
            data: payload.topTitles.map((title) => ({
              rank: title.rank,
              titleKey: title.titleKey,
              titleLabel: title.titleLabel,
              openPositions: title.openPositions,
            })),
          },
        },
        categories: {
          createMany: {
            data: payload.categoryCounts.map((entry) => ({
              industryId: entry.industryId,
              rank: entry.rank,
              openPositions: entry.openPositions,
            })),
          },
        },
      },
    });
  }

  const englishSeedMap = buildEnglishSeedMap();
  const importedTitles = [
    ...new Set(
      payloads.flatMap((payload) =>
        payload.topTitles.map((title) => normalizeJobindsatsText(title.titleLabel)).filter(Boolean),
      ),
    ),
  ];
  const existingTranslationRows = await prisma.jobindsatsTitleTranslation.findMany({
    where: {
      daKey: {
        in: importedTitles,
      },
    },
    select: {
      daKey: true,
    },
  });
  const existingKeys = new Set(existingTranslationRows.map((row) => row.daKey));
  const missingTranslationRows = importedTitles
    .filter((title) => !existingKeys.has(title))
    .map((title) => ({
      daKey: title,
      en: englishSeedMap.get(title) ?? title,
    }));

  if (missingTranslationRows.length > 0) {
    await prisma.jobindsatsTitleTranslation.createMany({
      data: missingTranslationRows,
      skipDuplicates: true,
    });
  }

  await prisma.importRun.update({
    where: { id: runId },
    data: {
      status: "completed",
      finishedAt: new Date(),
      metadata: {
        municipalityCount: payloads.length,
        importedSlugs: payloads.map((payload) => payload.municipalitySlug),
        newTranslationRows: missingTranslationRows.length,
      },
    },
  });
}

async function main() {
  const { prisma, pool } = createPrismaClient();

  try {
    const { periodArg, topTitleLimit } = parseArgs();
    const municipalities = await getMunicipalityScope(prisma);
    const industryMap = await getIndustryMap(prisma);

    if (municipalities.length === 0) {
      throw new Error("No active municipalities found. Seed the database before importing Jobindsats data.");
    }

    // The run is recorded before anything is fetched, so a failed connection also shows in
    // the admin overview and in the daily health check.
    const run = await prisma.importRun.create({
      data: {
        source: JOBINDSATS_SOURCE,
        sourceTable: JOBINDSATS_OPEN_POSITIONS_TABLE,
        status: "running",
        period: periodArg,
        metadata: { municipalityCount: municipalities.length },
      },
    });

    try {
      const metadata = await fetchTableMetadata();
      const period = resolveLatestPeriod(metadata, periodArg);
      const escoTotalId = resolveEscoTotalId(metadata);
      const payloads: MunicipalityImportPayload[] = [];

      await prisma.importRun.update({ where: { id: run.id }, data: { period } });

      for (const municipality of municipalities) {
        console.log(`Importing ${municipality.name} for ${period}...`);

        const totalResponse = await fetchMunicipalityData(metadata, period, municipality, escoTotalId);
        const titleResponse = await fetchMunicipalityData(metadata, period, municipality, "*");

        payloads.push(
          buildMunicipalityPayload(municipality, period, totalResponse, titleResponse, topTitleLimit, industryMap),
        );
      }

      await persistImport(prisma, run.id, payloads);

      console.log(
        `Jobindsats import completed for ${payloads.length} municipalities (${JOBINDSATS_OPEN_POSITIONS_TABLE}, ${period}).`,
      );
    } catch (error) {
      await prisma.importRun.update({
        where: { id: run.id },
        data: {
          status: "failed",
          finishedAt: new Date(),
          errorMessage: error instanceof Error ? error.message : "Unknown import error.",
        },
      });

      throw error;
    }
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
