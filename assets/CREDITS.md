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
sound effects and ambience are generated procedurally by the game code and are
original to this project.

## Map previews
`assets/previews/*.jpg` are in-engine renders of this game's own maps (made with the
built-in renderer), so they carry the same license as the project.

## Fonts
Rajdhani and Russo One (SIL Open Font License) are loaded from Google Fonts when
online; the interface falls back to system fonts offline.
