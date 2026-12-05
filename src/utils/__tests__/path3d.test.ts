import { describe, it, expect } from 'vitest';
import { buildCumulativeDist3D, interpolateAlongPath3D, buildDrsLines, groundDiagonal, framingCamera } from '../path3d';
import { formatLength, formatAltitude, formatLapDuration } from '../format';

const square: Array<[number, number]> = [[0, 0], [10, 0], [10, 10], [0, 10]];
const flat = [0, 0, 0, 0];

describe('shared 3D path math', () => {
  it('measures a closed loop including the closing segment', () => {
    const { cumulative, total } = buildCumulativeDist3D(square, flat);
    expect(cumulative).toEqual([0, 10, 20, 30]);
    expect(total).toBe(40);
  });

  it('counts elevation change in the distance', () => {
    const { total } = buildCumulativeDist3D([[0, 0], [3, 0]], [0, 4]);
    expect(total).toBeCloseTo(5 + 5);
  });

  it('places a point along the loop, lifted, and wraps the ratio', () => {
    const { cumulative, total } = buildCumulativeDist3D(square, flat);
    expect(interpolateAlongPath3D(square, flat, cumulative, total, 0.125, 0.5)).toEqual([5, 0.5, 0]);
    expect(interpolateAlongPath3D(square, flat, cumulative, total, 1.125, 0.5)).toEqual([5, 0.5, 0]);
    expect(interpolateAlongPath3D(square, flat, cumulative, total, -0.875, 0.5)).toEqual([5, 0.5, 0]);
    expect(interpolateAlongPath3D([], [], [], 0, 0.5, 1)).toEqual([0, 0, 0]);
  });

  it('builds DRS lines only for DRS segments and wraps across the start line', () => {
    const lines = buildDrsLines(square, [1, 2, 3, 4], [
      { start: 0, end: 1, drs: true },
      { start: 1, end: 2, drs: false },
      { start: 3, end: 0, drs: true },
    ], 0.1);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual([[0, 1.1, 0], [10, 2.1, 0]]);
    expect(lines[1].map(p => p[0])).toEqual([0, 0]);
    expect(lines[1].map(p => p[2])).toEqual([10, 0]);
  });

  it('frames a track from the standard three-quarter angle', () => {
    expect(groundDiagonal(square)).toBeCloseTo(Math.hypot(10, 10));
    const cam = framingCamera(1.4, 0.01);
    expect(cam.fov).toBe(42);
    expect(cam.near).toBe(0.01);
    expect(Math.hypot(...cam.position)).toBeCloseTo(cam.distance);
    expect(cam.far).toBeCloseTo(cam.distance * 20);
    expect(cam.position[1]).toBeGreaterThan(cam.position[0]);
  });
});

describe('stat formatters', () => {
  it('formats length, altitude and lap time in both unit systems', () => {
    expect(formatLength(5513, 'metric')).toBe('5.513 km');
    expect(formatLength(5513, 'imperial')).toBe('3.43 mi');
    expect(formatLength(null, 'metric')).toBe('—');
    expect(formatAltitude(161, 'metric')).toBe('161 m');
    expect(formatAltitude(161, 'imperial')).toBe('528 ft');
    expect(formatLapDuration(92.123)).toBe('1:32.123');
    expect(formatLapDuration(65.4)).toBe('1:05.400');
  });
});
