# Avensky street tools

Download **avensky-street-tools** from the [latest successful package run](https://github.com/Avensky/Avensky/actions/workflows/offline-street-tools.yml). Extract the whole ZIP to keep the shared files together.

Use Node 24 to run the World Editor street generator from this folder. The generator includes the street traces and terrain. It works offline without installing any packages, starting the game or signing in.

```sh
node build-streets.mjs my-district recipe.json
```

Choose a new output folder each time. Compare your result with **district**, the baseline built and checked before packaging. Edit a copy of recipe.json to choose the streets with two lanes per direction, select local stop signs and approach lamps, set the estimated Coronado crest in metres from 58 through 74, or set spawn to `bridge` or `district`. The five-lane deck is separate from the local streets until the ramps have been connected. The Silver Strand profile is in strand-grade.json. To work in 3D, use World Editor → My world → Real streets · Barrio Logan in the game. Generation leaves Free Drive unchanged.
### Measured Coronado bridge profile

The field review supplies `bridge-builder-controls.json`. Choose one carriageway and supply a signed vertical offset. The height calculation is game Y = measured NAVD88 height + offset. For example, if your study uses the Point Loma candidate offset of −2 m:

```sh
node build-surveyed-bridge.mjs westbound bridge-builder-controls.json --offset-m -2 > westbound-route.json
```

Use `eastbound` for the other carriageway. Each trace has its own endpoints and measured grades. The output provides ordered stations and XYZ points under `sections[0]` and is accepted by the editor's `corridorPavement` generator. This command creates a guide for inspection. A field control tied to the installed room is still needed to set the final vertical offset and connect the approach surfaces.

## Larger street networks

For county data use Python 3.11 and a local copy of the public 2025 Census TIGER/Line San Diego edges ZIP. The archive is only needed for this step. Run in this folder, omitting the repository prefix shown in street-inventory.md.

```sh
python3 logan-census.py tl_2025_06073_edges.zip --index > county.ndjson
python3 verify-street-index.py county.ndjson --out-dir first-review
node south-bay-ground.mjs county.ndjson > south-bay.ndjson
```

Use Command Prompt on Windows for these redirects. If your interpreter is named python, use that spelling. See street-inventory.md for the source link, survey attributions and review format. Terrain estimates describe the ground under the routes. Preserve bridge openings and keep the surveyed height of the road surface separate. The inventory and review tools have no publication step.

## Normalize the ground mesh

From the packaged folder, compile a fitted `streetGround.json` or `ibGround.json` with Python 3.11+. For the Imperial Beach study, pass the centerlines from its existing road-detail survey. Use a fresh output filename.

```sh
python3 ground_mesh.py ibGround.json ground.glb --street-samples samples.csv.gz --hero-radius-m 12 --error-m 0.15 --height-reference "NAVD88 minus 0.765 m, fitted to installed road and seam elevations"
node verify-ground-mesh.mjs ground.glb ibGround.json
```

The compiler reads signed integer heights, `unitsPerMetre` (100 by default), patch origins and grid spacing in native metres. The optional height-reference label records the existing vertical reference and applies zero height shift. An absent label is reported as unspecified. For a new DEM, first reproject to the world frame, establish the vertical reference, mark water and NoData, and mask bridge/ramp structures. A cell needs four valid ground corners. The mesh represents terrain. Road decks and lane surfaces use their own source geometry.

The street profile accepts grouped `tlid,section,x_m,z_m,offset_m` CSV or gzip CSV. A protected band keeps original grid triangles and their game diagonal. Elsewhere the compiler groups dry cells into larger squares where a continuous vertical error bound against the supplied grid is at most the chosen tolerance, plus the reported float rounding. Patch edges and holes retain every source boundary vertex. Adjacent interior leaves share their edge splits. Steep or irregular terrain subdivides automatically when the tolerance requires it. Omitting the profile optimizes all dry cells.

Each glTF primitive stores a single indexed geometry and a patch translation in native metres. The verifier loads that file in Three.js, builds a fixed Rapier trimesh from the same positions and indices, and compares sampled ray hits. With the original grid it verifies its digest and compares sampled face heights against source elevations, including protected and simplified terrain. It also checks the emitted face count. The mesh can be used as a local authoring asset. Installing it in Free Drive still requires paging into the existing native room and a drive check. The face count addresses mesh cost; a compact source height raster can occupy fewer bytes than the indexed GLB.
