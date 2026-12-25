import * as THREE from 'three';
import type { StreetcarVisualState } from '../sim/events';
import type { GutterDebrisItem, GutterHazard } from '../world/hazards';
import {
  CURB_HEIGHT,
  FINISH_S,
  START_S,
  TrackSpline,
  gutterBedOffset,
  waterSurfaceOffset,
} from '../world/trackSpline';

interface CrossSectionPoint {
  t: number;
  v: number;
  r: number;
  g: number;
  b: number;
}

interface SteamPuff {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  phase: number;
}

/** Deterministic PRNG for procedural canvas textures so visuals stay consistent. */
function texRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function createConcreteTextures(): { bump: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const size = 256;
  const rand = texRand(101);
  const [bumpC, bCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);

  if (bCtx && rCtx) {
    // Damp concrete base (~0.85 roughness = ~217)
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(217,217,217)';
    rCtx.fillRect(0, 0, size, size);

    // Fine aggregate speckles
    for (let i = 0; i < 4200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const g = Math.floor(95 + rand() * 68);
      bCtx.fillStyle = `rgb(${g},${g},${g})`;
      bCtx.fillRect(x, y, 2, 2);
    }

    // Wet puddles with low roughness (~0.12 = ~30)
    for (let i = 0; i < 14; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const rad = 18 + rand() * 38;
      const grad = rCtx.createRadialGradient(px, py, rad * 0.12, px, py, rad);
      grad.addColorStop(0, 'rgba(30,30,30,0.92)');
      grad.addColorStop(0.65, 'rgba(55,55,55,0.55)');
      grad.addColorStop(1, 'rgba(217,217,217,0.0)');
      rCtx.fillStyle = grad;
      rCtx.beginPath();
      rCtx.arc(px, py, rad, 0, Math.PI * 2);
      rCtx.fill();
    }

    // Expansion joint grooves
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, 0, size, 4);
    bCtx.fillRect(0, size * 0.5, size, 3);
    rCtx.fillStyle = 'rgb(65,65,65)';
    rCtx.fillRect(0, 0, size, 4);
  }

  const bump = new THREE.CanvasTexture(bumpC);
  const roughness = new THREE.CanvasTexture(roughC);
  for (const t of [bump, roughness]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 110);
  }
  return { bump, roughness };
}

function createAsphaltTextures(): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 256;
  const rand = texRand(202);
  const [mapC, mCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);

  if (mCtx && bCtx && rCtx) {
    // Dark wet Toronto asphalt base
    mCtx.fillStyle = '#252930';
    mCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#7e7e7e';
    bCtx.fillRect(0, 0, size, size);
    // Damp asphalt (~0.72 roughness)
    rCtx.fillStyle = 'rgb(184,184,184)';
    rCtx.fillRect(0, 0, size, size);

    // Aggregate grit & mineral flecks
    for (let i = 0; i < 6500; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const c = Math.floor(26 + rand() * 34);
      mCtx.fillStyle = `rgb(${c},${c + 2},${c + 5})`;
      mCtx.fillRect(x, y, 2, 2);

      const bg = Math.floor(70 + rand() * 120);
      bCtx.fillStyle = `rgb(${bg},${bg},${bg})`;
      bCtx.fillRect(x, y, 2, 2);
    }

    // Dark oil-sheen staining band along curb edge (left side of UV.x)
    const oilGrad = mCtx.createLinearGradient(0, 0, size * 0.28, 0);
    oilGrad.addColorStop(0.0, 'rgba(18, 22, 28, 0.85)');
    oilGrad.addColorStop(0.28, 'rgba(32, 22, 42, 0.42)');
    oilGrad.addColorStop(0.55, 'rgba(18, 42, 46, 0.28)');
    oilGrad.addColorStop(1.0, 'rgba(20, 22, 26, 0.0)');
    mCtx.fillStyle = oilGrad;
    mCtx.fillRect(0, 0, size * 0.28, size);

    // Low-roughness mirror-like wet puddles (roughness ~0.12 = rgb 30)
    for (let i = 0; i < 18; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const rx = 20 + rand() * 44;
      const ry = 14 + rand() * 34;
      const grad = rCtx.createRadialGradient(px, py, 4, px, py, Math.max(rx, ry));
      grad.addColorStop(0.0, 'rgba(30,30,30,0.96)');
      grad.addColorStop(0.6, 'rgba(48,48,48,0.65)');
      grad.addColorStop(1.0, 'rgba(184,184,184,0.0)');
      rCtx.fillStyle = grad;
      rCtx.beginPath();
      rCtx.ellipse(px, py, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      rCtx.fill();
    }

    // Oil sheen band stays extra glossy near curb
    const oilRough = rCtx.createLinearGradient(0, 0, size * 0.18, 0);
    oilRough.addColorStop(0.0, 'rgba(30,30,30,0.9)');
    oilRough.addColorStop(1.0, 'rgba(184,184,184,0.0)');
    rCtx.fillStyle = oilRough;
    rCtx.fillRect(0, 0, size * 0.18, size);

    // Subtle longitudinal cracks
    mCtx.strokeStyle = 'rgba(10,12,14,0.55)';
    mCtx.lineWidth = 1.4;
    bCtx.strokeStyle = '#242424';
    bCtx.lineWidth = 1.8;
    for (let k = 0; k < 3; k++) {
      const startX = rand() * size;
      mCtx.beginPath();
      bCtx.beginPath();
      mCtx.moveTo(startX, 0);
      bCtx.moveTo(startX, 0);
      let cx = startX;
      for (let y = 16; y <= size; y += 16) {
        cx += (rand() - 0.5) * 14;
        mCtx.lineTo(cx, y);
        bCtx.lineTo(cx, y);
      }
      mCtx.stroke();
      bCtx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(mapC);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(bumpC);
  const roughness = new THREE.CanvasTexture(roughC);
  for (const t of [map, bump, roughness]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 95);
  }
  return { map, bump, roughness };
}

function createRustedIronTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const rand = texRand(303);
  if (ctx) {
    ctx.fillStyle = '#2b2e33';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 420; i++) {
      const x = rand() * 128;
      const y = rand() * 128;
      const r = 1 + rand() * 4;
      ctx.fillStyle = rand() > 0.45 ? 'rgba(116,58,28,0.45)' : 'rgba(65,70,78,0.5)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSwirlFunnelTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.translate(128, 128);
    // Crisp white/cyan spiral foam arms funnelling into drain center
    for (let arm = 0; arm < 5; arm++) {
      const baseAngle = (arm / 5) * Math.PI * 2;
      ctx.beginPath();
      for (let t = 0; t <= 1; t += 0.04) {
        const radius = 14 + t * 102;
        const angle = baseAngle + t * 2.55;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = arm % 2 === 0 ? 'rgba(225, 245, 255, 0.78)' : 'rgba(140, 212, 248, 0.48)';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    const rim = ctx.createRadialGradient(0, 0, 82, 0, 0, 124);
    rim.addColorStop(0, 'rgba(240,248,255,0.0)');
    rim.addColorStop(0.55, 'rgba(230,246,255,0.55)');
    rim.addColorStop(1, 'rgba(240,248,255,0.0)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(0, 0, 124, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(c);
}

function createBrickFacadeTexture(baseHex: string, windowLitMask: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = texRand(windowLitMask * 73 + 17);
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    // Brick courses
    for (let y = 0; y < 256; y += 8) {
      const offset = (y / 8) % 2 === 0 ? 0 : 12;
      ctx.fillStyle = 'rgba(22,18,16,0.28)';
      ctx.fillRect(0, y, 256, 1.5);
      for (let x = -12 + offset; x < 256; x += 24) {
        const shade = (rand() - 0.5) * 28;
        ctx.fillStyle = shade > 0 ? `rgba(255,210,180,${shade / 255})` : `rgba(10,8,8,${-shade / 220})`;
        ctx.fillRect(x + 1, y + 1.5, 22, 6);
        ctx.fillStyle = 'rgba(20,18,16,0.25)';
        ctx.fillRect(x, y, 1.2, 8);
      }
    }

    // Upper-floor Victorian sash windows with limestone sills & lintels
    for (let row = 0; row < 3; row++) {
      const wy = 24 + row * 72;
      for (let col = 0; col < 3; col++) {
        const wx = 26 + col * 76;
        // Limestone lintel
        ctx.fillStyle = '#8b8378';
        ctx.fillRect(wx - 4, wy - 7, 50, 7);
        // Sill
        ctx.fillRect(wx - 3, wy + 44, 48, 5);
        // Window glass
        const lit = ((windowLitMask + row * 3 + col) % 4) === 0;
        if (lit) {
          const g = ctx.createLinearGradient(wx, wy, wx, wy + 44);
          g.addColorStop(0, '#ffd494');
          g.addColorStop(1, '#c88342');
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = '#1b2633';
        }
        ctx.fillRect(wx, wy, 42, 44);
        // Frame mullions
        ctx.strokeStyle = '#312b28';
        ctx.lineWidth = 3;
        ctx.strokeRect(wx, wy, 42, 44);
        ctx.beginPath();
        ctx.moveTo(wx, wy + 22);
        ctx.lineTo(wx + 42, wy + 22);
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStorefrontWindowTexture(variant: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  if (ctx) {
    const palettes = [
      ['#ffdfa3', '#cf8438', '#442818'],
      ['#ffe8be', '#b86832', '#2f2222'],
      ['#d6f4f2', '#478b91', '#1c2b33'],
    ];
    const [topCol, midCol, darkCol] = palettes[variant % palettes.length];
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, topCol);
    grad.addColorStop(0.55, midCol);
    grad.addColorStop(1, darkCol);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);

    // Warm interior pendant lamps
    for (let x = 44; x < 240; x += 68) {
      ctx.fillStyle = 'rgba(255, 250, 232, 0.92)';
      ctx.beginPath();
      ctx.arc(x, 26, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#221c19';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 18);
      ctx.stroke();
    }

    // Café shelves / counter silhouette
    ctx.fillStyle = 'rgba(28,18,14,0.68)';
    ctx.fillRect(0, 86, 256, 42);
    ctx.fillStyle = 'rgba(34,24,20,0.52)';
    for (let x = 22; x < 230; x += 48) {
      ctx.fillRect(x, 62, 18, 26);
    }

    // Storefront glass mullions
    ctx.strokeStyle = '#1b1d21';
    ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, 256, 128);
    ctx.beginPath();
    ctx.moveTo(85, 0);
    ctx.lineTo(85, 128);
    ctx.moveTo(170, 0);
    ctx.lineTo(170, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMapleLeafTexture(baseColor: string, veinColor: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = baseColor;
    ctx.beginPath();
    ctx.moveTo(64, 8);
    ctx.lineTo(74, 38);
    ctx.lineTo(100, 28);
    ctx.lineTo(90, 56);
    ctx.lineTo(116, 66);
    ctx.lineTo(84, 80);
    ctx.lineTo(92, 98);
    ctx.lineTo(66, 90);
    ctx.lineTo(66, 118);
    ctx.lineTo(62, 118);
    ctx.lineTo(62, 90);
    ctx.lineTo(36, 98);
    ctx.lineTo(44, 80);
    ctx.lineTo(12, 66);
    ctx.lineTo(38, 56);
    ctx.lineTo(28, 28);
    ctx.lineTo(54, 38);
    ctx.closePath();
    ctx.fill();

    // Subtle dark wet veins
    ctx.strokeStyle = veinColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(64, 96);
    ctx.lineTo(64, 18);
    ctx.moveTo(64, 72);
    ctx.lineTo(32, 42);
    ctx.moveTo(64, 72);
    ctx.lineTo(96, 42);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCoffeeCupTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  if (ctx) {
    // Classic Tim Hortons-inspired deep crimson & cream cup
    ctx.fillStyle = '#9e1b22';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#f2ece1';
    ctx.fillRect(0, 42, 128, 36);
    ctx.fillStyle = '#6d1218';
    ctx.fillRect(0, 78, 128, 8);
    ctx.fillStyle = '#3e2518';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CAFE', 64, 66);
    // Subtle coffee stain drip
    ctx.fillStyle = 'rgba(72,42,20,0.35)';
    ctx.beginPath();
    ctx.ellipse(38, 52, 12, 8, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAstralBinTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  if (ctx) {
    ctx.fillStyle = '#2d3138';
    ctx.fillRect(0, 0, 128, 128);
    // Blue recycling band & grey waste band
    ctx.fillStyle = '#1f5e9e';
    ctx.fillRect(8, 28, 50, 18);
    ctx.fillStyle = '#5a616b';
    ctx.fillRect(70, 28, 50, 18);
    // Slot cutouts
    ctx.fillStyle = '#0e1013';
    ctx.fillRect(14, 52, 38, 16);
    ctx.fillRect(76, 52, 38, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class GutterRenderer {
  public readonly group = new THREE.Group();
  private readonly spline: TrackSpline;
  private readonly waterUniforms: {
    uTime: { value: number };
    uWaveS: { value: number };
    uWaveActive: { value: number };
    uDrainPos: { value: THREE.Vector3[] };
  };
  private readonly streetcarPool: THREE.Group[] = [];
  private readonly steamPuffs: SteamPuff[] = [];
  private readonly eddyRings: THREE.Mesh[] = [];
  private readonly drainVortices: THREE.Mesh[] = [];

  constructor(
    spline: TrackSpline,
    hazards: readonly GutterHazard[] = [],
    debrisItems: readonly GutterDebrisItem[] = []
  ) {
    this.spline = spline;

    // Collect up to 6 storm drain world positions for crisp foam halos in water shader
    const drainCoords: THREE.Vector3[] = [];
    for (const h of hazards) {
      if (h.type === 'storm_drain' && drainCoords.length < 6) {
        const p = spline.toWorld(h.s, h.t, 0);
        drainCoords.push(new THREE.Vector3(p.x, p.y, p.z));
      }
    }
    while (drainCoords.length < 6) {
      drainCoords.push(new THREE.Vector3(9999, 9999, 9999));
    }

    this.waterUniforms = {
      uTime: { value: 0 },
      uWaveS: { value: -100 },
      uWaveActive: { value: 0 },
      uDrainPos: { value: drainCoords },
    };

    const sampleStep = 0.6;
    const segmentCount = Math.ceil(spline.totalLength / sampleStep);

    this.group.add(this.buildSidewalkAndCurb(spline, segmentCount));
    this.group.add(this.buildAsphaltAndStreet(spline, segmentCount));
    this.group.add(this.buildStreetcarRails(spline, segmentCount));
    this.group.add(this.buildOverheadWires(spline, segmentCount));
    this.group.add(this.buildFlowingWater(spline, segmentCount));
    this.group.add(this.buildTorontoCanyonProps(spline));
    this.group.add(this.buildAstralStreetFurniture(spline));
    this.group.add(this.buildMicroScaleProps(spline));
    if (hazards.length > 0) {
      this.group.add(this.buildHazardVisuals(spline, hazards));
    }
    if (debrisItems.length > 0) {
      this.group.add(this.buildDebrisMeshes(spline, debrisItems));
    }
    this.group.add(this.buildMarkerGate(spline, START_S, 0x4db4ff));
    this.group.add(this.buildMarkerGate(spline, FINISH_S, 0xffd166));

    // Reusable articulated TTC Flexity red-and-white streetcars
    for (let i = 0; i < 3; i++) {
      const car = this.createTtcStreetcarMesh();
      car.visible = false;
      this.streetcarPool.push(car);
      this.group.add(car);
    }
  }

  public update(
    elapsedTime: number,
    streetcars: readonly StreetcarVisualState[] = [],
    playerS = 0
  ): void {
    this.waterUniforms.uTime.value = elapsedTime;

    let closestWaveS = -100;
    let closestDist = Infinity;
    for (let i = 0; i < this.streetcarPool.length; i++) {
      const mesh = this.streetcarPool[i];
      const sc = streetcars[i];
      if (!sc) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const clampedS = Math.max(0, Math.min(this.spline.totalLength - 0.5, sc.s));
      const frame = this.spline.sampleAt(clampedS);
      const pos = this.spline.toWorld(clampedS, 3.25, gutterBedOffset(3.25) + 0.04);
      mesh.position.set(pos.x, pos.y, pos.z);
      const fwdX = frame.forward.x * sc.forwardDir;
      const fwdZ = frame.forward.z * sc.forwardDir;
      mesh.rotation.y = Math.atan2(fwdX, fwdZ);

      const d = Math.abs(sc.s - playerS);
      if (d < closestDist) {
        closestDist = d;
        closestWaveS = sc.s - sc.forwardDir * 5.0;
      }
    }
    this.waterUniforms.uWaveS.value = closestWaveS;
    this.waterUniforms.uWaveActive.value = closestDist < 36 ? 1.0 : 0.0;

    // Animate warm TTC subway steam plumes
    for (const puff of this.steamPuffs) {
      const cycle = (elapsedTime * 0.72 + puff.phase) % 1.0;
      puff.mesh.position.y = puff.basePos.y + cycle * 0.34;
      const scale = 0.7 + cycle * 1.1;
      puff.mesh.scale.set(scale, scale, scale);
      const mat = puff.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.sin(cycle * Math.PI) * 0.28;
    }

    // Rotate corner eddy & storm drain spiral vortices
    for (let i = 0; i < this.eddyRings.length; i++) {
      this.eddyRings[i].rotation.z = elapsedTime * (i % 2 === 0 ? 1.9 : -1.9);
    }
    for (const vortex of this.drainVortices) {
      vortex.rotation.z = -elapsedTime * 3.8;
    }
  }

  private buildRibbonGeometry(
    spline: TrackSpline,
    segmentCount: number,
    profileFn: (s: number) => CrossSectionPoint[]
  ): THREE.BufferGeometry {
    const sampleProfile = profileFn(0);
    const cols = sampleProfile.length;
    const rows = segmentCount + 1;

    const positions = new Float32Array(rows * cols * 3);
    const colors = new Float32Array(rows * cols * 3);
    const uvs = new Float32Array(rows * cols * 2);
    const indices: number[] = [];

    for (let i = 0; i < rows; i++) {
      const s = (i / segmentCount) * spline.totalLength;
      const frame = spline.sampleAt(s);
      const profile = profileFn(s);

      for (let j = 0; j < cols; j++) {
        const pt = profile[j];
        const idx = i * cols + j;
        const lat = pt.t * frame.halfWidth;
        positions[idx * 3 + 0] = frame.position.x + frame.right.x * lat + frame.up.x * pt.v;
        positions[idx * 3 + 1] = frame.position.y + frame.right.y * lat + frame.up.y * pt.v;
        positions[idx * 3 + 2] = frame.position.z + frame.right.z * lat + frame.up.z * pt.v;

        colors[idx * 3 + 0] = pt.r;
        colors[idx * 3 + 1] = pt.g;
        colors[idx * 3 + 2] = pt.b;

        uvs[idx * 2 + 0] = j / Math.max(1, cols - 1);
        uvs[idx * 2 + 1] = s / 4.2;
      }
    }

    for (let i = 0; i < segmentCount; i++) {
      for (let j = 0; j < cols - 1; j++) {
        const a = i * cols + j;
        const b = a + 1;
        const c = (i + 1) * cols + j;
        const d = c + 1;
        indices.push(a, b, d, a, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private buildSidewalkAndCurb(spline: TrackSpline, segmentCount: number): THREE.Mesh {
    const { bump, roughness } = createConcreteTextures();
    const geo = this.buildRibbonGeometry(spline, segmentCount, (s) => {
      const joint = Math.abs((s % 1.5) - 0.75) > 0.7 ? 0.72 : 1.0;
      const wetNoise = 0.92 + Math.sin(s * 0.9) * 0.08;
      const k = joint * wetNoise;
      return [
        { t: -5.4, v: CURB_HEIGHT + 0.03, r: 0.28 * k, g: 0.3 * k, b: 0.33 * k },
        { t: -1.12, v: CURB_HEIGHT + 0.005, r: 0.35 * k, g: 0.37 * k, b: 0.4 * k },
        { t: -1.03, v: CURB_HEIGHT, r: 0.42 * k, g: 0.44 * k, b: 0.47 * k },
        { t: -1.0, v: CURB_HEIGHT - 0.015, r: 0.31 * k, g: 0.33 * k, b: 0.36 * k },
        { t: -1.0, v: 0.02, r: 0.16 * k, g: 0.18 * k, b: 0.21 * k },
        { t: -1.0, v: gutterBedOffset(-1.0) - 0.01, r: 0.1 * k, g: 0.12 * k, b: 0.15 * k },
      ];
    });
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: bump,
      bumpScale: 0.009,
      roughnessMap: roughness,
      roughness: 1.0,
      metalness: 0.06,
      envMapIntensity: 1.15,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildAsphaltAndStreet(spline: TrackSpline, segmentCount: number): THREE.Mesh {
    const { map, bump, roughness } = createAsphaltTextures();
    const tSamples = [-1.0, -0.75, -0.4, 0.0, 0.5, 0.98, 1.5, 2.5, 4.0, 5.8, 8.2];
    const geo = this.buildRibbonGeometry(spline, segmentCount, (s) => {
      const grit = 0.92 + 0.08 * Math.sin(s * 2.1 + Math.cos(s * 0.7));
      return tSamples.map((t) => {
        const v = gutterBedOffset(t);
        const submerged = t <= 0.98;
        const oilStain = t < -0.5 ? 0.78 : 1.0;
        const base = (submerged ? 0.72 : 0.92) * oilStain;
        const isYellowEdge = t > 1.35 && t < 1.65 && Math.sin(s * 1.4) > 0.2;
        if (isYellowEdge) {
          return { t, v, r: 1.35 * grit, g: 1.02 * grit, b: 0.34 * grit };
        }
        return { t, v, r: base * grit, g: base * grit, b: (base + 0.05) * grit };
      });
    });
    const mat = new THREE.MeshStandardMaterial({
      map,
      vertexColors: true,
      bumpMap: bump,
      bumpScale: 0.012,
      roughnessMap: roughness,
      roughness: 1.0,
      metalness: 0.16,
      envMapIntensity: 1.3,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildStreetcarRails(spline: TrackSpline, segmentCount: number): THREE.Group {
    const railsGroup = new THREE.Group();
    const railMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.88,
      envMapIntensity: 1.4,
      side: THREE.DoubleSide,
    });
    for (const railT of [2.5, 4.0]) {
      const geo = this.buildRibbonGeometry(spline, segmentCount, () => {
        const baseV = gutterBedOffset(railT);
        return [
          { t: railT - 0.06, v: baseV + 0.002, r: 0.25, g: 0.27, b: 0.3 },
          { t: railT - 0.04, v: baseV + 0.019, r: 0.72, g: 0.76, b: 0.82 },
          { t: railT + 0.04, v: baseV + 0.019, r: 0.78, g: 0.82, b: 0.88 },
          { t: railT + 0.06, v: baseV + 0.002, r: 0.25, g: 0.27, b: 0.3 },
        ];
      });
      railsGroup.add(new THREE.Mesh(geo, railMat));
    }
    return railsGroup;
  }

  /** Thin overhead catenary trolley wire and steel cross-arms for TTC streetcars. */
  private buildOverheadWires(spline: TrackSpline, segmentCount: number): THREE.Group {
    const group = new THREE.Group();
    const wirePoints: THREE.Vector3[] = [];
    const wireHeight = 5.15;
    for (let i = 0; i <= segmentCount; i += 2) {
      const s = (i / segmentCount) * spline.totalLength;
      const p = spline.toWorld(s, 3.25, wireHeight);
      wirePoints.push(new THREE.Vector3(p.x, p.y, p.z));
    }
    const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePoints);
    const wireMat = new THREE.LineBasicMaterial({ color: 0x1a1d22, transparent: true, opacity: 0.75 });
    group.add(new THREE.Line(wireGeo, wireMat));

    // Support span wires reaching toward left-side street poles
    const spanMat = new THREE.LineBasicMaterial({ color: 0x262b33, transparent: true, opacity: 0.6 });
    for (let s = 12; s < spline.totalLength; s += 26) {
      const a = spline.toWorld(s, -2.1, wireHeight);
      const b = spline.toWorld(s, 7.2, wireHeight);
      const spanGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(a.x, a.y, a.z),
        new THREE.Vector3(b.x, b.y, b.z),
      ]);
      group.add(new THREE.Line(spanGeo, spanMat));
    }
    return group;
  }

  private buildFlowingWater(spline: TrackSpline, segmentCount: number): THREE.Mesh {
    const cols = 16;
    const geo = this.buildRibbonGeometry(spline, segmentCount, () => {
      const pts: CrossSectionPoint[] = [];
      for (let j = 0; j < cols; j++) {
        const u = j / (cols - 1);
        const t = -1.0 + u * 1.96;
        pts.push({ t, v: waterSurfaceOffset(t), r: 1, g: 1, b: 1 });
      }
      return pts;
    });

    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uWaveS;
        uniform float uWaveActive;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying float vWave;

        void main() {
          vUv = uv;
          // Match 35-40% slower grounded current speed
          float chuteFactor = exp(-pow((uv.x - 0.33) / 0.38, 2.0));
          float flowPos = uv.y * 4.2 - uTime * (1.8 + chuteFactor * 1.3);

          float w1 = sin(flowPos * 6.5 + uv.x * 12.0) * 0.0032;
          float w2 = cos(flowPos * 13.0 - uv.x * 20.0) * 0.0016;

          float bowDist = uv.y * 4.2 - uWaveS;
          float bowEnv = exp(-bowDist * bowDist / 120.0) * smoothstep(0.32, 0.98, uv.x) * uWaveActive;
          float bowWave = (cos(bowDist * 0.72) * 0.5 + 0.5) * bowEnv * 0.022;

          float wave = w1 + w2 + bowWave;
          vWave = wave;

          vec3 displaced = position + normal * wave;
          vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
          vWorldPos = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uDrainPos[6];
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying float vWave;

        float ripplePattern(vec2 p) {
          float a = sin(p.y * 5.2 + sin(p.x * 8.0 + p.y * 1.4));
          float b = cos(p.y * 11.4 - p.x * 14.0 + uTime * 1.5);
          float c = sin(p.y * 23.0 + p.x * 29.0);
          return a * 0.45 + b * 0.35 + c * 0.2;
        }

        void main() {
          float u = vUv.x;
          float s = vUv.y * 4.2;
          float chute = exp(-pow((u - 0.33) / 0.36, 2.0));
          float speed = 1.95 + chute * 1.45;

          // Multi-octave normal-mapped ripple estimation via finite differences
          vec2 p1 = vec2(u * 2.8, s - uTime * speed);
          vec2 p2 = vec2(u * 5.2 + 0.3, s * 1.55 - uTime * (speed * 0.72));
          float rCenter = (ripplePattern(p1) + ripplePattern(p2)) * 0.5;
          float rDx = (ripplePattern(p1 + vec2(0.05, 0.0)) + ripplePattern(p2 + vec2(0.05, 0.0))) * 0.5;
          float rDy = (ripplePattern(p1 + vec2(0.0, 0.05)) + ripplePattern(p2 + vec2(0.0, 0.05))) * 0.5;
          vec3 n = normalize(vec3((rCenter - rDx) * 1.85, 1.0, (rCenter - rDy) * 1.85));

          // Crisp white foam along curb edges, crown edge, chute streaks & storm grates
          float curbFoam = smoothstep(0.15, 0.008, u) * (0.58 + 0.42 * sin(s * 9.5 - uTime * 5.2));
          float crownFoam = smoothstep(0.84, 0.99, u) * (0.42 + 0.4 * cos(s * 7.8 - uTime * 4.2));
          float chuteStreaks = chute * smoothstep(0.55, 0.9, rCenter) * 0.46;
          float waveCrestFoam = smoothstep(0.008, 0.021, vWave) * 0.65;

          float drainFoam = 0.0;
          for (int i = 0; i < 6; i++) {
            float d = length(vWorldPos.xz - uDrainPos[i].xz);
            float ring = smoothstep(1.35, 0.35, d) * smoothstep(0.08, 0.35, d);
            drainFoam += ring * (0.5 + 0.5 * sin(d * 18.0 - uTime * 7.5));
          }

          float foam = clamp(curbFoam * 0.85 + crownFoam * 0.48 + chuteStreaks + waveCrestFoam + drainFoam * 0.55, 0.0, 1.0);

          vec3 deepCol = vec3(0.05, 0.13, 0.2);
          vec3 shallowCol = vec3(0.11, 0.19, 0.26);
          vec3 baseCol = mix(shallowCol, deepCol, chute * 0.78 + 0.22);

          // Schlick Fresnel reflection mixing overcast sky + warm Queen St. storefronts
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float ndotv = max(dot(viewDir, n), 0.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 4.0);
          vec3 overcastSky = vec3(0.42, 0.52, 0.64);
          vec3 warmStorefront = vec3(1.05, 0.68, 0.36);
          vec3 reflCol = mix(overcastSky, warmStorefront, smoothstep(0.15, -0.35, sin(s * 0.3)) * 0.68);

          vec3 col = mix(baseCol, reflCol, clamp(fresnel * 0.78, 0.0, 0.82));
          // Specular glints from rain ripples
          vec3 lightDir = normalize(vec3(0.4, 0.82, 0.35));
          vec3 halfVec = normalize(lightDir + viewDir);
          float spec = pow(max(dot(n, halfVec), 0.0), 48.0) * 0.65;
          col += vec3(0.9, 0.95, 1.0) * spec;

          col = mix(col, vec3(0.9, 0.96, 1.0), foam * 0.82);

          float alpha = mix(0.64, 0.84, chute) * smoothstep(1.0, 0.9, u);
          alpha = max(alpha, foam * 0.88);
          gl_FragColor = vec4(col, clamp(alpha, 0.26, 0.94));
        }
      `,
    });

    return new THREE.Mesh(geo, mat);
  }

  /**
   * Towering multi-story Queen St. brick/stone storefronts with glowing interior
   * window textures, awnings, and streetlamps.
   */
  private buildTorontoCanyonProps(spline: TrackSpline): THREE.Group {
    const props = new THREE.Group();
    const brickMats = [
      new THREE.MeshStandardMaterial({ map: createBrickFacadeTexture('#683b32', 1), roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ map: createBrickFacadeTexture('#4d3c34', 2), roughness: 0.86 }),
      new THREE.MeshStandardMaterial({ map: createBrickFacadeTexture('#574a44', 3), roughness: 0.85 }),
    ];
    const neonMats = [
      new THREE.MeshBasicMaterial({ color: 0xff6b6b }),
      new THREE.MeshBasicMaterial({ color: 0x4ecdc4 }),
      new THREE.MeshBasicMaterial({ color: 0xffb703 }),
      new THREE.MeshBasicMaterial({ color: 0xff9b6a }),
    ];
    const storefrontMats = [
      new THREE.MeshBasicMaterial({ map: createStorefrontWindowTexture(0) }),
      new THREE.MeshBasicMaterial({ map: createStorefrontWindowTexture(1) }),
      new THREE.MeshBasicMaterial({ map: createStorefrontWindowTexture(2) }),
    ];
    const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x262b32, roughness: 0.42, metalness: 0.78 });
    const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe0b0 });
    const ttcRedMat = new THREE.MeshStandardMaterial({ color: 0xd92626, roughness: 0.45 });

    const awningGeo = new THREE.BoxGeometry(0.95, 0.16, 5.4);
    const windowGeo = new THREE.BoxGeometry(0.1, 1.85, 4.4);
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.085, 5.2, 8);
    const armGeo = new THREE.BoxGeometry(1.15, 0.06, 0.06);
    const bulbGeo = new THREE.SphereGeometry(0.14, 8, 8);
    const stopPoleGeo = new THREE.CylinderGeometry(0.035, 0.035, 2.5, 6);

    for (let s = 4; s < spline.totalLength; s += 11.0) {
      const idx = Math.floor(s / 11);
      const frame = spline.sampleAt(s);
      const yaw = Math.atan2(frame.forward.x, frame.forward.z);
      const height = 9.0 + (idx % 3) * 3.4;

      // Towering left-side Queen St. brick buildings
      const bGeo = new THREE.BoxGeometry(3.4, height, 10.6);
      const bPos = spline.toWorld(s, -7.8, CURB_HEIGHT + height * 0.5);
      const bMesh = new THREE.Mesh(bGeo, brickMats[idx % brickMats.length]);
      bMesh.position.set(bPos.x, bPos.y, bPos.z);
      bMesh.rotation.y = yaw;
      props.add(bMesh);

      // Opposite-side distant facades framing the street corridor
      if (idx % 2 === 0) {
        const oppGeo = new THREE.BoxGeometry(3.2, height * 0.9, 14.0);
        const oppPos = spline.toWorld(s, 11.8, height * 0.45);
        const oppMesh = new THREE.Mesh(oppGeo, brickMats[(idx + 1) % brickMats.length]);
        oppMesh.position.set(oppPos.x, oppPos.y, oppPos.z);
        oppMesh.rotation.y = yaw;
        props.add(oppMesh);
      }

      // Warm lit ground-floor shop windows with interior textures
      const wPos = spline.toWorld(s, -5.2, CURB_HEIGHT + 1.35);
      const wMesh = new THREE.Mesh(windowGeo, storefrontMats[idx % storefrontMats.length]);
      wMesh.position.set(wPos.x, wPos.y, wPos.z);
      wMesh.rotation.y = yaw;
      props.add(wMesh);

      const signPos = spline.toWorld(s, -4.75, CURB_HEIGHT + 2.55);
      const signMesh = new THREE.Mesh(awningGeo, neonMats[idx % neonMats.length]);
      signMesh.position.set(signPos.x, signPos.y, signPos.z);
      signMesh.rotation.y = yaw;
      props.add(signMesh);

      // Tall streetlamps with overhead arm
      if (idx % 2 === 0) {
        const pPos = spline.toWorld(s, -2.1, CURB_HEIGHT + 2.6);
        const pole = new THREE.Mesh(poleGeo, lampPoleMat);
        pole.position.set(pPos.x, pPos.y, pPos.z);
        props.add(pole);

        const armPos = spline.toWorld(s, -1.65, CURB_HEIGHT + 5.15);
        const arm = new THREE.Mesh(armGeo, lampPoleMat);
        arm.position.set(armPos.x, armPos.y, armPos.z);
        arm.rotation.y = yaw;
        props.add(arm);

        const gPos = spline.toWorld(s, -1.25, CURB_HEIGHT + 5.05);
        const bulb = new THREE.Mesh(bulbGeo, lampGlowMat);
        bulb.position.set(gPos.x, gPos.y, gPos.z);
        props.add(bulb);
      }
      if (idx % 6 === 2) {
        const stopPos = spline.toWorld(s + 3, -1.45, CURB_HEIGHT + 1.25);
        const stopPole = new THREE.Mesh(stopPoleGeo, ttcRedMat);
        stopPole.position.set(stopPos.x, stopPos.y, stopPos.z);
        props.add(stopPole);
      }
    }

    return props;
  }

  /**
   * Dark-grey Toronto Astral street furniture: transit shelters, dual-stream
   * litter/recycling bins, and iconic post-and-ring bike stands.
   */
  private buildAstralStreetFurniture(spline: TrackSpline): THREE.Group {
    const group = new THREE.Group();
    const astralMat = new THREE.MeshStandardMaterial({ color: 0x2c3037, roughness: 0.42, metalness: 0.68 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x8eb0c9,
      roughness: 0.1,
      metalness: 0.25,
      transparent: true,
      opacity: 0.34,
    });
    const adGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe4bd });
    const binMat = new THREE.MeshStandardMaterial({
      map: createAstralBinTexture(),
      roughness: 0.5,
      metalness: 0.45,
    });

    const ringGeo = new THREE.TorusGeometry(0.18, 0.025, 8, 16);
    const bikePostGeo = new THREE.CylinderGeometry(0.032, 0.035, 0.85, 8);
    const binGeo = new THREE.BoxGeometry(0.55, 1.05, 0.72);

    for (let s = 18; s < spline.totalLength - 20; s += 28) {
      const frame = spline.sampleAt(s);
      const yaw = Math.atan2(frame.forward.x, frame.forward.z);

      // Post-and-ring bike stand near the curb
      const standPos = spline.toWorld(s - 6, -1.65, CURB_HEIGHT);
      const post = new THREE.Mesh(bikePostGeo, astralMat);
      post.position.set(standPos.x, standPos.y + 0.425, standPos.z);
      post.castShadow = true;
      group.add(post);

      const ring = new THREE.Mesh(ringGeo, astralMat);
      ring.position.set(standPos.x, standPos.y + 0.58, standPos.z);
      ring.rotation.y = yaw + Math.PI * 0.5;
      ring.castShadow = true;
      group.add(ring);

      // Astral dual-stream litter bin
      const binPos = spline.toWorld(s + 5, -1.95, CURB_HEIGHT + 0.525);
      const bin = new THREE.Mesh(binGeo, binMat);
      bin.position.set(binPos.x, binPos.y, binPos.z);
      bin.rotation.y = yaw;
      bin.castShadow = true;
      group.add(bin);

      // Astral transit shelter every ~56 m
      if (Math.floor(s / 28) % 2 === 0) {
        const shelter = new THREE.Group();
        const shPos = spline.toWorld(s, -3.25, CURB_HEIGHT);
        shelter.position.set(shPos.x, shPos.y, shPos.z);
        shelter.rotation.y = yaw;

        // Curved roof canopy
        const roof = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 4.1), astralMat);
        roof.position.set(0, 2.38, 0);
        shelter.add(roof);

        // Support posts
        for (const zOff of [-1.85, 0, 1.85]) {
          const sp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.38, 0.08), astralMat);
          sp.position.set(-0.66, 1.19, zOff);
          shelter.add(sp);
        }

        // Glass back wall
        const backGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.0, 3.8), glassMat);
        backGlass.position.set(-0.66, 1.25, 0);
        shelter.add(backGlass);

        // Bench
        const bench = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 2.4), astralMat);
        bench.position.set(-0.34, 0.48, -0.2);
        shelter.add(bench);

        // Glowing ad poster box
        const adBox = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.6, 0.1), adGlowMat);
        adBox.position.set(-0.1, 1.2, -1.9);
        shelter.add(adBox);

        group.add(shelter);
      }
    }

    return group;
  }

  /** Everyday Toronto street litter & curb landmarks (coffee cups, bottle caps, reflector studs). */
  private buildMicroScaleProps(spline: TrackSpline): THREE.Group {
    const props = new THREE.Group();
    const cupBodyGeo = new THREE.CylinderGeometry(0.044, 0.031, 0.125, 10);
    const cupLidGeo = new THREE.CylinderGeometry(0.047, 0.046, 0.018, 10);
    const cupMat = new THREE.MeshStandardMaterial({ map: createCoffeeCupTexture(), roughness: 0.48 });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0xf2eee8, roughness: 0.4 });
    const capGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.008, 10);
    const capMat = new THREE.MeshStandardMaterial({ color: 0xffc83d, metalness: 0.68, roughness: 0.28 });
    const studGeo = new THREE.BoxGeometry(0.06, 0.016, 0.15);
    const studMat = new THREE.MeshBasicMaterial({ color: 0xe6edf5 });

    for (let s = 5; s < spline.totalLength; s += 9.0) {
      const idx = Math.floor(s / 9);
      const frame = spline.sampleAt(s);
      const yaw = Math.atan2(frame.forward.x, frame.forward.z);

      const studPos = spline.toWorld(s, -1.08, CURB_HEIGHT + 0.009);
      const stud = new THREE.Mesh(studGeo, studMat);
      stud.position.set(studPos.x, studPos.y, studPos.z);
      stud.rotation.y = yaw;
      props.add(stud);

      if (idx % 3 === 1) {
        const cupPos = spline.toWorld(s + 1.8, -1.32, CURB_HEIGHT + 0.063);
        const cup = new THREE.Mesh(cupBodyGeo, cupMat);
        cup.position.set(cupPos.x, cupPos.y, cupPos.z);
        cup.castShadow = true;
        props.add(cup);
        const lid = new THREE.Mesh(cupLidGeo, lidMat);
        lid.position.set(cupPos.x, cupPos.y + 0.068, cupPos.z);
        props.add(lid);
      }

      if (idx % 2 === 0) {
        const capPos = spline.toWorld(s + 3.4, -1.16, CURB_HEIGHT + 0.008);
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.set(capPos.x, capPos.y, capPos.z);
        props.add(cap);
      }
    }

    return props;
  }

  /**
   * Renders interactive realistic urban gutter debris matching exact 0.5s snag
   * collision hitboxes: wet maple leaves, crumpled Tim Hortons-style coffee cups,
   * twigs, and cigarette butts.
   */
  private buildDebrisMeshes(
    spline: TrackSpline,
    debrisItems: readonly GutterDebrisItem[]
  ): THREE.Group {
    const group = new THREE.Group();

    const leafMats = [
      new THREE.MeshStandardMaterial({
        map: createMapleLeafTexture('#b53324', '#4d140e'),
        alphaTest: 0.35,
        roughness: 0.32,
        side: THREE.DoubleSide,
      }),
      new THREE.MeshStandardMaterial({
        map: createMapleLeafTexture('#c96828', '#52280f'),
        alphaTest: 0.35,
        roughness: 0.34,
        side: THREE.DoubleSide,
      }),
      new THREE.MeshStandardMaterial({
        map: createMapleLeafTexture('#d49a2a', '#593f10'),
        alphaTest: 0.35,
        roughness: 0.36,
        side: THREE.DoubleSide,
      }),
      new THREE.MeshStandardMaterial({
        map: createMapleLeafTexture('#6e4526', '#2e1b0e'),
        alphaTest: 0.35,
        roughness: 0.4,
        side: THREE.DoubleSide,
      }),
    ];
    const leafGeo = new THREE.PlaneGeometry(0.14, 0.14);
    leafGeo.rotateX(-Math.PI / 2);

    const cupBodyGeo = new THREE.CylinderGeometry(0.036, 0.025, 0.105, 8);
    cupBodyGeo.rotateZ(Math.PI / 2);
    const cupLidGeo = new THREE.CylinderGeometry(0.038, 0.037, 0.015, 8);
    cupLidGeo.rotateZ(Math.PI / 2);
    const cupMat = new THREE.MeshStandardMaterial({ map: createCoffeeCupTexture(), roughness: 0.42 });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0xf0ece4, roughness: 0.38 });

    const twigGeo = new THREE.CylinderGeometry(0.005, 0.007, 0.17, 5);
    twigGeo.rotateZ(Math.PI / 2);
    const twigSubGeo = new THREE.CylinderGeometry(0.003, 0.004, 0.075, 4);
    twigSubGeo.rotateZ(Math.PI / 3);
    const twigMat = new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.72 });

    const cigPaperGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.032, 6);
    cigPaperGeo.rotateZ(Math.PI / 2);
    const cigFilterGeo = new THREE.CylinderGeometry(0.0046, 0.0046, 0.016, 6);
    cigFilterGeo.rotateZ(Math.PI / 2);
    const cigPaperMat = new THREE.MeshStandardMaterial({ color: 0xe6e2da, roughness: 0.85 });
    const cigFilterMat = new THREE.MeshStandardMaterial({ color: 0xc97b3e, roughness: 0.8 });

    for (const item of debrisItems) {
      const pos = spline.toWorld(item.s, item.t, 0.006);
      const holder = new THREE.Group();
      holder.position.set(pos.x, pos.y, pos.z);
      holder.rotation.y = item.rotation;
      holder.scale.setScalar(item.scale);

      if (item.kind === 'maple_leaf') {
        const leaf = new THREE.Mesh(leafGeo, leafMats[item.variant % leafMats.length]);
        leaf.position.y = 0.002;
        leaf.receiveShadow = true;
        holder.add(leaf);
      } else if (item.kind === 'coffee_cup') {
        const cup = new THREE.Mesh(cupBodyGeo, cupMat);
        // Slightly crumpled squashed profile
        cup.scale.set(1, 0.78, 1.08);
        cup.position.y = 0.022;
        cup.castShadow = true;
        holder.add(cup);
        const lid = new THREE.Mesh(cupLidGeo, lidMat);
        lid.position.set(0.052, 0.022, 0);
        holder.add(lid);
      } else if (item.kind === 'twig') {
        const mainTwig = new THREE.Mesh(twigGeo, twigMat);
        mainTwig.position.y = 0.005;
        holder.add(mainTwig);
        const branch = new THREE.Mesh(twigSubGeo, twigMat);
        branch.position.set(0.025, 0.008, 0.018);
        branch.rotation.y = 0.65;
        holder.add(branch);
      } else {
        const paper = new THREE.Mesh(cigPaperGeo, cigPaperMat);
        paper.position.set(-0.008, 0.004, 0);
        holder.add(paper);
        const filter = new THREE.Mesh(cigFilterGeo, cigFilterMat);
        filter.position.set(0.016, 0.004, 0);
        holder.add(filter);
      }

      group.add(holder);
    }

    return group;
  }

  private buildHazardVisuals(spline: TrackSpline, hazards: readonly GutterHazard[]): THREE.Group {
    const group = new THREE.Group();

    const soapMat = new THREE.MeshBasicMaterial({
      color: 0x62f2ff,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, metalness: 0.68, roughness: 0.42 });
    const jetMat = new THREE.MeshBasicMaterial({
      color: 0xd8f3ff,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const grateMat = new THREE.MeshStandardMaterial({
      map: createRustedIronTexture(),
      metalness: 0.85,
      roughness: 0.34,
    });
    const concreteLintelMat = new THREE.MeshStandardMaterial({ color: 0x454a52, roughness: 0.82 });
    const steamMat = new THREE.MeshBasicMaterial({
      color: 0xeef5fc,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const drainVoidMat = new THREE.MeshBasicMaterial({ color: 0x030508 });
    const swirlTex = createSwirlFunnelTexture();
    const vortexMat = new THREE.MeshBasicMaterial({
      map: swirlTex,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const eddyMat = new THREE.MeshBasicMaterial({
      color: 0x9ce6ff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const hazardStripeMat = new THREE.MeshStandardMaterial({ color: 0xffc300, roughness: 0.5 });

    for (const h of hazards) {
      const frame = spline.sampleAt(h.s);
      const yaw = Math.atan2(frame.forward.x, frame.forward.z);
      const widthM = h.halfWidthT * 2 * frame.halfWidth;
      const lenM = h.halfLengthS * 2;
      const centerPos = spline.toWorld(h.s, h.t, 0.004);

      if (h.type === 'soap_slick') {
        const geo = new THREE.PlaneGeometry(widthM, lenM);
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, soapMat);
        mesh.position.set(centerPos.x, centerPos.y, centerPos.z);
        mesh.rotation.y = yaw;
        group.add(mesh);
      } else if (h.type === 'downspout_jet') {
        const pipePos = spline.toWorld(h.s - h.halfLengthS * 0.4, -1.08, CURB_HEIGHT + 0.55);
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.35, 8), pipeMat);
        pipe.position.set(pipePos.x, pipePos.y, pipePos.z);
        group.add(pipe);

        const plumeGeo = new THREE.PlaneGeometry(widthM * 1.15, lenM * 0.95);
        plumeGeo.rotateX(-Math.PI / 2);
        const plume = new THREE.Mesh(plumeGeo, jetMat);
        plume.position.set(centerPos.x, centerPos.y + 0.003, centerPos.z);
        plume.rotation.y = yaw;
        group.add(plume);
      } else if (h.type === 'subway_grate') {
        const grateGeo = new THREE.BoxGeometry(widthM, 0.014, lenM * 0.85);
        const grate = new THREE.Mesh(grateGeo, grateMat);
        grate.position.set(centerPos.x, centerPos.y - 0.004, centerPos.z);
        grate.rotation.y = yaw;
        group.add(grate);

        for (let i = 0; i < 4; i++) {
          const pPos = spline.toWorld(h.s + (i - 1.5) * 1.6, h.t, 0.02);
          const puff = new THREE.Mesh(
            new THREE.SphereGeometry(0.085, 8, 8),
            steamMat.clone()
          );
          puff.position.set(pPos.x, pPos.y, pPos.z);
          this.steamPuffs.push({
            mesh: puff,
            basePos: new THREE.Vector3(pPos.x, pPos.y, pPos.z),
            phase: i * 0.25,
          });
          group.add(puff);
        }
      } else if (h.type === 'storm_drain') {
        // Upgraded Toronto cast-iron catch basin flush with gutter curb/bed
        const drainGroup = new THREE.Group();
        const pitY = gutterBedOffset(h.t);
        const drainWorld = spline.toWorld(h.s, h.t, pitY);
        drainGroup.position.set(drainWorld.x, drainWorld.y, drainWorld.z);
        drainGroup.rotation.y = yaw;

        // Dark recessed pit void
        const pit = new THREE.Mesh(new THREE.BoxGeometry(widthM, 0.018, lenM), drainVoidMat);
        pit.position.y = -0.006;
        drainGroup.add(pit);

        // Cast-iron outer frame flush around the grate opening
        const frameThick = 0.032;
        const topFrame = new THREE.Mesh(new THREE.BoxGeometry(widthM + frameThick * 2, 0.018, frameThick), grateMat);
        topFrame.position.set(0, 0.004, lenM * 0.5);
        drainGroup.add(topFrame);
        const botFrame = topFrame.clone();
        botFrame.position.z = -lenM * 0.5;
        drainGroup.add(botFrame);

        const leftFrame = new THREE.Mesh(new THREE.BoxGeometry(frameThick, 0.018, lenM), grateMat);
        leftFrame.position.set(-widthM * 0.5, 0.004, 0);
        drainGroup.add(leftFrame);
        const rightFrame = leftFrame.clone();
        rightFrame.position.x = widthM * 0.5;
        drainGroup.add(rightFrame);

        // Individual wet/rusted metal grate bars running lengthwise
        const barCount = Math.max(4, Math.round(widthM / 0.055));
        const barGeo = new THREE.BoxGeometry(0.018, 0.014, lenM - 0.02);
        for (let b = 1; b < barCount; b++) {
          const bar = new THREE.Mesh(barGeo, grateMat);
          bar.position.set(-widthM * 0.5 + (b / barCount) * widthM, 0.004, 0);
          drainGroup.add(bar);
        }

        // Cross tie-bars
        const crossGeo = new THREE.BoxGeometry(widthM, 0.012, 0.022);
        for (const zf of [-0.26, 0, 0.26]) {
          const cross = new THREE.Mesh(crossGeo, grateMat);
          cross.position.set(0, 0.003, zf * lenM);
          drainGroup.add(cross);
        }

        // Curb lintel collar if catch basin sits adjacent to curb
        if (h.t < -0.55) {
          const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, lenM * 1.08), concreteLintelMat);
          lintel.position.set(-widthM * 0.52 - 0.04, 0.09, 0);
          drainGroup.add(lintel);
        }

        group.add(drainGroup);

        // Animated water visibly swirling & funnelling down into the grates
        const vortexGeo = new THREE.PlaneGeometry(widthM * 1.9, lenM * 0.95);
        const vortex = new THREE.Mesh(vortexGeo, vortexMat);
        vortex.position.set(centerPos.x, 0.002 + spline.sampleAt(h.s).position.y, centerPos.z);
        vortex.rotation.x = -Math.PI / 2;
        this.drainVortices.push(vortex);
        group.add(vortex);
      } else if (h.type === 'eddy_zone') {
        const ringGeo = new THREE.RingGeometry(widthM * 0.25, widthM * 0.52, 24);
        const ring = new THREE.Mesh(ringGeo, eddyMat);
        ring.position.set(centerPos.x, centerPos.y + 0.003, centerPos.z);
        ring.rotation.x = -Math.PI / 2;
        this.eddyRings.push(ring);
        group.add(ring);
      } else if (h.type === 'low_clearance') {
        const clearY = h.clearanceM ?? 0.036;
        const barGeo = new THREE.BoxGeometry(widthM, 0.09, 0.55);
        const barPos = spline.toWorld(h.s, h.t, clearY + 0.045);
        const bar = new THREE.Mesh(barGeo, pipeMat);
        bar.position.set(barPos.x, barPos.y, barPos.z);
        bar.rotation.y = yaw;
        group.add(bar);

        const stripeGeo = new THREE.BoxGeometry(widthM * 1.01, 0.018, 0.57);
        const stripe = new THREE.Mesh(stripeGeo, hazardStripeMat);
        stripe.position.set(barPos.x, barPos.y - 0.036, barPos.z);
        stripe.rotation.y = yaw;
        group.add(stripe);
      }
    }

    return group;
  }

  /**
   * Articulated low-poly red-and-white TTC Flexity streetcar with glowing
   * headlights, red taillights, HVAC roof pods, and overhead pantograph arm.
   */
  private createTtcStreetcarMesh(): THREE.Group {
    const car = new THREE.Group();
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc81f27, roughness: 0.34, metalness: 0.25 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf2f0eb, roughness: 0.38 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x333840, roughness: 0.6 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.45, metalness: 0.8 });
    const winGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe4ad });
    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff8de });
    const taillightMat = new THREE.MeshBasicMaterial({ color: 0xff2828 });

    // Lower crimson body
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.32, 16.5), redMat);
    lower.position.y = 0.96;
    lower.castShadow = true;
    car.add(lower);

    // White mid-band
    const mid = new THREE.Mesh(new THREE.BoxGeometry(2.51, 1.32, 16.3), whiteMat);
    mid.position.y = 2.24;
    car.add(mid);

    // Warm interior window glow strips + Flexity dark pillars
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.88, 15.0), winGlowMat);
    win.position.y = 2.26;
    car.add(win);
    for (const zOff of [-5.2, -2.2, 2.2, 5.2]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.57, 0.96, 0.38), darkMetalMat);
      pillar.position.set(0, 2.26, zOff);
      car.add(pillar);
    }

    // Sloped dark windshield caps on both ends
    for (const dir of [1, -1]) {
      const nose = new THREE.Mesh(new THREE.BoxGeometry(2.46, 1.05, 0.35), darkMetalMat);
      nose.position.set(0, 2.15, dir * 8.15);
      car.add(nose);
    }

    // Roof shell & HVAC pods
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.34, 15.8), roofMat);
    roof.position.y = 3.06;
    car.add(roof);
    for (const zOff of [-4.4, 4.4]) {
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.24, 2.2), roofMat);
      hvac.position.set(0, 3.35, zOff);
      car.add(hvac);
    }

    // Pantograph arm reaching toward overhead catenary wire (y ~ 5.15 m)
    const pantoArm1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 0.08), darkMetalMat);
    pantoArm1.position.set(0, 3.85, -1.2);
    pantoArm1.rotation.x = 0.48;
    car.add(pantoArm1);
    const pantoArm2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 0.08), darkMetalMat);
    pantoArm2.position.set(0, 4.6, -1.25);
    pantoArm2.rotation.x = -0.42;
    car.add(pantoArm2);
    const contactBar = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.06, 0.14), darkMetalMat);
    contactBar.position.set(0, 5.1, -1.0);
    car.add(contactBar);

    // Twin glowing LED headlights (+Z front)
    for (const xOff of [-0.76, 0.76]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), headlightMat);
      lamp.position.set(xOff, 0.96, 8.28);
      car.add(lamp);
    }

    // Twin glowing red taillights (-Z rear)
    for (const xOff of [-0.78, 0.78]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), taillightMat);
      tail.position.set(xOff, 1.0, -8.28);
      car.add(tail);
    }

    return car;
  }

  private buildMarkerGate(spline: TrackSpline, s: number, color: number): THREE.Group {
    const gate = new THREE.Group();
    const frame = spline.sampleAt(s);
    const yaw = Math.atan2(frame.forward.x, frame.forward.z);

    const lineGeo = new THREE.BoxGeometry(frame.halfWidth * 2.1, 0.008, 0.16);
    const lineMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 });
    const linePos = spline.toWorld(s, 0.0, 0.005);
    const line = new THREE.Mesh(lineGeo, lineMat);
    line.position.set(linePos.x, linePos.y, linePos.z);
    line.rotation.y = yaw;
    gate.add(line);

    const postGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.48, 8);
    const postMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.4,
      roughness: 0.4,
    });
    const leftPos = spline.toWorld(s, -1.08, CURB_HEIGHT + 0.24);
    const leftPost = new THREE.Mesh(postGeo, postMat);
    leftPost.position.set(leftPos.x, leftPos.y, leftPos.z);
    gate.add(leftPost);

    const rightPos = spline.toWorld(s, 1.08, 0.24);
    const rightPost = new THREE.Mesh(postGeo, postMat);
    rightPost.position.set(rightPos.x, rightPos.y, rightPos.z);
    gate.add(rightPost);

    return gate;
  }
}
