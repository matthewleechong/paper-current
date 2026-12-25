import { sampleBowWaveAt, type BowWaveSample } from '../sim/events';
import type { GutterHazard } from './hazards';
import { queryHazardsAt } from './hazards';

export interface WaterFlowSample {
  baseSpeed: number;
  windPush: number;
  eddySwirl: number;
  eddyDirection: number;
  wave: BowWaveSample;
  hazards: GutterHazard[];
}

/**
 * Longitudinal water speed profile across the gutter width.
 * Main fast drainage chute sits near t = -0.35.
 */
export function localFlowSpeed(t: number, slope: number): number {
  const baseFlow = 2.25 + Math.max(0, slope) * 17.2;
  const chuteDist = (t + 0.35) / 0.75;
  const chuteBonus = Math.exp(-chuteDist * chuteDist) * 0.72;
  const curbDrag = t < -0.78 ? ((Math.abs(t) - 0.78) / 0.22) * 0.78 : 0;
  const crownDrag = t > 0.45 ? ((t - 0.45) / 0.55) * 1.15 : 0;
  return Math.max(1.12, baseFlow + chuteBonus - curbDrag - crownDrag);
}

/**
 * Unified water flow, wind gust, hazard overlap, and TTC bow wave query.
 */
export function sampleWaterFlow(
  s: number,
  t: number,
  slope: number,
  elapsedTime: number,
  trackLength: number,
  hazards: readonly GutterHazard[]
): WaterFlowSample {
  const baseSpeed = localFlowSpeed(t, slope);
  const hits = queryHazardsAt(hazards, s, t);

  // Subtle rhythmic Toronto alley wind gusts for Tall-Sail Schooners
  const windPush =
    Math.max(0, Math.sin(elapsedTime * 0.7 + s * 0.045) * 0.5 + 0.35) * 0.45;

  let eddySwirl = 0;
  let eddyDirection = 0;
  for (const h of hits) {
    if (h.type === 'eddy_zone') {
      eddySwirl = Math.max(eddySwirl, h.intensity);
      eddyDirection = h.direction ?? 1;
    }
  }

  const wave = sampleBowWaveAt(s, t, elapsedTime, trackLength);
  return { baseSpeed, windPush, eddySwirl, eddyDirection, wave, hazards: hits };
}
