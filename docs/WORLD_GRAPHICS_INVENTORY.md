# World Builder graphics inventory

Use this inventory to reconcile art sources with the World Builder catalog. Counts below describe the owner's source list. Verify counts and match individual assets before treating a pack as installed.

| Source | Source count or evidence | Catalog reconciliation |
| --- | --- | --- |
| Standalone Skyscraper | About 5 buildings | Match individual source towers to prefab and generator IDs. Exchange Avenue tower placements alone do not establish pack coverage. |
| 44 Lowrise Commercial | 44 expected entries | Match each shop to a prefab, collider and generator frontage rule. Record combined or missing entries. |
| Rainy Urban City | 3 GLBs in the audited ZIP | Keep 12 verified cross-export duplicate mesh pairs and 9 unmatched repeated meshes traceable to their original IDs. Inspect the combined building mesh for separable buildings. |
| Downtown | Count pending | Record buildings, grouped parcels, storefronts, streets and sidewalks by source. |
| Suburbs | Count pending | Record buildings and street modules, including shared material dependencies. |
| Industrial | Count pending | Record buildings, yard props and freight interfaces. |
| Prop mega set 1 | Count pending | Check geometry and material matches across both sets and the district packs. |
| Prop mega set 2 | Count pending | Track placement tags and collider readiness for each distinct prop. |
| Rail pieces within the prop sets | Count pending | Record available track and crossing pieces under their parent prop packs. Revisit dedicated rail sourcing when the world needs it. |
| Tunnel packs | About 5 packs | Keep every pack in the candidate inventory and bring each into the same World Builder evaluation layout as its files are identified. |
| Roads and related props | About 6 sources, per owner | Record each kit and surface material independently of its lane and collision definitions. Use the current curve and intersection creator’s selected assets as the quality benchmark for additional kits. |
| Sidewalks | Multiple sources | Record each kit, curb and corner module and its material dependencies. |
| Nature Package – Swamp Forest | Recovered OBJ archive: 45 vegetation meshes, 45 Unity material files and 138 PNGs; separate grass archive has 3 images. Three ground diffuse images and their normal-map previews are also available. | [Seven private trial GLBs](SWAMP_FOREST_PREPARATION.md) restore species diffuse/alpha mappings and record root, scale, bounds and hashes. Source material links are missing. Packed normals, LODs, wind, budget optimization, private delivery and runtime activation remain open. The Unity package is not required for this OBJ preparation and has not been received. |

Rainy Urban City's [private archive audit](https://github.com/Avensky/Avensky/actions/runs/48375651382) verified matching vertex and index data, materials and embedded textures for the 12 pairs. It did not identify each mesh visually or install the assets.

## Generate the inventory from source and installed data

For each asset, record its source pack, source revision, stable source object ID, geometry fingerprint, material slots, texture dependencies, and existing prefab IDs. Resolve availability independently for private source access, editor placement, generator selection and installed world use. Record collider and socket coverage where applicable. Keep private binary data and private access URLs out of the public repository.

Keep separate prefab IDs, local pivots and collider shapes for buildings that use the same graphics. Produce the inventory from pack scans and the existing authored catalogs, then flag missing files, unresolved aliases, duplicate IDs and unregistered assets. Report confirmed duplicate bytes separately from candidates that need visual inspection.

## Share compatible graphics

The goal is high visual detail at low runtime cost. Keep close-range detail where players see it and measure texture memory, uploads and frame times alongside visual quality.

- Fingerprint image bytes across packs and record all references. Image names and dimensions are hints only.
- Use content-addressed image payloads. At runtime, share compatible texture objects using the color space, sampler, mip policy and format as part of their identity. Preserve per-material factors and UV transforms.
- Compare mesh attributes and indices and preserve the material-slot mapping before treating complete render assets as duplicates. Preserve separate collision, road topology and placement records.
- Generate per-chunk texture dependencies. Keep a simplified building visible while details load and retain shared resources until all active chunks release them. Measure fetches, GPU uploads, resident memory and frame stalls on a phone driving across a boundary and back.
- Record textures with zero known references now. Defer deletion until dependencies from material variants, LODs, installed worlds and supported saved projects are accounted for.

## Evaluate tunnel candidates

Use the same urban portal, hillside road and rail crossing fixtures across the packs where applicable. Record lane and socket alignment, portal fit, vehicle clearance, collision seams, terrain cutouts and appearance. Keep eligibility scoped to the situations each pack passes. Choose which packs to ship after comparing the results.

Start the catalog reconciliation with the 44 Lowrise Commercial and standalone Skyscraper packs. Use one shop row and one tower for the initial Downtown texture-sharing and streaming test.

## Placement-readiness snapshot

| Catalog | Placement and collision evidence | Graphics evidence and open checks |
| --- | --- | --- |
| Low-rise commercial | All 44 model records map to individual `prefab-commercial-*` entries. All 44 have indexed collision. | All 44 Git LFS pointers match the registered SHA-256. They declare 73,231,804 bytes total and one render level per asset. Texture reuse, visual fit, generator selection and phone cost still need verification. |
| Tri-city | All 46 model records map to individual prefabs and have indexed collision. | One render level each. The catalog's primary GLB paths are absent from the checked-in frontend public tree. Deployment delivery and fallback rendering need separate verification. The two tri-city tower entries do not establish coverage of the standalone skyscraper pack. |
| Transport | 145 registered private-pack pieces. 85 are solid with indexed collision and 60 are flagged non-solid. | 130 distinct LOD0 digests across 145 entries. Retain placement IDs and review shared art separately from gameplay roles. Actual private-pack installation and rendered performance need verification. |

Counts cover these three model manifests. Other World Builder assets, including authored prefabs, street props and road-kit pieces, need their own delivery and performance audit. A matching digest establishes source identity. Placement registration and collision data establish editor availability, while the live placement test and measured performance determine release readiness.
