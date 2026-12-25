export type HazardType =
  | 'soap_slick'
  | 'downspout_jet'
  | 'subway_grate'
  | 'storm_drain'
  | 'debris_cluster'
  | 'eddy_zone'
  | 'low_clearance';

export type DebrisKind = 'maple_leaf' | 'coffee_cup' | 'twig' | 'cigarette_butt';

export interface GutterDebrisItem {
  id: string;
  kind: DebrisKind;
  s: number;
  t: number;
  radiusS: number;
  radiusT: number;
  rotation: number;
  scale: number;
  variant: number;
}

export interface GutterHazard {
  id: string;
  type: HazardType;
  s: number;
  t: number;
  halfLengthS: number;
  halfWidthT: number;
  intensity: number;
  /** Signed turn/push direction (+1 right / clockwise, -1 left / counter-clockwise). */
  direction?: number;
  /** Max boat vertical height (airborneHeight + clearanceHeight) that passes underneath. */
  clearanceM?: number;
}

export interface TrackSector {
  id: number;
  name: string;
  subtitle: string;
  startS: number;
  endS: number;
}

export function queryHazardsAt(
  hazards: readonly GutterHazard[],
  s: number,
  t: number,
  padS = 0,
  padT = 0
): GutterHazard[] {
  const hits: GutterHazard[] = [];
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i];
    if (s < h.s - h.halfLengthS - padS) {
      // Hazards are sorted by s, but large zones could overlap earlier centers
      if (h.s - s > 20) break;
      continue;
    }
    if (s > h.s + h.halfLengthS + padS) {
      continue;
    }
    if (Math.abs(t - h.t) <= h.halfWidthT + padT) {
      hits.push(h);
    }
  }
  return hits;
}

export function getSectorAt(sectors: readonly TrackSector[], s: number): TrackSector {
  for (let i = 0; i < sectors.length; i++) {
    const sec = sectors[i];
    if (s >= sec.startS && s <= sec.endS) {
      return sec;
    }
  }
  return s < sectors[0].startS ? sectors[0] : sectors[sectors.length - 1];
}

function seededRand(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Generates deterministic urban Toronto gutter debris items (wet maple leaves,
 * crumpled Tim Hortons-style coffee cups, twigs, and cigarette butts) scattered
 * across the playable gutter channel so visuals and 0.5s snag hitboxes match 1:1.
 */
export function generateGutterDebris(
  trackLength: number,
  hazards: readonly GutterHazard[]
): GutterDebrisItem[] {
  const rand = seededRand(416647);
  const items: GutterDebrisItem[] = [];
  const kinds: DebrisKind[] = ['maple_leaf', 'coffee_cup', 'twig', 'maple_leaf', 'cigarette_butt', 'maple_leaf'];

  const isInsideDrain = (s: number, t: number): boolean => {
    for (const h of hazards) {
      if (h.type === 'storm_drain' && Math.abs(s - h.s) < h.halfLengthS + 1.2 && Math.abs(t - h.t) < h.halfWidthT + 0.16) {
        return true;
      }
    }
    return false;
  };

  // 1. Ambient scattered debris along the whole street gutter
  for (let s = 14; s < trackLength - 18; s += 5.4) {
    const jitterS = s + (rand() - 0.5) * 2.8;
    const t = -0.86 + rand() * 1.62;
    if (isInsideDrain(jitterS, t)) continue;

    const kind = kinds[Math.floor(rand() * kinds.length)];
    const radiusS = kind === 'coffee_cup' ? 0.24 : kind === 'twig' ? 0.22 : kind === 'maple_leaf' ? 0.18 : 0.13;
    const radiusT = kind === 'coffee_cup' ? 0.16 : kind === 'twig' ? 0.16 : kind === 'maple_leaf' ? 0.14 : 0.1;
    items.push({
      id: `deb-${items.length}`,
      kind,
      s: jitterS,
      t,
      radiusS,
      radiusT,
      rotation: rand() * Math.PI * 2,
      scale: 0.85 + rand() * 0.42,
      variant: Math.floor(rand() * 4),
    });
  }

  // 2. Extra dense debris inside designated debris_cluster zones
  for (const h of hazards) {
    if (h.type !== 'debris_cluster') continue;
    const count = 8;
    for (let i = 0; i < count; i++) {
      const ds = (rand() - 0.5) * h.halfLengthS * 1.8;
      const dt = (rand() - 0.5) * h.halfWidthT * 1.7;
      const kind = kinds[Math.floor(rand() * kinds.length)];
      const radiusS = kind === 'coffee_cup' ? 0.24 : kind === 'twig' ? 0.22 : kind === 'maple_leaf' ? 0.18 : 0.13;
      const radiusT = kind === 'coffee_cup' ? 0.16 : kind === 'twig' ? 0.16 : kind === 'maple_leaf' ? 0.14 : 0.1;
      items.push({
        id: `cdeb-${h.id}-${i}`,
        kind,
        s: h.s + ds,
        t: Math.max(-0.88, Math.min(0.88, h.t + dt)),
        radiusS,
        radiusT,
        rotation: rand() * Math.PI * 2,
        scale: 0.9 + rand() * 0.45,
        variant: Math.floor(rand() * 4),
      });
    }
  }

  items.sort((a, b) => a.s - b.s);
  return items;
}
