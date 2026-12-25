import { generateOrigamiMesh } from '../origami/foldSolver';
import { clamp01, clampFoldParams, type BoatMeshData, type FoldParams, type PaperStock } from '../origami/types';

export interface BoatPhysicsProfile {
  massKg: number;
  frontalDragCoeff: number;
  lateralGrip: number;
  debrisPlowPower: number;
  snagRisk: number;
  rollStability: number;
  hydroplaneLift: number;
  splashResistance: number;
  absorptionRate: number;
  sailThrustFactor: number;
  glideLift: number;
  boostCaptureFactor: number;
  clearanceHeight: number;
  hullWidth: number;
}

export interface BoatStatBars {
  speed: number;
  plow: number;
  stability: number;
  dryness: number;
  glide: number;
  surge: number;
}

/**
 * Computes deterministic racing hydrodynamics directly from folded geometry
 * and paper stock material properties.
 */
export function analyzeHull(
  rawParams: FoldParams,
  stock: PaperStock,
  existingMesh?: BoatMeshData
): BoatPhysicsProfile {
  const p = clampFoldParams(rawParams);
  const mesh = existingMesh ?? generateOrigamiMesh(p, stock);

  // Effective sheet mass in kg (scaled to micro paper boat range ~0.002 - 0.015 kg)
  const reinforcement = 1.0 + p.bowWedgeAngle * 0.22 + p.wallHeight * 0.14 + p.deckCoverage * 0.12;
  const densityKgM2 = stock.densityGsm / 1000;
  const massKg = Math.max(0.0018, mesh.surfaceAreaM2 * densityKgM2 * 1.9 * reinforcement);

  // Bow sharpness lowers frontal drag; wedge/beam/sail slightly raise drag
  const frontalDragCoeff =
    0.48 -
    p.bowPointiness * 0.22 +
    p.bowWedgeAngle * 0.13 +
    p.beamWidth * 0.09 +
    p.wallHeight * 0.04 +
    p.sailHeight * 0.035;

  // Keel depth + stiffness govern carving bite
  const lateralGrip = 0.55 + p.keelProfile * 0.45 + stock.stiffness * 0.18 + p.beamWidth * 0.12;

  // Blunt beveled nose + heavy cardstock plows cleanly through leaf dams
  const stockPlowBonus = Math.min(0.28, (stock.densityGsm / 175) * 0.22);
  const debrisPlowPower = clamp01(
    0.12 +
      p.bowWedgeAngle * 0.5 +
      (1 - p.bowPointiness) * 0.26 +
      stockPlowBonus -
      (1 - stock.stiffness) * 0.08
  );

  // Sharp thin bows risk snagging twigs in leaf clusters
  const snagRisk = clamp01(
    0.1 + p.bowPointiness * 0.56 - p.bowWedgeAngle * 0.38 - p.deckCoverage * 0.08
  );

  // Wide flat hulls resist rolling and hydroplane over shallow asphalt crowns
  const rollStability = clamp01(
    0.2 + p.beamWidth * 0.58 + (1 - p.sailHeight) * 0.16 + stock.stiffness * 0.12
  );
  const hydroplaneLift = clamp01(
    0.12 + p.beamWidth * 0.52 + (1 - p.keelProfile) * 0.36
  );

  // Tall gunwales and covered bow reject traffic waves and splashes
  const splashResistance = clamp01(
    0.16 + p.wallHeight * 0.48 + p.deckCoverage * 0.34 + (1 - stock.porosity) * 0.12
  );

  // Water absorption scales with stock porosity and slightly with exposed wall/sail area
  const absorptionRate =
    0.18 + stock.porosity * 1.15 - p.deckCoverage * 0.12 + p.wallHeight * 0.04;

  // Central dorsal peak captures alley wind gusts & subway grate updrafts
  const sailThrustFactor = 0.35 + p.sailHeight * 1.05 + p.wallHeight * 0.12;
  const glideLift = clamp01(0.18 + p.sailHeight * 0.68 + p.beamWidth * 0.18);

  // Flared cupped stern captures downspout jets and Marangoni dish-soap bursts
  const boostCaptureFactor = 0.72 + p.sternFlare * 0.88 + (1 - frontalDragCoeff) * 0.12;

  return {
    massKg,
    frontalDragCoeff: Math.max(0.18, frontalDragCoeff),
    lateralGrip,
    debrisPlowPower,
    snagRisk,
    rollStability,
    hydroplaneLift,
    splashResistance,
    absorptionRate: Math.max(0.15, absorptionRate),
    sailThrustFactor,
    glideLift,
    boostCaptureFactor,
    clearanceHeight: mesh.heightM,
    hullWidth: mesh.widthM,
  };
}

export function computeStatBars(profile: BoatPhysicsProfile): BoatStatBars {
  const toPct = (v: number) => Math.round(clamp01(v) * 100);
  return {
    speed: toPct((0.68 - profile.frontalDragCoeff) / 0.44),
    plow: toPct(profile.debrisPlowPower),
    stability: toPct(profile.rollStability * 0.65 + profile.hydroplaneLift * 0.35),
    dryness: toPct(
      profile.splashResistance * 0.55 + (1 - clamp01((profile.absorptionRate - 0.2) / 1.1)) * 0.45
    ),
    glide: toPct(profile.glideLift * 0.65 + ((profile.sailThrustFactor - 0.3) / 1.2) * 0.35),
    surge: toPct((profile.boostCaptureFactor - 0.72) / 1.0),
  };
}
