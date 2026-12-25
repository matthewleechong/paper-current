export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SplineFrame {
  /** Arc-length distance downstream in meters. */
  s: number;
  /** Centerline point of the flooded gutter channel (at water reference elevation). */
  position: Vec3;
  /** Unit tangent pointing downstream. */
  forward: Vec3;
  /** Unit vector pointing right (starboard / toward street crown) looking downstream. */
  right: Vec3;
  /** Unit surface normal pointing roughly upward. */
  up: Vec3;
  /** Half-width of the playable flooded gutter channel in meters. */
  halfWidth: number;
  /** Downhill slope magnitude (-forward.y), positive when descending. */
  slope: number;
  /** Signed horizontal curvature (rad/m); positive curves right, negative curves left. */
  curvature: number;
}

export interface TrackCoords {
  s: number;
  t: number;
  verticalOffset: number;
}

export const WORLD_UP: Vec3 = { x: 0, y: 1, z: 0 };
export const START_S = 6;
export const FINISH_S = 446;
export const GUTTER_HALF_WIDTH = 0.65;
export const CURB_HEIGHT = 0.22;

export function vecAdd(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vecSub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vecScale(v: Vec3, scalar: number): Vec3 {
  return { x: v.x * scalar, y: v.y * scalar, z: v.z * scalar };
}

export function vecDot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vecCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function vecLengthSq(v: Vec3): number {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

export function vecLength(v: Vec3): number {
  return Math.sqrt(vecLengthSq(v));
}

export function vecNormalize(v: Vec3): Vec3 {
  const len = vecLength(v);
  if (len < 1e-8) {
    return { x: 0, y: 0, z: -1 };
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function vecLerp(a: Vec3, b: Vec3, alpha: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * alpha,
    y: a.y + (b.y - a.y) * alpha,
    z: a.z + (b.z - a.z) * alpha,
  };
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Elevation of the asphalt gutter bed relative to water reference level (y = 0).
 * t = -1.0 is the toe of the concrete curb (left wall).
 * t = -0.45 is the deepest drainage chute.
 * t = +1.0 rises slightly above the water onto the street crown.
 */
export function gutterBedOffset(t: number): number {
  if (t <= -1.0) {
    return -0.044;
  }
  if (t <= -0.4) {
    const u = (t + 1.0) / 0.6;
    return -0.044 - Math.sin(u * Math.PI * 0.5) * 0.012;
  }
  if (t <= 1.0) {
    const u = (t + 0.4) / 1.4;
    return -0.056 + u * u * 0.061;
  }
  // Street crown continues climbing gently past the gutter water edge
  const extra = t - 1.0;
  return 0.005 + extra * 0.02 - Math.min(extra, 6) * Math.min(extra, 6) * 0.0006;
}

/**
 * Reference water surface elevation across the flooded gutter channel.
 */
export function waterSurfaceOffset(_t: number): number {
  return 0;
}

/**
 * Evaluates a Catmull-Rom curve segment between p1 and p2 for u in [0, 1].
 */
function catmullRom(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, u: number): Vec3 {
  const u2 = u * u;
  const u3 = u2 * u;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * u +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * u +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3),
    z:
      0.5 *
      (2 * p1.z +
        (-p0.z + p2.z) * u +
        (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * u2 +
        (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * u3),
  };
}

interface LutEntry {
  s: number;
  position: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  slope: number;
  curvature: number;
}

export class TrackSpline {
  public readonly totalLength: number;
  public readonly halfWidth: number;
  private readonly lut: LutEntry[];

  constructor(controlPoints: Vec3[], halfWidth = GUTTER_HALF_WIDTH, sampleCount = 1600) {
    if (controlPoints.length < 2) {
      throw new Error('TrackSpline requires at least 2 control points.');
    }
    this.halfWidth = halfWidth;

    const rawPoints: Vec3[] = [];
    const segCount = controlPoints.length - 1;
    const stepsPerSeg = Math.max(8, Math.ceil(sampleCount / segCount));

    for (let seg = 0; seg < segCount; seg++) {
      const p0 = controlPoints[Math.max(0, seg - 1)];
      const p1 = controlPoints[seg];
      const p2 = controlPoints[seg + 1];
      const p3 = controlPoints[Math.min(segCount, seg + 2)];
      const end = seg === segCount - 1 ? stepsPerSeg : stepsPerSeg - 1;
      for (let i = 0; i <= end; i++) {
        rawPoints.push(catmullRom(p0, p1, p2, p3, i / stepsPerSeg));
      }
    }

    // Compute cumulative arc length
    const arcLengths: number[] = [0];
    let accum = 0;
    for (let i = 1; i < rawPoints.length; i++) {
      accum += vecLength(vecSub(rawPoints[i], rawPoints[i - 1]));
      arcLengths.push(accum);
    }
    this.totalLength = accum;

    // Resample to uniform arc-length lookup table
    const positions: Vec3[] = [];
    const uniformCount = Math.max(200, sampleCount);
    let rawIdx = 0;
    for (let i = 0; i <= uniformCount; i++) {
      const targetS = (i / uniformCount) * this.totalLength;
      while (rawIdx < arcLengths.length - 2 && arcLengths[rawIdx + 1] < targetS) {
        rawIdx++;
      }
      const s0 = arcLengths[rawIdx];
      const s1 = arcLengths[rawIdx + 1];
      const span = s1 - s0;
      const alpha = span > 1e-8 ? clamp((targetS - s0) / span, 0, 1) : 0;
      positions.push(vecLerp(rawPoints[rawIdx], rawPoints[rawIdx + 1], alpha));
    }

    const ds = this.totalLength / uniformCount;
    const forwards: Vec3[] = [];
    for (let i = 0; i <= uniformCount; i++) {
      const prev = positions[Math.max(0, i - 1)];
      const next = positions[Math.min(uniformCount, i + 1)];
      forwards.push(vecNormalize(vecSub(next, prev)));
    }

    this.lut = [];
    for (let i = 0; i <= uniformCount; i++) {
      const forward = forwards[i];
      const right = vecNormalize(vecCross(forward, WORLD_UP));
      const up = vecNormalize(vecCross(right, forward));
      const slope = -forward.y;

      // Estimate signed horizontal curvature using forward delta over a ~3 m window
      const windowSteps = Math.max(1, Math.round(1.5 / Math.max(ds, 1e-4)));
      const iPrev = Math.max(0, i - windowSteps);
      const iNext = Math.min(uniformCount, i + windowSteps);
      const spanS = Math.max((iNext - iPrev) * ds, 1e-4);
      const fPrev = forwards[iPrev];
      const fNext = forwards[iNext];
      const headingPrev = Math.atan2(fPrev.x, -fPrev.z);
      const headingNext = Math.atan2(fNext.x, -fNext.z);
      let dHeading = headingNext - headingPrev;
      while (dHeading > Math.PI) dHeading -= Math.PI * 2;
      while (dHeading < -Math.PI) dHeading += Math.PI * 2;
      const curvature = dHeading / spanS;

      this.lut.push({
        s: i * ds,
        position: positions[i],
        forward,
        right,
        up,
        slope,
        curvature,
      });
    }
  }

  public sampleAt(s: number): SplineFrame {
    const clampedS = clamp(s, 0, this.totalLength);
    const maxIdx = this.lut.length - 1;
    const floatIdx = (clampedS / this.totalLength) * maxIdx;
    const idx0 = Math.floor(floatIdx);
    const idx1 = Math.min(maxIdx, idx0 + 1);
    const alpha = floatIdx - idx0;

    const a = this.lut[idx0];
    const b = this.lut[idx1];

    const position = vecLerp(a.position, b.position, alpha);
    const forward = vecNormalize(vecLerp(a.forward, b.forward, alpha));
    const right = vecNormalize(vecCross(forward, WORLD_UP));
    const up = vecNormalize(vecCross(right, forward));
    const slope = a.slope + (b.slope - a.slope) * alpha;
    const curvature = a.curvature + (b.curvature - a.curvature) * alpha;

    return {
      s: clampedS,
      position,
      forward,
      right,
      up,
      halfWidth: this.halfWidth,
      slope,
      curvature,
    };
  }

  public toWorld(s: number, t: number, verticalOffset = 0): Vec3 {
    const frame = this.sampleAt(s);
    const lateral = vecScale(frame.right, t * frame.halfWidth);
    const vert = vecScale(frame.up, verticalOffset);
    return vecAdd(vecAdd(frame.position, lateral), vert);
  }

  public toTrackCoords(worldPos: Vec3, hintS?: number): TrackCoords {
    const maxIdx = this.lut.length - 1;
    const ds = this.totalLength / maxIdx;
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintS !== undefined && Number.isFinite(hintS)) {
      const centerIdx = Math.round(clamp(hintS / this.totalLength, 0, 1) * maxIdx);
      const radius = Math.ceil(12 / Math.max(ds, 1e-4));
      const start = Math.max(0, centerIdx - radius);
      const end = Math.min(maxIdx, centerIdx + radius);
      for (let i = start; i <= end; i++) {
        const dSq = vecLengthSq(vecSub(worldPos, this.lut[i].position));
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    } else {
      // Coarse scan then local refine
      const stride = Math.max(1, Math.floor(maxIdx / 200));
      for (let i = 0; i <= maxIdx; i += stride) {
        const dSq = vecLengthSq(vecSub(worldPos, this.lut[i].position));
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      const refineStart = Math.max(0, bestIdx - stride * 2);
      const refineEnd = Math.min(maxIdx, bestIdx + stride * 2);
      for (let i = refineStart; i <= refineEnd; i++) {
        const dSq = vecLengthSq(vecSub(worldPos, this.lut[i].position));
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    // Refine s continuously around bestIdx by projecting onto segment tangent
    const entry = this.lut[bestIdx];
    const rel = vecSub(worldPos, entry.position);
    const along = vecDot(rel, entry.forward);
    const refinedS = clamp(entry.s + along, 0, this.totalLength);
    const frame = this.sampleAt(refinedS);
    const offset = vecSub(worldPos, frame.position);
    const t = vecDot(offset, frame.right) / frame.halfWidth;
    const verticalOffset = vecDot(offset, frame.up);

    return {
      s: refinedS,
      t,
      verticalOffset,
    };
  }
}

/**
 * Creates the ~465 m Queen St. Downpour sloped gutter course with 4 distinct
 * curvature sections: fast Spadina chutes, Kensington S-bends, TTC corridor,
 * and steep Osgoode grate-drop sprint.
 */
export function createStarterGutterSpline(): TrackSpline {
  const controlPoints: Vec3[] = [];
  const totalZSteps = 46;
  const dz = 10.0;

  let x = 0;
  let y = 26.0;
  let z = 0;

  for (let i = 0; i <= totalZSteps; i++) {
    const progress = i / totalZSteps;

    let targetX = 0;
    if (progress > 0.06 && progress < 0.25) {
      // Gentle opening curve
      targetX = Math.sin(((progress - 0.06) / 0.19) * Math.PI) * 7.5;
    } else if (progress >= 0.25 && progress < 0.52) {
      // Kensington S-bends
      const u = (progress - 0.25) / 0.27;
      targetX = Math.sin(u * Math.PI * 2.0) * 16.5;
    } else if (progress >= 0.52 && progress < 0.76) {
      // Fast sweeping TTC streetcar corridor
      const u = (progress - 0.52) / 0.24;
      targetX = Math.sin(u * Math.PI) * -9.5;
    } else if (progress >= 0.76 && progress < 0.96) {
      // Osgoode chicane into finish sprint
      const u = (progress - 0.76) / 0.2;
      targetX = Math.sin(u * Math.PI * 1.5) * 6.0;
    }

    if (i > 0) {
      x = x * 0.36 + targetX * 0.64;
      // Steeper final grate drop (up to ~7.5%)
      const baseGrade = progress > 0.74 ? 0.066 : 0.05;
      const grade = baseGrade + 0.01 * Math.sin(progress * Math.PI * 5.2);
      y -= dz * grade;
      z -= dz;
    }

    controlPoints.push({ x, y, z });
  }

  return new TrackSpline(controlPoints, GUTTER_HALF_WIDTH, 2000);
}
