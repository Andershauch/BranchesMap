import { defaultStartMunicipalitySlug } from "@/lib/home-start";
import { municipalityTravelDestinations } from "@/lib/geo/municipality-centers";

export type KioskTravelOrigin = {
  latitude: number;
  longitude: number;
  source: "env" | "start-municipality-center";
};

function parseCoordinate(value: string | undefined) {
  if (!value) {
    return null;
  }

  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Travel time is measured from the coordinates in the environment, or else from
 * the centre of the municipality the screen starts on.
 */
export function getKioskTravelOrigin(startSlug: string | null = null): KioskTravelOrigin | null {
  const latitude = parseCoordinate(process.env.KIOSK_TRAVEL_ORIGIN_LATITUDE);
  const longitude = parseCoordinate(process.env.KIOSK_TRAVEL_ORIGIN_LONGITUDE);

  if (latitude !== null && longitude !== null) {
    return {
      latitude,
      longitude,
      source: "env",
    };
  }

  const fallbackOrigin =
    (startSlug ? municipalityTravelDestinations.get(startSlug) : undefined) ??
    municipalityTravelDestinations.get(defaultStartMunicipalitySlug);

  if (!fallbackOrigin) {
    return null;
  }

  return {
    latitude: fallbackOrigin.latitude,
    longitude: fallbackOrigin.longitude,
    source: "start-municipality-center",
  };
}
