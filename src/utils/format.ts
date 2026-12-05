// Display formatters for circuit stats. Inputs are SI units (meters, seconds).

export type UnitSystem = 'metric' | 'imperial' | (string & {});

/** Track length: "5.513 km" or "3.43 mi". */
export function formatLength(meters: number | null | undefined, unit: UnitSystem): string {
  if (meters == null) return '—';
  const km = meters / 1000;
  return unit === 'imperial' ? `${(km * 0.621371).toFixed(2)} mi` : `${km.toFixed(3)} km`;
}

/** Altitude: "161 m" or "528 ft". */
export function formatAltitude(meters: number | null | undefined, unit: UnitSystem): string {
  if (meters == null) return '—';
  return unit === 'imperial' ? `${(meters * 3.28084).toFixed(0)} ft` : `${meters} m`;
}

/** Lap time: 92.123 → "1:32.123". */
export function formatLapDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = (seconds % 60).toFixed(3);
  return `${mins}:${secs.padStart(6, '0')}`;
}
