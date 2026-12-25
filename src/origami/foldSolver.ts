import { clampFoldParams, type BoatMeshData, type FoldParams, type PaperStock } from './types';

type V3 = [number, number, number];

function hexToRgb(hex: number): [number, number, number] {
  return [
    ((hex >> 16) & 0xff) / 255,
    ((hex >> 8) & 0xff) / 255,
    (hex & 0xff) / 255,
  ];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function shadeRgb(rgb: [number, number, number], factor: number): [number, number, number] {
  return [
    Math.min(1, Math.max(0, rgb[0] * factor)),
    Math.min(1, Math.max(0, rgb[1] * factor)),
    Math.min(1, Math.max(0, rgb[2] * factor)),
  ];
}

function triArea(a: V3, b: V3, c: V3): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const acz = c[2] - a[2];
  const cx = aby * acz - abz * acy;
  const cy = abz * acx - abx * acz;
  const cz = abx * acy - aby * acx;
  return 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
}

/**
 * Generates a crisp, faceted micro-scale origami paper boat mesh (~6.2–8.6 cm long).
 * Local space: Bow = -Z, Stern = +Z, Starboard = +X, Up = +Y.
 */
export function generateOrigamiMesh(
  rawParams: FoldParams,
  stock: PaperStock,
  accentOverride?: number
): BoatMeshData {
  const p = clampFoldParams(rawParams);

  const halfL = 0.032 + p.bowPointiness * 0.011 - p.bowWedgeAngle * 0.004;
  const halfW = 0.011 + p.beamWidth * 0.014;
  const wallY = 0.009 + p.wallHeight * 0.013;
  const keelY = -0.0018 - p.keelProfile * 0.0045;
  const chineY = 0.002 - (1 - p.keelProfile) * p.beamWidth * 0.0025;

  // Blunt chisel nose half-width (near 0 on Needle, wide beveled wedge on Icebreaker)
  const noseW = Math.min(halfW * 0.72, (1 - p.bowPointiness) * (0.003 + p.bowWedgeAngle * 0.009));
  const noseRise = wallY * (0.98 + p.bowPointiness * 0.16);
  const noseKeelZ = -halfL * (0.76 - p.bowWedgeAngle * 0.1);
  const bowTipZ = -halfL;

  // Stern flared jet-catcher wings
  const sternW = Math.min(halfW * 1.15, 0.002 + p.sternFlare * (halfW * 0.95));
  const sternTipZ = halfL * (0.96 + p.sternFlare * 0.08);
  const sternKeelZ = halfL * 0.72;
  const sternRise = wallY * (0.92 + p.sternFlare * 0.18);

  // Foredeck hood extends back from the bow according to deckCoverage
  const hoodZ = -halfL * (0.58 - p.deckCoverage * 0.42);
  const hoodY = wallY * (0.86 + p.deckCoverage * 0.16);

  // Central origami pyramid sail peak
  const sailY = wallY * 0.72 + 0.004 + p.sailHeight * 0.027;
  const sailZ = -0.002 + p.deckCoverage * 0.004;
  const sailBaseW = halfW * (0.42 + p.sailHeight * 0.08);
  const sailBaseF = -halfL * (0.36 - p.deckCoverage * 0.1);
  const sailBaseB = halfL * 0.38;

  // Cross-section hull vertices
  const bowKeelP: V3 = [-noseW * 0.62, keelY * 0.65, noseKeelZ];
  const bowKeelS: V3 = [noseW * 0.62, keelY * 0.65, noseKeelZ];
  const bowTipP: V3 = [-noseW, noseRise, bowTipZ];
  const bowTipS: V3 = [noseW, noseRise, bowTipZ];

  const midKeel: V3 = [0, keelY, 0];
  const sternKeelP: V3 = [-sternW * 0.45, keelY * 0.65, sternKeelZ];
  const sternKeelS: V3 = [sternW * 0.45, keelY * 0.65, sternKeelZ];
  const sternTipP: V3 = [-sternW, sternRise, sternTipZ];
  const sternTipS: V3 = [sternW, sternRise, sternTipZ];

  const portChineF: V3 = [-halfW * 0.78, chineY, -halfL * 0.36];
  const portChineB: V3 = [-halfW * 0.78 - sternW * 0.16, chineY, halfL * 0.34];
  const portGunwaleF: V3 = [-halfW * 0.68, wallY * 0.96, -halfL * 0.42];
  const portGunwaleM: V3 = [-halfW, wallY, 0];
  const portGunwaleB: V3 = [-halfW * 0.72 - sternW * 0.28, wallY * 0.96, halfL * 0.42];

  const stbdChineF: V3 = [halfW * 0.78, chineY, -halfL * 0.36];
  const stbdChineB: V3 = [halfW * 0.78 + sternW * 0.16, chineY, halfL * 0.34];
  const stbdGunwaleF: V3 = [halfW * 0.68, wallY * 0.96, -halfL * 0.42];
  const stbdGunwaleM: V3 = [halfW, wallY, 0];
  const stbdGunwaleB: V3 = [halfW * 0.72 + sternW * 0.28, wallY * 0.96, halfL * 0.42];

  // Central sail & deck cuff anchors
  const peakTop: V3 = [0, sailY, sailZ];
  const peakFront: V3 = [0, Math.max(wallY * 0.68, hoodY * 0.88), sailBaseF];
  const peakBack: V3 = [0, wallY * 0.66, sailBaseB];
  const peakPort: V3 = [-sailBaseW, wallY * 0.64, 0];
  const peakStbd: V3 = [sailBaseW, wallY * 0.64, 0];
  const hoodMid: V3 = [0, hoodY, hoodZ];

  const baseRgb = hexToRgb(stock.baseColor);
  const accentRgb = hexToRgb(accentOverride ?? stock.accentColor);
  const trimRgb = mixRgb(baseRgb, accentRgb, 0.58);
  const sailAccentRgb = mixRgb(baseRgb, accentRgb, 0.82);

  const cTop = shadeRgb(baseRgb, 1.0);
  const cLight = shadeRgb(baseRgb, 0.93);
  const cMid = shadeRgb(baseRgb, 0.85);
  const cShadow = shadeRgb(baseRgb, 0.76);
  const cInner = shadeRgb(mixRgb(baseRgb, trimRgb, 0.28), 0.84);
  const cTrimLight = shadeRgb(trimRgb, 1.0);
  const cTrimMid = shadeRgb(trimRgb, 0.88);
  const cSailLight = shadeRgb(sailAccentRgb, 1.0);
  const cSailDark = shadeRgb(sailAccentRgb, 0.8);

  const positions: number[] = [];
  const colors: number[] = [];
  const layers: number[] = [];
  let surfaceAreaM2 = 0;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const pushTri = (a: V3, b: V3, c: V3, rgb: [number, number, number], layerCount = 2) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) {
      colors.push(rgb[0], rgb[1], rgb[2]);
    }
    layers.push(layerCount);
    surfaceAreaM2 += triArea(a, b, c);
    for (const v of [a, b, c]) {
      if (v[0] < minX) minX = v[0];
      if (v[0] > maxX) maxX = v[0];
      if (v[1] < minY) minY = v[1];
      if (v[1] > maxY) maxY = v[1];
      if (v[2] < minZ) minZ = v[2];
      if (v[2] > maxZ) maxZ = v[2];
    }
  };

  const noseLayers = 2 + Math.round(p.bowWedgeAngle * 3);
  const cuffLayers = 2 + Math.round(p.wallHeight * 2);

  // Blunt wedge bow face (visible bevel on Icebreaker; collapses cleanly on Needle)
  pushTri(bowTipP, bowKeelP, bowKeelS, cTrimLight, noseLayers);
  pushTri(bowTipP, bowKeelS, bowTipS, cTrimMid, noseLayers);

  // Cupped stern transom (forms jet-catcher scoop on Flared Stern)
  const sternCenterIn: V3 = [0, wallY * 0.56, sternTipZ - p.sternFlare * 0.008];
  pushTri(sternTipP, sternCenterIn, sternKeelP, cShadow, 2);
  pushTri(sternTipS, sternKeelS, sternCenterIn, cMid, 2);
  pushTri(sternKeelP, sternCenterIn, sternKeelS, cShadow, 2);

  // Port outer hull
  pushTri(bowTipP, portGunwaleF, bowKeelP, cLight, noseLayers);
  pushTri(bowKeelP, portGunwaleF, portChineF, cMid, 2);
  pushTri(portGunwaleF, portGunwaleM, portChineF, cTrimMid, cuffLayers);
  pushTri(portChineF, portGunwaleM, midKeel, cShadow, 2);
  pushTri(bowKeelP, portChineF, midKeel, cShadow, 2);
  pushTri(bowKeelP, midKeel, bowKeelS, cShadow, 2);
  pushTri(portGunwaleM, portGunwaleB, portChineB, cTrimMid, cuffLayers);
  pushTri(midKeel, portGunwaleM, portChineB, cShadow, 2);
  pushTri(midKeel, portChineB, sternKeelP, cShadow, 2);
  pushTri(sternKeelP, portChineB, portGunwaleB, cMid, 2);
  pushTri(sternTipP, sternKeelP, portGunwaleB, cLight, 2);

  // Starboard outer hull
  pushTri(bowTipS, bowKeelS, stbdGunwaleF, cTop, noseLayers);
  pushTri(bowKeelS, stbdChineF, stbdGunwaleF, cLight, 2);
  pushTri(stbdGunwaleF, stbdChineF, stbdGunwaleM, cTrimLight, cuffLayers);
  pushTri(stbdChineF, midKeel, stbdGunwaleM, cMid, 2);
  pushTri(bowKeelS, midKeel, stbdChineF, cMid, 2);
  pushTri(stbdGunwaleM, stbdChineB, stbdGunwaleB, cTrimLight, cuffLayers);
  pushTri(midKeel, stbdChineB, stbdGunwaleM, cMid, 2);
  pushTri(midKeel, sternKeelS, stbdChineB, cMid, 2);
  pushTri(sternKeelS, stbdGunwaleB, stbdChineB, cLight, 2);
  pushTri(sternTipS, stbdGunwaleB, sternKeelS, cTop, 2);

  // Keel bottom seal between stern points
  pushTri(midKeel, sternKeelS, sternKeelP, cShadow, 2);

  // Foredeck hood & cockpit cuff folds
  pushTri(bowTipP, hoodMid, bowTipS, cTop, noseLayers);
  pushTri(bowTipP, portGunwaleF, hoodMid, cInner, cuffLayers);
  pushTri(bowTipS, hoodMid, stbdGunwaleF, cInner, cuffLayers);
  pushTri(hoodMid, portGunwaleF, peakFront, cInner, 2);
  pushTri(hoodMid, peakFront, stbdGunwaleF, cInner, 2);
  pushTri(sternTipP, peakBack, portGunwaleB, cInner, 2);
  pushTri(sternTipS, stbdGunwaleB, peakBack, cInner, 2);
  pushTri(sternTipP, sternCenterIn, peakBack, cInner, 2);
  pushTri(sternTipS, peakBack, sternCenterIn, cInner, 2);
  pushTri(portGunwaleF, peakPort, portGunwaleM, cInner, cuffLayers);
  pushTri(portGunwaleM, peakPort, portGunwaleB, cInner, cuffLayers);
  pushTri(stbdGunwaleF, stbdGunwaleM, peakStbd, cInner, cuffLayers);
  pushTri(stbdGunwaleM, stbdGunwaleB, peakStbd, cInner, cuffLayers);

  // Central origami sail peak
  pushTri(peakTop, peakFront, peakPort, cSailDark, 3);
  pushTri(peakTop, peakStbd, peakFront, cSailLight, 3);
  pushTri(peakTop, peakPort, peakBack, cSailDark, 3);
  pushTri(peakTop, peakBack, peakStbd, cSailLight, 3);

  return {
    positions: new Float32Array(positions),
    colors: new Float32Array(colors),
    layerCounts: new Float32Array(layers),
    lengthM: maxZ - minZ,
    widthM: maxX - minX,
    heightM: maxY - minY,
    surfaceAreaM2,
  };
}
