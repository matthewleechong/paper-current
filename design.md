# Paper Current: Toronto Gutter Racing — Game Design Blueprint

*(Working Title: **Paper Current**)*

---

## 1. High Concept & Design Pillars

**Elevator Pitch:**
A grounded, tactile street-level racing game where you fold your own origami paper boat and race it through the rain-flooded gutters of Toronto. Every crease you make reshapes the boat's physical geometry—directly governing its hydrodynamics, durability, wave handling, and wind-catching ability—turning realistic gutter phenomena like downspout jets, passing streetcar waves, subway vent updrafts, and dish-soap surface-tension bursts into high-skill racing mechanics.

### Core Pillars
1. **Tactile Micro-Scale Realism:** The world is rendered from an inch above the asphalt. Curbs feel like canyon walls, a maple leaf is a roadblock, a storm drain is a lethal abyss, and wet paper gradually darkens, softens, and grows heavy as it drinks water.
2. **Shape Is Strategy (No Fake Stat Sliders):** Boat performance comes directly from your folded architecture—not arbitrary upgrade points. A razor-pointed racer dominates clean chutes, while a blunt-wedged icebreaker, wide catamaran, or tall-sailed schooner excels in debris, surf, and urban wind gusts.
3. **Grounded Racing Mechanics:** Classic arcade racing thrills (boosts, drafting, drifting, jumps, shortcuts) are translated into real-world physics and everyday Toronto street events.

---

## 2. Setting & Visual Identity: Rainy Toronto at Curb-Level

Racing takes place during heavy Ontario downpours and spring snowmelts along iconic Toronto street corridors, seen from water level:

- **Visual Anchors:** Wet cracked asphalt, towering granite/concrete curbs, gleaming TTC streetcar tracks, red-and-white streetcars roaring overhead, steamy sidewalk subway grates, neon diner/shop reflections, maple keys and fallen leaves, discarded Tims-style coffee cups, bottle caps, and brick alley downspouts.
- **Course Variety (Planned Tracks):**
  1. **Queen St. Downpour (Starter Track):** Long, fast sloped gutter run with clean drainage chutes, frequent roof downspouts, leaf piles, and periodic streetcar splash waves.
  2. **Kensington Alley Runoff (Technical / Debris Heavy):** Tight brick alleys, cobblestones, twig logjams, soapy restaurant runoff, and sharp 90° curb turns with strong eddies.
  3. **Spadina & Dundas Rush (Traffic & Wind):** Wide multi-lane gutter channels, intense traffic bow waves, open storm grates, and alley crosswinds.
  4. **Financial District Grate Drop (High-Speed Vertical):** Steep concrete grades, massive TTC subway vent updrafts for long glides over double storm drains, and skyscraper wind tunnels.

---

## 3. Realistic Racing Mechanics (Grounded Arcade Systems)

Instead of sci-fi nitro pads, every racing mechanic has a real physical basis in a city gutter:

### A. Boost & Speed Mechanics
| Racing Mechanic | Real-World Gutter Implementation | How It Plays |
| :--- | :--- | :--- |
| **Active Nitro Boost** | **Marangoni Soap Surge** (real-life dish-soap boat physics) | Pass through soapy runoff/detergent suds to fill your **Soap Reserve**. Triggering boost releases a surfactant trail behind your stern, collapsing surface tension and catapulting the boat forward. |
| **Boost Pads** | **Downspout Jets & Culvert Chutes** | Water shooting out of building drainpipes creates high-velocity thrust zones. Entering aligned gives a massive speed surge; entering sideways can spin or swamp low-walled boats. |
| **Wave Surfing** | **Streetcar & Traffic Bow Waves** | Passing TTC streetcars and cabs send rolling wakes down the gutter (telegraphed by audio rumble and headlight glare). Catch the wave crest at an angle to surf at extreme speed—or get swamped if caught broadside. |
| **Drafting / Slipstream** | **Hydro-Drafting (V-Wake)** | Tucking inside the smooth V-shaped wake of a rival boat or large floating debris reduces bow resistance and steadily builds momentum for a slingshot overtake. |
| **Jumps & Gliding** | **TTC Subway Grate Updrafts & Curb Ramps** | Warm air blasting up through sidewalk subway vents lifts boats over lethal storm drains, lets you skip flooded chicanes, and **dries out wet paper** mid-air. |

### B. Handling & Cornering
- **Weight-Shift Carving:** Leaning left/right tilts the hull to dig a chine (folded edge) into the water for sharper turns.
- **Eddy Slingshot (Drifting Equivalent):** Around curb bends, parked tires, and storm-drain rims, swirling eddies form. Carving into an eddy's outer current lets you rotate quickly and whip out of the corner with bonus exit speed—mistime it and the vortex drags you inward.
- **Hull Flex / Hop:** A small timed flex lets you pop the bow over small twigs, ripples, or curb lips.

### C. Sogginess & Structural Integrity (Risk-Reward Loop)
Paper isn't steel. Every boat tracks **Saturation (0%–100%)** and **Crease Integrity**:
- **Getting Wet:** Heavy rain, wave splashes, submarining your bow, and scraping rough concrete increase saturation.
- **Effects of Sogginess:** As saturation climbs, the paper visibly darkens and softens. Weight increases (slower acceleration, lower ride height), making you more likely to take on splashes. At 100%, the hull loses rigidity and begins to sink/unfold (automatic respawn on the nearest upstream dry lip with a time penalty).
- **Drying Out:** Riding over warm **TTC subway grates**, passing under dry awnings/scaffolding, or maintaining high airflow at top speed evaporates moisture and restores crispness.

---

## 4. Origami Folding System & Shape-to-Stat Balance

Players build their boat in an interactive **Folding Workshop** starting from a single flat sheet of paper. Rather than picking cosmetic skins, the player adjusts real crease folds (bow angle, nose width/bluntness, hull beam, side-wall height, keel profile, stern shape, and center dorsal peak/sail).

### Geometry-Derived Physics
All boat stats are calculated directly from the folded 3D mesh:
- **Bow Entry Angle & Frontal Cross-Section** → Water drag & top speed in clean flow.
- **Bow Wedge / Bluntness & Fold Reinforcement** → Debris-plowing force, snag resistance, and collision durability.
- **Beam-to-Length Ratio (Width)** → Roll stability, hydroplaning over shallow pavement, and cornering grip.
- **Freeboard (Wall Height) & Deck Closure** → Splash rejection and resistance to water ingress.
- **Dorsal Peak / Sail Area** → Thrust gained from alley wind gusts and glide distance over subway grates.
- **Stern Flare / Notch Width** → Efficiency at capturing downspout jets and Marangoni soap bursts.

### Why Non-Traditional Shapes Shine (Balance Matrix)
A sharp, traditional pointed paper boat is **not** strictly best. Every course features multiple racing lines and weather/debris conditions that reward distinct architectures:

| Fold Archetype | Key Geometric Features | Strengths (Pluses) | Tradeoffs (Minuses) | Best Track Lines |
| :--- | :--- | :--- | :--- | :--- |
| **Needle Racer** *(Traditional Pointed)* | Sharp acute bow, narrow beam, low sleek profile | Highest top speed in clean water; minimal drag; razor-tight fits through narrow gaps | Snags easily on twigs/leaves; bow submarines into big waves (fast sogginess); easily bumped off-line | Clean central gutter chutes, long straightaways |
| **Wedged Icebreaker** *(Blunt / Chisel Prow)* | Folded-back blunt or wide-angled wedge nose, thick multi-layer prow | **Plows straight through leaf dams & twigs** with minimal slowdown; rides *over* streetcar waves instead of diving under; bounces off curbs/rivals without crumpling | ~10–15% lower top speed in glassy straight water; wider turning radius | Debris-choked shortcuts, heavy traffic surf zones, tight pack battles |
| **Wide Skimmer / Catamaran** | Broad flat hull, dual outer chines/pontoons | Extreme stability in chaotic eddies & cross-splashes; **hydroplanes** fast over ultra-shallow curb flats; bridges narrow grate gaps; elite eddy-carving control | Higher frontal drag in deep water; harder to squeeze between tight debris | Shallow sidewalk-spill shortcuts, winding eddy corners |
| **High-Wall Skiff** *(Deep Hull / Covered Bow)* | Tall folded gunwales, partially decked-over nose | **Shrugs off downpours and traffic splashes**; stays dry far longer than low racers; survives heavy turbulence without swamping | Catching side-winds pushes it off-line; slightly higher mass lowers acceleration | Heavy storm phases, wave-heavy traffic stretches |
| **Tall-Sail Schooner** *(Classic High Peak / Fin)* | Prominent central folded peak or angled fin | **Massive free speed from wind gusts**; longest glide across subway grates & storm drains; great mid-air steering | Must dodge low clearances (parked car bumpers, low drain overhangs); unstable in sudden crosswinds | Windy alleys, Financial District grate-jump chains |
| **Flared-Stern Jet Catcher** | Wide, cupped, or notched stern with moderate bow | **Supercharged acceleration** from downspout jets and Marangoni soap boosts; snappy launch out of slow zones | Lower sustained cruise speed between boost opportunities | Downspout-rich streets, soapy alley sprints |

> **Hybrid Creativity:** Because stats derive continuously from geometry, players can invent hybrids—such as a *Wedged-Nose + Tall-Sail* boat that smashes through leaves and vaults storm grates, or a *Wide-Beam + High-Wall* storm tank.

### Paper Stock Selection (Material Layer)
Alongside geometry, players choose a Toronto-flavored paper stock that modifies mass, stiffness, and water absorption:
- **Metro Newsprint:** Featherweight and nimble, but absorbs water quickly.
- **Glossy Condo Flyer:** Slick water-repellent coating, balanced weight, crisp folds.
- **Waxed Bakery / Coffee Bag:** Highly hydrophobic (slowest sogginess), tough against tearing, slightly heavier.
- **Thermal Receipt Strip:** Ultra-light acceleration monster, curls/sogs quickly in heavy chop.
- **Streetcar Poster Cardstock:** Heavy bruiser that bullies rivals and crushes debris, slower off the line.

---

## 5. Track Design & Multi-Line Philosophy

Every gutter segment is designed around **risk-reward lane choices** so different boat architectures race side-by-side along different optimal paths:
1. **The Clean Chute (Deep Fast Flow):** Narrow clear stream favoring *Needle Racers*, often running uncomfortably close to open storm-drain grates.
2. **The Leaf-Choked Shortcut:** Blocked by maple leaf dams, twigs, and soda cans. Slows pointed boats to a crawl, but a *Wedged Icebreaker* blasts right through to cut a whole bend.
3. **The Grate & Vent Line:** Requires launching off a curb ripple or catching a TTC subway updraft to glide over a hazard—huge payoff for *Tall-Sail* builds.
4. **The Splash Bank (Outer Traffic Side):** Choppy, wave-heavy zone right next to passing cars. Swamps low boats, but *High-Wall Skiffs* and *Wide Skimmers* can surf the wakes for blistering speed.

---

## 6. Core Game Loop & Progression

1. **Fold & Inspect (Workshop):** Fold a boat from a sheet of paper, choose paper stock, and inspect real-time derived performance indicators (Drag, Plow, Stability, Dryness, Wind Sail, Surge).
2. **Test Trough (Instant Verification):** Drop the boat into a 5-second miniature test gutter with toggles for *Clean Flow*, *Leaf Pile*, *Wave Chop*, and *Crosswind* to feel your architecture before committing.
3. **Race:** Compete in 6-boat gutter heats (3-minute downhill point-to-point sprints or multi-loop storm circuits) or asynchronous Time Trials.
4. **Unlock & Refine:** Earn new paper stocks, Toronto track unlocks, and advanced fold crease templates (e.g., catamaran double-keel, covered storm deck, split-rudder stern), then tweak your fold to shave seconds off your time.

---

## 7. Scope Guardrails (MVP Focus)

To keep the initial build lean, playable, and high-craft:
- **MVP Track:** 1 full, richly layered Toronto track (*Queen St. Downpour*, ~90–120 seconds per run) with 3 distinct lane archetypes.
- **MVP Origami System:** Parametric crease-based folding with 6–8 meaningful continuous fold handles (bow point/wedge, beam width, wall height, keel depth, stern flare, center sail height, deck cover) + 3 starter presets + 3 paper stocks.
- **MVP Racing Mechanics:** Flow field, Marangoni soap boost, downspout jets, subway grate updrafts, leaf-dam debris, storm grates, streetcar wave events, and paper sogginess.
- **MVP Modes:** Workshop + Test Trough, Time Trial, and 6-Boat Single Race against archetype-varied AI.

See [architecture.md](file:///c:/Users/matth/Downloads/NEWGAME/architecture.md) for the technical architecture, geometry-to-physics formulas, and the 7-step incremental build plan.
