import { describe, expect, it } from 'vitest';
import {
  FIXED_DT,
  RaceSimulation,
  resolveBoatCollisions,
  updateSlipstreamDrafting,
} from '../raceLoop';
import { PAPER_STOCKS } from '../../origami/paperStocks';
import { BOAT_PRESETS } from '../../origami/presets';
import { analyzeHull } from '../../physics/hullAnalyzer';
import { stepBoatHydrodynamics } from '../../physics/hydrodynamics';
import { FINISH_S, START_S, createStarterGutterSpline } from '../../world/trackSpline';
import { createQueenStreetTrack } from '../../world/tracks/queenStreet';

describe('RaceSimulation', () => {
  it('accelerates downstream from rest with neutral input', () => {
    const spline = createStarterGutterSpline();
    const sim = new RaceSimulation(spline);
    const initial = sim.getState();

    for (let i = 0; i < 120; i++) {
      sim.step({ steer: 0, trim: 0, resetRequested: false }, FIXED_DT);
    }

    const after = sim.getState();
    expect(after.s).toBeGreaterThan(initial.s + 5);
    expect(after.vs).toBeGreaterThan(2.5);
  });

  it('steers left toward curb and stays bounded within [-1, 1]', () => {
    const spline = createStarterGutterSpline();
    const sim = new RaceSimulation(spline);
    let minT = Infinity;

    for (let i = 0; i < 240; i++) {
      const state = sim.step({ steer: -1, trim: 0, resetRequested: false }, FIXED_DT);
      expect(state.t).toBeGreaterThanOrEqual(-1);
      expect(state.t).toBeLessThanOrEqual(1);
      if (state.t < minT) minT = state.t;
    }

    expect(minT).toBeLessThan(-0.7);
  });

  it('steers right toward street crown and stays bounded within [-1, 1]', () => {
    const spline = createStarterGutterSpline();
    const sim = new RaceSimulation(spline);
    let maxT = -Infinity;

    for (let i = 0; i < 240; i++) {
      const state = sim.step({ steer: 1, trim: 0, resetRequested: false }, FIXED_DT);
      expect(state.t).toBeGreaterThanOrEqual(-1);
      expect(state.t).toBeLessThanOrEqual(1);
      if (state.t > maxT) maxT = state.t;
    }

    expect(maxT).toBeGreaterThan(0.5);
  });

  it('marks finished when crossing FINISH_S and resets cleanly', () => {
    const spline = createStarterGutterSpline();
    const sim = new RaceSimulation(spline);

    let state = sim.getState();
    for (let i = 0; i < 60 * 140 && !state.finished; i++) {
      state = sim.step({ steer: 0, trim: 0, resetRequested: false }, FIXED_DT);
    }

    expect(state.finished).toBe(true);
    expect(state.s).toBeGreaterThanOrEqual(FINISH_S);
    expect(state.finishTime).not.toBeNull();

    const resetState = sim.step({ steer: 0, trim: 0, resetRequested: true }, FIXED_DT);
    expect(resetState.s).toBe(START_S);
    expect(resetState.finished).toBe(false);
    expect(resetState.finishTime).toBeNull();
    expect(resetState.elapsedTime).toBe(0);
  });

  it('spawns 6 boats and CPU rivals weave and race downstream', () => {
    const track = createQueenStreetTrack();
    const sim = new RaceSimulation(track);
    const initialSnap = sim.getRaceSnapshot();
    expect(initialSnap.boats).toHaveLength(6);

    const rivalStartT = initialSnap.boats.slice(1).map((b) => b.t);
    for (let i = 0; i < 180; i++) {
      sim.step({ steer: 0, trim: 0, resetRequested: false }, FIXED_DT);
    }
    const laterSnap = sim.getRaceSnapshot();
    let movedLaterally = 0;
    laterSnap.boats.slice(1).forEach((b, i) => {
      expect(b.s).toBeGreaterThan(START_S + 8);
      if (Math.abs(b.t - rivalStartT[i]) > 0.04) movedLaterally++;
    });
    expect(movedLaterally).toBeGreaterThanOrEqual(2);
  });

  it('separates colliding boats and shoves lighter boat harder', () => {
    const sim = new RaceSimulation(createQueenStreetTrack());
    const snap = sim.getRaceSnapshot();
    const heavy = snap.boats[0];
    const light = snap.boats[1];
    heavy.profile = analyzeHull(BOAT_PRESETS.icebreaker.params, PAPER_STOCKS.cardstock);
    light.profile = analyzeHull(BOAT_PRESETS.needle.params, PAPER_STOCKS.receipt_paper);
    heavy.s = 50;
    heavy.t = -0.2;
    heavy.vt = 0.6;
    light.s = 50;
    light.t = -0.17;
    light.vt = -0.4;
    heavy.airborneHeight = 0;
    light.airborneHeight = 0;

    const beforeLightVt = light.vt;
    const beforeHeavyVt = heavy.vt;
    resolveBoatCollisions([heavy, light]);

    expect(light.t).toBeGreaterThan(heavy.t);
    expect(Math.abs(light.vt - beforeLightVt)).toBeGreaterThan(Math.abs(heavy.vt - beforeHeavyVt));
    expect(light.collisionFlash).toBe(1);
  });

  it('builds slipstream draft charge inside a rival V-wake', () => {
    const sim = new RaceSimulation(createQueenStreetTrack());
    const boats = sim.getRaceSnapshot().boats.slice(0, 2);
    const leader = boats[0];
    const follower = boats[1];
    leader.s = 40;
    leader.t = -0.35;
    follower.s = 39.2;
    follower.t = -0.35;
    follower.draftCharge = 0;

    for (let i = 0; i < 30; i++) {
      updateSlipstreamDrafting([leader, follower], FIXED_DT);
    }
    expect(follower.draftFactor).toBeGreaterThan(0.5);
    expect(follower.draftCharge).toBeGreaterThan(0.35);
  });

  it('applies soap boost, subway grate lift/drying, and swamp respawn', () => {
    const track = createQueenStreetTrack();
    const frame = track.spline.sampleAt(356);
    const schoonerProfile = analyzeHull(BOAT_PRESETS.schooner.params, PAPER_STOCKS.newsprint);
    const makeState = () => {
      const s = new RaceSimulation(track).getState();
      s.s = 356;
      s.t = -0.25;
      s.vs = 3.0;
      s.saturation = 0.65;
      s.soapReserve = 0.8;
      return s;
    };

    const boosted = makeState();
    const unboosted = makeState();
    for (let i = 0; i < 30; i++) {
      stepBoatHydrodynamics(boosted, schoonerProfile, frame, track.spline.totalLength, FINISH_S, [], { steer: 0, trim: 0, boost: true }, FIXED_DT);
      stepBoatHydrodynamics(unboosted, schoonerProfile, frame, track.spline.totalLength, FINISH_S, [], { steer: 0, trim: 0, boost: false }, FIXED_DT);
    }
    expect(boosted.vs).toBeGreaterThan(unboosted.vs + 0.5);
    expect(boosted.soapReserve).toBeLessThan(unboosted.soapReserve);

    // Subway grate lifts and dries wet paper
    const ventBoat = makeState();
    const startSat = ventBoat.saturation;
    for (let i = 0; i < 20; i++) {
      stepBoatHydrodynamics(ventBoat, schoonerProfile, frame, track.spline.totalLength, FINISH_S, track.hazards, { steer: 0, trim: 0, boost: false }, FIXED_DT);
    }
    expect(ventBoat.airborneHeight).toBeGreaterThan(0.01);
    expect(ventBoat.saturation).toBeLessThan(startSat);

    // Saturation >= 1.0 triggers swamp respawn
    const swamped = makeState();
    swamped.saturation = 0.9999;
    stepBoatHydrodynamics(swamped, schoonerProfile, frame, track.spline.totalLength, FINISH_S, [], { steer: 0, trim: 0, boost: false }, 0.5);
    expect(swamped.respawnTimer).toBeGreaterThan(0);
    expect(swamped.respawnReason).toBe('swamped');
  });

  it('triggers a 0.5s snag slowdown when hitting realistic gutter debris', () => {
    const track = createQueenStreetTrack();
    const frame = track.spline.sampleAt(50);
    const profile = analyzeHull(BOAT_PRESETS.needle.params, PAPER_STOCKS.newsprint);
    const debris = [
      {
        id: 'test-cup',
        kind: 'coffee_cup' as const,
        s: 50,
        t: -0.35,
        radiusS: 0.24,
        radiusT: 0.16,
        rotation: 0,
        scale: 1,
        variant: 0,
      },
    ];

    const snagBoat = new RaceSimulation(track).getState();
    snagBoat.s = 50;
    snagBoat.t = -0.35;
    snagBoat.vs = 3.0;
    const cleanBoat = { ...snagBoat };

    stepBoatHydrodynamics(snagBoat, profile, frame, track.spline.totalLength, FINISH_S, [], { steer: 0, trim: 0, boost: false }, FIXED_DT, 1.0, debris);
    stepBoatHydrodynamics(cleanBoat, profile, frame, track.spline.totalLength, FINISH_S, [], { steer: 0, trim: 0, boost: false }, FIXED_DT, 1.0, []);

    expect(snagBoat.debrisSnagTimer).toBeCloseTo(0.5, 4);
    expect(snagBoat.vs).toBeLessThan(cleanBoat.vs * 0.78);
    expect(snagBoat.collisionFlash).toBeGreaterThan(0.5);
  });
});
