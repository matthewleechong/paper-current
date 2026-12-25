import { describe, expect, it } from 'vitest';
import {
  FINISH_S,
  START_S,
  createStarterGutterSpline,
  vecDot,
  vecLength,
} from '../trackSpline';

describe('TrackSpline', () => {
  const spline = createStarterGutterSpline();

  it('produces a course longer than FINISH_S (305 m)', () => {
    expect(spline.totalLength).toBeGreaterThan(FINISH_S);
  });

  it('yields unit-length orthonormal frames across the track', () => {
    for (let s = 0; s <= spline.totalLength; s += 20) {
      const frame = spline.sampleAt(s);
      expect(vecLength(frame.forward)).toBeCloseTo(1, 5);
      expect(vecLength(frame.right)).toBeCloseTo(1, 5);
      expect(vecLength(frame.up)).toBeCloseTo(1, 5);
      expect(vecDot(frame.forward, frame.right)).toBeCloseTo(0, 5);
      expect(vecDot(frame.forward, frame.up)).toBeCloseTo(0, 5);
      expect(vecDot(frame.right, frame.up)).toBeCloseTo(0, 5);
    }
  });

  it('descends in elevation from START_S to FINISH_S', () => {
    const startFrame = spline.sampleAt(START_S);
    const finishFrame = spline.sampleAt(FINISH_S);
    expect(finishFrame.position.y).toBeLessThan(startFrame.position.y);
  });

  it('round-trips toWorld and toTrackCoords accurately', () => {
    const testCoords: Array<[number, number, number]> = [
      [10, 0, 0],
      [75.5, -0.6, 0.02],
      [148.2, 0.45, -0.01],
      [230.0, -0.35, 0.05],
      [300.0, 0.8, 0.0],
    ];

    for (const [s, t, v] of testCoords) {
      const worldPos = spline.toWorld(s, t, v);
      const back = spline.toTrackCoords(worldPos, s);
      expect(Math.abs(back.s - s)).toBeLessThan(0.02);
      expect(Math.abs(back.t - t)).toBeLessThan(0.02);
      expect(Math.abs(back.verticalOffset - v)).toBeLessThan(0.02);
    }
  });

  it('round-trips toTrackCoords accurately even without hintS', () => {
    const worldPos = spline.toWorld(182.4, -0.25, 0.01);
    const back = spline.toTrackCoords(worldPos);
    expect(Math.abs(back.s - 182.4)).toBeLessThan(0.05);
    expect(Math.abs(back.t - -0.25)).toBeLessThan(0.05);
  });
});
