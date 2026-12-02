import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QRCode from "qrcode";

import { HomeMapExplorer } from "@/components/home/home-map-explorer";
import { getKioskTravelOrigin } from "@/lib/config/kiosk";
import { getMunicipalitySummaries } from "@/lib/data/municipalities";
import { resolveStartSlug } from "@/lib/home-start";
import { isValidLocale, locales, type AppLocale } from "@/lib/i18n/config";
import { getRuntimeDictionary } from "@/lib/i18n/runtime-dictionaries";
import { getStartMunicipalitySlug, getStartView } from "@/lib/server/app-settings";
import { getCurrentAdminUser } from "@/lib/server/auth";
import { getTrustedAppBaseUrl } from "@/lib/server/request-origin";
import { resolveKioskMode } from "@/lib/kiosk-mode";
import { isKioskDevice } from "@/lib/server/kiosk-device";

type LocalizedHomePageProps = {
  params: Promise<{
    locale: string;
  }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

function getStringParam(value: string | string[] | undefined) {
  return typeof value === "string" && value ? value : null;
}

export async function generateMetadata({
  searchParams,
}: LocalizedHomePageProps): Promise<Metadata> {
  const search = await searchParams;

  if (getStringParam(search.kiosk) !== "1") {
    return {};
  }

  // A screen that starts on another municipality keeps that start when it is installed as an app.
  const focus = getStringParam(search.focus);

  return {
    manifest: focus && /^[a-z0-9-]{2,64}$/.test(focus)
      ? `/manifest-kiosk.webmanifest?focus=${focus}`
      : "/manifest-kiosk.webmanifest",
  };
}

export default async function LocalizedHomePage({ params, searchParams }: LocalizedHomePageProps) {
  const { locale } = await params;

  if (!isValidLocale(locale)) {
    notFound();
  }

  const [municipalities, dictionary, search, configuredStartSlug, savedStartView] = await Promise.all([
    getMunicipalitySummaries(),
    getRuntimeDictionary(locale as AppLocale),
    searchParams,
    getStartMunicipalitySlug(),
    getStartView(),
  ]);
  const requestedFocusSlug = getStringParam(search.focus);
  const kioskModeEnabled = resolveKioskMode(getStringParam(search.kiosk), await isKioskDevice());
  const initialFocusedSlug = resolveStartSlug({
    requested: requestedFocusSlug,
    configured: configuredStartSlug,
    available: municipalities.map((municipality) => municipality.slug),
  });
  const kioskTravelOrigin = kioskModeEnabled ? getKioskTravelOrigin(initialFocusedSlug) : null;
  // Saving a view only makes sense on the real starting municipality, not on a screen opened with ?focus= elsewhere.
  const configuredStartResolved = resolveStartSlug({
    requested: null,
    configured: configuredStartSlug,
    available: municipalities.map((municipality) => municipality.slug),
  });
  const canEditStartView =
    !kioskModeEnabled && initialFocusedSlug === configuredStartResolved && Boolean(await getCurrentAdminUser());
  const appBaseUrl = getTrustedAppBaseUrl();
  const handoffUrl = new URL(`/${locale}`, appBaseUrl);
  const handoffQrDataUrl = kioskModeEnabled
    ? await QRCode.toDataURL(handoffUrl.toString(), {
        errorCorrectionLevel: "M",
        margin: 1,
        width: 220,
      })
    : null;

  return (
    <main className="-mt-[var(--app-header-height)] min-h-[100dvh] text-[var(--md-sys-color-on-surface)]">
      <HomeMapExplorer
        municipalities={municipalities}
        locale={locale as AppLocale}
        ariaLabel={dictionary.home.mapAriaLabel}
        initialFocusedSlug={initialFocusedSlug}
        startView={savedStartView && savedStartView.slug === initialFocusedSlug ? savedStartView : null}
        canEditStartView={canEditStartView}
        kioskModeEnabled={kioskModeEnabled}
        kioskTravelOrigin={kioskTravelOrigin}
        handoffUrl={handoffUrl.toString()}
        handoffQrDataUrl={handoffQrDataUrl}
        handoffTitle={dictionary.home.handoffTitle}
        handoffScanLabel={dictionary.home.handoffScanLabel}
      />
    </main>
  );
}
