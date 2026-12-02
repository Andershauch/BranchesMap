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
