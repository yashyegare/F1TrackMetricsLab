// Shared shapes for telemetry once it leaves the validated OpenF1 boundary.
// Raw rows are typed by RowOf<'endpoint'> in openf1Schema.ts; these types
// describe what the app derives from them.

/** One location sample joined with its nearest car_data sample. */
export interface TelemetryPoint {
  x: number;
  y: number;
  z: number | null | undefined;
  date: string;
  speed: number;
  throttle: number;
  brake: number;
  drs: number;
  gear: number;
  rpm: number;
}

export interface LapTelemetry {
  session: { key: number; name: number; year: number; circuit: string };
  lap: {
    driver: number;
    driverName: string;
    teamName: string;
    number: number;
    duration: number;
    dateStart: string;
    sector1: number | null;
    sector2: number | null;
    sector3: number | null;
  };
  telemetry: TelemetryPoint[];
}

/** A telemetry sample placed on our own track polyline. */
export interface ProjectedSample {
  /** Position along our circuit outline, 0..1. */
  progress: number;
  /** Distance the car actually covered this lap, 0..1. */
  lapProgress?: number;
  distance?: number;
  speed: number;
  throttle: number;
  brake: number;
  drs: number;
  gear: number;
  rpm?: number;
  date?: string;
  elapsed?: number;
  raw?: { x: number; y: number; z: number | null | undefined };
}

export interface Alignment {
  angle: number;
  avgDistance: number;
  mirrored: boolean;
}

export interface TelemetryBin {
  progress: number;
  avgSpeed: number;
  maxSpeed: number;
  avgThrottle: number;
  drsActive: boolean;
  sampleCount: number;
}

/** The value of the lap at one point, smoothed between samples. */
export interface InterpolatedSample {
  progress?: number;
  speed: number;
  throttle: number;
  brake: number;
  drs: number;
  gear: number;
  rpm?: number;
}
