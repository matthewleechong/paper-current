import type { BoatPhysicsProfile } from './hullAnalyzer';
import { sampleWaterFlow } from '../world/flowField';
import type { GutterDebrisItem, GutterHazard } from '../world/hazards';
import type { SplineFrame } from '../world/trackSpline';

export interface RacerDynamicState {
  s: number;
  t: number;
  vs: number;
  vt: number;
  vz: number;
  airborneHeight: number;
  yaw: number;
  roll: number;
  pitch: number;
  bobOffset: number;
  saturation: number;
  soapReserve: number;
  isBoosting: boolean;
  draftFactor: number;
  draftCharge: number;
  slingshotTimer: number;
  eddyCharge: number;
  eddySlingshotTimer: number;
  onSubwayGrate: boolean;
  inDownspoutJet: boolean;
  inDebris: boolean;
  debrisSnagTimer: number;
  debrisCooldown: number;
  surfingWave: boolean;
  respawnTimer: number;
  respawnReason: 'none' | 'storm_drain' | 'swamped';
  calloutText: string;
  calloutTimer: number;
  curbImpactFlash: number;
  collisionFlash: number;
  elapsedTime: number;
  finished: boolean;
  finishTime: number | null;
}

export interface BoatControlInput {
  steer: number;
  trim: number;
  boost: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function stepBoatHydrodynamics(
  st: RacerDynamicState,
  profile: BoatPhysicsProfile,
  frame: SplineFrame,
  trackLength: number,
  finishS: number,
  hazards: readonly GutterHazard[],
  input: BoatControlInput,
  dt: number,
  paceMultiplier = 1.0,
  debrisItems: readonly GutterDebrisItem[] = []
): void {
  st.elapsedTime += dt;
  st.curbImpactFlash = Math.max(0, st.curbImpactFlash - dt * 3.8);
  st.collisionFlash = Math.max(0, st.collisionFlash - dt * 4.5);
  st.debrisSnagTimer = Math.max(0, st.debrisSnagTimer - dt);
  st.debrisCooldown = Math.max(0, st.debrisCooldown - dt);
  st.calloutTimer = Math.max(0, st.calloutTimer - dt);
  if (st.calloutTimer <= 0) {
    st.calloutText = '';
  }

  // Handle swamp or storm drain respawn recovery
  if (st.respawnTimer > 0) {
    st.respawnTimer = Math.max(0, st.respawnTimer - dt);
    st.vs *= Math.exp(-5.0 * dt);
    st.vt *= Math.exp(-5.0 * dt);
    st.airborneHeight = Math.max(0, st.airborneHeight - dt * 0.25);
    st.isBoosting = false;
    if (st.respawnTimer <= 0) {
      st.t = clamp(st.t, -0.38, 0.2);
      st.vs = 1.25;
      st.vt = 0;
      st.vz = 0;
      st.airborneHeight = 0;
      st.saturation = st.respawnReason === 'swamped' ? 0.22 : Math.min(0.45, st.saturation);
      st.respawnReason = 'none';
      st.calloutText = 'BACK IN THE FLOW!';
      st.calloutTimer = 0.9;
    }
    return;
  }

  const steer = clamp(input.steer, -1, 1);
  const trim = clamp(input.trim, -1, 1);
  const flow = sampleWaterFlow(st.s, st.t, frame.slope, st.elapsedTime, trackLength, hazards);

  // Reset per-tick zone flags
  st.onSubwayGrate = false;
  st.inDownspoutJet = false;
  st.inDebris = false;
  st.surfingWave = false;

  // 1. Steering yaw, carving roll & eddy responsiveness
  const yawScale = 0.86 + profile.lateralGrip * 0.24;
  let eddyTurnBonus = 0;
  if (flow.eddySwirl > 0) {
    const carvingIntoEddy = steer * flow.eddyDirection > 0.25;
    if (carvingIntoEddy) {
      st.eddyCharge = Math.min(1.0, st.eddyCharge + dt * 1.15 * flow.eddySwirl);
      eddyTurnBonus = 0.16 * flow.eddyDirection;
    } else if (st.eddyCharge >= 0.35) {
      st.eddySlingshotTimer = 0.8;
      st.eddyCharge = 0;
      st.calloutText = 'EDDY SLINGSHOT!';
      st.calloutTimer = 0.95;
    }
  } else {
    if (st.eddyCharge >= 0.35) {
      st.eddySlingshotTimer = 0.8;
      st.calloutText = 'EDDY SLINGSHOT!';
      st.calloutTimer = 0.95;
    }
    st.eddyCharge = Math.max(0, st.eddyCharge - dt * 1.5);
  }

  const targetYaw = clamp(steer * 0.54 * yawScale + eddyTurnBonus, -0.78, 0.78);
  const yawResponse = 6.6 + profile.lateralGrip * 2.2;
  st.yaw += (targetYaw - st.yaw) * (1 - Math.exp(-yawResponse * dt));

  const stabilityDamp = 1.25 - profile.rollStability * 0.65;
  const rippleRoll =
    (Math.sin(st.elapsedTime * 5.6 + st.s * 0.9) * 0.032 + flow.wave.chopRoll) * stabilityDamp;
  const targetRoll = -steer * (0.34 - profile.rollStability * 0.08) + rippleRoll;
  st.roll += (targetRoll - st.roll) * (1 - Math.exp(-9.0 * dt));

  // 2. Process hazards & track zones
  let zoneSpeedDelta = 0;
  let extraLateralPush = 0;
  let updraftAccel = 0;
  let satDelta = 0.0048 * profile.absorptionRate; // Ambient Ontario downpour

  for (const h of flow.hazards) {
    if (h.type === 'soap_slick') {
      const prevSoap = st.soapReserve;
      st.soapReserve = Math.min(1.0, st.soapReserve + dt * 1.65 * h.intensity);
      if (prevSoap < 0.2 && st.soapReserve >= 0.2) {
        st.calloutText = 'SOAP REFILLED · [SPACE] BOOST';
        st.calloutTimer = 1.0;
      }
    } else if (h.type === 'downspout_jet') {
      st.inDownspoutJet = true;
      const aligned = Math.abs(st.yaw) < 0.36;
      if (aligned) {
        zoneSpeedDelta += 1.22 * h.intensity * profile.boostCaptureFactor;
        if (st.calloutTimer <= 0.15) {
          st.calloutText = 'DOWNSPOUT JET!';
          st.calloutTimer = 0.55;
        }
      } else {
        extraLateralPush += (h.direction ?? 1) * 0.55 * h.intensity;
        satDelta += 0.09 * (1.15 - profile.splashResistance);
      }
    } else if (h.type === 'subway_grate') {
      st.onSubwayGrate = true;
      updraftAccel += 1.65 * h.intensity * (0.48 + profile.glideLift * 1.15);
      zoneSpeedDelta += 0.55 * h.intensity * profile.sailThrustFactor;
      satDelta -= 0.34 * h.intensity; // Warm air dries wet paper!
      if (st.calloutTimer <= 0.1) {
        st.calloutText = 'SUBWAY UPDRAFT · DRYING';
        st.calloutTimer = 0.55;
      }
    } else if (h.type === 'debris_cluster' && st.airborneHeight < 0.015) {
      st.inDebris = true;
      const resistance = Math.max(0.08, 1.15 - profile.debrisPlowPower);
      zoneSpeedDelta -= 1.15 * h.intensity * resistance;
      st.yaw +=
        Math.sin(st.elapsedTime * 19.0 + st.s * 3.0) * 0.045 * profile.snagRisk * h.intensity;
      satDelta += 0.04 * (1 - profile.debrisPlowPower * 0.6);
    } else if (h.type === 'storm_drain' && st.airborneHeight < 0.012) {
      const canBridge = profile.hullWidth > 0.044 && st.vs > 3.4;
      if (!canBridge) {
        st.respawnTimer = 1.05;
        st.respawnReason = 'storm_drain';
        st.calloutText = 'STORM DRAIN! RESPAWNING';
        st.calloutTimer = 1.1;
        // Advance just past the drain lip so respawning moves the boat forward
        st.s = Math.min(trackLength - 2, h.s + h.halfLengthS + 0.35);
        st.t = h.t < 0 ? Math.min(0.25, h.t + h.halfWidthT + 0.25) : Math.max(-0.35, h.t - h.halfWidthT - 0.25);
        st.vs *= 0.2;
        return;
      }
    } else if (h.type === 'low_clearance') {
      const clearance = h.clearanceM ?? 0.036;
      if (st.airborneHeight + profile.clearanceHeight > clearance) {
        st.vs = Math.max(0.85, st.vs * 0.62);
        st.vz = Math.min(st.vz, -0.18);
        satDelta += 0.08;
        st.calloutText = 'LOW CLEARANCE BONK!';
        st.calloutTimer = 0.9;
      }
    }
  }

  // 2b. Individual interactive gutter debris snag (0.5s slowdown hazard)
  if (st.airborneHeight < 0.012 && st.debrisCooldown <= 0 && debrisItems.length > 0) {
    for (let i = 0; i < debrisItems.length; i++) {
      const item = debrisItems[i];
      if (item.s < st.s - 0.4) continue;
      if (item.s > st.s + 0.4) break;
      const ds = Math.abs(st.s - item.s);
      const dtAbs = Math.abs(st.t - item.t);
      if (ds <= item.radiusS && dtAbs <= item.radiusT) {
        st.debrisSnagTimer = 0.5;
        st.debrisCooldown = 0.72;
        st.inDebris = true;
        const knockFactor = Math.max(0.55, 1.0 - profile.debrisPlowPower * 0.38);
        st.vs = Math.max(0.55, st.vs * (1.0 - 0.32 * knockFactor));
        const pushDir = st.t >= item.t ? 1 : -1;
        st.vt += pushDir * 0.26 * knockFactor;
        st.roll += pushDir * 0.22;
        st.yaw += pushDir * 0.14;
        st.collisionFlash = 0.85;
        st.saturation = clamp(st.saturation + 0.024 * profile.absorptionRate, 0, 1);
        const label =
          item.kind === 'coffee_cup'
            ? 'COFFEE CUP SNAG!'
            : item.kind === 'maple_leaf'
              ? 'WET LEAF SNAG!'
              : item.kind === 'twig'
                ? 'TWIG BUMP!'
                : 'DEBRIS SNAG!';
        st.calloutText = label;
        st.calloutTimer = 0.6;
        break;
      }
    }
  }

  // 3. TTC streetcar bow wave surfing vs splash
  if (flow.wave.surfPush > 0.06 && st.airborneHeight < 0.015) {
    const waveAligned = Math.abs(st.yaw) < 0.42;
    if (waveAligned) {
      st.surfingWave = true;
      zoneSpeedDelta += flow.wave.surfPush * (0.68 + profile.hydroplaneLift * 0.36);
    } else {
      satDelta += flow.wave.splashIntensity * 0.085 * (1.2 - profile.splashResistance);
    }
  }
  if (flow.wave.splashIntensity > 0.12 && st.airborneHeight < 0.015) {
    satDelta += flow.wave.splashIntensity * 0.055 * (1.15 - profile.splashResistance);
  }

  // 4. Vertical glide physics (TTC subway grates)
  const gravity = 0.92;
  if (updraftAccel > 0) {
    st.vz += updraftAccel * dt;
  }
  if (st.airborneHeight > 0 || st.vz > 0) {
    const glideSinkScale = 1 - profile.glideLift * 0.56;
    st.vz -= gravity * glideSinkScale * dt;
    st.airborneHeight += st.vz * dt;
    const maxAir = 0.048 + profile.glideLift * 0.058;
    if (st.airborneHeight > maxAir) {
      st.airborneHeight = maxAir;
      st.vz = Math.min(st.vz, 0);
    }
    if (st.airborneHeight <= 0) {
      st.airborneHeight = 0;
      if (st.vz < -0.12) {
        satDelta += 0.035 * (1.1 - profile.splashResistance);
      }
      st.vz = 0;
    } else {
      // Airborne airflow dries paper gently
      satDelta -= 0.032;
    }
  }

  // 5. Marangoni Dish-Soap Boost
  const wantsBoost = input.boost && st.soapReserve > 0.02;
  st.isBoosting = wantsBoost;
  let boostSpeedDelta = 0;
  if (st.isBoosting) {
    st.soapReserve = Math.max(0, st.soapReserve - dt * 0.34);
    boostSpeedDelta = 1.18 * profile.boostCaptureFactor;
  }

  // 6. Slingshot timers (draft slingshot + eddy slingshot)
  let slingshotBonus = 0;
  if (st.slingshotTimer > 0) {
    st.slingshotTimer = Math.max(0, st.slingshotTimer - dt);
    slingshotBonus += 0.8;
  }
  if (st.eddySlingshotTimer > 0) {
    st.eddySlingshotTimer = Math.max(0, st.eddySlingshotTimer - dt);
    slingshotBonus += 0.68;
  }

  // 7. Sogginess update & weight penalty
  if (st.vs > 3.2 && flow.wave.splashIntensity < 0.2 && !st.inDebris) {
    satDelta -= 0.014;
  }
  st.saturation = clamp(st.saturation + satDelta * dt, 0, 1);
  if (st.saturation >= 1.0) {
    st.respawnTimer = 1.1;
    st.respawnReason = 'swamped';
    st.calloutText = 'SWAMPED! UNFOLDING...';
    st.calloutTimer = 1.15;
    st.vs *= 0.25;
    return;
  }

  const effectiveMassFactor = 1.0 + st.saturation * 0.65;

  // 8. Longitudinal speed coupling (grounded paper-boat pacing, ~35–40% slower)
  const dragSpeedOffset = (0.36 - profile.frontalDragCoeff) * 1.98;
  const slopeGravityBonus = Math.max(0, frame.slope) * 6.6;
  const shallowPenalty =
    st.t > 0.45 ? (st.t - 0.45) * 1.52 * (1 - profile.hydroplaneLift * 0.78) : 0;
  const turningDrag = st.yaw * st.yaw * (1.5 - profile.lateralGrip * 0.3);
  const trimBonus = st.finished ? -1.15 : trim * 0.48;
  const windBonus = flow.windPush * profile.sailThrustFactor;
  const draftBonus = st.draftFactor * 0.7;
  const wetDragPenalty = st.saturation * 0.42;

  let targetVs = Math.max(
    0.58,
    (flow.baseSpeed +
      slopeGravityBonus +
      dragSpeedOffset +
      windBonus +
      trimBonus +
      draftBonus +
      zoneSpeedDelta +
      boostSpeedDelta +
      slingshotBonus -
      shallowPenalty -
      turningDrag -
      wetDragPenalty) *
      paceMultiplier
  );

  // Active 0.5s debris snag slowdown
  if (st.debrisSnagTimer > 0) {
    st.inDebris = true;
    const snagSlowMul = 0.5 + profile.debrisPlowPower * 0.14;
    targetVs = Math.max(0.5, targetVs * snagSlowMul);
  }

  const accelRate = (targetVs > st.vs ? 1.95 : st.debrisSnagTimer > 0 ? 4.8 : 2.3) / (0.88 + effectiveMassFactor * 0.16);
  st.vs += (targetVs - st.vs) * (1 - Math.exp(-accelRate * dt));

  if (st.s >= finishS + 14) {
    st.vs *= Math.exp(-3.5 * dt);
  }

  // 9. Lateral velocity: steering + centrifugal drift + downspout/eddy shove
  const centrifugalPush = -frame.curvature * st.vs * st.vs * (0.16 - profile.lateralGrip * 0.03);
  const desiredVt = st.vs * Math.sin(st.yaw) + centrifugalPush + extraLateralPush;
  const keelResponse = 5.8 + profile.lateralGrip * 1.6;
  st.vt += (desiredVt - st.vt) * (1 - Math.exp(-keelResponse * dt));

  // 10. Integrate spline coordinates
  st.s = clamp(st.s + st.vs * Math.cos(st.yaw) * dt, 0, trackLength - 1.5);
  st.t += (st.vt / frame.halfWidth) * dt;

  // 11. Gutter boundary collisions (concrete curb vs street crown)
  if (st.t < -0.92) {
    st.t = -0.92;
    st.vt = Math.max(0.24, Math.abs(st.vt) * 0.45);
    st.vs = Math.max(0.85, st.vs * 0.93);
    st.yaw = Math.max(st.yaw * 0.35, -0.05);
    st.curbImpactFlash = 1.0;
    st.saturation = clamp(st.saturation + 0.015 * profile.absorptionRate, 0, 1);
  }
  if (st.t > 0.92) {
    st.t = 0.92;
    st.vt = -Math.max(0.18, Math.abs(st.vt) * 0.38);
    st.vs = Math.max(0.85, st.vs * 0.95);
    st.yaw = Math.min(st.yaw * 0.4, 0.05);
  }

  // 12. Pitch & buoyancy bobbing
  if (st.airborneHeight > 0.002) {
    st.bobOffset = st.airborneHeight;
    const targetPitch = clamp(st.vz * 1.2, -0.22, 0.3);
    st.pitch += (targetPitch - st.pitch) * (1 - Math.exp(-10.0 * dt));
  } else {
    const wetSink = -st.saturation * 0.0038;
    const bob =
      wetSink +
      flow.wave.waveHeight * 0.6 +
      Math.sin(st.elapsedTime * 6.8 + st.s * 1.25) * 0.0022 +
      Math.cos(st.elapsedTime * 4.1 - st.s * 0.6) * 0.0014;
    st.bobOffset = bob;
    const targetPitch =
      Math.sin(st.elapsedTime * 5.0 + st.s * 0.8) * 0.032 +
      trim * 0.05 +
      (st.isBoosting ? 0.08 : 0);
    st.pitch += (targetPitch - st.pitch) * (1 - Math.exp(-8.5 * dt));
  }

  // 13. Finish line crossing
  if (!st.finished && st.s >= finishS) {
    st.finished = true;
    st.finishTime = st.elapsedTime;
  }
}
