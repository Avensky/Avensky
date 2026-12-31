# Rook starter shirt fit

The `rook-starter-shirt-tailored-v1` recipe removes excess room from Rook Dorian's
waist, lower chest and roomier sleeve folds. It applies to the tagged starter
shirt in the complete native `rook-dorian-v1` actor. The original commercial GLB
remains the immutable source; the change is a reversible, per-actor bind-space
geometry refinement.

## Source and integration

Reviewed source: `rook-dorian.v1.glb`, SHA-256
`7d861d0898b603142fcb61c706d65895e1226aaff623f2e1bf9c658b414241ed`.
The shirt has 2,236 vertices and 3,805 triangles. The source retains the complete
body in its visible and shirt/pants/shoes coverage partitions.

`rookShirtFit.ts` exposes `prepareRookShirtFit(root)`. Call it immediately after
`prepareRookDorian(root)` in `prepareVillager`, before changing the arm pose.
Retain its optional cleanup function and call that from the matching model's
`dispose()`. Preparation skips other characters, legacy Rook, other wardrobe
bundles and independently transformed support meshes. Each actor owns its fitted
geometry; cleanup restores the source reference and disposes only that owned fit.

## Geometry recipe

The fit uses the same `warpWardrobeGeometry` and bounded `wardrobeFitCache`
mechanisms used by Vesper's wardrobe. The body surface is a temporary indexed
copy used for nearest-surface queries. It reads interleaved source attributes
through their accessors, so GLB positions are never mistaken for a packed XYZ
array. BVH indexing cannot modify the source body.

Coordinates below are the current native asset's metre-scale bind positions.
Let `s(v, a, b)` be the clamped smoothstep from `a` to `b`:

```text
torso = (1 - s(abs(x), .18, .245))
      * s(y, 1.105, 1.18)
      * (1 - s(y, 1.27, 1.35))

sleeve = s(abs(x), .19, .25)
       * s(y, 1.145, 1.22)
       * (1 - s(y, 1.48, 1.535))

take-in = min(.012 * torso + .007 * sleeve,
              (distance-to-body - .009) * max(.56 * torso, .40 * sleeve))
```

The displacement points toward the nearest body surface and leaves points at
or below 9 mm nearest-surface distance unchanged. A nearest-face normal rejects
points already on the inward side of that face. Queries farther than 80 mm from
the body are ignored. This is a bind-space fitting margin, not a guarantee of
clearance in every animated pose.

The upper chest and underarm transition retain their authored room because
taking them in more introduced new contacts during deep boarding and seated
poses. The shoulder/sleeve envelope only reduces the roomier folds; most sleeve
vertices were already close to the 9 mm margin.

The warp preserves triangle indices, material groups, UVs, skin indices and skin
weights. It transforms the existing normals and tangents with the displacement
field, retaining authored normal splits. Exact coincident seam positions use the
same displacement. Collar, tucked hem and cuff opening positions remain fixed.
It does not smooth or rebuild the shirt's topology or change its skeleton.

## Ownership and cache contract

The cache stores bounded CPU snapshots, not live actor geometries. Exact source
and support positions/topology and authored target normals invalidate the fit
when their bytes change. Every cache hit reconstructs an independent geometry.
Colors, character appearance updates and animation frames do not refit the shirt.

Three.js geometry cloning shares `userData`. The recipe explicitly copies that
object before recording its fit marker, preventing an actor's preparation from
marking the shared loader source and disabling fitting on later actors.

## Validation

Run the source-safe contract tests from `frontend`:

```sh
node --test tests/rook-shirt-fit.test.mjs
```

To require the private source in the same run:

```sh
AVENLAB_ROOK_REQUIRE_ASSETS=1 \
AVENLAB_ROOK_ASSET=/private/path/rook-dorian.v1.glb \
node --test tests/rook-shirt-fit.test.mjs
```

The real-source case checks the approved content hash and fails on an unreviewed
asset revision. In source-only checkouts it skips only a missing source or Git
LFS pointer unless `AVENLAB_ROOK_REQUIRE_ASSETS=1` is set. Never commit the
commercial GLB to make this test available.

The reviewed fit changed 1,034 vertices. Waist displacement was 5.88 mm at the
median and 12.00 mm maximum. Sleeve displacement was capped at 7.00 mm. All
347 collar-region, 131 hem-region and 275 cuff-region vertices stayed exactly
fixed. Source geometry, UVs, weights, skin indices and triangle indices remained
unchanged. Cold and warm fits produced the same attribute values with separate
owned buffers.

Before/after WebGL comparisons were inspected from the front, three-quarter,
side, back, seated, walking and running views using the real actor and production
pose functions. The waist is modestly narrower and the collar, belt line and cuff
openings retain their shape. Existing angular shoulder/underarm deformation is
still present on both sides of the comparison; this fit does not rebuild the
shirt's original shoulder weights. The local review used one software WebGL
context, 680 × 900 pixels per comparison side and authored maps limited to 1,024
pixels for the preview. All seven renders returned WebGL error zero and produced
no browser errors. This is visual fit evidence, not a physical-phone performance
or complete assembled-accessory sign-off.

A private CPU audit sampled the exact source against all four body partitions
in 38 authored-bind, prepared-rest, idle, walk, run, boarding, seated, steering,
pedal and exit poses. The accepted envelope introduced no sampled vertex
crossing from at least 1 mm outside to at least 1 mm inside the nearest body face.
The original asset already has covered-body intersections in some posed frames;
this audit does not claim zero intersections, triangle-level continuous collision
coverage, or physical cloth simulation. Check the final assembled outfit in the
game, especially when adding new extreme poses or changing body proportions.
