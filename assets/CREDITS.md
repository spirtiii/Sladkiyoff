# Asset credits & licenses

All third-party assets in this folder are **CC0 (public domain)** and were downloaded
from their original source, resized and re-encoded for the web. No attribution is
legally required, but we credit the authors anyway.

## PBR textures — Poly Haven (https://polyhaven.com/license, CC0)
Each folder in `textures/` contains `diff.jpg` (albedo, 1024²), `nor.jpg`
(OpenGL normal map, 1024²) and `arm.jpg` (packed AO / Roughness / Metalness, 512²).

| Folder | Original asset | Authors |
|---|---|---|
| asphalt_02 | Asphalt 02 | Rob Tuytel |
| clay_plaster | Clay Plaster | Amal Kumar |
| coast_sand_01 | Coast Sand 01 | Rob Tuytel |
| concrete_pavers | Concrete Pavers | Amal Kumar |
| concrete_tile_facade | Concrete Tile Facade | Charlotte Baglioni |
| concrete_wall_008 | Concrete Wall 008 | Dario Barresi, Charlotte Baglioni |
| container_side | Container Side | Dimitrios Savva |
| corrugated_iron_02 | Corrugated Iron 02 | Jenelle van Heerden, Sergej Majboroda |
| factory_wall | Factory Wall | Rob Tuytel |
| hangar_concrete_floor | Hangar Concrete Floor | Dimitrios Savva |
| metal_grate_rusty | Metal Grate Rusty | Rob Tuytel, Dimitrios Savva |
| metal_plate | Metal Plate | Rob Tuytel |
| painted_concrete | Painted Concrete | Dario Barresi, Dimitrios Savva |
| plywood | Plywood | Rob Tuytel |
| red_brick_03 | Red Brick 03 | Rob Tuytel |
| rusted_shutter | Rusted Shutter | Dimitrios Savva |
| rusty_metal_02 | Rusty Metal 02 | Rob Tuytel |
| sandstone_blocks_08 | Sandstone Blocks 08 | Rob Tuytel |
| weathered_planks | Weathered Planks | Dario Barresi, Dimitrios Savva |
| worn_concrete_floor | Worn Concrete Floor | Dimitrios Savva |

## HDRI skies — Poly Haven (CC0)
`sky/*.hdr` are the 1K HDR files (used for image-based lighting and reflections);
`sky/*.jpg` are 2K ACES-tonemapped versions used as the visible sky.

| File | Original asset | Authors |
|---|---|---|
| industrial_sunset_02_puresky | Industrial Sunset 02 (Pure Sky) | Jarod Guest, Sergej Majboroda |
| kloofendal_43d_clear_puresky | Kloofendal 43d Clear (Pure Sky) | Greg Zaal |
| kloofendal_48d_partly_cloudy_puresky | Kloofendal 48d Partly Cloudy (Pure Sky) | Greg Zaal, Jarod Guest |
| empty_warehouse_01 | Empty Warehouse 01 | Sergej Majboroda |

## Engine
`vendor/three` — three.js r187 (MIT, see `vendor/three/LICENSE`), minified with esbuild.

## Everything else
Character models, animations, weapons, props, decals (cracks, stains, signs, paper),
the remaining sound cues (see "Sounds") are generated procedurally by the game code and are
original to this project.

## Map previews
`assets/previews/*.jpg` are in-engine renders of this game's own maps (made with the
built-in renderer), so they carry the same license as the project.

## Fonts
Rajdhani and Russo One (SIL Open Font License) are loaded from Google Fonts when
online; the interface falls back to system fonts offline.

## Sounds (`assets/audio/`, built by `tools/build-audio.py`)
All CC0 1.0 (public domain). Each file was cut, trimmed, normalised and re-encoded (OGG + MP3).

| Game sounds | Source | Author / page |
|---|---|---|
| ak, ak_3p, glock, glock_3p, awp, awp_3p, shotFar | The Free Firearm Sound Library — recordings of an AK‑47, Walther PPQ (9 mm) and Tikka bolt‑action rifle (.30‑06), near and mid distance | freefirearmsfx.com team, via opengameart.org/content/the-free-firearm-sound-library |
| step_*, imp_*, shell, bounce | Impact Sounds (footsteps on concrete / wood / snow, metal, wood, glass, soft, punch, tin impacts) | Kenney — kenney.nl/assets/impact-sounds |
| hover, uiClick, confirm, back, empty | Interface Sounds | Kenney — kenney.nl/assets/interface-sounds |
| magOut, magIn | assaultriflereload1 / gunreload1 | springyspringo — opengameart.org/content/gun-reload-sounds |
| magIn | clipload1, clipload2 | bmaczero — opengameart.org/content/gun-reload-sound-effects |
| magOut, bolt | gun_reload.2 | starninjas — opengameart.org/content/2-gun-reloads |
| explosion | Chunky Explosion | Joth — opengameart.org/content/chunky-explosion |
| amb_city | High traffic road sounds | ignasd — opengameart.org/content/high-traffic-road-sounds |
| amb_desert | Mild Wind Background Noise | bashar3a — opengameart.org/content/mild-wind-background-noise |
| amb_industrial, amb_warehouse | AMB Outside 1 (field recording) + machine_08 from 30 CC0 SFX loops | kresiek-the-furry — opengameart.org/content/amb-outside-1; rubberduck — opengameart.org/content/30-cc0-sfx-loops |

Not used on purpose: OpenGameArt "Gunshot Sounds" (page says CC0, but the archive's own
licence file says CC‑BY 3.0) and a "low-rumbling" file whose name suggests it was re-uploaded
from another site.

Hit markers, kill/countdown/victory jingles, knife swing, grenade pin and the menu music bed
stay procedurally synthesised (original), and every recorded sound keeps a synthesised fallback.
