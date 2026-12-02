import "server-only";

import { cache } from "react";

import { parseStartView, type StartView } from "@/lib/home-start";
import { prisma } from "@/lib/server/prisma";

const startMunicipalityKey = "start_municipality";
const startViewKey = "start_view";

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

/** The view an administrator saved for the starting municipality, or null. */
export const getStartView = cache(async (): Promise<StartView | null> => {
  try {
    const setting = await prisma.appSetting.findUnique({ where: { key: startViewKey } });

    return setting ? parseStartView(setting.value) : null;
  } catch (error) {
    console.error("Failed to read the start view setting.", error);
    return null;
  }
});

export async function saveStartView(view: StartView) {
  const value = JSON.stringify(view);

  await prisma.appSetting.upsert({
    where: { key: startViewKey },
    create: { key: startViewKey, value },
    update: { value },
  });
}

export async function clearStartView() {
  await prisma.appSetting.deleteMany({ where: { key: startViewKey } });
}

export async function saveStartMunicipalitySlug(slug: string) {
  await prisma.appSetting.upsert({
    where: { key: startMunicipalityKey },
    create: { key: startMunicipalityKey, value: slug },
    update: { value: slug },
  });
}
