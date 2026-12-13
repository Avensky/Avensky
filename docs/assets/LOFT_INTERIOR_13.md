# Loft Interior 13 integration pilot

Prepared December 11, 2026 from the owner's `Loft_interior13blender.zip`.
The source product is [Loft interior 13](https://www.cgtrader.com/3d-models/interior/house-interior/loft-interior-13).
Commercial Blender files, render geometry, textures and GLB derivatives remain
private. This repository contains the conversion recipe, measured collision
geometry, placement records, tests and content hashes.

## Current result

**World Builder → Build → Scene Kits → Loft Interior 13** places a complete,
independently editable room assembly. The exterior shell, fixed kitchen,
mezzanine, stairs and fixed fittings form one placement. Nineteen furniture
placements retain their own transforms and collisions: two sofas, an armchair,
dining table and six chairs, coffee table, rug, TV console, bookshelf, low
cabinet, kitchen island, stool set, refrigerator and robot floor lamp. The stool
set remains one movable assembly; individual drawers and appliance doors are
not interactive.

Existing editor movement, rotation, resize, copy, undo and draft persistence
apply. Repeated sofas and dining chairs share their model resources. The kit can
be added to a draft or an existing building scope. A new empty loft draft is
nonrepeating and uses the measured floor instead of an additional ground plane.

All fourteen private GLBs have now passed complete GET/byte-count/SHA-256
readback, and this focused activation registers their exact manifest in
`frontend/scripts/staging-private-asset-catalogs.json`. See the
[publication receipt and activation record](LOFT_PUBLICATION.md). Builds without
the installed release still disable new placement and keep safe measured
proxies for restored drafts. Authenticated staging requests and visual/device
acceptance remain unverified; the source change does not install a host building.

The delivery audit now includes the fourteen registered Loft objects. Its
unavailable-candidate regression cases still require an exact candidate URL
and SHA-256. Canonical installed world placements and fallback dependencies
remain strict: an actual placed loft cannot pass with a missing registration.

## Measured conversion

| Property | Result |
| --- | --- |
| Blender source | 144 objects, 113 meshes, 46 materials |
| Source triangles | 1,725,071 |
| Complete furnished placement triangles | 247,512, including repeated instances |
| Reduction | 85.7% |
| Unique runtime GLBs | 14 |
| Independent placements | 20, including the shell |
| Total unique GLB payload | 29,039,800 bytes |
| Largest GLB | Shell: 12,918,188 bytes |
| Embedded color textures | 28, each at most 2048 pixels per dimension |
| Exterior footprint | Approximately 10.01 × 25.46 m |
| Complete prefab reserve, including subfloor | Approximately 10.01 × 25.46 × 6.83 m |
| Clear interior floor | Approximately 9.00 × 24.66 m |
| Mezzanine decking | Approximately 8.20 × 6.40 m (52.48 m²) |
| Floor surface to roof top | Approximately 6.627 m |
| Mezzanine floor above ground floor | 3.29979 m |
| Shared collision catalog | 114 mesh records / 2,876 triangles across the unique assets |

The source already contains centimetre-to-metre and axis transformations on
parent objects. The exporter bakes their complete world matrices, converts to
Y-up metres, centers the room horizontally, and sets the ground-floor surface
to Y=0. Each movable model has its own floor-centered local geometry; its saved
placement restores the authored position and **degree-based** yaw. Colliders
use the same local coordinates as their corresponding visuals. The rug retains
its true approximately 1 cm thickness; its normalization size meets the existing
2 cm layout minimum without inflating the rendered geometry.

The exporter preserves authored color maps and their UV mapping transforms.
It repairs invisible alpha-zero window glass, omits grayscale bump images
incorrectly wired as tangent-space normal maps, and replaces costly legacy
specular-image inputs with scalar material properties. Original full-quality
source files are retained unchanged. Further normal-map baking, compressed
textures, additional distance LODs and physical-device budgets remain separate
work.

## Entrance, stairs and collision

The source exterior was entirely enclosed. The pilot adds a matching visible
and physical front opening, 1.2 m wide and 2.3 m high, centered at
`[0, 0, -12.529999]`. It has an open threshold. The kit does not invent an
external street approach or attach itself to a city facade automatically.

The 18 visible stair treads rise approximately 0.18 m at 0.27 m intervals within
a 1.04 m stair corridor. Avensky's native walking controller has autostep
disabled. The original treads alone stop the capsule at the first riser, so the
catalog adds a narrow smooth walking surface through the measured stair
envelope and a connection to the mezzanine. Visible stairs and railings are
preserved. The layout records the supplemental collider indices so a negative
test can remove only those surfaces and reproduce the original failure.

The catalog retains measured concave partitions and window apertures, floor
support, rail barriers and kitchen obstacles. It does not use a whole-room
bounding box. Each solid furniture item uses a local body box, explicitly
classified as `authored-proxy`; under-table space and decorative openings are not
represented exactly. The rug remains non-solid. Furniture collision transforms
with its independent placement. The [shared item catalog](../ITEM_CATALOG.md#interior-furniture-shared-placement)
also exposes twelve floor-standing Loft furniture models to the personal garage
when their private model bytes are installed. The garage uses separate parking
footprints and preserves the models' metre scale; the full architectural shell
remains a world scene kit.
Mesh `avenskyRole` metadata preserves shell visibility masks; repeated
collision-role records have stable individual renderer keys.

Nearby loft pieces use a bounded detail selection independent of the street
prefab count: enter within 40 m, retain until 50 m, at most 48 detailed loft
placements. Low-detail mode uses structural proxies. This avoids showing only
one or two textured pieces inside an otherwise complete furnished room.

## Verification and limits

Executed locally:

- `node --test tests/loft-interior-13.test.mjs tests/world-scene-kits.test.mjs`:
  **9 passing tests**. Includes the actual layout store saving and reopening a
  moved sofa, independent transformed placements, stable IDs and model
  revisions, authored rotation units, and the real unavailable-pack UI gate.
- `node --test tests/loft-interior-13-collision.test.mjs`: **6 passing tests**.
  Actual catalog triangles and placement transforms; capsule opening clearance,
  furnished-room route, stair ascent/landing/descent, original-stair negative
  control, guards and walls, and collision following a moved/rotated/scaled sofa.
- `npm --prefix frontend run typecheck`: **passed**.
- After merging the concurrent shopping-mall integration, the combined loft,
  mall and Scene Kit suite passed **28/28 tests**, and typecheck passed again.
  Both kits retain their own renderer and unavailable-asset guards.
- `npm --prefix frontend run build -- --mode staging`: **passed**. Existing
  large-chunk warnings remain; this is compilation evidence, not a device
  performance measurement.
- `node --test scripts/world-delivery-scope.test.mjs`: **7 passing tests**.
  Withholding any one of the 14 loft models blocks its saved-world placement;
  unplaced candidates require exact pending metadata. Existing Python delivery
  tests also passed (4 tests), and the validated scope retains the original
  175 URL/hash/size entries with all pending loft entries excluded.
- `python3 scripts/assets/staging_upload.py --source /private/loft-export
  --manifest frontend/scripts/staging-loft-interior-13.json`: **14 local exports
  validated** by header, byte length and SHA-256. Dry-run validation is not an
  upload receipt.
- All exported GLBs are self-contained, with embedded textures and explicit
  mesh roles. Actual exported GLBs were assembled and rendered in Blender for
  orientation, silhouette and material inspection.

JavaScript collision tests use the installed Rapier 0.12 compatibility package
with the current native walker dimensions and movement settings. Two native
Rapier 0.22 tests cover production catalog cooking, the aperture and floors,
and a continuous furnished-room/mezzanine round trip. They are wired into the
existing cached World Builder CI job. This local environment lacks a Rust
toolchain; native collision cooking and walking passed in
[World Builder CI run 48933758634](https://github.com/Avensky/Avensky/actions/runs/48933758634)
for source commit `6d7459cd8b6373ab1bb2f3d7d7b338625f982e0d`.

The broader server replay exposed a pre-existing 0.186 mm gap in the coastal
test's point-sampled support measurement. A test-only helper now requires
matching surface/object identities and compatible heights on both opposing
probes within 0.25 mm. Seven focused checks include the recorded seam and reject
an outside road edge, millimetre-scale gaps, different surfaces and height
discontinuities. Native grounding and ride/tire-height assertions remain in the
replay. The road geometry, production query and physics are unchanged. The
latest [PR checks](https://github.com/Avensky/Avensky/pull/582) establish the full
merge result separately from the passing loft steps in the earlier runs.

`scripts/capture-loft-interior13.mjs` provides a reproducible production
`ModelInstances`/`ModelMesh` renderer and browser persistence check against the
private exports. Its local execution is not claimed as passed: the installed
Chromium launcher has no engine binary, and the cloud browser could not access
the local preview. Blender export renders are not in-game screenshots.

Live asset requests, authoritative multiplayer traversal, on-device frame time,
and working door/window interactions remain unverified. Internal door leaves
are static. There is no general interactive-door primitive to reuse in the
current authored-layout runtime.

## Reproduce and deliver

The focused [Loft publication procedure](LOFT_PUBLICATION.md) prepares the exact
fourteen-object release through the existing private staging publisher. Its
workflow is manual-only. The owner-approved run and complete remote readback
are recorded in the publication procedure; this activation changes only the
registered release. Source validation, authorization, remote readback and
runtime acceptance remain distinct, and no host building is installed here.

Run Blender on the private source without changing the original:

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python \
  scripts/assets/prepare_loft_interior13.py -- \
  --blend /private/Loft_interior13blender.blend \
  --output /private/loft-export --repo /path/to/Avensky
```

The recipe rejects commercial source/output paths inside the public repository.
Use the generated staging manifest to validate exports. The existing authorized
operator-host uploader can then publish immutable private digest objects and
verify each complete readback:

```sh
python3 scripts/assets/staging_upload.py \
  --source /private/loft-export \
  --manifest frontend/scripts/staging-loft-interior-13.json \
  --server-identity --upload --verify-remote
```

This alternative command requires an already connected writer host; the flag
does not establish a server connection. The completed publication used the
existing staging role's encrypted tickets and the focused Loft sender instead.
Its full readbacks support the registry change; authenticated staging requests
still need a separate check.

For production-renderer review on an export host with Chromium available:

```sh
node scripts/capture-loft-interior13.mjs \
  --source /private/loft-export --output /private/loft-review
```

## Current host assignments

The newer private Corner Hotel conversion study and additional screened hosts
are recorded in [the host assignment register](LOFT_HOST_ASSIGNMENTS.md) and its
[machine-readable companion](loft-host-assignments.json). Corner Hotel is the
measured facade-conversion pilot; Storefront Tower and Midblock Offices are new
gross-envelope candidates. These assignments are planning metadata, not installed
world placements or a replacement for circulation and converted-host collision.

The attached Downtown plan's `DT-B04-02` has a generic Lofts program. That label
does not establish that this downloaded module was fitted there. Its exact
detached geometry mapping remains unresolved. The existing Building 7 note below
also remains provisional.

## Building 7 placement remains a fit study

The owner's Downtown plan preserves the Block 1 Building 7 apartment study.
The complete loft is a candidate for its double-height space. That plan does
not establish measured room dimensions, floor elevations or exterior window
alignment. The current repository also does not map that plan label to an exact
catalog asset ID and revision; similarly numbered Times Square buildings are
not evidence of that identity. Establish the source object, placed transform,
clear interior envelope and finished floor/ceiling elevations first.
Keep the standalone kit available for fitting; do not stamp it into
every apartment or replace an existing facade automatically. Compare the
actual envelope, stair access, front/rear openings and street sightlines before
accepting a Building 7 placement. Furnishings and materials can be reused if the
complete room does not fit.
