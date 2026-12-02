export type FeatureBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
};

type PartBounds = { x0: number; y0: number; x1: number; y1: number };

/**
 * The area the map should centre on for a municipality made of several parts.
 *
 * Small islands far from the mainland, such as Hesselø for Halsnæs, would
 * otherwise drag the centre out to sea. Parts smaller than a fifth of the
 * largest part are left out; the rest are combined, so a municipality that is
 * genuinely split in two large parts is still centred between them.
 */
export function unionSignificantBounds(parts: PartBounds[], minShareOfLargest = 0.2): FeatureBounds {
  const area = (part: PartBounds) => Math.max(0, part.x1 - part.x0) * Math.max(0, part.y1 - part.y0);
  const largest = Math.max(...parts.map(area));
  const kept = parts.filter((part) => area(part) >= largest * minShareOfLargest);
  const chosen = kept.length > 0 ? kept : parts;

  const x0 = Math.min(...chosen.map((part) => part.x0));
  const y0 = Math.min(...chosen.map((part) => part.y0));
  const x1 = Math.max(...chosen.map((part) => part.x1));
  const y1 = Math.max(...chosen.map((part) => part.y1));

  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0, area: (x1 - x0) * (y1 - y0) };
}
