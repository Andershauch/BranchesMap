import "server-only";

import { cache } from "react";

import { prisma } from "@/lib/server/prisma";

const startMunicipalityKey = "start_municipality";

/**
 * The municipality an administrator chose as the map's starting point, or null.
 * A failed read must never break the home page, so it falls back to the default.
 */
export const getStartMunicipalitySlug = cache(async () => {
  try {
    const setting = await prisma.appSetting.findUnique({ where: { key: startMunicipalityKey } });

    return setting?.value ?? null;
  } catch (error) {
    console.error("Failed to read the start municipality setting.", error);
    return null;
  }
});

export async function saveStartMunicipalitySlug(slug: string) {
  await prisma.appSetting.upsert({
    where: { key: startMunicipalityKey },
    create: { key: startMunicipalityKey, value: slug },
    update: { value: slug },
  });
}
