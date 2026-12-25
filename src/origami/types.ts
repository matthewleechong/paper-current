export interface FoldParams {
  /** 0.0 (blunt/chisel wedge) -> 1.0 (needle-sharp prow). */
  bowPointiness: number;
  /** Controls nose bevel/plow width and front fold reinforcement. */
  bowWedgeAngle: number;
  /** Narrow needle hull -> wide catamaran/skimmer beam. */
  beamWidth: number;
  /** Low sleek gunwales -> tall splash-guard walls. */
  wallHeight: number;
  /** Open cockpit -> partially folded-over bow deck. */
  deckCoverage: number;
  /** Flat hydroplane bottom -> deep V-keel. */
  keelProfile: number;
  /** Tapered tail -> wide cupped/notched jet catcher. */
  sternFlare: number;
  /** Flat deck -> classic tall origami center peak/fin. */
  sailHeight: number;
}

export type PaperStockId =
  | 'newsprint'
  | 'glossy_flyer'
  | 'waxed_bag'
  | 'receipt_paper'
  | 'cardstock';

export interface PaperStock {
  id: PaperStockId;
  name: string;
  shortName: string;
  description: string;
  densityGsm: number;
  stiffness: number;
  porosity: number;
  baseRoughness: number;
  baseColor: number;
  accentColor: number;
}

export type PresetId =
  | 'needle'
  | 'icebreaker'
  | 'skimmer'
  | 'skiff'
  | 'schooner'
  | 'jet_catcher';

export interface BoatPreset {
  id: PresetId;
  name: string;
  tagline: string;
  preferredLine: string;
  params: FoldParams;
  recommendedStock: PaperStockId;
  accentHex: number;
}

export interface BoatBlueprint {
  presetId: PresetId;
  name: string;
  params: FoldParams;
  stockId: PaperStockId;
  accentHex?: number;
}

export interface BoatMeshData {
  positions: Float32Array;
  colors: Float32Array;
  layerCounts: Float32Array;
  lengthM: number;
  widthM: number;
  heightM: number;
  surfaceAreaM2: number;
}

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function clampFoldParams(params: FoldParams): FoldParams {
  return {
    bowPointiness: clamp01(params.bowPointiness),
    bowWedgeAngle: clamp01(params.bowWedgeAngle),
    beamWidth: clamp01(params.beamWidth),
    wallHeight: clamp01(params.wallHeight),
    deckCoverage: clamp01(params.deckCoverage),
    keelProfile: clamp01(params.keelProfile),
    sternFlare: clamp01(params.sternFlare),
    sailHeight: clamp01(params.sailHeight),
  };
}
