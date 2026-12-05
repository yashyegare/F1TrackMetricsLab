/**
 * Projects OpenF1 raw telemetry coordinates onto our track's polyline.
 *
 * Strategy:
 * 1. Both our track (lon/lat → local meters) and OpenF1 (x,z) are in meters
 * 2. OpenF1's coordinate system has an arbitrary origin and rotation
 * 3. We try rotations from 0-360° and find the best alignment
 * 4. Then find nearest-point correspondences via arc-length matching
 * 5. Return projected points tagged with real speed/throttle/brake data
 */

import { projectToLocalMeters } from './geometry.js';
import { isDrsOpen } from './drsStatus.js';
import type { Alignment, InterpolatedSample, ProjectedSample, TelemetryBin } from '../domain/telemetryTypes';

type Point = [number, number];
/** The fields projectTelemetry reads from each joined telemetry sample. */
export interface TelemetryInput {
  x: number;
  y: number;
  z?: number | null;
  date?: string;
  speed: number;
  throttle: number;
  brake: number;
  drs: number;
  gear: number;
}

// ---- Path utilities ----

function cumulativeLengths(points: Point[]): number[] {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = points[i][1] - points[i - 1][1];
    cum.push(cum[i - 1] + Math.hypot(dx, dy));
  }
  return cum;
}

function rotatePoints(points: Point[], angle: number): Point[] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return points.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos]);
}

function translateToOrigin(points: Point[]): Point[] {
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return points.map(([x, y]) => [x - cx, y - cy]);
}

function normalizeScale(points: Point[]): Point[] {
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  const rangeX = Math.max(...xs) - Math.min(...xs) || 1;
  const rangeY = Math.max(...ys) - Math.min(...ys) || 1;
  const scale = 1 / Math.max(rangeX, rangeY);
  return points.map(([x, y]) => [x * scale, y * scale]);
}

function nearestPointOnPolyline(query: Point, points: Point[], cumLengths: number[], totalLen: number) {
  let bestDist = Infinity;
  let bestT = 0;

  for (let i = 1; i < points.length; i++) {
    const [px, py] = points[i - 1];
    const [qx, qy] = points[i];
    const dx = qx - px;
    const dy = qy - py;
    const lenSq = dx * dx + dy * dy;

    let t: number;
    if (lenSq < 1e-10) {
      t = 0;
    } else {
      t = Math.max(0, Math.min(1, ((query[0] - px) * dx + (query[1] - py) * dy) / lenSq));
    }

    const projX = px + t * dx;
    const projY = py + t * dy;
    const dist = Math.hypot(query[0] - projX, query[1] - projY);

    if (dist < bestDist) {
      bestDist = dist;
      const segStart = cumLengths[i - 1];
      const segLen = cumLengths[i] - cumLengths[i - 1];
      bestT = (segStart + t * segLen) / totalLen;
    }
  }

  return { t: bestT, distance: bestDist };
}

// ---- Main projection ----

/**
 * Find the best rotation angle that aligns OpenF1 points to our track.
 * Uses a coarse-to-fine search: 360 steps, then refine around the best.
 */
function findBestRotation(trackNorm: Point[], openf1Norm: Point[], trackCum: number[], trackTotal: number): Alignment {
  function searchAngle(points: Point[], startDeg: number, endDeg: number, step: number) {
    let best = { angle: 0, avgDist: Infinity };
    for (let deg = startDeg; deg < endDeg; deg += step) {
      const angle = (deg * Math.PI) / 180;
      const rotated = rotatePoints(points, angle);
      let totalDist = 0;
      let count = 0;
      for (let i = 0; i < rotated.length; i += (step < 1 ? 3 : 5)) {
        const { distance } = nearestPointOnPolyline(rotated[i], trackNorm, trackCum, trackTotal);
        totalDist += distance;
        count++;
      }
      const avgDist = totalDist / count;
      if (avgDist < best.avgDist) {
        best = { angle, avgDist };
      }
    }
    return best;
  }

  // Coarse search on normal orientation
  const normal = searchAngle(openf1Norm, 0, 360, 1);

  // Coarse search on mirrored (y-negated) orientation
  const mirrored = openf1Norm.map(([x, y]): Point => [x, -y]);
  const mirrorResult = searchAngle(mirrored, 0, 360, 1);

  let bestPoints: Point[], coarseAngle: number;
  if (mirrorResult.avgDist < normal.avgDist) {
    bestPoints = mirrored;
    coarseAngle = mirrorResult.angle;
  } else {
    bestPoints = openf1Norm;
    coarseAngle = normal.angle;
  }

  // Fine search: ±5° around best, step 0.1°
  const fine = searchAngle(bestPoints, (coarseAngle * 180 / Math.PI) - 5, (coarseAngle * 180 / Math.PI) + 5, 0.1);

  return { angle: fine.angle, avgDistance: fine.avgDist, mirrored: mirrorResult.avgDist < normal.avgDist };
}

/**
 * Project OpenF1 telemetry onto our track path.

 * trackCoords are our circuit's [lon, lat] pairs; openf1Telemetry is the
 * joined trace from getLapTelemetry.
 */
export function projectTelemetry(
  trackCoords: Point[] | null | undefined,
  openf1Telemetry: TelemetryInput[] | null | undefined,
): { projected: ProjectedSample[]; alignment: Alignment | null } {
  if (!trackCoords?.length || !openf1Telemetry?.length) return { projected: [], alignment: null };

  // 1. Convert our track to local meters, then normalize
  const trackMeters = projectToLocalMeters(trackCoords) as Point[];
  const trackNorm = normalizeScale(translateToOrigin(trackMeters));

  // 2. Extract OpenF1 x,y as 2D horizontal ground-plane points (z is elevation)
  const openf1Points = openf1Telemetry.map((d): Point => [d.x, d.y]);
  const traveled = cumulativeLengths(openf1Points);
  const lapDistance = traveled[traveled.length-1] || 1;
  const openf1Norm = normalizeScale(translateToOrigin(openf1Points));

  // 3. Compute cumulative lengths for track
  const trackCum = cumulativeLengths(trackNorm);
  const trackTotal = trackCum[trackCum.length - 1] || 1;

  // 4. Find best rotation (tests both normal and mirrored orientations)
  const alignment = findBestRotation(trackNorm, openf1Norm, trackCum, trackTotal);
  const bestPoints = alignment.mirrored
    ? openf1Norm.map(([x, y]): Point => [x, -y])
    : openf1Norm;
  const rotatedOpenf1 = rotatePoints(bestPoints, alignment.angle);

  // 5. For each OpenF1 point, find nearest point on track
  const projected = openf1Telemetry.map((sample, i): ProjectedSample & { distance: number } => {
    const normPoint = rotatedOpenf1[i];
    const { t, distance } = nearestPointOnPolyline(normPoint, trackNorm, trackCum, trackTotal);

    return {
      progress: t,
      lapProgress: traveled[i]/lapDistance,
      distance,
      speed: sample.speed,
      throttle: sample.throttle,
      brake: sample.brake,
      drs: sample.drs,
      gear: sample.gear,
      date: sample.date,
      raw: { x: sample.x, y: sample.y, z: sample.z },
    };
  });

  const avgDist = projected.reduce((sum, p) => sum + p.distance, 0) / projected.length;
  alignment.avgDistance = avgDist;

  // Warn if alignment is poor (threshold: 15% of track bounding box)
  const trackBbox = Math.max(
    Math.max(...trackNorm.map(p => p[0])) - Math.min(...trackNorm.map(p => p[0])),
    Math.max(...trackNorm.map(p => p[1])) - Math.min(...trackNorm.map(p => p[1]))
  );
  if (avgDist > trackBbox * 0.15) {
    console.warn(
      `OpenF1 telemetry alignment may be poor: avg distance ${avgDist.toFixed(4)} ` +
      `vs track scale ${trackBbox.toFixed(4)} (${((avgDist / trackBbox) * 100).toFixed(1)}%)`
    );
  }

  return { projected, alignment };
}

/**
 * Bin projected telemetry into N evenly-spaced buckets along the track.
 */
export function binTelemetry(projected: ProjectedSample[], numBins = 100): TelemetryBin[] {
  const bins = new Array(numBins).fill(null).map(() => ({
    speeds: [] as number[],
    throttles: [] as number[],
    brakes: [] as number[],
    drs: [] as number[],
  }));

  for (const p of projected) {
    const binIdx = Math.min(Math.floor(p.progress * numBins), numBins - 1);
    if (binIdx < 0 || binIdx >= numBins) continue;
    bins[binIdx].speeds.push(p.speed);
    bins[binIdx].throttles.push(p.throttle);
    bins[binIdx].brakes.push(p.brake);
    bins[binIdx].drs.push(p.drs);
  }

  return bins.map((bin, i) => ({
    progress: (i + 0.5) / numBins,
    avgSpeed: bin.speeds.length > 0 ? bin.speeds.reduce((a, b) => a + b, 0) / bin.speeds.length : 0,
    maxSpeed: bin.speeds.length > 0 ? Math.max(...bin.speeds) : 0,
    avgThrottle: bin.throttles.length > 0 ? bin.throttles.reduce((a, b) => a + b, 0) / bin.throttles.length : 0,
    drsActive: bin.drs.some(isDrsOpen),
    sampleCount: bin.speeds.length,
  }));
}

/**
 * Catmull-Rom cubic interpolation for smooth telemetry scrubbing.
 * At 3.7Hz sampling, linear interpolation makes the car appear segmented.
 * This provides smooth speed/throttle transitions between data points.
 */
const sortedSamples = new WeakMap<readonly ProjectedSample[], ProjectedSample[]>();
export function interpolateSample(samples: readonly ProjectedSample[], progress: number): InterpolatedSample {
  let projected = sortedSamples.get(samples);
  if (!projected) { projected = [...samples].sort((a,b) => a.progress-b.progress); sortedSamples.set(samples, projected); }
  const n = projected.length;
  if (n === 0) return { speed: 0, throttle: 0, brake: 0, drs: 0, gear: 0 };
  if (n === 1) return projected[0];

  // Find the two bracketing samples
  let idx = 0;
  while (idx < n - 1 && projected[idx + 1].progress <= progress) idx++;

  if (progress <= projected[0].progress) return projected[0];
  if (idx >= n - 1) return projected[n - 1];

  const p0 = projected[Math.max(0, idx - 1)];
  const p1 = projected[idx];
  const p2 = projected[Math.min(n - 1, idx + 1)];
  const p3 = projected[Math.min(n - 1, idx + 2)];

  const segLen = p2.progress - p1.progress;
  const t = segLen > 0 ? (progress - p1.progress) / segLen : 0;
  const t2 = t * t;
  const t3 = t2 * t;

  // Catmull-Rom blending for speed (cubic smoothstep)
  const speed = 0.5 * (
    (2 * p1.speed) +
    (-p0.speed + p2.speed) * t +
    (2 * p0.speed - 5 * p1.speed + 4 * p2.speed - p3.speed) * t2 +
    (-p0.speed + 3 * p1.speed - 3 * p2.speed + p3.speed) * t3
  );

  // Linear for throttle (step-like control input)
  const throttle = p1.throttle + (p2.throttle - p1.throttle) * t;

  // Keep sharp brake spikes (brake is binary-feel in racing)
  const brake = p2.brake > 0 ? p2.brake : p1.brake;

  return {
    progress,
    speed: Math.max(0, speed),
    throttle: Math.max(0, Math.min(100, throttle)),
    brake,
    drs: p1.drs,
    gear: p1.gear,
  };
}

/** Map a speed value to a color on a blue → yellow → red gradient. */
export function speedToColor(speed: number, minSpeed = 0, maxSpeed = 350): string {
  const t = Math.max(0, Math.min(1, (speed - minSpeed) / (maxSpeed - minSpeed)));

  let r: number, g: number, b: number;
  if (t < 0.5) {
    const s = t * 2;
    r = Math.round(255 * s);
    g = Math.round(255 * s);
    b = Math.round(255 * (1 - s));
  } else {
    const s = (t - 0.5) * 2;
    r = 255;
    g = Math.round(255 * (1 - s));
    b = 0;
  }

  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}
