import "server-only";

import { unstable_cache } from "next/cache";

import { getMunicipalitySummaries } from "@/lib/data/municipalities";
import { toShortVersion, type MunicipalityVersions } from "@/lib/local-follows";
import { buildMunicipalityFollowSnapshotWithHash } from "@/lib/server/search-follow-snapshots";

const batchSize = 6;

/** The short version of one municipality's data, as followers compare it. */
export async function getMunicipalityVersion(slug: string) {
  const snapshot = await buildMunicipalityFollowSnapshotWithHash(slug);

  return snapshot ? toShortVersion(snapshot.hash) : null;
}

/**
 * One version per municipality, cached for an hour. A visitor's browser asks for
 * this list and compares it with what it saw, so the server learns nothing
 * about who follows what.
 */
export const getMunicipalityVersions = unstable_cache(
  async (): Promise<MunicipalityVersions> => {
    const slugs = (await getMunicipalitySummaries()).map((municipality) => municipality.slug);
    const versions: MunicipalityVersions = {};

    for (let index = 0; index < slugs.length; index += batchSize) {
      await Promise.all(
        slugs.slice(index, index + batchSize).map(async (slug) => {
          const version = await getMunicipalityVersion(slug);

          if (version) {
            versions[slug] = version;
          }
        }),
      );
    }

    return versions;
  },
  ["municipality-versions"],
  { revalidate: 60 * 60, tags: ["municipality-public-data"] },
);
