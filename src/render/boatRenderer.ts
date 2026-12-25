import * as THREE from 'three';
import { generateOrigamiMesh } from '../origami/foldSolver';
import { PAPER_STOCKS } from '../origami/paperStocks';
import type { BoatBlueprint } from '../origami/types';
import type { BoatState } from '../sim/raceLoop';
import { TrackSpline } from '../world/trackSpline';

interface BoatVisual {
  group: THREE.Group;
  hullMesh: THREE.Mesh;
  hullMat: THREE.MeshStandardMaterial;
  wakeMesh: THREE.Mesh;
  wakeMat: THREE.MeshBasicMaterial;
  boostMesh: THREE.Mesh;
  boostMat: THREE.MeshBasicMaterial;
  splashMesh: THREE.Mesh;
  splashMat: THREE.MeshBasicMaterial;
  markerMesh: THREE.Mesh | null;
  blueprintKey: string;
}

function makeBlueprintKey(bp: BoatBlueprint): string {
  const p = bp.params;
  return `${bp.stockId}|${bp.accentHex ?? 0}|${p.bowPointiness.toFixed(2)}|${p.bowWedgeAngle.toFixed(2)}|${p.beamWidth.toFixed(2)}|${p.wallHeight.toFixed(2)}|${p.deckCoverage.toFixed(2)}|${p.keelProfile.toFixed(2)}|${p.sternFlare.toFixed(2)}|${p.sailHeight.toFixed(2)}`;
}

function buildOrigamiBufferGeometry(bp: BoatBlueprint): THREE.BufferGeometry {
  const stock = PAPER_STOCKS[bp.stockId];
  const meshData = generateOrigamiMesh(bp.params, stock, bp.accentHex);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(meshData.positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(meshData.colors, 3));

  // Generate clean planar UVs from boat local coordinates so the fibrous paper bump map tiles evenly
  const vertCount = meshData.positions.length / 3;
  const uvs = new Float32Array(vertCount * 2);
  for (let i = 0; i < vertCount; i++) {
    const x = meshData.positions[i * 3 + 0];
    const y = meshData.positions[i * 3 + 1];
    const z = meshData.positions[i * 3 + 2];
    uvs[i * 2 + 0] = (x + y * 0.65) * 28.0 + 0.5;
    uvs[i * 2 + 1] = (z + y * 0.45) * 28.0 + 0.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Procedural fibrous cotton/pulp paper bump texture. */
function createPaperFiberBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    let seed = 9091;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Subtle pulp grain noise
    for (let i = 0; i < 3600; i++) {
      const g = Math.floor(104 + rand() * 52);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }

    // Crisscrossing fine cellulose fibers
    for (let i = 0; i < 340; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 8 + rand() * 26;
      const ang = rand() * Math.PI * 2;
      const g = rand() > 0.5 ? 175 : 88;
      ctx.strokeStyle = `rgba(${g},${g},${g},0.35)`;
      ctx.lineWidth = 0.8 + rand() * 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWakeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);

    // Soft outer turbulent wash
    ctx.strokeStyle = 'rgba(186, 228, 252, 0.38)';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(58, 10);
    ctx.lineTo(22, 122);
    ctx.moveTo(70, 10);
    ctx.lineTo(106, 122);
    ctx.stroke();

    // Crisp bright white V-wake foam arms
    ctx.strokeStyle = 'rgba(244, 250, 255, 0.95)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(59, 6);
    ctx.lineTo(13, 122);
    ctx.moveTo(69, 6);
    ctx.lineTo(115, 122);
    ctx.stroke();

    // Secondary feathered inner ripple
    ctx.strokeStyle = 'rgba(225, 244, 255, 0.58)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(61, 18);
    ctx.lineTo(36, 118);
    ctx.moveTo(67, 18);
    ctx.lineTo(92, 118);
    ctx.stroke();

    // Tiny foam bubbles along wake edges
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 24; i++) {
      const f = i / 24;
      const y = 16 + f * 102;
      const spread = 10 + f * 42;
      ctx.beginPath();
      ctx.arc(64 - spread + (i % 3) * 3, y, 1.5 + (i % 2), 0, Math.PI * 2);
      ctx.arc(64 + spread - (i % 3) * 3, y, 1.5 + ((i + 1) % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return new THREE.CanvasTexture(canvas);
}

function createSplashRingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(235, 248, 255, 0.9)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(64, 64, 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(180, 226, 255, 0.45)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(64, 64, 54, 0, Math.PI * 2);
    ctx.stroke();
  }
  return new THREE.CanvasTexture(canvas);
}

function createSoapStreamerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(110, 245, 255, 0.95)');
    grad.addColorStop(0.45, 'rgba(255, 130, 235, 0.65)');
    grad.addColorStop(1, 'rgba(140, 255, 210, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(42, 0);
    ctx.lineTo(58, 128);
    ctx.lineTo(6, 128);
    ctx.closePath();
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

/**
 * Renders the full 6-boat origami fleet at micro scale (~6–8.5 cm boats),
 * with fibrous paper bump textures, soggy darkening & semi-translucency,
 * soft shadows, crisp white V-wakes, debris splash rings, and soap streamers.
 */
export class BoatRenderer {
  public readonly root = new THREE.Group();
  private readonly visuals = new Map<string, BoatVisual>();
  private readonly paperBumpTex: THREE.CanvasTexture;
  private readonly wakeGeo: THREE.PlaneGeometry;
  private readonly wakeTex: THREE.CanvasTexture;
  private readonly boostGeo: THREE.PlaneGeometry;
  private readonly boostTex: THREE.CanvasTexture;
  private readonly splashGeo: THREE.PlaneGeometry;
  private readonly splashTex: THREE.CanvasTexture;
  private readonly markerGeo: THREE.ConeGeometry;

  private readonly basisMatrix = new THREE.Matrix4();
  private readonly localRot = new THREE.Euler(0, 0, 0, 'ZXY');
  private readonly localQuat = new THREE.Quaternion();
  private readonly basisQuat = new THREE.Quaternion();

  constructor() {
    this.paperBumpTex = createPaperFiberBumpTexture();

    // Micro-scale V-wake (0.12 m wide x 0.28 m long)
    this.wakeGeo = new THREE.PlaneGeometry(0.12, 0.28, 1, 1);
    this.wakeGeo.rotateX(-Math.PI / 2);
    this.wakeGeo.translate(0, 0.0025, 0.16);
    this.wakeTex = createWakeTexture();

    // Iridescent Marangoni dish-soap streamer
    this.boostGeo = new THREE.PlaneGeometry(0.068, 0.22, 1, 1);
    this.boostGeo.rotateX(-Math.PI / 2);
    this.boostGeo.translate(0, 0.004, 0.13);
    this.boostTex = createSoapStreamerTexture();

    // Expanding splash ring triggered on debris snags / collisions
    this.splashGeo = new THREE.PlaneGeometry(0.13, 0.13, 1, 1);
    this.splashGeo.rotateX(-Math.PI / 2);
    this.splashGeo.translate(0, 0.0045, 0);
    this.splashTex = createSplashRingTexture();

    // Small downward-pointing rival chevron floating slightly above CPU boats
    this.markerGeo = new THREE.ConeGeometry(0.009, 0.018, 4);
    this.markerGeo.rotateX(Math.PI);
  }

  private getOrCreateVisual(state: BoatState): BoatVisual {
    const existing = this.visuals.get(state.id);
    if (existing) {
      const nextKey = makeBlueprintKey(state.blueprint);
      if (existing.blueprintKey !== nextKey) {
        existing.hullMesh.geometry.dispose();
        existing.hullMesh.geometry = buildOrigamiBufferGeometry(state.blueprint);
        existing.blueprintKey = nextKey;
      }
      return existing;
    }

    const group = new THREE.Group();
    const stock = PAPER_STOCKS[state.stockId];
    const hullMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: this.paperBumpTex,
      bumpScale: 0.0024,
      roughness: stock.baseRoughness,
      metalness: 0.03,
      envMapIntensity: 0.9,
      side: THREE.DoubleSide,
      flatShading: true,
      transparent: false,
      opacity: 1.0,
    });
    const hullMesh = new THREE.Mesh(buildOrigamiBufferGeometry(state.blueprint), hullMat);
    hullMesh.castShadow = true;
    hullMesh.receiveShadow = true;
    group.add(hullMesh);

    const wakeMat = new THREE.MeshBasicMaterial({
      map: this.wakeTex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const wakeMesh = new THREE.Mesh(this.wakeGeo, wakeMat);
    group.add(wakeMesh);

    const boostMat = new THREE.MeshBasicMaterial({
      map: this.boostTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const boostMesh = new THREE.Mesh(this.boostGeo, boostMat);
    group.add(boostMesh);

    const splashMat = new THREE.MeshBasicMaterial({
      map: this.splashTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const splashMesh = new THREE.Mesh(this.splashGeo, splashMat);
    group.add(splashMesh);

    let markerMesh: THREE.Mesh | null = null;
    if (!state.isPlayer) {
      const markerMat = new THREE.MeshBasicMaterial({
        color: state.accentHex,
        transparent: true,
        opacity: 0.85,
      });
      markerMesh = new THREE.Mesh(this.markerGeo, markerMat);
      markerMesh.position.set(0, 0.068, 0);
      group.add(markerMesh);
    }

    this.root.add(group);
    const vis: BoatVisual = {
      group,
      hullMesh,
      hullMat,
      wakeMesh,
      wakeMat,
      boostMesh,
      boostMat,
      splashMesh,
      splashMat,
      markerMesh,
      blueprintKey: makeBlueprintKey(state.blueprint),
    };
    this.visuals.set(state.id, vis);
    return vis;
  }

  public updateFleet(boats: readonly BoatState[], spline: TrackSpline): THREE.Vector3 {
    let playerPos = new THREE.Vector3();

    for (const state of boats) {
      const vis = this.getOrCreateVisual(state);
      const frame = spline.sampleAt(state.s);
      const pos = spline.toWorld(state.s, state.t, 0.004 + state.bobOffset);
      vis.group.position.set(pos.x, pos.y, pos.z);

      const cosY = Math.cos(state.yaw);
      const sinY = Math.sin(state.yaw);
      const boatForward = new THREE.Vector3(
        frame.forward.x * cosY + frame.right.x * sinY,
        frame.forward.y * cosY + frame.right.y * sinY,
        frame.forward.z * cosY + frame.right.z * sinY
      ).normalize();

      const trackUp = new THREE.Vector3(frame.up.x, frame.up.y, frame.up.z).normalize();
      const boatRight = new THREE.Vector3().crossVectors(boatForward, trackUp).normalize();
      const boatUp = new THREE.Vector3().crossVectors(boatRight, boatForward).normalize();
      const boatBack = boatForward.clone().negate();

      this.basisMatrix.makeBasis(boatRight, boatUp, boatBack);
      this.basisQuat.setFromRotationMatrix(this.basisMatrix);

      this.localRot.set(state.pitch, 0, state.roll, 'ZXY');
      this.localQuat.setFromEuler(this.localRot);
      vis.hullMesh.quaternion.copy(this.basisQuat).multiply(this.localQuat);

      // Wetness / sogginess feedback: darkens paper, adds wet gloss, turns semi-translucent, droops
      const sat = state.saturation;
      const brightness = 1.0 - sat * 0.48;
      vis.hullMat.color.setRGB(brightness, brightness * (1 - sat * 0.05), brightness * (1 - sat * 0.07));
      const baseRough = PAPER_STOCKS[state.stockId].baseRoughness;
      vis.hullMat.roughness = baseRough * (1 - sat * 0.72) + 0.14 * sat;
      const shouldBeTranslucent = sat > 0.08;
      if (vis.hullMat.transparent !== shouldBeTranslucent) {
        vis.hullMat.transparent = shouldBeTranslucent;
        vis.hullMat.needsUpdate = true;
      }
      vis.hullMat.opacity = 1.0 - Math.max(0, sat - 0.08) * 0.36;
      const droopY = 1.0 - Math.max(0, sat - 0.52) * 0.35;
      vis.hullMesh.scale.set(1 + Math.max(0, sat - 0.68) * 0.14, droopY, 1);

      // Respawn blink
      if (state.respawnTimer > 0) {
        vis.hullMesh.visible = Math.floor(state.respawnTimer * 14) % 2 === 0;
      } else {
        vis.hullMesh.visible = true;
      }

      // Pin wake flat to water surface even while gliding airborne over subway grates
      vis.wakeMesh.position.set(0, -state.airborneHeight, 0);
      vis.wakeMesh.quaternion.copy(this.basisQuat);
      const speedNorm = Math.min(Math.max((state.vs - 0.45) / 3.2, 0), 1);
      const airFade = Math.max(0, 1 - state.airborneHeight / 0.03);
      vis.wakeMat.opacity = (0.2 + speedNorm * 0.62) * airFade;
      vis.wakeMesh.scale.set(0.75 + speedNorm * 0.52, 1, 0.72 + speedNorm * 0.85);

      // Soap boost / slingshot neon foam streamer
      const activeBoost = state.isBoosting || state.slingshotTimer > 0 || state.eddySlingshotTimer > 0;
      vis.boostMesh.position.set(0, -state.airborneHeight * 0.5, 0);
      vis.boostMesh.quaternion.copy(this.basisQuat);
      vis.boostMat.opacity = activeBoost ? 0.78 : state.draftFactor > 0.25 ? 0.28 : 0;
      vis.boostMesh.scale.set(1, 1, activeBoost ? 1.25 : 0.75);

      // Brief splash ring feedback when bumping debris or rival boats
      const splashStrength = Math.max(state.collisionFlash, state.debrisSnagTimer > 0 ? state.debrisSnagTimer / 0.5 : 0);
      vis.splashMesh.position.set(0, -state.airborneHeight, 0);
      vis.splashMesh.quaternion.copy(this.basisQuat);
      vis.splashMat.opacity = splashStrength > 0.05 ? splashStrength * 0.78 : 0;
      const splashScale = 0.65 + (1.0 - splashStrength) * 0.95;
      vis.splashMesh.scale.set(splashScale, 1, splashScale);

      if (vis.markerMesh) {
        vis.markerMesh.position.set(0, 0.058 + Math.sin(state.elapsedTime * 5 + state.s) * 0.004, 0);
        vis.markerMesh.rotation.y = state.elapsedTime * 2.2;
      }

      if (state.isPlayer) {
        playerPos = new THREE.Vector3(pos.x, pos.y, pos.z);
      }
    }

    return playerPos;
  }

  /** Single-boat helper kept for compatibility. */
  public update(state: BoatState, spline: TrackSpline): THREE.Vector3 {
    return this.updateFleet([state], spline);
  }
}
