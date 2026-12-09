# Rook Dorian starter export

This directory contains source code and input provenance only. The character is still Rook Okafor (`jules-okafor`); Uri remains a separate NPC. The intended runtime URL is `/models/characters/male/rook/rook-dorian.v1.glb`; private publication and verified readback are pending.

## Private authoring inputs

For new clothing, start with the [wardrobe import checklist and fit log](../../../docs/assets/WARDROBE_FIT_LESSONS.md).

`approved_inputs.json` pins the SHA-256 digest and size of every accepted input. None of these licensed inputs belongs in Git:

| Argument | Required private input | Purpose |
| --- | --- | --- |
| `--prepared-master` | `Avensky_Uri_Master.blend` | Approved native face, hair, skeleton, materials and fitted runtime starter garments |
| `--source-body` | `SKM_SPYMAN_BODY(1).fbx` | Complete original 10,049-vertex, 9,995-polygon body |
| `--garment-cache` | `purchased_outfit_fitted.blend` | Full fitted shirt, pants and belt retained for editing |
| `--clothing-mask` | `covered_body_polygons.json` | Approved combined shirt/pants body coverage |
| `--shoe-mask` | `covered_shoe_body_polygons.json` | Approved original-shoe coverage and source topology identity |

The prepared master is an authoring dependency, not a runtime model input. The exporter rejects a runtime GLB as the master. Hidden body topology is imported from the untouched source FBX, never reconstructed from the cut Uri runtime mesh. The starter pieces and their material nodes are reused without silently running a new fit. The full garment cache is authoring data; only the approved cropped/tucked runtime pieces enter the GLB.

The original private fitting/material builders and licensed source assets should remain in the private source archive. They are needed to author a newly approved garment cache, but they are not imports or dependencies of this exporter.

## Build

Use Blender 4.3.2 or a compatible exporter. Supply the private input paths explicitly and choose a fresh output directory. Existing master and runtime exports are never overwritten by the Blender script.

```bash
blender -b --python scripts/characters/rook/export_rook.py -- \
  --prepared-master "$ROOK_ASSET_ROOT/build_uri/assembled/Avensky_Uri_Master.blend" \
  --source-body "$ROOK_ASSET_ROOT/upload/SKM_SPYMAN_BODY(1).fbx" \
  --garment-cache "$ROOK_ASSET_ROOT/build_uri/clothing/purchased_outfit_fitted.blend" \
  --clothing-mask "$ROOK_ASSET_ROOT/build_uri/clothing/covered_body_polygons.json" \
  --shoe-mask "$ROOK_ASSET_ROOT/build_uri/clothing/covered_shoe_body_polygons.json" \
  --output "$ROOK_BUILD_DIR"

node scripts/characters/rook/optimize_rook.mjs \
  --assembled "$ROOK_BUILD_DIR" \
  --node-package "$ROOK_PROJECT_ROOT/frontend/package.json"
```

The Node environment must supply `@gltf-transform/core`, `@gltf-transform/extensions` and `sharp`. The optimizer explicitly budgets 19 existing PNG images, retains the head color and alpha-bearing hair/brow/lash images at their original resolution, and downsamples selected other textures. It preserves the exact Blender export as `rook-dorian.source.glb`, validates the complete static model before/after image processing, then atomically replaces `rook-dorian.v1.glb`. `--diagnostic` writes only an optimization report.

## Runtime contract

The `Rook` root carries `characterFamily: dorian`, `characterId: jules-okafor`, `visualRevision: dorian-v1`, `avenskyRig: rook-dorian-v1`, `fullBody: true`, starter bundle metadata, a measured ground lift and native `faceFit` attachment anchors. Coordinates are metres, +Y up and +Z forward. The nested root transform remains part of the attachment coordinate conversion.

The runtime contains 227 nodes, 16 meshes, one skin with 209 canonical bones and no embedded animations. It preserves 84 native morph target entries across six facial meshes, with 46 unique target names and a maximum of 45 targets on one mesh. The player animation system owns locomotion, interaction and driving poses. The original skeleton parents and bind transforms are unchanged; runtime weights use at most four normalized influences. Full original body weights remain in the editable master.

| Mesh | Metadata | Starter visibility |
| --- | --- | --- |
| `Rook_BODY_Visible` | `bodyPart: true`, no coverage group | Visible |
| `Rook_BODY_Shirt` | `coverageGroup: shirt` | Hidden while shirt is equipped |
| `Rook_BODY_Pants` | `coverageGroup: pants` | Hidden while pants are equipped |
| `Rook_BODY_Shoes` | `coverageGroup: shoes` | Hidden while shoes are equipped |
| `Rook_Shirt`, `Rook_Pants`, `Rook_Belt`, `Rook_Shoes` | Corresponding `clothingPiece` | Visible |

All 9,995 source body polygons occur in exactly one runtime body partition: 4,089 always visible, 2,512 shirt-covered, 1,666 pants-covered and 1,728 shoe-covered. Original corner normals are retained across cut edges so restoring the complete body does not introduce shading seams. Coverage is controlled through mesh visibility, not material opacity or deleting the hidden geometry. The editable master also retains an unchanged `Rook_BODY1_Full_Original` mesh and the three complete fitted garment meshes, all hidden and excluded from runtime export.

Coverage version 2 restores 69 original neck polygons to the visible partition after the actual player portrait exposed a narrow gap at the front collar. The exporter selects whole previously shirt-covered polygons in the native neck band, without moving vertices or changing UVs or weights. `body_coverage.json` records the selection thresholds, source polygon IDs and reason. The local refinement preserves the accepted garment fit and keeps the body coverage boundary behind the collar. The input mask digests remain unchanged; the refinement is an explicit reproducible exporter step.

The shirt/pants/belt combination is one coherent starter bundle. The shirt hem was authored behind the belt; independent removal and mixing with other cuts are not validated. The runtime therefore keeps those three pieces together and can recolor the visible pieces. The per-part coverage groups preserve future authoring options; they do not prove independent garment fit. Shoe removal also remains disabled until separately validated.

Materials have `Rook_` names and an `appearanceRole` such as `skin`, `hair`, `iris`, `shirt`, `pants`, `belt` or `shoes`. Native facial targets and textures are preserved. The stock procedural face shader must not replace them. `faceFit` provides measured eye centers/front and an approximate native mouth seam; its iris radius is an attachment design value. These anchors do not imply support for stock procedural makeup.

## Validation and private deliverables

The exporter writes `Avensky_Rook_Master.blend`, `rook-dorian.v1.glb`, `body_coverage.json`, `build_report.json` and `glb_summary.json`. The optimizer adds the preserved source GLB and `optimization_report.json`. Large assets, coverage index arrays, PNG previews and native files belong in the private asset delivery, not the repository.

Export gates check complete body topology/UV/full-weight preservation in the authoring mesh, unchanged rig parents and bind matrices, disjoint exhaustive coverage, normalized runtime weights, the native facial target count, one 209-joint skeleton and the runtime marker. Image optimization checks unchanged geometry, normals, UVs, weights, bind matrices, morph data and names, materials and texture bindings, node hierarchy, exact transforms and required decoder extensions.

Actual player walk, seated steering/pedal, boarding and exit pose checks remain a separate release gate. Passing the earlier Uri NPC animation review does not satisfy that gate.
