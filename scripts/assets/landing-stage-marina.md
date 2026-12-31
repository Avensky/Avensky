# Open marina dock preparation

The adapter replaces the yacht-club generator's primitive quay, main docks and
twenty fingers with open boarding decks derived from the privately supplied
Landing Stage Pier pontoon. This directory contains source code only. The
commercial GLBs, texture images and generated review renders stay in private
asset storage.

Run with Python 3 and NumPy, using the audited `lsp-pontoon-lod0.glb` from the
private Landing Stage kit:

```sh
python3 scripts/assets/prepare_landing_stage_marina.py \
  --source-pontoon /private/landing-stage-pier/lsp-pontoon-lod0.glb \
  --output /private/marina-docks
```

The source-safe `gltfkit.py` helper is included beside the adapter. The exporter
does not modify its input. It writes a native catalog delta, a manifest with
each output's byte count and SHA-256, and self-contained GLBs under
`models/world/landing-stage-pier`. `intermediate/` contains the private cropped
finger used inside the two bank exports; it is not a separately registered or
published model.

## Geometry and collision

Every dock uses metres and Y-up, with the walking deck at local Y=0 and the hull
bottom at Y=-1.6. Standalone decks run along local X; the two compact regional
banks run along local Z. Their native placements use unit scale.

Individual source deck planks retain both UV channels. They repeat at their
original 200.6 mm width with 10 mm joints and are cropped across the narrower
deck. Timber edging, closed steel/antifouling floats and rubber fenders retain
the source materials. No original rail, lamp, bollard or stair is stretched to
fit a finger. LOD0 retains plank faces, LOD1 removes hidden plank undersides,
and LOD2 uses a simple continuous deck with matching outer bounds.

`floor` contains the closed 60 mm walking slab. `walls` contains the lower
timber edge, float hull and fender. No collider rises above the deck. The
renderer maps `Marina_Floor_` and `Marina_Walls_` node prefixes to the same roles.
Camera LOD changes do not change these physical surfaces.

| Asset suffix after `lsp-marina-` | Deck dimensions | Use |
| --- | --- | --- |
| `deck` | 6 × 3 m | Reusable open section |
| `finger` | 3.6 × 1.4 m | Reusable narrow section |
| `guest-quay` | 93 × 3 m | Full-size restaurant landing |
| `member-spine` | 86 × 3 m | Full-size member dock |
| `finger-14-25` | 14.25 × 1.4 m | Native member boat pair |
| `finger-11-4` | 11.4 × 1.4 m | Native member boat pair |
| `regional-spine-48` | 48 × 2.1 m | Regional individual section |
| `regional-spine-46` | 46 × 2.1 m | Regional individual section |
| `regional-finger-7` | 7 × 1.3 m | Regional individual section |
| `regional-bank-48` | 48 m spine and ten fingers | Compact regional bank |
| `regional-bank-46` | 46 m spine and ten fingers | Compact regional bank |

The two bank assets reduce placement-document overhead while preserving the
regional boat positions and open water between fingers. Their eleven floor
components remain separate rectangles. The hidden 150 mm overlap at each
finger's inner end is trimmed in both art and collision, so only one walking
surface occupies each T joint. The outer tips stay at X=±7.9 m. A whole bank's
bounding box includes water and must not be used as a single rectangular
boarding platform.

## Generator and saved layouts

`landingStageMarinaDock()` selects one of the exact registered standalone
assemblies; it never stretches an arbitrary dimension. The full-size yacht
club retains its quay, spine and finger IDs, all forty native member boats,
boarding ramps and visiting-yacht routes. Individual docks remain editable.

The pre-kit generator is frozen in `yachtClubLandingLegacy.ts` solely as an
arrival-rehearsal reference for saved layouts. Current and legacy layouts use
their own measured anchor shapes. Visibility/collision edits or obstacles on
the route disable an invalid rehearsal.

Focused tests inspect native bounds and masks, physical Rapier contacts along
spines and T joints, boat/fender and submerged-hull contacts, the empty space
above boarding edges and between regional fingers, native boat clearances,
and saved-layout arrival compatibility. These checks establish code and
geometry behavior; staging play and physical-device performance are separate
verification steps.
