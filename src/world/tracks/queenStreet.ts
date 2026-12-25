import type { GutterHazard, TrackSector } from '../hazards';
import { FINISH_S, START_S, TrackSpline, createStarterGutterSpline } from '../trackSpline';

export interface QueenStreetTrack {
  spline: TrackSpline;
  hazards: GutterHazard[];
  sectors: TrackSector[];
}

export function createQueenStreetTrack(): QueenStreetTrack {
  const spline = createStarterGutterSpline();

  const sectors: TrackSector[] = [
    {
      id: 1,
      name: 'Spadina Crossing Chutes',
      subtitle: 'Clean chute vs. downspout jets',
      startS: START_S,
      endS: 115,
    },
    {
      id: 2,
      name: 'Kensington Runoff Bends',
      subtitle: 'Eddy slingshots & leaf-dam shortcuts',
      startS: 115,
      endS: 230,
    },
    {
      id: 3,
      name: 'TTC Streetcar Corridor',
      subtitle: 'Bow waves, grates & low bumper',
      startS: 230,
      endS: 345,
    },
    {
      id: 4,
      name: 'Osgoode Subway Grate Sprint',
      subtitle: 'Warm updraft glides to the finish',
      startS: 345,
      endS: FINISH_S,
    },
  ];

  const hazards: GutterHazard[] = [
    // --- Sector 1: Spadina Crossing Chutes (6 - 115 m) ---
    { id: 's1-soap-1', type: 'soap_slick', s: 26, t: -0.34, halfLengthS: 5.5, halfWidthT: 0.24, intensity: 1.0 },
    { id: 's1-jet-1', type: 'downspout_jet', s: 44, t: -0.68, halfLengthS: 5.5, halfWidthT: 0.3, intensity: 1.0, direction: 1 },
    { id: 's1-debris-1', type: 'debris_cluster', s: 64, t: 0.22, halfLengthS: 6.0, halfWidthT: 0.34, intensity: 0.9 },
    { id: 's1-soap-2', type: 'soap_slick', s: 76, t: 0.26, halfLengthS: 5.0, halfWidthT: 0.25, intensity: 0.95 },
    { id: 's1-eddy-1', type: 'eddy_zone', s: 94, t: -0.45, halfLengthS: 8.5, halfWidthT: 0.36, intensity: 0.9, direction: 1 },
    { id: 's1-drain-1', type: 'storm_drain', s: 108, t: -0.78, halfLengthS: 2.3, halfWidthT: 0.2, intensity: 1.0 },

    // --- Sector 2: Kensington Runoff Bends (115 - 230 m) ---
    { id: 's2-jet-1', type: 'downspout_jet', s: 128, t: -0.65, halfLengthS: 5.5, halfWidthT: 0.28, intensity: 1.05, direction: 1 },
    { id: 's2-debris-1', type: 'debris_cluster', s: 146, t: -0.28, halfLengthS: 7.5, halfWidthT: 0.34, intensity: 1.1 },
    { id: 's2-soap-1', type: 'soap_slick', s: 162, t: -0.25, halfLengthS: 5.5, halfWidthT: 0.25, intensity: 1.0 },
    { id: 's2-eddy-1', type: 'eddy_zone', s: 176, t: 0.35, halfLengthS: 9.5, halfWidthT: 0.38, intensity: 1.0, direction: -1 },
    { id: 's2-debris-2', type: 'debris_cluster', s: 196, t: -0.52, halfLengthS: 6.5, halfWidthT: 0.32, intensity: 1.05 },
    { id: 's2-vent-1', type: 'subway_grate', s: 208, t: 0.42, halfLengthS: 5.2, halfWidthT: 0.28, intensity: 1.0 },
    { id: 's2-drain-1', type: 'storm_drain', s: 217, t: 0.42, halfLengthS: 2.2, halfWidthT: 0.2, intensity: 1.0 },

    // --- Sector 3: TTC Streetcar Corridor (230 - 345 m) ---
    { id: 's3-soap-1', type: 'soap_slick', s: 240, t: -0.36, halfLengthS: 5.8, halfWidthT: 0.26, intensity: 1.0 },
    { id: 's3-low-1', type: 'low_clearance', s: 262, t: 0.5, halfLengthS: 2.2, halfWidthT: 0.38, intensity: 1.0, clearanceM: 0.036 },
    { id: 's3-jet-1', type: 'downspout_jet', s: 278, t: -0.68, halfLengthS: 6.0, halfWidthT: 0.3, intensity: 1.1, direction: 1 },
    { id: 's3-drain-1', type: 'storm_drain', s: 298, t: -0.45, halfLengthS: 2.4, halfWidthT: 0.22, intensity: 1.0 },
    { id: 's3-debris-1', type: 'debris_cluster', s: 312, t: 0.16, halfLengthS: 7.0, halfWidthT: 0.32, intensity: 1.0 },
    { id: 's3-soap-2', type: 'soap_slick', s: 326, t: 0.38, halfLengthS: 5.5, halfWidthT: 0.26, intensity: 1.0 },
    { id: 's3-eddy-1', type: 'eddy_zone', s: 338, t: -0.4, halfLengthS: 8.0, halfWidthT: 0.34, intensity: 0.95, direction: 1 },

    // --- Sector 4: Osgoode Subway Grate Sprint (345 - 446 m) ---
    { id: 's4-vent-1', type: 'subway_grate', s: 356, t: -0.25, halfLengthS: 5.5, halfWidthT: 0.32, intensity: 1.15 },
    { id: 's4-drain-1', type: 'storm_drain', s: 366, t: -0.28, halfLengthS: 2.4, halfWidthT: 0.24, intensity: 1.0 },
    { id: 's4-jet-1', type: 'downspout_jet', s: 382, t: -0.68, halfLengthS: 6.0, halfWidthT: 0.32, intensity: 1.15, direction: 1 },
    { id: 's4-soap-1', type: 'soap_slick', s: 396, t: 0.08, halfLengthS: 6.2, halfWidthT: 0.3, intensity: 1.05 },
    { id: 's4-vent-2', type: 'subway_grate', s: 410, t: 0.38, halfLengthS: 5.6, halfWidthT: 0.3, intensity: 1.2 },
    { id: 's4-drain-2', type: 'storm_drain', s: 421, t: 0.38, halfLengthS: 2.4, halfWidthT: 0.22, intensity: 1.0 },
    { id: 's4-debris-1', type: 'debris_cluster', s: 418, t: -0.48, halfLengthS: 5.5, halfWidthT: 0.28, intensity: 0.9 },
    { id: 's4-soap-2', type: 'soap_slick', s: 432, t: -0.18, halfLengthS: 5.0, halfWidthT: 0.32, intensity: 1.0 },
  ];

  hazards.sort((a, b) => a.s - b.s);
  return { spline, hazards, sectors };
}
