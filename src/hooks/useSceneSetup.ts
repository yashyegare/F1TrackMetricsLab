import { useMemo } from 'react';
import { detectStraights } from '../utils/drsDetect';
import { buildDrsLines, framingCamera, type DrsSegment, type GroundPoint } from '../utils/path3d';

/** Memoized camera that frames a track of the given diagonal. */
export function useFramingCamera(diag: number, near: number) {
  return useMemo(() => framingCamera(diag, near), [diag, near]);
}

/**
 * DRS-zone polylines for a track, lifted `lift` above the ribbon.
 * Empty when the circuit has no DRS zones.
 */
export function useDrsLines(points: readonly GroundPoint[], elevation: readonly number[], drsZones: number, lift: number) {
  const segments = useMemo(
    () => (drsZones > 0 ? detectStraights(points as GroundPoint[], drsZones) as DrsSegment[] : []),
    [points, drsZones],
  );
  return useMemo(
    () => (segments.length ? buildDrsLines(points, elevation, segments, lift) : []),
    [segments, points, elevation, lift],
  );
}
