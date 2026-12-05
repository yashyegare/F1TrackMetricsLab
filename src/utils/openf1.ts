// Validated, cancellable and deduplicated OpenF1 requests.
import { fetchAPI } from '../services/apiClient';
import type { RowOf } from '../domain/openf1Schema';
import type { LapTelemetry, TelemetryPoint } from '../domain/telemetryTypes';

export type OpenF1Session = RowOf<'sessions'>;
export type OpenF1Lap = RowOf<'laps'>;
export type OpenF1Driver = RowOf<'drivers'>;
export type OpenF1Stint = RowOf<'stints'>;
export type OpenF1PitStop = RowOf<'pit'>;
export type OpenF1RaceControl = RowOf<'race_control'>;
export type OpenF1Weather = RowOf<'weather'>;
type LocationRow = RowOf<'location'>;
type CarDataRow = RowOf<'car_data'>;

/** A lap that has passed the filters in getLaps / getQualifyingData. */
export type TimedLap = OpenF1Lap & { lap_duration: number; date_start: string };

export interface QualifyingData {
  sessions: OpenF1Session[];
  quali: OpenF1Session;
  laps: TimedLap[];
  drivers: OpenF1Driver[];
}

export interface RaceContext {
  stints?: OpenF1Stint[] | null;
  pitStops?: OpenF1PitStop[] | null;
  raceControl?: OpenF1RaceControl[] | null;
  weather?: OpenF1Weather[] | null;
  totalLaps: number | null;
  partial: boolean;
  session?: OpenF1Session;
}

/** Lower and upper date bounds, e.g. { 'date>': iso, 'date<': iso }. */
export type DateRange = Record<string, string>;

// ---- High-level helpers ----

const CIRCUIT_MAP: Record<string, string> = {
  'us-2012': 'Austin',
  'az-2016': 'Baku',
  'es-1991': 'Catalunya',
  'hu-1986': 'Hungaroring',
  'it-1953': 'Imola',
  'mc-1929': 'Monte Carlo',
  'ca-1978': 'Montreal',
  'at-1969': 'Spielberg',
  'gb-1948': 'Silverstone',
  'be-1925': 'Spa-Francorchamps',
  'nl-1948': 'Zandvoort',
  'it-1922': 'Monza',
  'sg-2008': 'Singapore',
  'jp-1962': 'Suzuka',
  'mx-1962': 'Mexico City',
  'br-1940': 'Interlagos',
  'us-2023': 'Las Vegas',
  'qa-2004': 'Lusail',
  'ae-2009': 'Yas Marina Circuit',
  'sa-2021': 'Jeddah',
  'au-1953': 'Melbourne',
  'cn-2004': 'Shanghai',
  'bh-2002': 'Sakhir',
  'us-2022': 'Miami',
};

export function getOpenF1CircuitName(circuitId: string): string | null {
  return CIRCUIT_MAP[circuitId] || null;
}

export function isTelemetryAvailable(circuitId: string): boolean {
  return circuitId in CIRCUIT_MAP;
}

export async function getSessions(circuitId: string, year = 2024, signal?: AbortSignal): Promise<OpenF1Session[]> {
  const circuitName = getOpenF1CircuitName(circuitId);
  if (!circuitName) return [];
  return fetchAPI('sessions', { year, circuit_short_name: circuitName }, signal);
}

export async function getLaps(sessionKey: number, signal?: AbortSignal): Promise<Array<OpenF1Lap & { lap_duration: number }>> {
  const data = await fetchAPI('laps', { session_key: sessionKey }, signal);
  return data
    .filter((l): l is OpenF1Lap & { lap_duration: number } => !!l.lap_duration && l.lap_duration > 0)
    .sort((a, b) => a.lap_duration - b.lap_duration);
}

export async function getLocation(sessionKey: number, driverNumber: number, range: DateRange = {}, signal?: AbortSignal): Promise<LocationRow[]> {
  return fetchAPI('location', { session_key: sessionKey, driver_number: driverNumber, ...range }, signal);
}

export async function getCarData(sessionKey: number, driverNumber: number, range: DateRange = {}, signal?: AbortSignal): Promise<CarDataRow[]> {
  return fetchAPI('car_data', { session_key: sessionKey, driver_number: driverNumber, ...range }, signal);
}

export async function getDrivers(sessionKey: number, signal?: AbortSignal): Promise<OpenF1Driver[]> {
  return fetchAPI('drivers', { session_key: sessionKey }, signal);
}

// ---- Session-wide endpoints ----

/** Pit stops for a session: driver_number, lap_number, pit_duration, date, ... */
export async function getPitStops(sessionKey: number, signal?: AbortSignal): Promise<OpenF1PitStop[]> {
  return fetchAPI('pit', { session_key: sessionKey }, signal);
}

/** Race control messages (flags, SC, VSC, ...). */
export async function getRaceControl(sessionKey: number, signal?: AbortSignal): Promise<OpenF1RaceControl[]> {
  return fetchAPI('race_control', { session_key: sessionKey }, signal);
}

/** Weather samples: air/track temperature, humidity, rainfall, wind. */
export async function getWeather(sessionKey: number, signal?: AbortSignal): Promise<OpenF1Weather[]> {
  return fetchAPI('weather', { session_key: sessionKey }, signal);
}

/** Interval and gap-to-leader samples. */
export async function getIntervals(sessionKey: number, signal?: AbortSignal): Promise<RowOf<'intervals'>[]> {
  return fetchAPI('intervals', { session_key: sessionKey }, signal);
}

/** Stints: tyre compound and lap range per driver stint. */
export async function getStints(sessionKey: number, signal?: AbortSignal): Promise<OpenF1Stint[]> {
  return fetchAPI('stints', { session_key: sessionKey }, signal);
}

// ---- Tire compound mapping ----

const COMPOUND_COLORS: Record<string, string> = {
  SOFT: '#e10600',
  MEDIUM: '#ffd700',
  HARD: '#e8e8e8',
  INTERMEDIATE: '#00cc44',
  WET: '#0099ff',
  UNKNOWN: '#666',
};

const COMPOUND_SHORT: Record<string, string> = {
  SOFT: 'S',
  MEDIUM: 'M',
  HARD: 'H',
  INTERMEDIATE: 'I',
  WET: 'W',
  UNKNOWN: '?',
};

export function getCompoundColor(compound?: string | null): string {
  return COMPOUND_COLORS[compound?.toUpperCase() ?? ''] || COMPOUND_COLORS.UNKNOWN;
}

export function getCompoundShort(compound?: string | null): string {
  return COMPOUND_SHORT[compound?.toUpperCase() ?? ''] || '?';
}

// ---- Core telemetry fetch ----

const CAR_FIELDS = ['speed', 'throttle', 'brake', 'drs', 'n_gear', 'rpm'] as const;
type CompleteCarRow = CarDataRow & Record<(typeof CAR_FIELDS)[number], number>;
type PlacedLocationRow = LocationRow & { x: number; y: number };

/**
 * Given a session + driver + lap, fetch location and car_data for exactly
 * that lap's time window and join them into one telemetry trace.
 */
export async function getLapTelemetry(
  circuitId: string,
  year: number,
  sessionKey: number,
  driverNumber: number,
  lapInfo: Pick<OpenF1Lap, 'lap_number' | 'duration_sector_1' | 'duration_sector_2' | 'duration_sector_3'> & { lap_duration: number; date_start: string },
  drivers: OpenF1Driver[] = [],
  signal?: AbortSignal,
): Promise<LapTelemetry> {
  const circuitName = getOpenF1CircuitName(circuitId);

  const lapStart = Date.parse(lapInfo.date_start);
  const lapEnd = lapStart + lapInfo.lap_duration * 1000;
  if (!Number.isFinite(lapStart) || !Number.isFinite(lapEnd) || lapEnd <= lapStart) throw new Error('Invalid lap timing.');
  // URLSearchParams supplies the '=' delimiter. Including it in the key
  // changes OpenF1's filter field and yields an empty result.
  const range = { 'date>': new Date(lapStart).toISOString(), 'date<': new Date(lapEnd).toISOString() };
  const [locationRaw, carDataRaw] = await Promise.all([
    getLocation(sessionKey, driverNumber, range, signal),
    getCarData(sessionKey, driverNumber, range, signal),
  ]);

  const location = locationRaw.filter((d): d is PlacedLocationRow => {
    const t = new Date(d.date).getTime();
    return t >= lapStart && t <= lapEnd
      && d.x != null && d.y != null
      && (d.x !== 0 || d.y !== 0);
  });

  const carData = carDataRaw.filter((d): d is CompleteCarRow => {
    const t = new Date(d.date).getTime();
    return t >= lapStart && t <= lapEnd && CAR_FIELDS.every(field => Number.isFinite(d[field]));
  });

  location.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  carData.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

  // Two-pointer join: both arrays are date-sorted, so walk them together O(n+m)
  const telemetry: TelemetryPoint[] = [];
  let carIdx = 0;
  for (const loc of location) {
    const locTime = new Date(loc.date).getTime();
    // Advance carIdx to the nearest car_data point
    while (carIdx < carData.length - 1 && Math.abs(new Date(carData[carIdx + 1].date).getTime() - locTime) < Math.abs(new Date(carData[carIdx].date).getTime() - locTime)) {
      carIdx++;
    }
    const closest = carData[carIdx];
    if (!closest || Math.abs(Date.parse(closest.date) - locTime) > 1000) continue;
    telemetry.push({
      x: loc.x,
      y: loc.y,
      z: loc.z,
      date: loc.date,
      speed: closest.speed ?? 0,
      throttle: closest.throttle ?? 0,
      brake: closest.brake ?? 0,
      drs: closest.drs ?? 0,
      gear: closest.n_gear ?? 0,
      rpm: closest.rpm ?? 0,
    });
  }

  if (telemetry.length < 2 || carData.length < 2) throw new Error('This lap has insufficient recorded telemetry.');
  const driverInfo = drivers.find(d => d.driver_number === driverNumber);

  return {
    session: {
      key: sessionKey,
      name: sessionKey,
      year,
      circuit: circuitName || circuitId,
    },
    lap: {
      driver: driverNumber,
      driverName: driverInfo?.full_name || 'Driver #' + driverNumber,
      teamName: driverInfo?.team_name || '',
      number: lapInfo.lap_number,
      duration: lapInfo.lap_duration,
      dateStart: lapInfo.date_start,
      sector1: lapInfo.duration_sector_1 ?? null,
      sector2: lapInfo.duration_sector_2 ?? null,
      sector3: lapInfo.duration_sector_3 ?? null,
    },
    telemetry,
  };
}

// ---- Qualifying data ----

type SessionLike = Pick<OpenF1Session, 'session_type' | 'session_name'> & Partial<Pick<OpenF1Session, 'date_start'>>;

export function selectQualifyingSession<S extends SessionLike>(sessions: S[]): S | null {
  return sessions.filter(s => s.session_type === 'Qualifying' && !s.session_name.toLowerCase().includes('sprint'))
    .sort((a, b) => Date.parse(b.date_start ?? '') - Date.parse(a.date_start ?? ''))[0] || null;
}

export async function getQualifyingData(circuitId: string, year = 2024, signal?: AbortSignal): Promise<QualifyingData | null> {
  const sessions = await getSessions(circuitId, year, signal);
  const quali = selectQualifyingSession(sessions);
  if (!quali) return null; // Never substitute a race for missing qualifying.
  const [laps, drivers] = await Promise.all([getLaps(quali.session_key, signal), getDrivers(quali.session_key, signal)]);
  const valid = laps.filter((l): l is TimedLap => !l.is_pit_out_lap && Number.isFinite(Date.parse(l.date_start ?? '')));
  return valid.length ? { sessions, quali, laps: valid, drivers } : null;
}

export function completedRaceLaps(laps: Array<{ lap_number?: number | null; lap_duration?: number | null }>): number | null {
  const recorded = laps.filter((l): l is { lap_number: number; lap_duration: number } =>
    Number.isInteger(l.lap_number) && (l.lap_number as number) > 0 && (l.lap_duration ?? 0) > 0);
  return recorded.length ? Math.max(...recorded.map(l => l.lap_number)) : null;
}

export async function getRaceContext(qualiData: Pick<QualifyingData, 'sessions' | 'quali'>, signal?: AbortSignal): Promise<RaceContext> {
  const race = qualiData.sessions.find(s => s.session_name === 'Race' && s.meeting_key === qualiData.quali.meeting_key);
  if (!race) return { totalLaps: null, partial: true };
  const results = await Promise.allSettled([
    getStints(race.session_key, signal),
    getPitStops(race.session_key, signal),
    getRaceControl(race.session_key, signal),
    getWeather(race.session_key, signal),
    getLaps(race.session_key, signal),
  ] as const);
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  const value = <T,>(r: PromiseSettledResult<T>): T | null => r.status === 'fulfilled' ? r.value : null;
  const [stints, pitStops, raceControl, weather, laps] = results;
  return {
    stints: value(stints),
    pitStops: value(pitStops),
    raceControl: value(raceControl),
    weather: value(weather),
    totalLaps: completedRaceLaps(value(laps) || []),
    partial: results.some(r => r.status === 'rejected'),
    session: race,
  };
}
