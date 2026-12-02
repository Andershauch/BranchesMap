import { NextRequest, NextResponse } from "next/server";

import { buildAppManifest } from "@/lib/pwa/manifest";
import { applySecurityHeaders } from "@/lib/server/security";

export function GET(request: NextRequest) {
  // The home page validates the slug against the municipalities it can show.
  const focus = request.nextUrl.searchParams.get("focus");
  const startUrl = focus && /^[a-z0-9-]{2,64}$/.test(focus) ? `/da?kiosk=1&focus=${focus}` : "/da?kiosk=1";
  const response = NextResponse.json(
    buildAppManifest({
      display: "fullscreen",
      startUrl,
    }),
    {
      headers: {
        "Content-Type": "application/manifest+json; charset=utf-8",
      },
    },
  );

  return applySecurityHeaders(response);
}
