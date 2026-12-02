import { getMunicipalityVersions } from "@/lib/server/municipality-versions";
import { jsonSecurityResponse } from "@/lib/server/security";

/**
 * Public list of one short version per municipality. Followers compare it with
 * what their own browser saw last, so no request here carries a user identity.
 * The response is the same for everyone and can be cached by the CDN.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const versions = await getMunicipalityVersions();

    return jsonSecurityResponse(
      { ok: true, versions },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=3600" } },
    );
  } catch (error) {
    console.error("Failed to build municipality versions.", error);

    return jsonSecurityResponse(
      { ok: false, error: "Versions are not available right now." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
