import { PAPER_STOCKS } from '../origami/paperStocks';
import { BOAT_PRESETS, BOAT_PRESET_LIST } from '../origami/presets';
import type { BoatBlueprint, PaperStockId, PresetId } from '../origami/types';
import { analyzeHull, type BoatPhysicsProfile } from '../physics/hullAnalyzer';
import { stepBoatHydrodynamics, type RacerDynamicState } from '../physics/hydrodynamics';
import {
  generateGutterDebris,
  getSectorAt,
  type GutterDebrisItem,
  type GutterHazard,
  type TrackSector,
} from '../world/hazards';
import { FINISH_S, GUTTER_HALF_WIDTH, START_S, TrackSpline } from '../world/trackSpline';
import { createQueenStreetTrack, type QueenStreetTrack } from '../world/tracks/queenStreet';
import { computeAiControl } from './aiController';
import {
  computeIncomingWaveAlert,
  evaluateStreetcars,
  type StreetcarVisualState,
} from './events';

export { localFlowSpeed } from '../world/flowField';

export const FIXED_DT = 1 / 60;

export type RacePhase = 'menu' | 'countdown' | 'racing' | 'finished';

export interface PlayerInput {
  /** -1 = left (toward concrete curb), +1 = right (toward street crown). */
  steer: number;
  /** +1 = forward lean (W/Up), -1 = drag brake (S/Down). */
  trim: number;
  /** True when Space/Shift held for Marangoni dish-soap boost. */
  boost?: boolean;
  resetRequested: boolean;
}

export interface BoatState extends RacerDynamicState {
  id: string;
  name: string;
  isPlayer: boolean;
  presetId: PresetId;
  stockId: PaperStockId;
  accentHex: number;
  rank: number;
  blueprint: BoatBlueprint;
  profile: BoatPhysicsProfile;
}

export interface RaceSnapshot {
  phase: RacePhase;
  countdownTimer: number;
  elapsedTime: number;
  player: BoatState;
  boats: BoatState[];
  streetcars: StreetcarVisualState[];
  incomingWaveAlert: number;
  activeSector: TrackSector;
}

interface InternalRacer {
  state: BoatState;
  aiSeed: number;
}

const RIVAL_CALLSIGNS: Record<PresetId, string> = {
  needle: 'Queen W. Needle',
  icebreaker: 'Spadina Breaker',
  skimmer: 'Kensington Cat',
  skiff: 'Harbour Skiff',
  schooner: 'Osgoode Flyer',
  jet_catcher: 'Dundas Jet',
};

function lerp(a: number, b: number, alpha: number): number {
  return a + (b - a) * alpha;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function makeBlueprint(presetId: PresetId, stockId?: PaperStockId, name?: string): BoatBlueprint {
  const preset = BOAT_PRESETS[presetId];
  return {
    presetId,
    name: name ?? preset.name,
    params: { ...preset.params },
    stockId: stockId ?? preset.recommendedStock,
    accentHex: preset.accentHex,
  };
}

function createRacerState(
  id: string,
  name: string,
  isPlayer: boolean,
  blueprint: BoatBlueprint,
  startS: number,
  startT: number
): BoatState {
  const stock = PAPER_STOCKS[blueprint.stockId];
  const profile = analyzeHull(blueprint.params, stock);
  return {
    id,
    name,
    isPlayer,
    presetId: blueprint.presetId,
    stockId: blueprint.stockId,
    accentHex: blueprint.accentHex ?? BOAT_PRESETS[blueprint.presetId].accentHex,
    rank: 1,
    blueprint: { ...blueprint, params: { ...blueprint.params } },
    profile,
    s: startS,
    t: startT,
    vs: 0.4,
    vt: 0,
    vz: 0,
    airborneHeight: 0,
    yaw: 0,
    roll: 0,
    pitch: 0,
    bobOffset: 0,
    saturation: 0,
    soapReserve: 0.25, // Start with a splash of dish soap so players can test boost right away
    isBoosting: false,
    draftFactor: 0,
    draftCharge: 0,
    slingshotTimer: 0,
    eddyCharge: 0,
    eddySlingshotTimer: 0,
    onSubwayGrate: false,
    inDownspoutJet: false,
    inDebris: false,
    debrisSnagTimer: 0,
    debrisCooldown: 0,
    surfingWave: false,
    respawnTimer: 0,
    respawnReason: 'none',
    calloutText: '',
    calloutTimer: 0,
    curbImpactFlash: 0,
    collisionFlash: 0,
    elapsedTime: 0,
    finished: false,
    finishTime: null,
  };
}

function cloneBoatState(s: BoatState): BoatState {
  return { ...s };
}

function interpolateBoatState(a: BoatState, b: BoatState, alpha: number): BoatState {
  const k = clamp(alpha, 0, 1);
  return {
    ...b,
    s: lerp(a.s, b.s, k),
    t: lerp(a.t, b.t, k),
    vs: lerp(a.vs, b.vs, k),
    vt: lerp(a.vt, b.vt, k),
    vz: lerp(a.vz, b.vz, k),
    airborneHeight: lerp(a.airborneHeight, b.airborneHeight, k),
    yaw: lerp(a.yaw, b.yaw, k),
    roll: lerp(a.roll, b.roll, k),
    pitch: lerp(a.pitch, b.pitch, k),
    bobOffset: lerp(a.bobOffset, b.bobOffset, k),
    saturation: lerp(a.saturation, b.saturation, k),
    soapReserve: lerp(a.soapReserve, b.soapReserve, k),
    draftFactor: lerp(a.draftFactor, b.draftFactor, k),
    draftCharge: lerp(a.draftCharge, b.draftCharge, k),
    curbImpactFlash: lerp(a.curbImpactFlash, b.curbImpactFlash, k),
    collisionFlash: lerp(a.collisionFlash, b.collisionFlash, k),
    elapsedTime: lerp(a.elapsedTime, b.elapsedTime, k),
  };
}

export function createInitialBoatState(): BoatState {
  return createRacerState('player', 'You', true, makeBlueprint('needle'), START_S, -0.35);
}

/**
 * Resolves physical boat-to-boat collisions (position separation, mass-weighted
 * lateral & longitudinal momentum transfer, and roll/splash knockback).
 */
export function resolveBoatCollisions(boats: BoatState[]): void {
  const n = boats.length;
  for (let i = 0; i < n; i++) {
    const a = boats[i];
    if (a.respawnTimer > 0) continue;
    for (let j = i + 1; j < n; j++) {
      const b = boats[j];
      if (b.respawnTimer > 0) continue;
      if (Math.abs(a.airborneHeight - b.airborneHeight) > 0.025) continue;

      const ds = b.s - a.s;
      const dtM = (b.t - a.t) * GUTTER_HALF_WIDTH;
      const rx = 0.092;
      const ry = (a.profile.hullWidth + b.profile.hullWidth) * 0.56 + 0.02;

      const nx = ds / rx;
      const ny = dtM / ry;
      const distSq = nx * nx + ny * ny;
      if (distSq >= 1.0) continue;

      const dist = Math.sqrt(Math.max(distSq, 1e-6));
      const ux = distSq > 1e-6 ? nx / dist : 0;
      const uy = distSq > 1e-6 ? ny / dist : 1;
      const overlap = 1 - dist;

      const massA = a.profile.massKg * (1 + a.saturation * 0.65);
      const massB = b.profile.massKg * (1 + b.saturation * 0.65);
      const invMassA = 1 / Math.max(0.001, massA);
      const invMassB = 1 / Math.max(0.001, massB);
      const invSum = invMassA + invMassB;

      // Separate positions proportionally to inverse mass
      const sepS = ux * overlap * rx * 0.65;
      const sepT = (uy * overlap * ry * 0.85) / GUTTER_HALF_WIDTH;
      a.s -= sepS * (invMassA / invSum);
      b.s += sepS * (invMassB / invSum);
      a.t = clamp(a.t - sepT * (invMassA / invSum), -0.92, 0.92);
      b.t = clamp(b.t + sepT * (invMassB / invSum), -0.92, 0.92);

      // Relative velocity impulse transfer
      const rvs = b.vs - a.vs;
      const rvt = b.vt - a.vt;
      const velAlongNormal = rvs * ux + rvt * uy;
      if (velAlongNormal < 0.08) {
        const restitution = 0.62;
        const plowEdge = (a.profile.debrisPlowPower - b.profile.debrisPlowPower) * 0.14;
        const impulse = Math.max(0.26, -(1 + restitution) * velAlongNormal) / invSum;

        a.vs -= impulse * ux * invMassA * 0.55;
        b.vs += impulse * ux * invMassB * 0.55;
        a.vt -= impulse * uy * invMassA * (0.95 - plowEdge);
        b.vt += impulse * uy * invMassB * (0.95 + plowEdge);

        // Kick roll, splash & visual impact flash
        const shoveRoll = clamp(uy * 0.28, -0.32, 0.32);
        a.roll -= shoveRoll * (invMassA / invSum) * 1.4;
        b.roll += shoveRoll * (invMassB / invSum) * 1.4;
        a.collisionFlash = 1.0;
        b.collisionFlash = 1.0;
        a.saturation = clamp(a.saturation + 0.012 * a.profile.absorptionRate, 0, 1);
        b.saturation = clamp(b.saturation + 0.012 * b.profile.absorptionRate, 0, 1);
      }
    }
  }
}

/**
 * Updates hydro-drafting (V-wake slipstream) and triggers slingshot overtakes
 * when boats build draft behind a leader and pull out laterally.
 */
export function updateSlipstreamDrafting(boats: BoatState[], dt: number): void {
  for (const follower of boats) {
    if (follower.respawnTimer > 0) {
      follower.draftFactor = 0;
      follower.draftCharge = Math.max(0, follower.draftCharge - dt * 1.5);
      continue;
    }

    let bestDraft = 0;
    for (const leader of boats) {
      if (leader.id === follower.id || leader.respawnTimer > 0) continue;
      const ds = leader.s - follower.s;
      if (ds < 0.08 || ds > 2.35) continue;

      // Smooth V-wake cone widening behind the leader
      const wakeHalfWidthM = 0.048 + ds * 0.068;
      const latDistM = Math.abs(follower.t - leader.t) * GUTTER_HALF_WIDTH;
      if (latDistM > wakeHalfWidthM) continue;

      const latQuality = 1 - latDistM / wakeHalfWidthM;
      const distQuality = ds < 0.45 ? 1.0 : Math.max(0.25, 1 - (ds - 0.45) / 1.9);
      const strength = latQuality * distQuality;
      if (strength > bestDraft) {
        bestDraft = strength;
      }
    }

    const wasDrafting = follower.draftCharge >= 0.42;
    follower.draftFactor = bestDraft;

    if (bestDraft > 0.14) {
      follower.draftCharge = Math.min(1.0, follower.draftCharge + dt * (0.45 + bestDraft * 0.72));
      if (follower.draftCharge >= 0.96 && follower.slingshotTimer <= 0) {
        follower.slingshotTimer = 0.85;
        follower.draftCharge = 0;
        follower.calloutText = 'SLIPSTREAM SLINGSHOT!';
        follower.calloutTimer = 0.95;
      }
    } else {
      if (wasDrafting && follower.slingshotTimer <= 0) {
        follower.slingshotTimer = 0.85;
        follower.draftCharge = 0;
        follower.calloutText = 'SLINGSHOT OVERTAKE!';
        follower.calloutTimer = 0.95;
      } else {
        follower.draftCharge = Math.max(0, follower.draftCharge - dt * 0.75);
      }
    }
  }
}

export class RaceSimulation {
  public readonly spline: TrackSpline;
  public readonly hazards: GutterHazard[];
  public readonly debrisItems: GutterDebrisItem[];
  public readonly sectors: TrackSector[];

  private phase: RacePhase = 'racing';
  private countdownTimer = 0;
  private raceClock = 0;
  private playerBlueprint: BoatBlueprint;
  private racers: InternalRacer[] = [];
  private prevBoats: BoatState[] = [];
  private accumulator = 0;

  constructor(source: TrackSpline | QueenStreetTrack) {
    if ('spline' in source) {
      this.spline = source.spline;
      this.hazards = source.hazards;
      this.sectors = source.sectors;
    } else {
      const fullTrack = createQueenStreetTrack();
      this.spline = source;
      this.hazards = fullTrack.hazards;
      this.sectors = fullTrack.sectors;
    }
    this.debrisItems = generateGutterDebris(this.spline.totalLength, this.hazards);
    this.playerBlueprint = makeBlueprint('needle');
    this.spawnGrid();
  }

  public getPhase(): RacePhase {
    return this.phase;
  }

  public configureRace(playerBlueprint: BoatBlueprint): void {
    this.playerBlueprint = {
      ...playerBlueprint,
      params: { ...playerBlueprint.params },
    };
    this.spawnGrid();
    this.phase = 'menu';
    this.countdownTimer = 0;
  }

  public enterMenu(): void {
    this.phase = 'menu';
    this.countdownTimer = 0;
    this.spawnGrid();
  }

  public startCountdown(seconds = 3.0): void {
    this.spawnGrid();
    this.phase = 'countdown';
    this.countdownTimer = seconds;
  }

  public reset(): void {
    this.spawnGrid();
    this.phase = 'racing';
    this.countdownTimer = 0;
  }

  private spawnGrid(): void {
    const startSlots: Array<{ s: number; t: number }> = [
      { s: START_S, t: -0.35 },
      { s: START_S + 0.35, t: 0.08 },
      { s: START_S + 0.2, t: -0.64 },
      { s: START_S + 0.65, t: -0.25 },
      { s: START_S + 0.52, t: 0.44 },
      { s: START_S + 0.88, t: 0.16 },
    ];

    const player = createRacerState(
      'player',
      this.playerBlueprint.name,
      true,
      this.playerBlueprint,
      startSlots[0].s,
      startSlots[0].t
    );

    const rivalPresets = BOAT_PRESET_LIST.filter((p) => p.id !== this.playerBlueprint.presetId);
    const racers: InternalRacer[] = [{ state: player, aiSeed: 0 }];

    for (let i = 0; i < 5; i++) {
      const preset = rivalPresets[i % rivalPresets.length];
      const slot = startSlots[i + 1];
      const bp = makeBlueprint(preset.id, preset.recommendedStock, RIVAL_CALLSIGNS[preset.id]);
      racers.push({
        state: createRacerState(`ai-${i + 1}`, bp.name, false, bp, slot.s, slot.t),
        aiSeed: i + 1,
      });
    }

    this.racers = racers;
    this.raceClock = 0;
    this.accumulator = 0;
    this.updateRanks();
    this.prevBoats = this.racers.map((r) => cloneBoatState(r.state));
  }

  private updateRanks(): void {
    const sorted = [...this.racers].sort((a, b) => {
      if (a.state.finished && b.state.finished) {
        return (a.state.finishTime ?? 0) - (b.state.finishTime ?? 0);
      }
      if (a.state.finished) return -1;
      if (b.state.finished) return 1;
      return b.state.s - a.state.s;
    });
    for (let i = 0; i < sorted.length; i++) {
      sorted[i].state.rank = i + 1;
    }
  }

  public getState(): BoatState {
    return cloneBoatState(this.racers[0].state);
  }

  public getRaceSnapshot(alpha = 1): RaceSnapshot {
    const k = clamp(alpha, 0, 1);
    const boats = this.racers.map((r, i) =>
      interpolateBoatState(this.prevBoats[i] ?? r.state, r.state, k)
    );
    const player = boats[0];
    return {
      phase: this.phase,
      countdownTimer: this.countdownTimer,
      elapsedTime: this.raceClock,
      player,
      boats,
      streetcars: evaluateStreetcars(this.raceClock, this.spline.totalLength),
      incomingWaveAlert: computeIncomingWaveAlert(player.s, this.raceClock, this.spline.totalLength),
      activeSector: getSectorAt(this.sectors, player.s),
    };
  }

  public step(input: PlayerInput, dt = FIXED_DT): BoatState {
    if (input.resetRequested) {
      this.reset();
      return this.getState();
    }

    this.prevBoats = this.racers.map((r) => cloneBoatState(r.state));

    if (this.phase === 'menu') {
      // Gentle idle bobbing in the rainy gutter while browsing boats
      this.raceClock += dt;
      for (const r of this.racers) {
        r.state.elapsedTime += dt;
        r.state.bobOffset = Math.sin(this.raceClock * 4.5 + r.aiSeed) * 0.002;
        r.state.pitch = Math.sin(this.raceClock * 3.1 + r.aiSeed) * 0.025;
        r.state.roll = Math.cos(this.raceClock * 2.4 + r.aiSeed) * 0.03;
      }
      return this.getState();
    }

    if (this.phase === 'countdown') {
      this.countdownTimer = Math.max(0, this.countdownTimer - dt);
      for (const r of this.racers) {
        r.state.elapsedTime = 0;
        r.state.bobOffset = Math.sin(this.countdownTimer * 6.5 + r.aiSeed) * 0.0025;
        r.state.pitch = Math.cos(this.countdownTimer * 4.2 + r.aiSeed) * 0.03;
      }
      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
      }
      return this.getState();
    }

    this.raceClock += dt;
    const allStates = this.racers.map((r) => r.state);
    const playerS = allStates[0].s;

    // 1. Update slipstream / hydro-drafting before stepping physics
    updateSlipstreamDrafting(allStates, dt);

    // 2. Step hydrodynamics for player and all archetype-aware AI rivals
    for (const r of this.racers) {
      const frame = this.spline.sampleAt(r.state.s);
      if (r.state.isPlayer) {
        stepBoatHydrodynamics(
          r.state,
          r.state.profile,
          frame,
          this.spline.totalLength,
          FINISH_S,
          this.hazards,
          { steer: input.steer, trim: input.trim, boost: Boolean(input.boost) },
          dt,
          1.0,
          this.debrisItems
        );
      } else {
        const aiViews = this.racers.map((x) => ({
          id: x.state.id,
          s: x.state.s,
          t: x.state.t,
          vs: x.state.vs,
          saturation: x.state.saturation,
          soapReserve: x.state.soapReserve,
          airborneHeight: x.state.airborneHeight,
          draftCharge: x.state.draftCharge,
          draftFactor: x.state.draftFactor,
          profile: x.state.profile,
          aiSeed: x.aiSeed,
        }));
        const selfView = aiViews.find((v) => v.id === r.state.id)!;
        const aiInput = computeAiControl(selfView, aiViews, this.hazards, this.raceClock);

        // Mild bounded pack compression so rivals keep battles intense
        const gap = r.state.s - playerS;
        let paceMul = 1.0;
        if (gap > 16) paceMul = 0.94;
        else if (gap < -16) paceMul = 1.06;

        stepBoatHydrodynamics(
          r.state,
          r.state.profile,
          frame,
          this.spline.totalLength,
          FINISH_S,
          this.hazards,
          aiInput,
          dt,
          paceMul,
          this.debrisItems
        );
      }
    }

    // 3. Resolve physical boat-to-boat bumping & momentum transfer
    resolveBoatCollisions(allStates);

    // 4. Update live standings and transition phase if player finished
    this.updateRanks();
    if (this.phase === 'racing' && this.racers[0].state.finished) {
      this.phase = 'finished';
    }

    return this.getState();
  }

  public advanceFrame(realDt: number, input: PlayerInput): BoatState {
    if (input.resetRequested) {
      this.reset();
      return this.getState();
    }

    const clampedDt = Math.min(Math.max(realDt, 0), 0.1);
    this.accumulator += clampedDt;

    while (this.accumulator >= FIXED_DT) {
      this.step(input, FIXED_DT);
      this.accumulator -= FIXED_DT;
    }

    return this.getState();
  }

  public getInterpolatedSnapshot(): RaceSnapshot {
    const alpha = this.accumulator / FIXED_DT;
    return this.getRaceSnapshot(alpha);
  }
}
