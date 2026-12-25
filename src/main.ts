import { BoatRenderer } from './render/boatRenderer';
import { CameraRig } from './render/cameraRig';
import { GutterRenderer } from './render/gutterRenderer';
import { SceneManager } from './render/sceneManager';
import { RaceSimulation, type PlayerInput } from './sim/raceLoop';
import { MenuOverlay } from './ui/menuOverlay';
import { RaceHud } from './ui/raceHud';
import { createQueenStreetTrack } from './world/tracks/queenStreet';

function bootstrap(): void {
  const container = document.getElementById('canvas-container');
  if (!container) {
    throw new Error('Missing #canvas-container element.');
  }

  const track = createQueenStreetTrack();
  const sim = new RaceSimulation(track);
  const sceneManager = new SceneManager(container);
  const gutterRenderer = new GutterRenderer(track.spline, track.hazards, sim.debrisItems);
  const boatRenderer = new BoatRenderer();
  const cameraRig = new CameraRig(sceneManager.camera);
  const hud = new RaceHud();

  sceneManager.scene.add(gutterRenderer.group);
  sceneManager.scene.add(boatRenderer.root);

  const menu = new MenuOverlay({
    onBlueprintChange: (bp) => {
      sim.configureRace(bp);
    },
    onStartRace: (bp) => {
      sim.configureRace(bp);
      sim.startCountdown(3.0);
      cameraRig.reset();
    },
    onRetry: () => {
      sim.startCountdown(3.0);
      cameraRig.reset();
    },
    onBackToMenu: () => {
      sim.enterMenu();
      cameraRig.reset();
    },
  });

  // Start on the live rainy Toronto boat selector screen
  sim.configureRace(menu.getBlueprint());

  const pressedKeys = new Set<string>();
  let resetPending = false;

  const onKeyDown = (e: KeyboardEvent) => {
    if (
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }
    pressedKeys.add(e.code);

    const phase = sim.getPhase();
    if (e.code === 'KeyR' && !e.repeat && (phase === 'racing' || phase === 'finished')) {
      resetPending = true;
    } else if (e.code === 'Escape' && !e.repeat && phase !== 'menu') {
      sim.enterMenu();
      cameraRig.reset();
    } else if (e.code === 'Enter' && !e.repeat && phase === 'menu') {
      sim.configureRace(menu.getBlueprint());
      sim.startCountdown(3.0);
      cameraRig.reset();
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    pressedKeys.delete(e.code);
  };

  const onBlur = () => {
    pressedKeys.clear();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  const readInput = (): PlayerInput => {
    const left = pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft');
    const right = pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight');
    const forward = pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp');
    const back = pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown');
    const boost =
      pressedKeys.has('Space') || pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight');

    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    const trim = (forward ? 1 : 0) - (back ? 1 : 0);
    const resetRequested = resetPending;
    resetPending = false;

    return { steer, trim, boost, resetRequested };
  };

  // Render initial showcase frame
  const initialSnap = sim.getInterpolatedSnapshot();
  const initPos = boatRenderer.updateFleet(initialSnap.boats, track.spline);
  cameraRig.updateShowcase(initialSnap.player, track.spline, 0);
  sceneManager.updateRain(initPos, 0);
  hud.update(initialSnap, 0);
  menu.setPhase(initialSnap.phase, initialSnap);
  sceneManager.render();

  let lastTime = performance.now();
  const animate = (now: number) => {
    const frameDt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    const input = readInput();
    if (input.resetRequested) {
      sim.startCountdown(3.0);
      cameraRig.reset();
    } else {
      sim.advanceFrame(frameDt, input);
    }

    const snapshot = sim.getInterpolatedSnapshot();
    gutterRenderer.update(snapshot.elapsedTime, snapshot.streetcars, snapshot.player.s);
    const boatPos = boatRenderer.updateFleet(snapshot.boats, track.spline);

    if (snapshot.phase === 'menu') {
      cameraRig.updateShowcase(snapshot.player, track.spline, now * 0.001);
    } else {
      cameraRig.update(snapshot.player, track.spline, frameDt);
    }

    sceneManager.updateRain(boatPos, frameDt);
    hud.update(snapshot, frameDt);
    menu.setPhase(snapshot.phase, snapshot);
    sceneManager.render();

    requestAnimationFrame(animate);
  };

  requestAnimationFrame(animate);
}

bootstrap();
