# Private Swamp Forest trial preparation

The coastal landscape currently uses its source-safe procedural palette. These
seven exports are **private candidates** for a later reviewed activation. This
preparation step does not change the runtime catalog, regional manifest, saved
world, or live renderer, and does not upload anything.

## Inputs and outputs

Use the owner-provided `OBJ_+MaterialsTextures` directory from the recovered OBJ
archive. The importer reads only the seven named meshes and their paired
`Textures/<stem>_Textures/{diffuse,normal_specular,translucency_gloss}.png` files.
Commercial source and generated GLBs must remain outside this public Git checkout.

With the existing frontend dependencies installed:

```sh
npm ci --prefix frontend
node scripts/assets/swamp_forest_prepare.mjs \
  --source /private/OBJ_+MaterialsTextures \
  --output /private/swamp-forest-trials
```

The output contains seven embedded-texture GLBs, a detailed
`pending-swamp-forest-palette.json` review receipt, and a
`pending-swamp-forest-upload.json` list compatible with the existing general
uploader's URL/hash/size format. Its URLs are proposals, not active registrations.
The importer reads back every GLB through glTF-Transform, checks the written
files, and reports hashes, byte counts, bounds, material settings and exact
triangle counts. Repeating with identical inputs is safe; different bytes at an
existing destination require a fresh private output directory.

## Trial scale and root choices

The OBJ files contain a centimeters comment and large nonzero origins. The trial
does not treat those raw coordinates as world meters. It measures the referenced
vertex bounds and applies a uniform scale to the selected height below. X/Y/Z
orientation and aspect ratios remain unchanged. The root plane is the minimum
referenced Y. The horizontal root is the center of the footprint of vertices in
the lowest 2% of the source height. Both the source root and scale are recorded.

| Source specimen | Chosen trial height | Intended candidate use |
| --- | ---: | --- |
| CaneGreenDetail01 | 1.80 m | Tall reeds at shallow marsh margins |
| SwampGrass01 | 0.65 m | Low marsh grass |
| SwampSedgeGreenDetail01 | 1.10 m | Sedge clumps |
| GrassDetail04 | 0.40 m | Dry margins |
| BushesOvergrown01 | 2.20 m | Inland shrubs |
| TreesBIG01 | 8.00 m | Sparse inland clumps |
| AspenTree01 | 10.00 m | Inland tree trial |

These are explicit art choices for review. A future renderer must use the
candidate's measured footprint and height when deriving clearances and instance
scales; a source height is not a normalized one-meter primitive.

## Restored material and remaining work

The recovered OBJ material libraries are absent and the corresponding Unity
material texture references are empty. The importer explicitly restores the
matching species' diffuse PNG. It retains source UV values, including negative
and repeated bark coordinates, with repeat wrapping. It vertically flips the
bitmap for glTF's image convention so the OBJ UV numbers remain unchanged.

The embedded trial texture is an RGBA PNG with a maximum dimension of 1024 px,
using alpha `MASK` at 0.5, double-sided rendering, roughness 0.8 and metallic 0.
Downsampling changes edge coverage; the receipt records original and prepared
alpha ranges and coverage at the mask threshold. It does not flatten the alpha
channel or convert the leaf atlas to JPEG. Geometry normals are preserved.

The separate normal source is packed: red contains specular information, green
contains normal Y, blue is zero, and alpha contains normal X. Its tangent-space
and green-axis convention have not been validated. **The trial GLBs omit this
normal texture.** The receipt records its hash and channel ranges. The
translucency/gloss source is also retained as provenance, without guessing a PBR
equivalent. No wind rig, lower detail levels, or phone performance result is
implied by a successful conversion.

The prepared seven-specimen contact sheet passed a basic front/rear visual
inspection of upright roots, target sizes, alpha silhouettes and plausible
bark/leaf mapping. Cane retains visible card seams near its base, sedge is
airy, and GrassDetail04 reads as low broadleaf groundcover. Review terrain
embedding and the selected palette in the actual route before activation.
Then use the [existing private storage route](../scripts/assets/README.md#choose-the-existing-storage-route)
for source transfer and full remote hash readback. Activation must register the
reviewed exact bytes, account for texture and triangle costs, and keep the
sector's asset readiness and foliage ownership intact. The current procedural
palette remains available until that activation is complete.

The present regional contract allows a 2 MiB aggregate model dependency budget.
The seven trial exports exceed that allowance, and the coastal road and café
already use most of it. A successful preparation or local uploader dry run is
not admission evidence. Select and optimize the intended runtime subset, then
review its measured budget and readiness contract before activation.

Focused parser and path checks:

```sh
node --test scripts/assets/test_swamp_forest_prepare.mjs
```
