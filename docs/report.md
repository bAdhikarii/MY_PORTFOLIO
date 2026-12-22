# Island of Bikram — In-Depth Project Report

Scope: a whole-project analysis of the current code at
`main` = `c1a90c9` (PR #18 merge) plus this session's changes on branch
`arena/4c250113-my-portfolio`. Every system is described as it exists in
code today: how it is built, what drives it, and how it behaves at
runtime. Where this session changed behaviour, the change is marked
**[new]** and the previous behaviour is noted.

---

## 1. What the project is

A single-page, full-screen WebGL2 garden diorama ("Island of Bikram"):
two lake islands — a pavilion island (island 1) and a house compound
island (island 2) — joined by a timber soribashi bridge, surrounded by
one continuous lake. Everything is procedural: terrain, buildings,
plants, boats and fauna are generated in JavaScript at load; there are
no textures except one 256×256 noise `DataTexture` and the (currently
unused) GLB atlas hooks. The only shipped binary asset is
`models/house.glb` (40 MB), which **no code path loads** (see §13).

The visual experience is fixed-camera-orbit: no WASD movement; drag to
orbit/zoom, with animated focus presets (pavilion ⇄ island-2 hall),
season/climate controls, and pointer interaction (brush the plants,
touch water/trees/stone to plant, ripple, scatter leaves, startle the
insects, ring the chimes). Procedural WebAudio ambience (`zm`) plays
generated wind/water/leaf/roof noise and plucked tones.

## 2. File map and build pipeline

| File | Role |
|---|---|
| `index.html` (root, ~857 KB) | Final assembled page: `<head>` + inlined `style.css` + Vite module entry + `<body>` canvas/notice + inlined bootstrap script. |
| `src/isle/app.txt` (~835 KB of JS) | The entire application source text: vendored minified three.js (MIT header) followed by the garden app, with `second-island.js` and `bridge.js` spliced in verbatim. |
| `src/isle/second-island.js` (~144 KB) | Island 2: house compound, gate, terrain, planting, sakura/maples, docks and both boats. Function `createSecondIsland({...})`. |
| `src/isle/bridge.js` | The soribashi bridge between the islands (spliced into `app.txt` after island 2). |
| `src/isle/head.html` / `body.html` / `style.css` | Page shell fragments used at assembly time. |
| `src/isle/bundle.js` (~852 KB) | Generated: a bootstrap IIFE that injects the canvas/notice HTML, then evaluates `app.txt` from a JSON-escaped string via a temporary `<script>` element. |
| `scripts/build-isle.py` | The assembler (recreated this session; see below). |
| `src/main.tsx`, `src/App.tsx` | Vite/React shell; `App` renders `null` — the garden bootstraps itself inline before React. |
| `vite.config.ts` | `viteSingleFile` + React + Tailwind; `allowedHosts: [".e2b.app"]` for the preview proxy. `npm run build` → `dist/index.html` (~1,050 KB, gzip ~315 KB). |
| `models/house.glb` | 40 MB dormant asset; not referenced by any runtime code path. |

**Build pipeline** (`scripts/build-isle.py`, run from repo root):

1. Splice `second-island.js` into `app.txt` between the
   `// The companion island uses…` comment and the
   `// A timber soribashi…` bridge comment (verbatim, plus one blank
   line). This replaces the previously embedded copy.
2. Wrap `app.txt` as a JSON string (ASCII-escaped) inside the
   bootstrap IIFE → `bundle.js`. The IIFE first injects
   `<canvas id="garden">` and the WebGL2 notice into `#root` if present
   (the no-JS-module path), then appends the app as a script element
   and removes it.
3. Assemble root `index.html`: `head.html` with `style.css` inlined in
   a `<style>` tag and the Vite module entry kept, then `body.html`,
   then `<script>` + `bundle.js` + `</script>` + hidden `#root`.

Verified this session: running the script against the pre-change
sources reproduces the committed `app.txt`, `bundle.js` and
`index.html` **byte-for-byte** (matching SHA-256).

## 3. Core builder and shader contract

All static geometry is emitted through one builder API (`wn` in
`app.txt`, passed into island 2 as `Builder`), with an evidence-based
subclass `el` (`DetailedBuilder`) for plants. Per-vertex data (12
floats in `data`, plus parallel arrays):

| Attribute | Contents |
|---|---|
| `position` | world-space vertex (builders author in "world" coordinates; island 2 is transformed afterwards, §5). |
| `normal` | vertex normal (face-normal for triangles, as authored). |
| `pigment` | vertex colour (linear RGB, may exceed painterly range). |
| `traits` | vec3: `x` = **kind**, `y` = trait/rank, `z` = **delay**. |
| `origin` | the builder's current `root` snapshot per vertex — the stem base / pin point used by wind, growth and flex. |
| `flex` | vec2, added later by the interaction system (`Im`); default `[0,0]`. |
| `glbRect`, `uv` | vestigial GLB-atlas hooks; defaults `[0,0,0,0]`. |

`kind` selects shader behaviour (vertex `uc` + fragment `cc+B1`):

| kind | Meaning | Wind |
|---|---|---|
| 0 | solid construction (timber, stone, roof…) | static, **except** chimes (delay 5) and **[new]** cloth (delay 6). |
| 1 | terrain lakebed (island 2 `tb`) | static. |
| 2 | rocks | static. |
| 3 | trunks/twigs (kind 3 growth) | growth reveal only. |
| 4 | canopy leaves (DetailedBuilder `leaf`, kind 4) | sway as a spray; snow-load damping. |
| 5 | grass / reed blades | tip sway via `freeTip`. |
| 6 | flower/leaf blades (kind 6) | tip sway; also creature perches. |
| 8 | fans: ferns, lily pads, **[new]** mushrooms | tiny bob `p.y += .007*sin(…)`; seasonal scale. |

`delay` (`traits.z`) does double duty:

- **Vertex**: growth animation timing. For kinds ≥ 3, `traits.z > .9`
  selects the "reach from root" growth branch; otherwise it staggers
  the reveal. For kind 0, `delay == 5` is the bronze-chime swing and
  `delay == 6` is **[new]** the cloth branch.
- **Fragment**: `finish = floor(vData.z + .5)` selects the surface
  finish family: 0 default timber (fibre + varnish sheen), 1 post
  timber variant, 2 kiln glaze, 3 mineral grain, 4/5 greenish
  weathered (high sheen), **6 cloth/paper matte** (`c *= .93+.14*grain`,
  `sheen .10`, `polish 36`). Island 2's house uses delay values 0–3 for
  timber/stone/slate/metal families, 5 for chimes, 6 for soffits.

`root` (→ `origin`) is the pivot for wind/growth/flex. `leaf()` sets
`root = base` for kind-4 leaves automatically; planters set it to the
stem base; chimes set it to the pin; cloth sets it to the rail
**[new]** — see §9.

Materials: one main `ShaderMaterial` (`side: 2`, DoubleSide) for all
garden meshes; a simple pigment material `Pm` (also DoubleSide) for
creatures/insects; dedicated shaders for fish (`J1`/`Q1`), water
(`im` + water fragment), firefly points (`Y1`), sky/mist/post.

## 4. Rendering pipeline (per frame)

1. **Shadow pass** — sun shadow map (`c` ortho camera centred near the
   pavilion) rendered with the garden material in `SUN_PASS` define
   (wind disabled, so shadows use rest pose).
2. **Fish pool pass** (`Wt`) — the fish group alone is rendered from a
   mirrored camera into pool render target `m` (with mipmaps). The
   water shader samples this as `carp`, so real swimming fish appear
   inside the lake surface/reflections. Fish update runs here
   (`_.update(g.time.value)`).
3. **Reflection pass** — scene reflected into RT `u` for the water's
   mirror term (gated by the `mirror` uniform).
4. **Weather/roofline passes** — rain/splash films and a roofline depth
   texture (layer-1 group) used by the main fragment shader for tile
   occlusion along rooflines.
5. **Main pass** — all garden meshes, water (2600×2600 plane,
   `depthWrite` off, renderOrder 4/5), firefly points, creatures/birds.
6. **Post** — composite shader: depth of field (32-tap aperture array,
   `bank` lod), lake-mist integration (`lakeMist` ray slab), bloom-ish
   scatter accumulation.

Camera: orbit around a focus point that lerps between island-1
pavilion centre `ge = (0.28, 2.34, -1.22)` and island-2 hall centre
(`0.28, 2.34, -1.22` offset by the island transform) via `focus`
0…1; `F0 = {yaw 0, tilt .304, zoom 2.35, focus 0}` is the opening view,
`Go = {yaw .132, tilt .205, zoom .423, focus 1}` the island-2 view.
A `?view=` URL parameter and localStorage preferences (`B2`/`A0`) set
initial state. Snowfall spawns ambient ripples on the water timer.

## 5. Island 1 (the original garden)

- **Terrain** `Nn(x,z)`: analytic height — ellipse falloff
  (`/7.3`, `/4.18`) + value noise `Ae` + bank bumps (`Ii` gaussians),
  a carved shore path, and the bridge-landing blend at
  `x ∈ (5.55, 6.05)`. Capped at 2.29. `Un(x,z,e)` returns a point on it.
- **Pavilion** at `ge`: the monument around which island-1 planting,
  lamps and the opening camera are organised; hall-space lamp glow in
  the fragment shader is relative to `pavilionCenter`.
- **Planting** `Cm`: grass (kind 5), flower stems (kind 6) with
  kind-6 "stem points" collected for creatures/interaction, ferns and
  lily-pad fans (kind 8), all rejection-sampled against path points
  (`io()`), rocks (`n0` clearances) and water.
- **Trees** `Am` (DetailedBuilder `el`): recursive branch tubes
  (kind 3) with `leaf()` sprays (kind 4). The maple/sakura recipes
  here are the ones island 2 mirrors.
- **Rocks** `qn`: icosphere (`IcosahedronGeometry(1,[0,1,2,4,8,12])`)
  triangle soups deformed by signed-power shaping, shear, crumple and
  three-octave noise; flat-shaded with lerped normals.
- **Interaction registration**: island-1 meshes `P0` (terrain), `D0`,
  `U0` (tree), `I0` (planting) are the four meshes `Im` indexes.

## 6. Island 2 (companion island)

Frame: local → world is `world = (20.8 + 1.16·lx, 1.16·ly, 1.16·lz)`,
applied by `enlargeIsland(geometry)` to the `position` **and**
`origin` attributes of every island-2 mesh (scale about the island
centre line `X = 20.8`). Builders author with `V(x,y,z) = (X+x, y, z)`
pre-scale. World extents: x ≈ 8.3…33.3 (grid), z ≈ −8.1…8.1 (grid),
plus yards/boats south to world z ≈ 14.6.

### 6.1 Terrain

Heightfield like island 1's: `naturalHeight` (ellipse + noise + bank
gaussians, base −0.38, cap 2.29) blended by `plateauWeight` to the
0.78 house terrace (plateau half-widths: west 6.8 / east 6.9,
south rz 5.6, north rz 5.3, with a front apron bulge), plus the
descending dock path corridor. Grid 240×156 over
`lx ∈ [−10.8, 10.8]`, `lz ∈ [−7, 7]`, sandy→grey vertex colour by
height+noise. **[new]** The old `h > −.28` contour cut is gone: the
full sheet is emitted and a perimeter skirt drops the sheet edge to
y = −1.05 (local) all around, so no see-through gap can open between
the lakebed edge and the shore at grazing angles. Rocks are ported
from island 1's `qn` recipe with the same palette, placed by rule
(banks, stream, clearing edges) and recorded in `rockCentres` for
planting clearance.

### 6.2 House compound (`buildHouse`, builder `hb`)

A courtyard compound built from the island-1 monument kit with
per-component finish delays:

- **Columns**: stone drum (delay 3) + tapered vermilion shaft
  (delay 1) + dark collars; stacked bracket clusters at heads.
- **Walls/shoji**: plaster panels, lattice windows with paper glow
  panels; **veranda** with bench and a sleeping cat; interior glimpses
  (tatami, shōji warm paper).
- **Roofs** (`hipRoof(...)`): main range centre (−0.6, −2.75)
  hx 4.15 hz 1.50 ridgeY 5.85 slate; west wing (−3.6, 0.45) wood;
  east wing (2.45, −0.38); small south-east pavilion (1.85, 2.42)
  wood roof; ridge-cap rolls, eave tiles, corner upturns. Soffit
  strips and rafter tails sit at delay 6 (matte finish) with
  `origin` at the island origin — their hang depth is ≤ 0, so the
  **[new]** cloth branch leaves them still (verified by code path).
- **Eave chimes**: delay 5, pinned at `hb.root = pin` — the existing
  exemplar for origin-pinned swinging in the wind shader.
- **Maples / sakura**: `maple(x,z,baseY,s,seed)` (Am-style spiralled
  sprays: recursive twigs, kind-5 leaflets) at (−5.45, 3.35) and
  (−5.6, −2.6); `sakura(6.35, 3.8, …, 1, 5)` — the island-1 flowering
  tree recipe mirrored to the east bank, re-seated −0.08 under ground.
- **Front gate (mon)**: four vermilion pillars at
  x −2.4/0.2, z 4.55/5.55, hip roof (−1.1, 5.05, hx 2.50, hz 1.22,
  ridgeY 4.80); shimaki rebuilt as six grain-plank courses with iron
  bands/bolts; a gilt-framed name board （比克拉姆） centred on the
  gate front (local bbox x −1.85…−0.31, y 3.49…3.77, z 5.76…5.79).

Overall house+gate local bbox: x −4.8…3.6, z −4.25…6.27, top ≈ 6.1
(local) → world x 15.2…25.0, z −4.9…7.3, top y ≈ 7.1. These numbers
drive the creature/bird avoidance boxes (§10).

### 6.3 Planting (builder `garden`, DetailedBuilder)

- **Grass** kind 5: 72,000 blades **[raised from 52,000]** with
  path/rock/rect rejection, plus 15 curated dense tuft spots
  (30 seeds × 8 blades) along paths, rocks and bed edges **[new]** —
  tuned to island-1 density without overdoing it.
- **Flowers** kind 6: 26 curated centres (+10) and 84 random centres
  **[raised from 64]**, stem+head at graded ground.
- **Ferns** kind 8 fans: 14 fixed + 470 random **[raised from 380]**.
- **Mushrooms** kind 8 **[new]**: `mushroom(lx,lz,s)` — tilted fan
  caps (centre + 18 rim verts) in five pale tones, clustered at tree
  bases/north bank (10 spots × 4) plus 46 scattered; same rejection
  rules as ferns. They inherit kind-8's bob and seasonal scale.
- **Lotus** at the front shallows: east cluster relocated clear of
  the boat-yard sightline to
  (7.4, 8.6), (8.2, 9.3), (6.9, 9.5), (8.8, 8.3) local, west pair
  (−5.6, 8.8), (−6.2, 9.5); two open flowers (pink east, white east
  and west). **[moved]** Previously the east pads sat behind the
  finger pier and were visible *through* the yard deck from the
  opening camera; the relocation removes that sightline. Pads are
  kind-8 fans at waterline height.
- All scatter rejects seeds on paths (`distPath`), inside planting
  rects (`inPlantRect`, incl. the house clearing) and inside rocks.

### 6.4 Lamps

Shader-space point lights are unrolled per lamp in the fragment
shader: 29 lamp blocks total (24 garden/house + 5 houseboat, added
last task), each
`glow = lamp · W · exp(−0.56·|local|²) · smoothstep(−1.42,−.51,local.y) · (1−smoothstep(.61,.92,local.y))`
plus a halo term, amber `vec3(1., .493, .149)`, in pavilion-centred
hall space. Houseboat centres (hall space): (23.94, 0, 14.91),
(26.26, 0, 14.91), (23.94, 0, 10.62), (26.26, 0, 10.62), prow
(25.10, −0.86, 17.89).

## 7. Docks and boats (component by component)

Boat yards are **pile-supported decking** over the water (no terrain
under them): front landing centred x −0.9, width 3.4, z 8.92…11.24 and
a finger pier at x 1.9, width 1.2, z 7.55…12.55 (local), carried on
piles with cross-bracing.

### 7.1 Rowboat (west berth, `RX=-3.55, RZ=9.9, L=2.9`) **[redesigned in detail]**

- **Hull**: lofted from 9 stations × 5 strakes with sheer rise and a
  flat transom; clinker lap seams as proud dark tubes along every
  strake boundary plus transom seams **[new]**; cap rails along both
  sheers; bow stem post.
- **Interior**: floorboards, 3 thwarts, 6 bent ribs down to the
  floor, thwart knees, stern sheets bench, two extra bow ribs,
  gunwale oarlocks (dark iron blocks), a shipped oar along the
  starboard side with blade, foredeck triangle at the bow with cleat,
  rope fender loops on both quarters, painter coil by the stern
  thwart **[all new detailing]**.
- **Mooring**: bow/stern painters up to the landing bollards.

### 7.2 Houseboat (east berth, `HX=3.95, HZ=10.35`, length 6.8) **[redesigned in detail]**

- **Hull**: 9 stations (`hstat`) × 4 strakes with upswept bow/stern;
  seam lines on every strake boundary and a proud rubbing strake at
  the turn of the bilge **[new]**; gunwale rail + inner cap rail;
  rope fenders on **both** sides **[new: previously east only]**;
  dragon prow (swan-neck curve) with gold eyes, iron neck straps and
  throat scale plates **[new]**, hanging prow lantern.
- **Decks**: fore/aft plank decks; low deck rails with tapered posts
  and curved handrails on both decks **[new]**; fore-deck hatch with
  propped lid; stern bench + water jar; rudder blade hung on pintle
  straps with tiller shipped over the deck **[new — blade raised to
  meet transom and tiller]**.
- **Cabin**: corner posts with foot/cap blocks **[new]**; shoji
  lattice walls — now 9 verticals per side at 0.335 spacing plus
  heavy top/bottom frame rails **[finer than before]**; back wall
  with a planked door, brass knob and gilt name board **[new]**;
  lived-in interior glimpsed through the curtain gap: low table,
  iron teapot, two zabuton **[new]**.
- **Roof**: thatched hip roof (eave y 2.32, ridge 2.94 local) with
  rafter tails under both eaves **[new]**, dark soffit strips,
  straw bundle lines down both slopes, cord bands over the ridge,
  red tassels at the four eave corners **[all new]**, ridge finials.
- **Cloth (moves in wind)**: front curtains on a rod with brass
  finials and rings, header tape, hem cord and tie-backs to the
  corner posts; pleated panels (nu 10 × nv 7) with a small baked
  billow. Panels are tagged `delay = 6` (cloth finish) with
  `root` on the rail line **[new]** — see §9. The futon aired over
  the house veranda rail is likewise delay-6 cloth with its pin on
  the rail **[root fixed this session: was raw local coords, now
  `V(…)` so `enlargeIsland` maps it correctly]**.
- **Lanterns**: `hangLantern` helper — four eave lanterns
  (HX±1.0, 2.02, CZ1+.3 / CZ0−.3) + prow lantern, each with shader
  lamp block (§6.4).
- **Mooring**: three rope lines to finger-pier bollards (bow, mid,
  stern) **[third line new]** with rope wraps wound on the bollards
  **[new]**; cormorant perched at the stern on a perch post
  **[post new]**, rope coil and bucket on the foredeck.

## 8. Water and fish

### 8.1 Water surface

One 2600×2600 plane (`Rr(2600,2600)` rotated flat) at y = 0 with a
custom shader: sky reflection (topocentric sun/moon disc + cumulus
noise), the pool texture (`carp`) composited as submerged fish
silhouettes, 8 ripple slots (`ripples[8]`, vec4 x/z/start/strength) fed
by pointer touches, rain rings and **[new]** fish jumps, shoal
darkening, and the mist slab integration in post. Transparent,
`depthWrite` off, renderOrder 4 (reflection pass) / 5 (main).

### 8.2 Fish (`nm` factory + `J1`/`Q1` shaders)

Geometry `Z1()` is one shared fish mesh (spine-integrated swim in the
vertex shader: 6-step heading integration, fin traits kinds 1/2/3,
`beat`/`effort`/`bend` uniforms; fragment paints pattern markings,
scales noise and fin translucency). Each fish is a mesh instance with
its own material clone.

**Steering (per fish, per frame)** — unchanged core, generalised
homes **[new]**:

- Elliptical home range: normalised radius
  `C = hypot((x−hx)/hrx, (z−hz)/rz)`; desired direction = ellipse
  tangent (sign ±1) + radial correction toward preferred radius
  `r ± wobble`, clamped; hard boundary at `C < 1.047` with position
  clamp at 0.99.
- Pointer field: `disturb(point, p)` sets `alert` on fish within
  1.21 (cooldown 0.65 s via `rest`); alerted fish flee the **wake
  point** and dart; `attract(point)` (from water touches within
  strength < .36) draws nearby fish. Speed target `D` blends coast
  cycle `A = max(0,cos(coast))³`, alert and winter slowdown
  (`season.w` snow).
- Depth: `y` relaxes to `−max(.084, F)` with
  `F ≈ .156 + wobbles + .13·alert − …`; roll `rotation.z` wobbles,
  bank `rotation.x = −turn · .156`; clarity uniform fades fish with
  depth (`1.13 + 1.62y`).

**Population and range [new]**: 6 → **22 fish**. The original six
hand-tuned `em` entries are kept; 16 more are generated from a
fixed-seed LCG (angle, direction, radius, scale, palette) so the
population is identical every load. Homes by index:

| Fish | Home centre (world) | Radii | Water |
|---|---|---|---|
| 0–9 | (0, 0) | 8.06 × 5.05 | island-1 lake (unchanged) |
| 10–17 | (25.4, 12.8) | 7.2 × 3.4 | island-2 south water around the yards |
| 18–21 | (34.6, 0.5) | 1.9 × 6.2 | open water east of island 2 |

**Jumping [new]**: each fish carries `jt` (jump progress, −1 = not
jumping), `jdur`, `jh`, `jy`, `jnext` (next-jump time). When scene
time passes `jnext` and the fish is calm (`alert < .25`), it jumps:
duration 0.6–0.92 s, apex 0.3–0.56 × (0.7 + scale) above the surface
on a sine arc from its depth, pitch `cos(πu)·1.02` added to roll
(nose-up at takeoff, nose-down at entry), speed ×1.5 and effort
+0.34 during the arc. Takeoff and splashdown each push a water
ripple (`sp()` → `ripples[]` round-robin). Next jump is scheduled
6–26 s out, per fish, independently — so jumps are sparse, staggered
and never synchronised. In snow season (`season.w > .45`) jumps are
postponed 9 s. First jumps are staggered by index
(`3 + x·2.4 + rand·6`) so the opening frame shows none.

## 9. Wind and cloth

Vertex shader `uc` (shared by all garden meshes) computes three
fields in world space:

- `sway = sin(p.z·3.7 + p.x·2.51 + t·1.72) + .68·sin(p.x·1.4 − p.z·2.7 + t·.98)`
- `wind = sin(p.z·1.7 + p.y·.69 + p.x·1.6 + t·1.41) + .46·sin(p.z·2.8 − p.x·3.8 + t·2.36)`
- `breeze = exp(−.65·gust²)`, `gust = t − windTime − 1.4 − p.x·.18` —
  a gust front that sweeps along +x after each `windTime` trigger
  (season change, hall focus, double-click; initialised −30 so the
  opening is calm). Rain (`climate.y`) amplifies `wind` and adds to
  `breeze`.

Application by kind: canopy (4) sways as a spray, damped by snow
load; grass/flowers (5/6) bend by `freeTip = smoothstep(0, .182,
p.y − origin.y)`; fans (8) bob ±.007. Bronze chimes (kind 0,
delay 5) rotate about their pin (`origin`) by
`(.057 + .16·breeze + .065·rain)·sin(3.83t + phase)`.

**[new] Cloth branch** (kind 0, `traits.z == 6`): displacement grows
with hang depth below the pin,
`hang = clamp(origin.y − p.y, 0, 1.4)`, `free = hang·(.3 + .62·hang)`,
then `p.x += free·(breeze·.07 + sway·.018) + ripple`, `p.z` similar
with `wind`, plus a small normal perturbation. At full gust a
curtain hem (hang ≈ 1.1 world) moves ≲ 0.1 units — visible breathing,
not flapping. Vertices with `hang ≤ 0` do not move, which keeps the
house soffits (delay 6, origin at island origin) perfectly still
while the houseboat curtains and the veranda futon — both pinned on
a rail `root` — move naturally. Before this change, delay-6 kind-0
geometry (curtains, futon, soffits) was finish-only and static; the
curtains relied entirely on their baked billow.

Interaction flex (`flex` attribute, kinds ≥ 3) is separate: pointer
brushes inject velocity into stem springs in `Im` (§11); the shader
rotates verts about `origin` by `|flex|`. Cloth is intentionally not
flex-driven — wind only.

## 10. Fauna

### 10.1 Butterflies / perched insects (`Dm` + `Lm`)

`Dm(material, colour)` builds one insect: a thin body tube plus two
wing meshes (fan triangles, ±x), each wing a child mesh with
`userData.sign`. `Lm` owns a group on layer 2:

- **Perches**: 4 island-1 insects at fixed stems
  (−1.21,.79,1.47), (3.79,.81,1.84), (−4.67,.62,1.87), (.873,1.14,.56)
  — via nearest-stem lookup `u(g)` over the interaction stem list —
  plus **[new]** 4 island-2 insects perched at measured flower-bed
  points (18.94,1.09,3.82), (24.68,1.15,1.1), (27.85,1.15,2.49),
  (15.65,1.13,1.2) (extracted from the island-2 garden mesh so they
  sit exactly on kind-6 flower tops). Island-2 meshes are not
  registered with `Im`, so these perches are literal points.
- **Idle**: bob `scale .93+.182·cos(3.64t+phase)`, wings flap
  `rotation.x = −sign·(.93+.182cos)` (basking shiver).
- **Startle** (from brush, §11): if within ~0.96 of the contact point
  and settled, hop to a random kind-6 stem 0.52–6 units away on
  **[new]** the *same island* (previously any stem — a brush near
  island 1 could send an insect on a straight flight across the lake
  and through the island-2 house; that bug is fixed by the island
  filter and the house-clearing arc below). Flight arcs:
  `y += sin(πd)^.68 · (arc·.75 + .18cos(4.86·age+φ) + .24cos(phase))`
  with lateral wobble; duration 2.56–4.23 s; wings flap fast
  (44 rad/s). **[new]** If the straight XZ path crosses a building
  avoidance box, `arc` is raised so the apex clears 8.8 (above the
  island-2 roof at ≈7.1 and the island-1 pavilion).
- **Wander [new]**: when settled and its personal timer expires
  (every 9–26 s, staggered), an insect flies to a random stem on its
  own island (island-1: any kind-6 stem within 380 dist²; island-2:
  one of 12 measured bed points), duration ∝ distance, arc raised
  over buildings as above. Result: insects now roam both islands
  randomly instead of only hopping near the pointer.
- **Falling leaves** (`scatter`): up to 44 kind-4 leaf meshes with
  gravity-ish settling (`v.y → −.84`, drag toward wind drift), landing
  on `Nn(x,z)+.016` terrain (island-1 ground function), fading over
  8.2 s. Triggered by fast brushes high in the canopy.

### 10.2 Birds **[new system]**

Before this session there was **no free-flying bird system**: the only
fliers were the perched insects above (whose pointer-startle hops the
user experienced as birds circling island 1, occasionally crossing
island 2). `Lm` now also owns a flock of **6 birds**:

- **Model**: `wn`-built body (ball), head + beak tube, tail fan quad,
  and two wing quads as pivot-at-body child meshes (flap = rotation
  about the forward axis). DoubleSide pigment material `Pm`, layer 2,
  scale 0.85–1.3, wingspan ≈ 1.1 × scale.
- **Flight**: waypoint steering — each bird picks a random target in
  the scene volume (x −13…35, y 6…12.5, z −10…17), flies to it at its
  own speed (3.2–4.8 u/s) with exponential velocity smoothing, then
  picks a new one on arrival or after 10–24 s. No loops or paths: the
  route is emergent. Soft bounds keep birds inside an ellipse centred
  (11, 3.5) radii (27, 15); altitude is softly clamped 5.2–13.5 and
  hard-clamped 4.7–14.5.
- **Building avoidance**: three AABB volumes (island-2 house
  x 14…26.2 / z −6.1…5.0 / top 7.6; island-2 gate x 15.4…23.6 /
  z 3.4…8.3 / top 6.4; island-1 pavilion x −3.8…4.4 / z −4.2…1.8 /
  top 6.6). Inside the margin the bird gets radial push + lift;
  a hard clamp guarantees it can never be inside a volume
  (`y ≥ top + .75`, upward velocity zeroed). Birds therefore never
  pass through the island-2 house.
- **Pose**: yaw follows velocity heading (wrapped), pitch from climb
  angle, bank roll from yaw rate (clamped ±1.15 rad, smoothed).
  Flap amplitude is modulated by a slow sine so birds alternate
  flapping (24 rad/s) and gliding passes.

### 10.3 Fireflies and wind leaves (`Y1` points)

1700 points **[raised from 1070]**, positions distributed over the
whole scene **[new]**: 40% island-1 box, 45% island-2 box
(x 12…34, z −7…15), 15% the channel/north water. The shader animates
each point on `seed.x` speed; `seed.x < .15` are gust leaves blown
from the island-1 canopy point (−2.56, 4, −1.14) for 7.1 s after a
`windTime` trigger; `seed.x > .955` are continuously falling leaves.
Firefly glow is night-gated (`lightCycle.w`, `(1−season.w)` snow,
height < 3.6, rain-dimmed); the previous radial gate
`1 − smoothstep(7, 11, length(p.xz))` made fireflies impossible
beyond island 1 — **[new]** it is now distance from scene centre
(11, 3): `1 − smoothstep(21, 28, length(p.xz − vec2(11, 3)))`, so
island 2 glows at night too.

## 11. Interaction and audio

- **`Im` (spatial interaction)** registers the four island-1 meshes:
  every triangle goes into a 0.32-unit cell grid (`so()` hashing);
  kind 4/5/6/8 vertex runs become stem records (`base/point/flex`
  ranges) with seed, spring state; kind-6 stems with tip `y > .07`
  become creature perches. Picking ray-marches the grid inside box
  `Um` — **[widened]** from island-1 only
  (−9…9, −.01…7, −6…6) to the whole scene
  (−11…35, −.01…8, −9…17), so island-2 water touches register.
  Brush (fast pointer drag): water points call `fish.disturb`
  **[gate removed — previously only within r<13 of origin, which
  excluded island-2 fish]** and spawn ripples; plant points inject
  flex velocity; canopy brushes (speed > 116) `scatter` leaves;
  plant brushes `startle` insects. Stem springs integrate substepped
  at 0.009 s (stiffness by kind), writing `flex` ranges with
  partial buffer updates.
- **`Nm` (touch planting)**: clicking water drops ripple rings +
  drip particles and attracts fish; stone grows moss stamps
  (`moss[12]` uniform); planting spots sprout temporary kind-5/6
  shoots with a `plant` uniform growth animation (capped at 38
  live plants); tree clicks are ignored when "old" (traits.z > .9).
  Chime clicks return `"hall"` and ring the chime sound.
- **Audio `zm`**: `AudioContext` graph — filtered noise loops (wind,
  water, leaves, rain, roof rustle) through a feedback-delay reverb
  built from an impulse buffer, plus plucked Karplus-Strong-ish
  tones for interactions (`pluck`, `chime`, `drip`, `brush`).
  Disabled under `prefers-reduced-motion` (`fn` flag also disables
  interaction entirely).

Camera presets, season cycling (spring/summer/autumn/winter via
`season` vec4 x/y/z/w weights), climate (rain `climate.y`, fog
`climate.x`, wind `climate.z`), and the `growth` intro animation
(plants unfurl island-centred with per-kind delays) are uniform
driven; `windTime` resets to −30 on configure so gusts only follow
user triggers.

## 12. Physics behaviour summary

| System | Motion model | Bounds / collision |
|---|---|---|
| Grass/flowers/canopy | shader sine fields + gust front; tip-weighted | none needed (offsets ≪ features) |
| Cloth (curtains, futon) | pin-at-rail rotation-equivalent offsets ∝ hang depth | static when hang ≤ 0 (soffits) |
| Chimes | pendulum sine about pin, breeze-amplified | — |
| Fish | ellipse steering + separation + pointer alert; **jump arcs** | ellipse C<1.047, pairwise min-dist **.407** |
| Butterflies | perched bob; startle hops; **random wander flights** | same-island stems; house-arc clearance 8.8 |
| Birds | waypoint steering, banking | scene ellipse, altitude clamps, building AABBs (hard clamp) |
| Falling leaves | drag + gravity settle, wind drift | terrain `Nn(x,z)` landing |
| Firefly points | shader wander (no CPU physics) | night/season/rain gates |
| Boats | static geometry; moored by ropes (geometry) | — |
| Temple/leaf flex | damped springs (0.009 substeps) | max deflection per kind |

## 13. Known gaps and risks (current state)

1. **Island-2 meshes are not registered with `Im`.** Island 2 is
   built as separate meshes added to the scene, while `Im` only
   indexes the four island-1 meshes. Consequences: island-2 plants
   don't flex under the pointer, island-2 features can't be picked
   (except water via the y=0 plane inside widened `Um`), and
   island-2 insects use literal perch points. Registering the
   1.2M-triangle island-2 set into the cell grid is a startup-cost
   decision, not yet taken.
2. **`models/house.glb` (40 MB) is never loaded.** Grep finds no
   fetch/parse path; the shader's `glbAtlas`/`glbRect` hooks are
   vestigial (null uniform, zero default attribute). The file is
   dead weight in the repo unless an external tool consumes it.
3. **Fish pool reflections ignore terrain.** `Wt` renders only the
   fish group into the pool RT, sampled by the water everywhere —
   by construction (homes are in open water) this reads correctly,
   but a fish near a shore could in principle reflect where land
   would occlude it in a true reflection.
4. **Soffit stability depends on `origin` staying at the island
   origin** during `hipRoof` (hang ≤ 0). If a future edit sets a
   high `hb.root` before building soffits, they'd sway slightly.
5. **No automated visual test.** There is no headless browser in the
   build environment; geometry changes were verified with an
   offline stub renderer (`.preview/`, not shipped) and the Vite
   production build. Runtime behaviour of the new bird/fish/cloth
   systems is code-reviewed and syntax-checked but should be
   eyeballed in a real browser (dev server on port 5173).

## 14. This session's changes (summary)

- Boats: rowboat clinker seams + interior detail; houseboat seams,
  rubbing strake, both-side fenders, deck rails, hatch, stern bench/
  jar, rudder + pintles, post feet/caps, finer shoji, back door +
  name board, interior furniture, roof rafter tails/soffits/bundle
  lines/ridge cords/eave tassels, prow straps + scale plates, third
  mooring line + bollard wraps, cormorant perch post.
- Planting: grass 52k→72k + curated tufts; flowers +10 centres,
  random 64→84; ferns 380→470; mushrooms added; lotus relocated out
  of the yard sightline.
- Terrain: full-sheet emission + perimeter skirt (see-through fix);
  futon cloth pin corrected to `V(…)` coordinates.
- Wind: new cloth branch (kind 0, delay 6) — houseboat curtains and
  veranda futon now breathe in the same gust field as the plants.
- Fish: 6→22, three home ranges covering the whole lake, randomised
  individual jumping with splash ripples.
- Fireflies: 1070→1700 points over the whole scene; radial gate
  replaced with scene-centre falloff.
- Insects: +4 island-2 perches; same-island startle hops (bug fix);
  autonomous wander flights with building-clearance arcs.
- Birds: new 6-bird free-flight flock with building avoidance.
- Interaction: pick box widened to the whole scene; fish disturb
  reach no longer limited to island 1.
- Build: `scripts/build-isle.py` recreated and verified
  byte-identical against the previous outputs.
