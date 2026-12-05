// Path math shared by the single-track scene (Track3D) and the overlay scene.
// Points are [x, z] pairs on the ground plane; elevation[i] is the y of point i.

export type GroundPoint = readonly [number, number];
export type ScenePoint = [number, number, number];

export interface DrsSegment { start: number; end: number; drs?: boolean }

/** Cumulative 3D distance along a closed loop, plus its total length. */
export function buildCumulativeDist3D(points: readonly GroundPoint[], elevation: readonly number[]) {
  const cumulative = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = (elevation[i] ?? 0) - (elevation[i - 1] ?? 0);
    const dz = points[i][1] - points[i - 1][1];
    total += Math.hypot(dx, dy, dz);
    cumulative.push(total);
  }
  // Close the loop
  const dx = points[0][0] - points[points.length - 1][0];
  const dy = (elevation[0] ?? 0) - (elevation[points.length - 1] ?? 0);
  const dz = points[0][1] - points[points.length - 1][1];
  total += Math.hypot(dx, dy, dz);
  return { cumulative, total };
}

/**
 * Position at `ratio` (wrapped to 0..1) of the way round the loop, raised by
 * `lift` so a marker sits on the ribbon rather than inside it.
 */
export function interpolateAlongPath3D(
  points: readonly GroundPoint[],
  elevation: readonly number[],
  cumulative: readonly number[],
  total: number,
  ratio: number,
  lift: number,
): ScenePoint {
  if (points.length === 0 || total === 0) return [0, 0, 0];
  const targetDist = (((ratio % 1) + 1) % 1) * total;
  let i = 1;
  while (i < cumulative.length && cumulative[i] < targetDist) i++;
  if (i >= points.length) i = points.length - 1;
  const prev = points[i - 1];
  const curr = points[i];
  const segStart = cumulative[i - 1];
  const segEnd = cumulative[i];
  const segLen = segEnd - segStart || 1;
  const segRatio = Math.min(1, Math.max(0, (targetDist - segStart) / segLen));
  const x = prev[0] + (curr[0] - prev[0]) * segRatio;
  const y0 = (elevation[i - 1] ?? 0) + ((elevation[i] ?? 0) - (elevation[i - 1] ?? 0)) * segRatio;
  const z = prev[1] + (curr[1] - prev[1]) * segRatio;
  return [x, y0 + lift, z];
}

/** 3D polylines for the DRS segments, wrapping past the start line if needed. */
export function buildDrsLines(
  points: readonly GroundPoint[],
  elevation: readonly number[],
  segments: readonly DrsSegment[],
  lift: number,
): ScenePoint[][] {
  const at = (i: number): ScenePoint => [points[i][0], (elevation[i] ?? 0) + lift, points[i][1]];
  return segments
    .filter(s => s.drs)
    .map(seg => {
      const pts: ScenePoint[] = [];
      if (seg.start <= seg.end) {
        for (let i = seg.start; i <= seg.end; i++) pts.push(at(i));
      } else {
        for (let i = seg.start; i < points.length; i++) pts.push(at(i));
        for (let i = 0; i <= seg.end; i++) pts.push(at(i));
      }
      return pts;
    });
}

/** Diagonal of the points' ground-plane bounding box. */
export function groundDiagonal(points: readonly GroundPoint[]): number {
  const xs = points.map(p => p[0]);
  const zs = points.map(p => p[1]);
  return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
}

export interface FramingCamera {
  position: ScenePoint;
  fov: number;
  near: number;
  far: number;
  distance: number;
}

const FRAMING_FOV = 42;
const FRAMING_DIRECTION: ScenePoint = [0.5, 0.8, 0.5];

/**
 * Camera that fits a track of the given diagonal in view from the scenes'
 * standard three-quarter angle, with 25% margin.
 */
export function framingCamera(diag: number, near: number): FramingCamera {
  const distance = (diag / 2) * 1.25 / Math.sin((FRAMING_FOV / 2) * (Math.PI / 180));
  const length = Math.hypot(...FRAMING_DIRECTION);
  const position = FRAMING_DIRECTION.map(c => (c / length) * distance) as ScenePoint;
  return { position, fov: FRAMING_FOV, near, far: distance * 20, distance };
}
