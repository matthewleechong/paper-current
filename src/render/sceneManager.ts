import * as THREE from 'three';

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  private readonly container: HTMLElement;
  private readonly moonKey: THREE.DirectionalLight;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainOffsets: Float32Array;
  private readonly rainCount = 520;
  private readonly onResizeBound: () => void;

  constructor(container: HTMLElement) {
    this.container = container;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1a2430);
    this.scene.fog = new THREE.FogExp2(0x1d2835, 0.0155);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    // Near plane at 0.005 m prevents clipping when the camera skims 4–6 cm above water
    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.005, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Procedural PMREM overcast rainy Toronto street environment map
    this.envRT = this.buildOvercastCityEnvMap();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.92;

    // Rainy Toronto overcast dusk lighting
    const hemiLight = new THREE.HemisphereLight(0xb5cde3, 0x262930, 1.15);
    this.scene.add(hemiLight);

    // Key soft overcast skylight with tight real-time shadow frustum following the boat
    this.moonKey = new THREE.DirectionalLight(0xdcebff, 1.75);
    this.moonKey.position.set(5, 10, 4);
    this.moonKey.castShadow = true;
    this.moonKey.shadow.mapSize.set(1024, 1024);
    this.moonKey.shadow.camera.near = 1.0;
    this.moonKey.shadow.camera.far = 26.0;
    const frustum = 4.2;
    this.moonKey.shadow.camera.left = -frustum;
    this.moonKey.shadow.camera.right = frustum;
    this.moonKey.shadow.camera.top = frustum;
    this.moonKey.shadow.camera.bottom = -frustum;
    this.moonKey.shadow.bias = -0.0005;
    this.moonKey.shadow.normalBias = 0.015;
    this.scene.add(this.moonKey);
    this.scene.add(this.moonKey.target);

    // Warm sodium/storefront rim bounce from Queen St. facades
    const warmStreetRim = new THREE.DirectionalLight(0xffb870, 0.85);
    warmStreetRim.position.set(-14, 7.5, -5);
    this.scene.add(warmStreetRim);

    // Subtle cool sky edge fill from opposite street side
    const coolFill = new THREE.DirectionalLight(0x6c92ba, 0.45);
    coolFill.position.set(12, 6, -10);
    this.scene.add(coolFill);

    // Tight rain streaks clustered near the micro-boat chase camera
    this.rainOffsets = new Float32Array(this.rainCount * 3);
    const rainPositions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainOffsets[i * 3 + 0] = (Math.random() - 0.5) * 4.2;
      this.rainOffsets[i * 3 + 1] = Math.random() * 2.1;
      this.rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * 6.0;
    }

    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xd4e6f8,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);

    this.onResizeBound = () => this.handleResize();
    window.addEventListener('resize', this.onResizeBound);
  }

  /**
   * Builds a lightweight procedural overcast Toronto street canyon environment
   * map so wet asphalt, puddles, glass shelters, metal grates, and gutter water
   * pick up realistic sky and warm storefront reflections with zero external HDRIs.
   */
  private buildOvercastCityEnvMap(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();

    // Overcast dusk sky dome gradient via canvas texture
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 128;
    skyCanvas.height = 128;
    const ctx = skyCanvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0.0, '#445973');
      grad.addColorStop(0.35, '#7c94ad');
      grad.addColorStop(0.5, '#596b7e');
      grad.addColorStop(0.6, '#232830');
      grad.addColorStop(1.0, '#101419');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(40, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide })
    );
    envScene.add(skyDome);

    // Overhead soft diffused overcast light strip (the narrow strip of sky between buildings)
    const skyStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 52),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.65, 1.9), side: THREE.DoubleSide })
    );
    skyStrip.rotation.x = Math.PI / 2;
    skyStrip.position.y = 18;
    envScene.add(skyStrip);

    // Dark wet street canyon building walls
    const wallMat = new THREE.MeshBasicMaterial({ color: 0x1b1e24, side: THREE.DoubleSide });
    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(56, 22), wallMat);
    leftWall.position.set(-14, 8, 0);
    leftWall.rotation.y = Math.PI / 2;
    envScene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(56, 22), wallMat);
    rightWall.position.set(14, 8, 0);
    rightWall.rotation.y = -Math.PI / 2;
    envScene.add(rightWall);

    // Warm Queen St. glowing storefront windows reflecting in puddles
    const warmWindowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.2, 1.45, 0.78),
      side: THREE.DoubleSide,
    });
    const amberSignMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 1.1, 0.45),
      side: THREE.DoubleSide,
    });
    const redTtcGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.0, 0.35, 0.32),
      side: THREE.DoubleSide,
    });
    const coolCyanSignMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.55, 1.75, 1.85),
      side: THREE.DoubleSide,
    });

    for (let z = -22; z <= 22; z += 9) {
      const winL = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 2.4), warmWindowMat);
      winL.position.set(-13.8, 2.4, z);
      winL.rotation.y = Math.PI / 2;
      envScene.add(winL);

      const winR = new THREE.Mesh(
        new THREE.PlaneGeometry(4.5, 2.2),
        Math.abs(z) % 18 === 0 ? coolCyanSignMat : amberSignMat
      );
      winR.position.set(13.8, 2.8, z + 3);
      winR.rotation.y = -Math.PI / 2;
      envScene.add(winR);
    }

    // Passing red TTC reflection accent on right side
    const ttcGlow = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), redTtcGlowMat);
    ttcGlow.position.set(13.6, 2.1, -6);
    ttcGlow.rotation.y = -Math.PI / 2;
    envScene.add(ttcGlow);

    // Streetlamp soft halos along upper curb
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.0, 1.3) });
    for (let z = -20; z <= 20; z += 10) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 8), lampMat);
      lamp.position.set(-6.5, 10.5, z);
      envScene.add(lamp);
    }

    const rt = pmrem.fromScene(envScene, 0.04);
    skyTex.dispose();
    skyDome.geometry.dispose();
    (skyDome.material as THREE.Material).dispose();
    pmrem.dispose();
    return rt;
  }

  public updateRain(focusPos: THREE.Vector3, dt: number): void {
    // Keep soft shadow frustum tightly centered on the active micro-boat
    this.moonKey.position.set(focusPos.x + 5.0, focusPos.y + 10.0, focusPos.z + 4.0);
    this.moonKey.target.position.copy(focusPos);
    this.moonKey.target.updateMatrixWorld();

    const posAttr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const fallSpeed = 5.4;

    for (let i = 0; i < this.rainCount; i++) {
      const oi = i * 3;
      this.rainOffsets[oi + 1] -= fallSpeed * dt;
      if (this.rainOffsets[oi + 1] < -0.18) {
        this.rainOffsets[oi + 0] = (Math.random() - 0.5) * 4.2;
        this.rainOffsets[oi + 1] = 1.85 + Math.random() * 0.45;
        this.rainOffsets[oi + 2] = (Math.random() - 0.5) * 6.0;
      }

      const rx = focusPos.x + this.rainOffsets[oi + 0];
      const ry = focusPos.y + this.rainOffsets[oi + 1];
      const rz = focusPos.z + this.rainOffsets[oi + 2];

      const pi = i * 6;
      arr[pi + 0] = rx;
      arr[pi + 1] = ry;
      arr[pi + 2] = rz;
      arr[pi + 3] = rx - 0.008;
      arr[pi + 4] = ry - 0.1;
      arr[pi + 5] = rz + 0.016;
    }

    posAttr.needsUpdate = true;
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private handleResize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public dispose(): void {
    window.removeEventListener('resize', this.onResizeBound);
    this.envRT.dispose();
    this.renderer.dispose();
  }
}
