"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";

import { getMunicipalitySummaries } from "@/lib/data/municipalities";
import { recordAuditEvent } from "@/lib/server/audit";
import { getCurrentAdminUser } from "@/lib/server/auth";
import { saveStartMunicipalitySlug } from "@/lib/server/app-settings";

import {
  isSimpleSlug,
  parseBoundedInt,
  parseEnumValue,
  parseLocaleValue,
} from "@/lib/server/input-validation";
import { prisma } from "@/lib/server/prisma";
import { requireAdminAuth } from "@/lib/server/admin-auth";

export async function updateStartMunicipalityAction(formData: FormData) {
  await requireAdminAuth();

  const locale = parseLocaleValue(formData.get("locale"));
  const adminUser = await getCurrentAdminUser();
  const slug = formData.get("startSlug");
  const mapPath = `/${locale}/admin/home-map`;
  const available = (await getMunicipalitySummaries()).map((municipality) => municipality.slug);

  // Only a municipality the map can show may be chosen, whatever the form says.
  if (typeof slug !== "string" || !isSimpleSlug(slug) || !available.includes(slug)) {
    redirect(`${mapPath}?startError=invalid`);
  }

  try {
    await saveStartMunicipalitySlug(slug);
  } catch (error) {
    console.error("Failed to save the start municipality.", error);
    redirect(`${mapPath}?startError=save_failed`);
  }

  await recordAuditEvent({
    userId: adminUser?.id ?? null,
    action: "admin.start_municipality_changed",
    entityType: "AppSetting",
    metadata: { slug },
  });

  for (const path of [`/${locale}`, mapPath]) {
    revalidatePath(path);
  }

  redirect(`${mapPath}?startSaved=1`);
}

export async function updateMunicipalityHomeMapAction(formData: FormData) {
  await requireAdminAuth();

  const locale = parseLocaleValue(formData.get("locale"));
  const slug = formData.get("slug");
  const visible = formData.get("visible") === "on";
  const attractMode = formData.get("attractMode") === "on";

  if (typeof slug !== "string" || !isSimpleSlug(slug)) {
    throw new Error("Municipality slug is required.");
  }

  const priority = parseBoundedInt(formData.get("priority"), {
    fallback: 999,
    min: 1,
    max: 999,
  });

  const labelMode = parseEnumValue(
    formData.get("labelMode"),
    ["auto", "name-only", "name-icons"] as const,
    "auto",
  );

  await prisma.municipality.update({
    where: { slug },
    data: {
      homeMapVisible: visible,
      homeMapAttractMode: attractMode,
      homeMapPriority: priority,
      homeMapLabelMode: labelMode,
    },
  });

  revalidateTag("municipality-public-data", "max");
  revalidateTag("municipality-admin-data", "max");
  revalidatePath(`/${locale}`);
  revalidatePath(`/${locale}/admin/home-map`);
}
