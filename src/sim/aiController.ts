import type { BoatPhysicsProfile } from '../physics/hullAnalyzer';
import type { BoatControlInput } from '../physics/hydrodynamics';
import type { GutterHazard } from '../world/hazards';
import { FINISH_S, GUTTER_HALF_WIDTH } from '../world/trackSpline';

export interface AiBoatView {
  id: string;
  s: number;
  t: number;
  vs: number;
  saturation: number;
  soapReserve: number;
  airborneHeight: number;
  draftCharge: number;
  draftFactor: number;
  profile: BoatPhysicsProfile;
  aiSeed: number;
}

const CANDIDATE_LANES = [-0.76, -0.54, -0.34, -0.14, 0.08, 0.3, 0.52, 0.72];

/**
 * Archetype-aware AI controller that picks optimal track lines for each
 * folded hull, actively hunts rival slipstreams, and weaves to block
 * fast-closing boats behind it.
 */
export function computeAiControl(
  self: AiBoatView,
  allBoats: readonly AiBoatView[],
  hazards: readonly GutterHazard[],
  elapsedTime: number
): BoatControlInput {
  let bestT = -0.34;
  let bestScore = -Infinity;

  // Find nearest leader ahead (for drafting) and nearest pursuer behind (for blocking)
  let draftTarget: AiBoatView | null = null;
  let draftDist = Infinity;
  let pursuer: AiBoatView | null = null;
  let pursuerDist = Infinity;

  for (const other of allBoats) {
    if (other.id === self.id) continue;
    const ds = other.s - self.s;
    if (ds > 0.14 && ds < 2.25 && ds < draftDist) {
      draftDist = ds;
      draftTarget = other;
    } else if (ds < -0.12 && ds > -1.45 && -ds < pursuerDist) {
      pursuerDist = -ds;
      pursuer = other;
    }
  }

  // Competitive weave offset makes rival packs lively & dynamic
  const weaveWave = Math.sin(elapsedTime * (1.25 + (self.aiSeed % 3) * 0.25) + self.aiSeed * 2.1) * 0.14;

  for (const laneT of CANDIDATE_LANES) {
    // Base flow favors the fast central chute around t = -0.35
    let score = 1.6 - Math.abs(laneT + 0.35) * 1.15;

    // Slight natural weaving preference
    score -= Math.abs(laneT - (-0.3 + weaveWave)) * 0.25;

    // Score upcoming hazards within lookahead window
    for (const h of hazards) {
      const ds = h.s - self.s;
      if (ds < -h.halfLengthS * 0.5 || ds > 13.5) continue;
      const latDist = Math.abs(laneT - h.t);
      if (latDist > h.halfWidthT + 0.16) continue;

      const urgency = 1 - Math.max(0, ds) / 14.5;
      if (h.type === 'storm_drain') {
        if (self.airborneHeight < 0.012) {
          score -= 5.8 * urgency;
        }
      } else if (h.type === 'low_clearance') {
        if (self.profile.clearanceHeight > (h.clearanceM ?? 0.036) - 0.002) {
          score -= 4.2 * urgency;
        }
      } else if (h.type === 'debris_cluster') {
        if (self.profile.debrisPlowPower > 0.62) {
          // Icebreakers intentionally take leaf-dam shortcuts!
          score += 1.45 * urgency;
        } else {
          score -= 2.4 * urgency * (1.1 - self.profile.debrisPlowPower);
        }
      } else if (h.type === 'soap_slick') {
        const soapNeed = 1.1 - self.soapReserve;
        score += (0.9 + self.profile.boostCaptureFactor * 0.55) * soapNeed * urgency;
      } else if (h.type === 'downspout_jet') {
        score += 1.15 * self.profile.boostCaptureFactor * urgency;
      } else if (h.type === 'subway_grate') {
        const wetBonus = self.saturation * 2.2;
        score += (0.55 + self.profile.glideLift * 1.55 + wetBonus) * urgency;
      } else if (h.type === 'eddy_zone') {
        score += (0.45 + self.profile.hydroplaneLift * 0.9) * urgency;
      }
    }

    // Slipstream hunting: tuck behind leader's wake, then juke out to pass
    if (draftTarget) {
      const distToWake = Math.abs(laneT - draftTarget.t) * GUTTER_HALF_WIDTH;
      if (self.draftCharge > 0.7 || draftDist < 0.28) {
        // Slingshot overtake!
        const passSide = draftTarget.t > 0 ? -1 : 1;
        const passLane = draftTarget.t + passSide * 0.34;
        score += 1.35 - Math.abs(laneT - passLane) * 2.0;
      } else if (distToWake < 0.26) {
        score += 1.35 * (1 - distToWake / 0.26);
      }
    }

    // Defensive line blocking: weave toward a fast-closing pursuer's line
    if (pursuer && pursuer.vs >= self.vs - 0.35 && pursuerDist < 1.35) {
      const blockMatch = 1 - Math.min(1, Math.abs(laneT - pursuer.t) / 0.7);
      score += blockMatch * 1.05;
    }

    // Avoid direct head-to-head overlap unless Icebreaker bullying lighter rivals
    for (const other of allBoats) {
      if (other.id === self.id) continue;
      const ds = other.s - self.s;
      if (Math.abs(ds) < 0.16) {
        const latGap = Math.abs(laneT - other.t);
        if (latGap < 0.12) {
          score += self.profile.debrisPlowPower > 0.65 ? 0.25 : -0.65;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestT = laneT;
    }
  }

  const lateralError = bestT - self.t;
  const steer = Math.max(-1, Math.min(1, lateralError * 3.1));

  // Aggressive lean on straighter segments, slightly eased when making sharp lateral cuts
  const trim = Math.abs(lateralError) < 0.3 ? 0.72 : 0.2;

  // Trigger Marangoni soap boost on straights, slingshot passes, or final sprint
  const nearFinish = self.s > FINISH_S - 65;
  const boost =
    self.soapReserve > 0.42 &&
    ((nearFinish && self.soapReserve > 0.18) ||
      Math.abs(lateralError) < 0.25 ||
      (draftTarget !== null && self.draftCharge > 0.6));

  return { steer, trim, boost };
}
