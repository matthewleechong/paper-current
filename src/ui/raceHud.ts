import { PAPER_STOCKS } from '../origami/paperStocks';
import { BOAT_PRESETS } from '../origami/presets';
import type { RaceSnapshot } from '../sim/raceLoop';
import { FINISH_S, START_S } from '../world/trackSpline';

function formatTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const hundredths = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function ordinal(rank: number): string {
  if (rank === 1) return '1ST';
  if (rank === 2) return '2ND';
  if (rank === 3) return '3RD';
  return `${rank}TH`;
}

export class RaceHud {
  private readonly overlayEl: HTMLElement | null;
  private readonly countdownEl: HTMLElement | null;
  private readonly rankEl: HTMLElement | null;
  private readonly timerEl: HTMLElement | null;
  private readonly sectorEl: HTMLElement | null;
  private readonly calloutEl: HTMLElement | null;
  private readonly distanceEl: HTMLElement | null;
  private readonly percentEl: HTMLElement | null;
  private readonly progressFillEl: HTMLElement | null;
  private readonly progressDotsEl: HTMLElement | null;
  private readonly fpsEl: HTMLElement | null;
  private readonly boatBadgeEl: HTMLElement | null;
  private readonly speedMsEl: HTMLElement | null;
  private readonly speedKmhEl: HTMLElement | null;
  private readonly sogFillEl: HTMLElement | null;
  private readonly sogPctEl: HTMLElement | null;
  private readonly soapFillEl: HTMLElement | null;
  private readonly soapPctEl: HTMLElement | null;
  private readonly draftFillEl: HTMLElement | null;
  private readonly draftLabelEl: HTMLElement | null;
  private readonly channelRivalsEl: HTMLElement | null;
  private readonly channelMarkerEl: HTMLElement | null;
  private readonly curbFlashEl: HTMLElement | null;
  private readonly collisionFlashEl: HTMLElement | null;

  private fpsAccumTime = 0;
  private fpsFrames = 0;
  private displayFps = 0;

  constructor() {
    this.overlayEl = document.getElementById('hud-overlay');
    this.countdownEl = document.getElementById('countdown-banner');
    this.rankEl = document.getElementById('hud-rank');
    this.timerEl = document.getElementById('hud-timer');
    this.sectorEl = document.getElementById('hud-sector');
    this.calloutEl = document.getElementById('hud-callout');
    this.distanceEl = document.getElementById('hud-distance');
    this.percentEl = document.getElementById('hud-percent');
    this.progressFillEl = document.getElementById('hud-progress-fill');
    this.progressDotsEl = document.getElementById('hud-progress-dots');
    this.fpsEl = document.getElementById('hud-fps');
    this.boatBadgeEl = document.getElementById('hud-boat-badge');
    this.speedMsEl = document.getElementById('hud-speed-ms');
    this.speedKmhEl = document.getElementById('hud-speed-kmh');
    this.sogFillEl = document.getElementById('hud-sog-fill');
    this.sogPctEl = document.getElementById('hud-sog-pct');
    this.soapFillEl = document.getElementById('hud-soap-fill');
    this.soapPctEl = document.getElementById('hud-soap-pct');
    this.draftFillEl = document.getElementById('hud-draft-fill');
    this.draftLabelEl = document.getElementById('hud-draft-label');
    this.channelRivalsEl = document.getElementById('hud-channel-rivals');
    this.channelMarkerEl = document.getElementById('hud-channel-marker');
    this.curbFlashEl = document.getElementById('curb-flash');
    this.collisionFlashEl = document.getElementById('collision-flash');
  }

  public update(snapshot: RaceSnapshot, frameDt: number): void {
    const showHud = snapshot.phase === 'countdown' || snapshot.phase === 'racing';
    if (this.overlayEl) {
      this.overlayEl.style.opacity = showHud ? '1' : '0';
    }

    // Countdown banner
    if (this.countdownEl) {
      if (snapshot.phase === 'countdown') {
        this.countdownEl.classList.add('visible');
        const num = Math.ceil(snapshot.countdownTimer);
        this.countdownEl.textContent = num > 0 ? String(num) : 'POUR!';
      } else {
        this.countdownEl.classList.remove('visible');
      }
    }

    const p = snapshot.player;
    const courseLen = FINISH_S - START_S;
    const dist = Math.min(Math.max(p.s - START_S, 0), courseLen);
    const pct = Math.min(Math.max(dist / courseLen, 0), 1);

    if (this.rankEl) {
      this.rankEl.textContent = `${ordinal(p.rank)} / ${snapshot.boats.length}`;
    }
    if (this.timerEl) {
      const activeTime = p.finished && p.finishTime !== null ? p.finishTime : snapshot.elapsedTime;
      this.timerEl.textContent = formatTime(activeTime);
    }
    if (this.sectorEl) {
      this.sectorEl.textContent = `S${snapshot.activeSector.id} · ${snapshot.activeSector.name}`;
    }

    if (this.boatBadgeEl) {
      this.boatBadgeEl.textContent = `${BOAT_PRESETS[p.presetId].name} · ${PAPER_STOCKS[p.stockId].shortName}`;
    }

    // Priority dynamic alert/callout pill
    if (this.calloutEl) {
      let text = '';
      let styleClass = '';
      if (p.respawnTimer > 0) {
        text = p.respawnReason === 'swamped' ? 'SWAMPED! RESPAWNING...' : 'STORM DRAIN! RESPAWNING...';
        styleClass = 'danger';
      } else if (snapshot.incomingWaveAlert > 0.35 && !p.surfingWave) {
        text = 'TTC STREETCAR BOW WAVE INCOMING!';
        styleClass = 'warn';
      } else if (p.isBoosting) {
        text = 'MARANGONI SOAP SURGE!';
        styleClass = 'soap';
      } else if (p.slingshotTimer > 0 || p.eddySlingshotTimer > 0) {
        text = p.eddySlingshotTimer > 0 ? 'EDDY SLINGSHOT!' : 'SLIPSTREAM SLINGSHOT!';
        styleClass = 'draft';
      } else if (p.draftFactor > 0.16) {
        text = 'SLIPSTREAM LOCKED · PULL OUT TO SLINGSHOT';
        styleClass = 'draft';
      } else if (p.surfingWave) {
        text = 'SURFING STREETCAR WAKE!';
        styleClass = 'soap';
      } else if (p.calloutText) {
        text = p.calloutText;
        styleClass = p.onSubwayGrate ? 'dry' : 'info';
      } else if (p.inDebris) {
        text = 'PLOWING LEAF DAM';
        styleClass = 'warn';
      }

      if (text) {
        this.calloutEl.textContent = text;
        this.calloutEl.className = `callout-pill visible ${styleClass}`;
      } else {
        this.calloutEl.className = 'callout-pill';
      }
    }

    if (this.distanceEl) {
      this.distanceEl.textContent = `${Math.round(dist)} m / ${Math.round(courseLen)} m`;
    }
    if (this.percentEl) {
      this.percentEl.textContent = `${Math.round(pct * 100)}%`;
    }
    if (this.progressFillEl) {
      this.progressFillEl.style.width = `${(pct * 100).toFixed(1)}%`;
    }

    // Live position dots for all 6 boats on the progress bar
    if (this.progressDotsEl) {
      this.progressDotsEl.innerHTML = snapshot.boats
        .map((b) => {
          const bpct = Math.min(Math.max((b.s - START_S) / courseLen, 0), 1) * 100;
          const color = b.isPlayer ? '#ffffff' : `#${b.accentHex.toString(16).padStart(6, '0')}`;
          const cls = b.isPlayer ? 'progress-dot player' : 'progress-dot';
          return `<span class="${cls}" style="left:${bpct.toFixed(1)}%;background:${color}"></span>`;
        })
        .join('');
    }

    if (this.speedMsEl) {
      this.speedMsEl.textContent = p.vs.toFixed(1);
    }
    if (this.speedKmhEl) {
      const kmh = p.vs * 3.6;
      let zone = 'Mid Channel';
      if (p.airborneHeight > 0.01) zone = 'Airborne Glide';
      else if (p.inDownspoutJet) zone = 'Downspout Jet';
      else if (p.surfingWave) zone = 'Wave Surf';
      else if (p.t < -0.78) zone = 'Curb Drag';
      else if (p.t >= -0.58 && p.t <= -0.12) zone = 'Fast Chute';
      else if (p.t > 0.5) zone = 'Shallow Crown';
      this.speedKmhEl.textContent = `${kmh.toFixed(1)} km/h · ${zone}`;
    }

    // Sogginess meter
    const sogPct = Math.round(p.saturation * 100);
    if (this.sogFillEl) {
      this.sogFillEl.style.width = `${sogPct}%`;
      this.sogFillEl.classList.toggle('critical', p.saturation > 0.72);
    }
    if (this.sogPctEl) {
      this.sogPctEl.textContent = `${sogPct}%`;
    }

    // Marangoni Soap boost meter
    const soapPct = Math.round(p.soapReserve * 100);
    if (this.soapFillEl) {
      this.soapFillEl.style.width = `${soapPct}%`;
    }
    if (this.soapPctEl) {
      this.soapPctEl.textContent = p.soapReserve > 0.05 ? `${soapPct}% READY` : `${soapPct}%`;
    }

    // Slipstream / Draft charge meter
    const draftPct = Math.round(Math.max(p.draftCharge, p.slingshotTimer > 0 ? 1 : 0) * 100);
    if (this.draftFillEl) {
      this.draftFillEl.style.width = `${draftPct}%`;
    }
    if (this.draftLabelEl) {
      this.draftLabelEl.textContent =
        p.slingshotTimer > 0
          ? 'SLINGSHOT!'
          : p.draftFactor > 0.14
            ? `LOCKED ${draftPct}%`
            : `${draftPct}%`;
    }

    // Channel bar with nearby rival markers
    if (this.channelMarkerEl) {
      const normT = Math.min(Math.max((p.t + 1) * 0.5, 0), 1);
      this.channelMarkerEl.style.left = `${(normT * 100).toFixed(1)}%`;
    }
    if (this.channelRivalsEl) {
      this.channelRivalsEl.innerHTML = snapshot.boats
        .filter((b) => !b.isPlayer && Math.abs(b.s - p.s) < 6.0)
        .map((b) => {
          const normT = Math.min(Math.max((b.t + 1) * 0.5, 0), 1) * 100;
          const color = `#${b.accentHex.toString(16).padStart(6, '0')}`;
          return `<span class="channel-rival" style="left:${normT.toFixed(1)}%;background:${color}"></span>`;
        })
        .join('');
    }

    if (this.curbFlashEl) {
      this.curbFlashEl.style.opacity = p.curbImpactFlash.toFixed(2);
    }
    if (this.collisionFlashEl) {
      this.collisionFlashEl.style.opacity = (p.collisionFlash * 0.7).toFixed(2);
    }

    this.fpsAccumTime += frameDt;
    this.fpsFrames += 1;
    if (this.fpsAccumTime >= 0.4) {
      this.displayFps = Math.round(this.fpsFrames / this.fpsAccumTime);
      this.fpsAccumTime = 0;
      this.fpsFrames = 0;
      if (this.fpsEl) {
        this.fpsEl.textContent = `${this.displayFps} FPS`;
      }
    }
  }
}
