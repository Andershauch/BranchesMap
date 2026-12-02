"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getMunicipalitySummaries } from "@/lib/data/municipalities";
import { parseStartView } from "@/lib/home-start";
import { clearStartView, saveStartView } from "@/lib/server/app-settings";
import { recordAuditEvent } from "@/lib/server/audit";
import { getCurrentAdminUser } from "@/lib/server/auth";
import { parseLocaleValue } from "@/lib/server/input-validation";

/** Called from the map when an administrator saves the view they have set up. */
export async function saveStartViewAction(input: unknown) {
  const adminUser = await getCurrentAdminUser();

  if (!adminUser) {
    return { ok: false as const };
  }

  const view = parseStartView(input);
  const available = (await getMunicipalitySummaries()).map((municipality) => municipality.slug);

  if (!view || !available.includes(view.slug)) {
    return { ok: false as const };
  }

  try {
    await saveStartView(view);
  } catch (error) {
    console.error("Failed to save the start view.", error);
    return { ok: false as const };
  }

  await recordAuditEvent({
    userId: adminUser.id,
    action: "admin.start_view_saved",
    entityType: "AppSetting",
    metadata: { slug: view.slug },
  });

  return { ok: true as const };
}

export async function clearStartViewAction(formData: FormData) {
  const locale = parseLocaleValue(formData.get("locale"));
  const adminUser = await getCurrentAdminUser();
  const mapPath = `/${locale}/admin/home-map`;

  if (!adminUser) {
    redirect(`/${locale}/login?redirectTo=${encodeURIComponent(mapPath)}`);
  }

  await clearStartView();
  await recordAuditEvent({ userId: adminUser.id, action: "admin.start_view_cleared", entityType: "AppSetting" });
  revalidatePath(mapPath);
  redirect(`${mapPath}?startViewCleared=1`);
}
