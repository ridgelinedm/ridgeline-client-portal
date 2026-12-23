// Grid geometry for local search grids (Phase 2a).
//
// A grid is size × size points centred on the business, spanning `radiusMiles`
// from the centre to each edge (so the full grid is 2 × radius wide). Row 0 is
// the northern edge and col 0 the western edge, matching how the heatmap draws.

export const GRID_SIZES = [5, 7, 9] as const;
export type GridSize = (typeof GRID_SIZES)[number];

const MILES_PER_DEG_LAT = 69.0;

export type GridPoint = { row: number; col: number; lat: number; lng: number };

function round6(n: number) {
  return Math.round(n * 1e6) / 1e6;
}

export function gridPoints(
  center: { lat: number; lng: number },
  size: number,
  radiusMiles: number,
): GridPoint[] {
  if (!Number.isInteger(size) || size < 1 || size % 2 === 0) {
    throw new Error("Grid size must be a positive odd number");
  }
  if (!(radiusMiles > 0)) throw new Error("Radius must be greater than zero");
  const half = (size - 1) / 2;
  const stepMiles = half === 0 ? 0 : radiusMiles / half;
  const milesPerDegLng = MILES_PER_DEG_LAT * Math.cos((center.lat * Math.PI) / 180);
  const points: GridPoint[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const northMiles = (half - row) * stepMiles;
      const eastMiles = (col - half) * stepMiles;
      points.push({
        row,
        col,
        lat: round6(center.lat + northMiles / MILES_PER_DEG_LAT),
        lng: round6(center.lng + eastMiles / milesPerDegLng),
      });
    }
  }
  return points;
}

// Miles between two grid points (for labels like "1.2 mi apart").
export function spacingMiles(size: number, radiusMiles: number) {
  const half = (size - 1) / 2;
  return half === 0 ? 0 : radiusMiles / half;
}

// Great-circle distance in miles (haversine).
export function distanceMiles(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 3958.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
