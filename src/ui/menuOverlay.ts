import { PAPER_STOCK_LIST, PAPER_STOCKS } from '../origami/paperStocks';
import { BOAT_PRESET_LIST, BOAT_PRESETS } from '../origami/presets';
import type { BoatBlueprint, FoldParams, PaperStockId, PresetId } from '../origami/types';
import { analyzeHull, computeStatBars } from '../physics/hullAnalyzer';
import type { BoatState, RaceSnapshot } from '../sim/raceLoop';

function formatTime(seconds: number): string {
  const c = Math.max(0, seconds);
  const mins = Math.floor(c / 60);
  const secs = Math.floor(c % 60);
  const hundredths = Math.floor((c - Math.floor(c)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function ordinal(rank: number): string {
  if (rank === 1) return '1ST';
  if (rank === 2) return '2ND';
  if (rank === 3) return '3RD';
  return `${rank}TH`;
}

const BEST_TIME_KEY = 'paper_current_queen_st_best_s';

export class MenuOverlay {
  private readonly menuEl: HTMLElement | null;
  private readonly presetGridEl: HTMLElement | null;
  private readonly stockListEl: HTMLElement | null;
  private readonly stockDescEl: HTMLElement | null;
  private readonly startBtnEl: HTMLElement | null;
  private readonly resultsEl: HTMLElement | null;
  private readonly resultsRankEl: HTMLElement | null;
  private readonly resultsTimeEl: HTMLElement | null;
  private readonly resultsBestEl: HTMLElement | null;
  private readonly resultsTableEl: HTMLElement | null;
  private readonly retryBtnEl: HTMLElement | null;
  private readonly menuBtnEl: HTMLElement | null;

  private readonly sliderBow: HTMLInputElement | null;
  private readonly sliderBeam: HTMLInputElement | null;
  private readonly sliderWall: HTMLInputElement | null;
  private readonly sliderSail: HTMLInputElement | null;

  private selectedPresetId: PresetId = 'needle';
  private selectedStockId: PaperStockId = BOAT_PRESETS.needle.recommendedStock;
  private params: FoldParams = { ...BOAT_PRESETS.needle.params };
  private readonly onBlueprintChange: (bp: BoatBlueprint) => void;
  private readonly onStartRace: (bp: BoatBlueprint) => void;
  private readonly onRetry: () => void;
  private readonly onBackToMenu: () => void;
  private resultsRendered = false;

  constructor(callbacks: {
    onBlueprintChange: (bp: BoatBlueprint) => void;
    onStartRace: (bp: BoatBlueprint) => void;
    onRetry: () => void;
    onBackToMenu: () => void;
  }) {
    this.onBlueprintChange = callbacks.onBlueprintChange;
    this.onStartRace = callbacks.onStartRace;
    this.onRetry = callbacks.onRetry;
    this.onBackToMenu = callbacks.onBackToMenu;

    this.menuEl = document.getElementById('menu-overlay');
    this.presetGridEl = document.getElementById('preset-grid');
    this.stockListEl = document.getElementById('stock-list');
    this.stockDescEl = document.getElementById('stock-desc');
    this.startBtnEl = document.getElementById('btn-start-race');
    this.resultsEl = document.getElementById('results-overlay');
    this.resultsRankEl = document.getElementById('results-rank');
    this.resultsTimeEl = document.getElementById('results-time');
    this.resultsBestEl = document.getElementById('results-best');
    this.resultsTableEl = document.getElementById('results-table-body');
    this.retryBtnEl = document.getElementById('btn-race-again');
    this.menuBtnEl = document.getElementById('btn-back-menu');

    this.sliderBow = document.getElementById('fold-bow') as HTMLInputElement | null;
    this.sliderBeam = document.getElementById('fold-beam') as HTMLInputElement | null;
    this.sliderWall = document.getElementById('fold-wall') as HTMLInputElement | null;
    this.sliderSail = document.getElementById('fold-sail') as HTMLInputElement | null;

    this.buildPresetCards();
    this.buildStockPills();
    this.bindControls();
    this.syncSlidersFromParams();
    this.refreshStats();
  }

  public getBlueprint(): BoatBlueprint {
    const preset = BOAT_PRESETS[this.selectedPresetId];
    return {
      presetId: this.selectedPresetId,
      name: preset.name,
      params: { ...this.params },
      stockId: this.selectedStockId,
      accentHex: preset.accentHex,
    };
  }

  public setPhase(phase: RaceSnapshot['phase'], snapshot?: RaceSnapshot): void {
    if (this.menuEl) {
      this.menuEl.classList.toggle('visible', phase === 'menu');
    }
    if (this.resultsEl) {
      const showResults = phase === 'finished';
      this.resultsEl.classList.toggle('visible', showResults);
      if (showResults && snapshot && !this.resultsRendered) {
        this.renderResults(snapshot);
        this.resultsRendered = true;
      } else if (!showResults) {
        this.resultsRendered = false;
      }
    }
  }

  private buildPresetCards(): void {
    if (!this.presetGridEl) return;
    this.presetGridEl.innerHTML = '';
    for (const preset of BOAT_PRESET_LIST) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'preset-card';
      card.dataset.presetId = preset.id;
      const swatchHex = `#${preset.accentHex.toString(16).padStart(6, '0')}`;
      card.innerHTML = `
        <div class="preset-top">
          <span class="preset-dot" style="background:${swatchHex}"></span>
          <span class="preset-name">${preset.name}</span>
        </div>
        <div class="preset-tagline">${preset.tagline}</div>
        <div class="preset-line">Best line: ${preset.preferredLine}</div>
      `;
      card.addEventListener('click', () => {
        this.selectedPresetId = preset.id;
        this.params = { ...preset.params };
        this.selectedStockId = preset.recommendedStock;
        this.syncSlidersFromParams();
        this.updateSelectionClasses();
        this.refreshStats();
        this.onBlueprintChange(this.getBlueprint());
      });
      this.presetGridEl.appendChild(card);
    }
    this.updateSelectionClasses();
  }

  private buildStockPills(): void {
    if (!this.stockListEl) return;
    this.stockListEl.innerHTML = '';
    for (const stock of PAPER_STOCK_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stock-pill';
      btn.dataset.stockId = stock.id;
      btn.textContent = stock.shortName;
      btn.addEventListener('click', () => {
        this.selectedStockId = stock.id;
        this.updateSelectionClasses();
        this.refreshStats();
        this.onBlueprintChange(this.getBlueprint());
      });
      this.stockListEl.appendChild(btn);
    }
    this.updateSelectionClasses();
  }

  private bindControls(): void {
    const bindSlider = (el: HTMLInputElement | null, onVal: (v: number) => void) => {
      el?.addEventListener('input', () => {
        onVal(parseFloat(el.value));
        this.refreshStats();
        this.onBlueprintChange(this.getBlueprint());
      });
    };

    bindSlider(this.sliderBow, (v) => {
      this.params.bowPointiness = v;
      this.params.bowWedgeAngle = 1 - v * 0.85;
    });
    bindSlider(this.sliderBeam, (v) => {
      this.params.beamWidth = v;
    });
    bindSlider(this.sliderWall, (v) => {
      this.params.wallHeight = v;
      this.params.deckCoverage = Math.min(1, v * 0.85 + 0.1);
    });
    bindSlider(this.sliderSail, (v) => {
      this.params.sailHeight = v;
    });

    this.startBtnEl?.addEventListener('click', () => this.onStartRace(this.getBlueprint()));
    this.retryBtnEl?.addEventListener('click', () => this.onRetry());
    this.menuBtnEl?.addEventListener('click', () => this.onBackToMenu());
  }

  private syncSlidersFromParams(): void {
    if (this.sliderBow) this.sliderBow.value = this.params.bowPointiness.toFixed(2);
    if (this.sliderBeam) this.sliderBeam.value = this.params.beamWidth.toFixed(2);
    if (this.sliderWall) this.sliderWall.value = this.params.wallHeight.toFixed(2);
    if (this.sliderSail) this.sliderSail.value = this.params.sailHeight.toFixed(2);
  }

  private updateSelectionClasses(): void {
    this.presetGridEl?.querySelectorAll('.preset-card').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.presetId === this.selectedPresetId);
    });
    this.stockListEl?.querySelectorAll('.stock-pill').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.stockId === this.selectedStockId);
    });
    if (this.stockDescEl) {
      const s = PAPER_STOCKS[this.selectedStockId];
      this.stockDescEl.textContent = `${s.name} (${s.densityGsm} gsm) — ${s.description}`;
    }
  }

  private refreshStats(): void {
    const stock = PAPER_STOCKS[this.selectedStockId];
    const profile = analyzeHull(this.params, stock);
    const bars = computeStatBars(profile);

    const setBar = (id: string, val: number) => {
      const bar = document.getElementById(`stat-bar-${id}`);
      const txt = document.getElementById(`stat-val-${id}`);
      if (bar) bar.style.width = `${val}%`;
      if (txt) txt.textContent = `${val}`;
    };
    setBar('speed', bars.speed);
    setBar('plow', bars.plow);
    setBar('stability', bars.stability);
    setBar('dryness', bars.dryness);
    setBar('glide', bars.glide);
    setBar('surge', bars.surge);
  }

  private renderResults(snapshot: RaceSnapshot): void {
    const p = snapshot.player;
    const finishTime = p.finishTime ?? snapshot.elapsedTime;
    let bestText = 'Personal Best: --';

    try {
      const stored = parseFloat(localStorage.getItem(BEST_TIME_KEY) ?? '');
      if (!Number.isFinite(stored) || finishTime < stored) {
        localStorage.setItem(BEST_TIME_KEY, finishTime.toFixed(3));
        bestText = `NEW PERSONAL BEST! ${formatTime(finishTime)}`;
      } else {
        bestText = `Personal Best: ${formatTime(stored)}`;
      }
    } catch {
      bestText = `Finish Time: ${formatTime(finishTime)}`;
    }

    if (this.resultsRankEl) {
      this.resultsRankEl.textContent =
        p.rank === 1 ? '1ST PLACE VICTORY!' : `${ordinal(p.rank)} PLACE FINISH`;
    }
    if (this.resultsTimeEl) {
      this.resultsTimeEl.textContent = formatTime(finishTime);
    }
    if (this.resultsBestEl) {
      this.resultsBestEl.textContent = bestText;
    }

    if (this.resultsTableEl) {
      const sorted: BoatState[] = [...snapshot.boats].sort((a, b) => a.rank - b.rank);
      const leaderTime = sorted[0]?.finishTime ?? finishTime;
      this.resultsTableEl.innerHTML = sorted
        .map((b) => {
          const preset = BOAT_PRESETS[b.presetId];
          const stock = PAPER_STOCKS[b.stockId];
          let timeCol = 'Racing...';
          if (b.finished && b.finishTime !== null) {
            const gap = b.finishTime - leaderTime;
            timeCol = b.rank === 1 ? formatTime(b.finishTime) : `+${gap.toFixed(2)}s`;
          } else {
            const distGap = Math.max(0, (sorted[0]?.s ?? 0) - b.s);
            timeCol = `${distGap.toFixed(1)}m behind`;
          }
          return `
            <tr class="${b.isPlayer ? 'player-row' : ''}">
              <td>${ordinal(b.rank)}</td>
              <td>${b.isPlayer ? `${b.name} (YOU)` : b.name}</td>
              <td>${preset.name}</td>
              <td>${stock.shortName}</td>
              <td class="num">${timeCol}</td>
            </tr>
          `;
        })
        .join('');
    }
  }
}
