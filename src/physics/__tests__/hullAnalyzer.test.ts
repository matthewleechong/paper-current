import { describe, expect, it } from 'vitest';
import { generateOrigamiMesh } from '../../origami/foldSolver';
import { PAPER_STOCK_LIST, PAPER_STOCKS } from '../../origami/paperStocks';
import { BOAT_PRESET_LIST, BOAT_PRESETS } from '../../origami/presets';
import { analyzeHull, computeStatBars } from '../hullAnalyzer';

describe('Origami foldSolver & hullAnalyzer', () => {
  it('generates valid micro-scale non-NaN meshes for all 6 presets x 5 paper stocks', () => {
    for (const preset of BOAT_PRESET_LIST) {
      for (const stock of PAPER_STOCK_LIST) {
        const mesh = generateOrigamiMesh(preset.params, stock, preset.accentHex);
        expect(mesh.positions.length).toBeGreaterThan(0);
        expect(mesh.positions.length % 9).toBe(0);
        expect(mesh.surfaceAreaM2).toBeGreaterThan(0);
        expect(mesh.lengthM).toBeGreaterThan(0.04);
        expect(mesh.lengthM).toBeLessThan(0.12);
        expect(mesh.widthM).toBeGreaterThan(0.015);
        expect(mesh.widthM).toBeLessThan(0.08);
        for (let i = 0; i < mesh.positions.length; i++) {
          expect(Number.isFinite(mesh.positions[i])).toBe(true);
        }
        const profile = analyzeHull(preset.params, stock, mesh);
        const bars = computeStatBars(profile);
        expect(bars.speed).toBeGreaterThanOrEqual(0);
        expect(bars.speed).toBeLessThanOrEqual(100);
      }
    }
  });

  it('enforces shape-to-physics tradeoffs across all 6 archetypes', () => {
    const stock = PAPER_STOCKS.newsprint;
    const needle = analyzeHull(BOAT_PRESETS.needle.params, stock);
    const icebreaker = analyzeHull(BOAT_PRESETS.icebreaker.params, stock);
    const skimmer = analyzeHull(BOAT_PRESETS.skimmer.params, stock);
    const skiff = analyzeHull(BOAT_PRESETS.skiff.params, stock);
    const schooner = analyzeHull(BOAT_PRESETS.schooner.params, stock);
    const jet = analyzeHull(BOAT_PRESETS.jet_catcher.params, stock);

    expect(needle.frontalDragCoeff).toBeLessThan(icebreaker.frontalDragCoeff);
    expect(icebreaker.debrisPlowPower).toBeGreaterThan(needle.debrisPlowPower);
    expect(icebreaker.snagRisk).toBeLessThan(needle.snagRisk);
    expect(skimmer.rollStability).toBeGreaterThan(needle.rollStability);
    expect(skimmer.hydroplaneLift).toBeGreaterThan(needle.hydroplaneLift);
    expect(skiff.splashResistance).toBeGreaterThan(needle.splashResistance);
    expect(schooner.glideLift).toBeGreaterThan(needle.glideLift);
    expect(schooner.sailThrustFactor).toBeGreaterThan(needle.sailThrustFactor);
    expect(jet.boostCaptureFactor).toBeGreaterThan(needle.boostCaptureFactor);
  });

  it('reflects Toronto paper stock material properties', () => {
    const waxed = analyzeHull(BOAT_PRESETS.skiff.params, PAPER_STOCKS.waxed_bag);
    const news = analyzeHull(BOAT_PRESETS.skiff.params, PAPER_STOCKS.newsprint);
    const cardstock = analyzeHull(BOAT_PRESETS.icebreaker.params, PAPER_STOCKS.cardstock);
    const receipt = analyzeHull(BOAT_PRESETS.icebreaker.params, PAPER_STOCKS.receipt_paper);

    expect(waxed.absorptionRate).toBeLessThan(news.absorptionRate);
    expect(cardstock.massKg).toBeGreaterThan(receipt.massKg);
  });
});
