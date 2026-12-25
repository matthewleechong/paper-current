export interface StreetcarVisualState {
  id: string;
  s: number;
  /** +1 moving downstream along track, -1 moving oncoming. */
  forwardDir: 1 | -1;
  speed: number;
}

export interface BowWaveSample {
  waveHeight: number;
  surfPush: number;
  splashIntensity: number;
  chopRoll: number;
}

interface StreetcarSchedule {
  id: string;
  firstSpawnS: number;
  periodSec: number;
  phaseSec: number;
  speed: number;
  forwardDir: 1 | -1;
}

const STREETCAR_SCHEDULES: StreetcarSchedule[] = [
  { id: 'ttc-501-down-1', firstSpawnS: -40, periodSec: 26, phaseSec: 2.5, speed: 14.5, forwardDir: 1 },
  { id: 'ttc-501-up-1', firstSpawnS: 495, periodSec: 26, phaseSec: 11.0, speed: 13.5, forwardDir: -1 },
  { id: 'ttc-501-down-2', firstSpawnS: -40, periodSec: 26, phaseSec: 17.5, speed: 16.0, forwardDir: 1 },
];

export function evaluateStreetcars(elapsedTime: number, trackLength: number): StreetcarVisualState[] {
  const active: StreetcarVisualState[] = [];
  for (const sched of STREETCAR_SCHEDULES) {
    const cycleT = (elapsedTime + sched.phaseSec) % sched.periodSec;
    const travel = cycleT * sched.speed;
    const s = sched.forwardDir === 1 ? sched.firstSpawnS + travel : sched.firstSpawnS - travel;
    if (s >= -35 && s <= trackLength + 35) {
      active.push({
        id: sched.id,
        s,
        forwardDir: sched.forwardDir,
        speed: sched.speed,
      });
    }
  }
  return active;
}

/**
 * Evaluates bow-wave ripple height, surfing push, and splash intensity
 * emanating outward from passing TTC streetcars toward the gutter.
 */
export function sampleBowWaveAt(
  s: number,
  t: number,
  elapsedTime: number,
  trackLength: number
): BowWaveSample {
  const cars = evaluateStreetcars(elapsedTime, trackLength);
  let waveHeight = 0;
  let surfPush = 0;
  let splashIntensity = 0;
  let chopRoll = 0;

  // Waves are strongest on the outer traffic bank (t > -0.15)
  const bankFactor = Math.min(1, Math.max(0, (t + 0.35) / 1.15));
  if (bankFactor <= 0.01) {
    return { waveHeight, surfPush, splashIntensity, chopRoll };
  }

  for (const car of cars) {
    // Rolling wake trails slightly behind the streetcar nose
    const wakeCenter = car.s - car.forwardDir * 5.0;
    const dist = s - wakeCenter;
    const span = 18.0;
    if (Math.abs(dist) > span) continue;

    const env = Math.exp(-(dist * dist) / (span * span * 0.24));
    const crest = Math.cos(dist * 0.72) * 0.5 + 0.5;
    const localAmp = env * bankFactor * (0.45 + crest * 0.55);

    waveHeight += localAmp * 0.022;
    surfPush += env * bankFactor * (car.forwardDir === 1 ? 1.55 : 0.85) * crest;
    splashIntensity += localAmp * (car.forwardDir === -1 ? 1.15 : 0.82);
    chopRoll += Math.sin(dist * 1.1 + elapsedTime * 5.0) * env * bankFactor * 0.16;
  }

  return {
    waveHeight,
    surfPush: Math.min(surfPush, 1.9),
    splashIntensity: Math.min(splashIntensity, 1.4),
    chopRoll,
  };
}

/**
 * Returns 0..1 alert intensity when a TTC streetcar bow wave is approaching
 * the player's longitudinal position.
 */
export function computeIncomingWaveAlert(
  playerS: number,
  elapsedTime: number,
  trackLength: number
): number {
  const cars = evaluateStreetcars(elapsedTime, trackLength);
  let best = 0;
  for (const car of cars) {
    const dist = car.forwardDir === 1 ? playerS - car.s : car.s - playerS;
    if (dist > -10 && dist < 34) {
      const alert = 1 - Math.abs(dist - 8) / 26;
      if (alert > best) best = alert;
    }
  }
  return Math.max(0, Math.min(1, best));
}
