# Paper Current — Technical Architecture & Build Plan

This document defines the technical stack, system architecture, geometry-to-physics pipeline, and a **7-step incremental, testable build plan** for implementing [design.md](file:///c:/Users/matth/Downloads/NEWGAME/design.md).

---

## 1. Architecture Goals

1. **Geometry Drives Physics:** Boat performance is computed deterministically from the actual folded 3D mesh and paper stock—no hardcoded cheat tables per preset.
2. **Engine-Agnostic Core Simulation:** Origami folding, hull analysis, flow fields, and boat dynamics live in pure TypeScript modules with zero rendering dependencies, enabling fast automated unit/balance tests.
3. **Instant Iteration:** Lightweight browser-native stack with hot reload, procedural origami meshes, and no multi-gigabyte engine overhead.

---

## 2. Recommended Tech Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Language** | TypeScript (strict mode) | Strong typing for geometry, physics vectors, and data contracts. |
| **Build / Dev** | Vite | Sub-second HMR and clean bundling. |
| **3D Renderer** | Three.js (WebGL2) | Full control over procedural origami vertex buffers, custom wet-paper & flowing-water shaders, and curb-level camera work. |
| **Simulation & Physics** | Custom 60 Hz Fixed-Timestep Hydrodynamics + Lightweight 2.5D/3D Collision Solver | Purpose-built buoyancy, water drag, Marangoni boost, and debris-plowing physics are cleaner, more predictable, and easier to tune than fighting a generic rigid-body engine. |
| **UI / HUD** | Lightweight HTML/CSS Overlay (or Preact/React) | Clean separation between Workshop sliders/fold UI, HUD gauges, and the WebGL canvas. |
| **Testing** | Vitest | Fast unit tests for mesh validity, geometry-to-stat balance invariants, and deterministic physics steps. |

---

## 3. System Overview

```mermaid
flowchart LR
    subgraph Workshop["Origami Workshop"]
        FP["FoldParams + PaperStock"] --> FG["Fold Mesh Generator"]
        FG --> BM["BoatMesh (Vertices, Faces, Layers)"]
    end

    subgraph Analysis["Geometry Analyzer"]
        BM --> HA["HullAnalyzer"]
        HA --> BP["BoatPhysicsProfile"]
    end

    subgraph Simulation["Fixed-Timestep Sim (60 Hz)"]
        TR["Track Spline + FlowField"] --> SIM["Hydrodynamics & Race Sim"]
        BP --> SIM
        IN["Player / AI Input"] --> SIM
        EV["Dynamic Events (Waves, Jets, Vents)"] --> SIM
        SIM --> ST["RaceState Snapshot"]
    end

    subgraph Presentation["Renderer & UI"]
        ST --> R3["Three.js Scene + Shaders"]
        ST --> HUD["HUD & Audio"]
        BM --> R3
    end
```

---

## 4. Core Subsystems & Data Contracts

### 4.1 Origami Fold System (`src/origami/`)
Freeform arbitrary mesh sculpting is hard to keep physically foldable and visually crisp. Instead, we use a **Parametric Crease-Pattern Solver**:
- The boat is generated from a **symmetric crease graph** mapped to a rectangular paper sheet (`[-0.5, 0.5] x [-0.5, 0.5]`), guaranteeing every fold is continuous, crease-sharp, and animatable from flat sheet → finished boat.
- **Core `FoldParams` (0.0 to 1.0 normalized):**
  - `bowPointiness`: `0.0` (blunt/chisel wedge) → `1.0` (needle sharp prow).
  - `bowWedgeAngle`: Controls nose bevel/plow width and front fold reinforcement.
  - `beamWidth`: Narrow needle hull → wide catamaran/skimmer beam.
  - `wallHeight`: Low sleek gunwales → tall splash-guard walls.
  - `deckCoverage`: Open cockpit → partially folded-over bow deck.
  - `keelProfile`: Flat hydroplane bottom → deep V-keel.
  - `sternFlare`: Tapered tail → wide cupped/notched jet catcher.
  - `sailHeight`: Flat deck → classic tall origami center peak/fin.
- **Output (`BoatMesh`):**
  - Indexed vertex positions, crease normals (hard-edged per facet for authentic paper lighting), per-face `foldLayerCount` (thickness/stiffness), and UV coordinates for paper grain & print textures (newsprint text, flyer graphics, waxed craft grain).

### 4.2 Geometry-to-Physics Analyzer (`src/physics/hullAnalyzer.ts`)
Runs whenever a fold changes (takes < 1 ms) and outputs an immutable `BoatPhysicsProfile`:

```ts
export interface BoatPhysicsProfile {
  massKg: number;              // Paper area * stock density * reinforcement
  frontalDragCoeff: number;    // Derived from bow entry angle & submerged frontal area
  lateralGrip: number;         // Derived from keel depth & hull length
  debrisPlowPower: number;     // Derived from bow wedge width, bevel angle & nose layers
  snagRisk: number;            // Inverse of bow smoothness/wedge; high on thin needle tips
  rollStability: number;       // Derived from beam^2 & waterplane moment of inertia
  hydroplaneLift: number;      // Derived from flat bottom area & beam ratio
  splashResistance: number;    // Derived from freeboard (wallHeight) & deckCoverage
  absorptionRate: number;      // Derived from paper stock porosity & exposed surface
  sailThrustFactor: number;    // Derived from dorsal peak side/front cross-section
  glideLift: number;           // Derived from total horizontal wing/sail planform area
  boostCaptureFactor: number;  // Derived from stern cup/flare area
  clearanceHeight: number;     // Max Y vertex (determines if boat fits under low obstacles)
  hullWidth: number;           // Max X span (determines fit through gaps & over grate bars)
}
```

**Design Invariant Tests (Automated via Vitest):**
- Increasing `bowPointiness` strictly decreases `frontalDragCoeff` (higher clean-water top speed) while decreasing `debrisPlowPower` and increasing `snagRisk`.
- Increasing `bowWedgeAngle` increases `debrisPlowPower` and impact durability at a controlled cost to `frontalDragCoeff`.
- Increasing `beamWidth` increases `rollStability` and `hydroplaneLift` while increasing `hullWidth`.
- Increasing `wallHeight` / `deckCoverage` reduces splash water ingress while slightly raising mass and crosswind sensitivity.
- Increasing `sailHeight` boosts `sailThrustFactor` and `glideLift` while increasing `clearanceHeight`.

### 4.3 Gutter Track & Spline-Local Flow Field (`src/world/`)
A gutter track is authored as a smooth 3D **Catmull-Rom Centerline Spline** parameterized by longitudinal distance `s` (meters along the street) and lateral offset `t` (`-1` = curb wall, `+1` = street crown/traffic edge):
- **Track Segments** define slope grade, gutter width, curb height, asphalt roughness, and lane features.
- **Flow Field Query `sampleWater(s, t, time)`** returns:
  - `velocity: Vec2` (fast main chute, slow boundary layer near curb, swirling eddy vectors around corners/obstacles)
  - `depth: number` (deep channels vs shallow hydroplane flats)
  - `turbulence: number` (ripple amplitude & roll disturbance)
  - `surfaceHeight: number` (base slope + passing streetcar wave pulses)
- **Zone Triggers:**
  - `DownspoutJet`: Directional high-speed water impulse vector.
  - `SoapSlick`: Refills `soapReserve` (0–100%).
  - `SubwayGrate`: Vertical warm-air updraft (`liftForce` + negative `saturationDelta` to dry paper).
  - `StormDrain`: Downward vortex suction; boats fall in unless gliding, moving fast enough to skim, or wide enough to bridge grate bars.
  - `DebrisCluster`: Leaves/twigs with resistance threshold tested against `debrisPlowPower` and `snagRisk`.
  - `LowClearance`: Overhangs (parked bumper, low pipe) checked against `clearanceHeight`.

### 4.4 Fixed-Timestep Racing Simulation (`src/sim/`)
Runs at a fixed `dt = 1 / 60` seconds with render interpolation:
1. **Water Sampling (Multi-Point Hull Probes):** Sample `sampleWater` at 5 hull points (bow, stern, port, starboard, center) to compute realistic pitch, roll, buoyancy height, and whether a wave crest overtops the gunwales (`wallHeight`).
2. **Force Accumulation:**
   - **Current Advection & Hydrodynamic Drag:** Relative velocity between boat and local water flow, decomposed into longitudinal drag (`frontalDragCoeff`) and lateral keel resistance (`lateralGrip`).
   - **Carving & Eddy Slingshot:** Player steer input tilts roll angle, shifting lateral grip to carve curves; exiting high-vorticity curb eddies with aligned heading grants a natural slingshot impulse.
   - **Marangoni Soap Boost:** Pressing Boost drains `soapReserve` and applies forward stern thrust scaled by `boostCaptureFactor` (stronger on flared sterns, reduced if submerged/airborne).
   - **Wind & Updrafts:** Alley wind vectors and TTC grates apply thrust/lift scaled by `sailThrustFactor` and `glideLift`.
   - **Debris & Rival Collisions:** Leaf dams apply speed-bleed inversely proportional to `debrisPlowPower`; blunt/wedged bows push debris particles aside with minimal penalty, whereas sharp bows risk snagging if entering slowly.
3. **Sogginess Update:**
   - `saturation` increases from ambient rain, splashes overtopping `freeboard`, and hard impacts, scaled by `absorptionRate`.
   - `saturation` decreases inside warm `SubwayGrate` zones and under dry overhangs.
   - Effective mass scales with `1 + saturation * 0.65`, lowering ride height and dulling acceleration.

### 4.5 Visuals & Procedural Shaders (`src/render/`)
- **Paper Material Shader:** Vertex-colored crisp folds + procedural paper-stock texture + uniform `uSaturation` (`0..1`) that darkens albedo, adds wet specular sheen, increases slight translucency, and gently droops high-stress vertices when near 100% saturation.
- **Gutter Water Shader:** Animated flow-map UV scrolling driven by local `FlowField` velocity, Fresnel neon/sky reflections, foam streaks along curbs and around the boat's V-wake, and soapy rainbow iridescence over `SoapSlick` zones.
- **Curb-Level Camera:** Low spring-damped chase camera (~6–10 cm above water) with subtle water-line roll, FOV kick on boosts, and brief raindrop/splash lens cues.

---

## 5. Planned Project Structure

```text
NEWGAME/
├── design.md
├── architecture.md
├── package.json
├── tsconfig.json
├── vite.config.ts
├── index.html
└── src/
    ├── main.ts                 # App entry & state machine (Workshop / TestTrough / Race)
    ├── origami/
    │   ├── types.ts            # FoldParams, PaperStock, BoatMesh, BoatBlueprint
    │   ├── paperStocks.ts      # Newsprint, Glossy Flyer, Waxed Bag, Cardstock
    │   ├── foldSolver.ts       # Parametric crease generator -> BoatMesh
    │   └── presets.ts          # Needle, Icebreaker, Skimmer, Skiff, Schooner, JetCatcher
    ├── physics/
    │   ├── hullAnalyzer.ts     # BoatMesh + PaperStock -> BoatPhysicsProfile
    │   ├── hydrodynamics.ts    # Multi-point buoyancy, drag, carving, sogginess, boosts
    │   └── __tests__/          # Vitest balance & invariant test suites
    ├── world/
    │   ├── trackSpline.ts      # Catmull-Rom gutter geometry & (s, t) coordinate mapping
    │   ├── flowField.ts        # Velocity, depth, eddies, dynamic wave pulses
    │   ├── hazards.ts          # Debris, storm grates, downspouts, soap slicks, vents
    │   └── tracks/
    │       └── queenStreet.ts  # MVP Toronto track definition
    ├── sim/
    │   ├── raceLoop.ts         # Fixed 60 Hz deterministic simulation engine
    │   ├── aiController.ts     # Archetype-aware AI line selection & boost logic
    │   └── events.ts           # Timed streetcar/traffic wave scheduler
    ├── render/
    │   ├── sceneManager.ts     # Three.js renderer, lighting, rainy Toronto sky/fog
    │   ├── boatRenderer.ts     # Dynamic origami mesh + wetness shader + wake particles
    │   ├── gutterRenderer.ts   # Procedural curb/asphalt/water mesh + flowing water shader
    │   └── cameraRig.ts        # Curb-level chase cam + Workshop orbit cam
    └── ui/
        ├── workshopUI.ts       # Fold sliders, paper stock picker, derived stat readouts
        ├── testTroughUI.ts     # Mini flow/debris/wave sandbox controls
        └── raceHud.ts          # Speed, sogginess gauge, soap boost bar, position, minimap
```

---

## 6. Build Plan: 7 Small Testable Steps

Each step produces a runnable build and concrete verification checks before moving to the next.

### Step 1: Project Scaffold & Flowing Gutter Prototype
- **Goal:** Stand up the Vite + TypeScript + Three.js project with a playable placeholder boat moving down a simple sloped street gutter.
- **Scope:**
  - Initialize `package.json`, TypeScript, Vite, Vitest, and `src/main.ts`.
  - Build `trackSpline.ts` (basic 300 m sloped gutter with curb wall and street crown) and `gutterRenderer.ts` (asphalt, concrete curb, animated water strip).
  - Add a simple placeholder boat with fixed-timestep forward flow, left/right steering, curb collision bounce, and curb-level chase camera.
- **Testable Verification:**
  - `npm run dev` opens a playable 60 FPS scene in the browser.
  - Boat stays bounded between the curb and street edge, accelerates downhill, and responds smoothly to A/D or Left/Right steering.
  - `npm test` runs and passes a smoke test for spline `(s, t)` coordinate conversions.

### Step 2: Origami Fold Solver & Interactive Workshop
- **Goal:** Let players fold a real 3D paper boat from a flat sheet using parametric crease controls and save/load blueprints.
- **Scope:**
  - Implement `foldSolver.ts`, `paperStocks.ts`, and `presets.ts` (Needle, Wedged Icebreaker, Wide Skimmer, High-Wall Skiff, Tall-Sail Schooner, Flared-Stern Jet Catcher).
  - Build `workshopUI.ts` with live sliders for the 8 `FoldParams`, paper stock selector, and a fold-progress preview animation (flat sheet → folded boat).
  - Add JSON export/import and `localStorage` persistence for custom boats.
- **Testable Verification:**
  - Automated Vitest suite verifies every preset and randomized extreme `FoldParams` produce valid non-NaN vertices, positive surface area, and consistent face winding.
  - User can visually morph between a razor-pointed bow and a wide blunt wedge in real time and launch their folded boat into the Step 1 gutter.

### Step 3: Geometry-to-Physics Analyzer & Miniature Test Trough
- **Goal:** Derive all boat physics directly from the folded mesh and prove meaningful tradeoffs between boat shapes before building full races.
- **Scope:**
  - Implement `hullAnalyzer.ts` computing `BoatPhysicsProfile` purely from `BoatMesh` + `PaperStock`.
  - Add live derived performance readouts in the Workshop (Clean Speed, Debris Plow, Stability, Splash Defense, Wind/Glide, Boost Surge).
  - Build a compact **Test Trough** sandbox mode with toggles for *Clean Chute*, *Leaf Pile*, *Choppy Waves*, and *Wind Gust* to test how your fold behaves immediately.
- **Testable Verification:**
  - Automated Vitest balance assertions pass:
    - Needle preset has lower `frontalDragCoeff` (faster clean-water top speed) than Wedged Icebreaker.
    - Wedged Icebreaker has significantly higher `debrisPlowPower` and lower `snagRisk` than Needle.
    - High-Wall Skiff has higher `splashResistance` than low-gunwale builds.
    - Tall-Sail Schooner has higher `sailThrustFactor` and `glideLift`.
  - In the Test Trough, players can visibly watch a Needle overtake an Icebreaker in clean flow, then get bogged down by leaves while the Icebreaker plows straight through.

### Step 4: Full Hydrodynamics, Flow Field & Paper Sogginess
- **Goal:** Make the water feel alive and the paper feel physical.
- **Scope:**
  - Implement `flowField.ts` (fast central chute, slow curb boundary, corner eddies, shallow flats, ripple turbulence).
  - Implement 5-point buoyancy sampling in `hydrodynamics.ts` (realistic pitch, roll, bow-diving, hydroplaning, and eddy-slingshot cornering).
  - Add paper **Saturation (0–100%)** simulation and connect it to `boatRenderer.ts` (paper visibly darkens/droops as it gets wet, gains weight, and respawns if swamped at 100%).
- **Testable Verification:**
  - Unit tests verify buoyancy equilibrium, increased drag/weight at high saturation, and speed gain from exiting a corner eddy with correct heading.
  - Visually in-browser: boat pitches over ripples, rolls into turns, leaves a V-wake, darkens when taking heavy splashes, and handles noticeably heavier when soggy.

### Step 5: Realistic Boosts & Urban Racing Mechanics
- **Goal:** Implement the core gutter racing systems that turn realism into exciting moment-to-moment racing.
- **Scope:**
  - **Marangoni Soap Surge:** Place `SoapSlick` zones that charge `soapReserve`; Space/Shift triggers a surfactant foam trail and acceleration burst (scaled by `boostCaptureFactor`).
  - **Downspout Jets:** Side-entry high-velocity water streams that accelerate aligned boats and jostle misaligned ones.
  - **TTC Subway Grate Updrafts:** Vertical steam/warm-air zones that lift boats into glides (scaled by `glideLift` / `sailThrustFactor`) and rapidly reduce `saturation` (drying mechanic).
  - **Wake Hydro-Drafting:** Detect proximity inside a leading boat's V-wake to reduce frontal drag and build momentum.
- **Testable Verification:**
  - Automated tests verify measurable speed deltas for soap boost, downspout alignment, drafting drag reduction, and drying rate over subway grates.
  - Manual playtest confirms chaining a soap pickup → boost → subway grate glide/dry feels snappy and rewarding, and Flared-Stern / Tall-Sail builds feel distinct.

### Step 6: Toronto Street Hazards, Streetcar Waves & Full MVP Track
- **Goal:** Build *Queen St. Downpour* (~90–120s course) with iconic Toronto hazards and multi-line level design that rewards every fold archetype.
- **Scope:**
  - Implement `hazards.ts` (leaf dams, twig snags, open storm-drain grates with suction vortexes, low-clearance overhangs, curb ramps) and `events.ts` (telegraphed passing TTC streetcar/traffic bow waves).
  - Author `queenStreet.ts` with 4 distinct alternating street sections featuring parallel lines: clean chute, debris shortcut, grate-jump vent line, and wavy traffic bank.
  - Add basic curb-side Toronto environmental dressing (streetcar rails, brick storefronts, neon reflections, glowing grates, falling rain particles).
- **Testable Verification:**
  - Full run from start to finish completes cleanly with checkpoints and respawn handling for storm drains and 100% sogginess.
  - Verification run confirms at least 3 different archetypes (Needle, Wedged Icebreaker, Tall-Sail Schooner) can post competitive finish times by exploiting their preferred lines.

### Step 7: AI Rivals, Race Loop, HUD & Paper Stock Progression
- **Goal:** Tie everything together into a complete, replayable vertical slice.
- **Scope:**
  - Implement `aiController.ts` spawning 5 rival boats with distinct folded architectures; each AI evaluates upcoming lane tags and picks lines matching its strengths (e.g., Icebreaker takes leaf shortcuts, Schooner aims for grates).
  - Build `raceHud.ts` (position, timer, speed, sogginess indicator, soap boost bar, incoming wave alert, mini-track progress).
  - Connect full game loop: **Workshop → Test Trough → 6-Boat Race / Time Trial → Finish Summary → Refold**, with unlockable Toronto paper stocks.
- **Testable Verification:**
  - Headless Vitest race simulation (running 20 simulated AI heats across presets) confirms no single preset dominates > 45% of wins across mixed weather/track conditions.
  - End-to-end manual playthrough from fresh load → custom fold → test trough → complete 6-boat race → unlock paper stock → restart with zero console errors.
