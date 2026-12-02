/** The saved view is stored in map units, so these must match the size of the map. */
const mapWidth = 900;
const mapHeight = 1600;

/**
 * A view an administrator has set up for the starting municipality: the point
 * at the centre of the screen, and how far in the map is zoomed relative to the
 * default for the kind of screen. Phones and large screens have different
 * default zoom levels, so the factor carries the choice across both.
 */
export type StartView = { slug: string; x: number; y: number; zoomFactor: number };

export function parseStartView(value: unknown): StartView | null {
  const raw = typeof value === "string" ? safeJsonParse(value) : value;

  if (!raw || typeof raw !== "object") {
    return null;
  }

  const { slug, x, y, zoomFactor } = raw as Record<string, unknown>;
  const inRange = (candidate: unknown, min: number, max: number): candidate is number =>
    typeof candidate === "number" && Number.isFinite(candidate) && candidate >= min && candidate <= max;

  if (
    typeof slug !== "string" ||
    !/^[a-z0-9-]{2,64}$/.test(slug) ||
    !inRange(x, 0, mapWidth) ||
    !inRange(y, 0, mapHeight) ||
    !inRange(zoomFactor, 0.25, 4)
  ) {
    return null;
  }

  return { slug, x, y, zoomFactor };
}

function safeJsonParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** The municipality the map starts on until an administrator chooses another. */
export const defaultStartMunicipalitySlug = "naestved";

/**
 * Picks the municipality a screen starts on. A link such as `?focus=koge` wins,
 * so one screen can start elsewhere than the rest. Then comes the administrator's
 * choice, then the default. A choice that no longer exists is skipped, so the
 * map never starts on a municipality it cannot show.
 */
export function resolveStartSlug({
  requested,
  configured,
  available,
}: {
  requested: string | null;
  configured: string | null;
  available: string[];
}) {
  const options = new Set(available);

  for (const candidate of [requested, configured, defaultStartMunicipalitySlug]) {
    if (candidate && options.has(candidate)) {
      return candidate;
    }
  }

  return null;
}
