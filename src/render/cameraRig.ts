import * as THREE from 'three';
import type { BoatState } from '../sim/raceLoop';
import { TrackSpline } from '../world/trackSpline';

export class CameraRig {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly smoothPos = new THREE.Vector3();
  private readonly smoothLookAt = new THREE.Vector3();
  private initialized = false;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  public reset(): void {
    this.initialized = false;
  }

  /**
   * Low-angle water-level orbit camera for previewing the folded micro-boat
   * live inside the rainy Toronto street gutter before racing.
   */
  public updateShowcase(state: BoatState, spline: TrackSpline, time: number): void {
    const targetRaw = spline.toWorld(state.s, state.t, 0.018);
    const orbitAngle = Math.sin(time * 0.45) * 0.85 + 0.42;
    const radius = 0.21;
    const frame = spline.sampleAt(state.s);

    const backX = -frame.forward.x * Math.cos(orbitAngle) + frame.right.x * Math.sin(orbitAngle);
    const backZ = -frame.forward.z * Math.cos(orbitAngle) + frame.right.z * Math.sin(orbitAngle);

    const desiredPos = new THREE.Vector3(
      targetRaw.x + backX * radius,
      targetRaw.y + 0.056,
      targetRaw.z + backZ * radius
    );
    const desiredLook = new THREE.Vector3(
      targetRaw.x + frame.forward.x * 0.05,
      targetRaw.y + 0.012,
      targetRaw.z + frame.forward.z * 0.05
    );

    if (!this.initialized) {
      this.smoothPos.copy(desiredPos);
      this.smoothLookAt.copy(desiredLook);
      this.initialized = true;
    } else {
      this.smoothPos.lerp(desiredPos, 0.14);
      this.smoothLookAt.lerp(desiredLook, 0.18);
    }

    this.camera.position.copy(this.smoothPos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.smoothLookAt);
    if (Math.abs(this.camera.fov - 56) > 0.1) {
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Ultra-low micro-boat chase camera (~5.2 cm above water, well below the
   * 22 cm concrete curb wall so Toronto feels towering and cavernous).
   */
  public update(state: BoatState, spline: TrackSpline, dt: number): void {
    const behindS = Math.max(0.4, state.s - 0.23);
    const aheadS = Math.min(spline.totalLength - 0.4, state.s + 0.92);

    // Keep camera laterally clear of the towering granite curb wall (t = -1.0)
    const camT = Math.max(-0.78, Math.min(0.88, state.t + 0.055));
    const lookT = Math.max(-0.82, Math.min(0.82, state.t * 0.8 + state.yaw * 0.18));

    const camV = 0.052 + state.airborneHeight * 0.72;
    const lookV = 0.028 + state.airborneHeight * 0.55;

    const targetPosRaw = spline.toWorld(behindS, camT, camV);
    const targetLookRaw = spline.toWorld(aheadS, lookT, lookV);

    const desiredPos = new THREE.Vector3(targetPosRaw.x, targetPosRaw.y, targetPosRaw.z);
    const desiredLook = new THREE.Vector3(targetLookRaw.x, targetLookRaw.y, targetLookRaw.z);

    if (!this.initialized) {
      this.smoothPos.copy(desiredPos);
      this.smoothLookAt.copy(desiredLook);
      this.initialized = true;
    } else {
      const clampedDt = Math.min(Math.max(dt, 0), 0.1);
      const posAlpha = 1 - Math.exp(-9.5 * clampedDt);
      const lookAlpha = 1 - Math.exp(-12.5 * clampedDt);
      this.smoothPos.lerp(desiredPos, posAlpha);
      this.smoothLookAt.lerp(desiredLook, lookAlpha);
    }

    this.camera.position.copy(this.smoothPos);

    // Brief micro-shake feedback on debris snag or bump impact
    if (state.debrisSnagTimer > 0 || state.collisionFlash > 0.2) {
      const amp = Math.max(
        state.debrisSnagTimer > 0 ? (state.debrisSnagTimer / 0.5) * 0.008 : 0,
        state.collisionFlash * 0.006
      );
      this.camera.position.x += Math.sin(state.elapsedTime * 95) * amp;
      this.camera.position.y += Math.cos(state.elapsedTime * 112) * amp * 0.7;
    }

    // Subtle water-line roll tilt for carving & bumping feel
    const frame = spline.sampleAt(state.s);
    const rollTilt = state.roll * 0.14;
    this.camera.up
      .set(
        frame.up.x + frame.right.x * rollTilt,
        frame.up.y + frame.right.y * rollTilt,
        frame.up.z + frame.right.z * rollTilt
      )
      .normalize();

    this.camera.lookAt(this.smoothLookAt);

    // Dynamic FOV kick calibrated for slower, grounded paper-boat speeds
    const speedRatio = Math.min(Math.max((state.vs - 1.2) / 3.4, 0), 1);
    const boostKick = (state.isBoosting ? 5.5 : 0) + (state.slingshotTimer > 0 ? 4.5 : 0);
    const targetFov = Math.min(78, 59 + speedRatio * 10 + boostKick);
    const fovAlpha = 1 - Math.exp(-5.0 * Math.min(Math.max(dt, 0), 0.1));
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov += (targetFov - this.camera.fov) * fovAlpha;
      this.camera.updateProjectionMatrix();
    }
  }
}
