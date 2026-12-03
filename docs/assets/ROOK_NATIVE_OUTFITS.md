# Rook original outfits and fitted leather jacket

These complete outfits retain the stable Rook career ID `jules-okafor` and the
`rook-dorian-v1` native skeleton. They extend the existing fitted starter. The
current actor continues to supply its head, native eye selections, face targets,
hairstyle, skin tone and compatible props.

## Source and fit boundaries

The seven `dorian-original-01` through `dorian-original-07` exports come from the
supplied `SKM_SPYMAN_01.fbx` through `SKM_SPYMAN_07.fbx` assemblies. They retain
their native clothing, associated visible skin, jeans, shoes, UVs, normals and
bind transforms. Their head and hair are omitted so they cannot replace the
player's current appearance. Runtime weights use four normalized influences;
the untouched original FBX files remain the source for all original influences.

The separate `rook-leather-jacket` comes from the uploaded `MaleCloth01.FBX`
(SHA-256 `24715c40ff9cff9273b21fbadf085abc2ad7ac7413aeadd1ab4893aa30f2a53a`).
It contains three unrigged jacket meshes: fabric, buttons and zipper, together
10,282 vertices and 19,454 triangles. Its imported dimensions and wide arm pose
do not match Rook. `fit_leather_jacket.py` normalizes those dimensions, fits torso,
shoulder, elbow and cuff landmarks to the unchanged native body, adds body
clearance, carries hardware with the fabric, and transfers native body skin
weights. Finger influences on the cuff are reassigned to the corresponding
hand before the four-influence normalization.

The collar lining follows the outer leather's displacement while preserving
the source layer separation. Independently projecting both layers onto the same
clearance surface caused lining spikes; the final recipe explicitly avoids
that collapse. Source topology and UVs remain unchanged. The supplied DirectX
normal maps are converted to the glTF positive-Y convention by inverting green.
Original 4K material maps stay private and unchanged.

Both exporters produce a coherent outfit with the matching cut skin. Removing
individual coat, shirt or trouser meshes from these assemblies is not an
approved mixing operation. Their visible pieces remain individually tintable.

## Reproduce the private exports

Use Blender 4.3.2 and the project's Node 24 environment. Keep inputs, editable
Blender files, GLBs, textures and image reviews outside the public Git tree.
Use fresh private output directories.

```bash
blender -b --python scripts/characters/rook/export_original_outfits.py -- \
  --source "$ROOK_SOURCE_DIR" \
  --textures "$ROOK_NATIVE_TEXTURES" \
  --output "$ROOK_ORIGINAL_OUTFITS"

node scripts/characters/rook/budget_jacket_textures.mjs \
  "$ROOK_JACKET_PBR" "$ROOK_NATIVE_TEXTURES" \
  "$ROOK_JACKET_TEXTURE_BUILD" frontend/package.json

blender -b --python scripts/characters/rook/fit_leather_jacket.py -- \
  --source "$ROOK_SOURCE_DIR" \
  --jacket "$ROOK_JACKET_FBX" \
  --textures "$ROOK_JACKET_TEXTURE_BUILD/jacket" \
  --native-textures "$ROOK_JACKET_TEXTURE_BUILD/native" \
  --output "$ROOK_JACKET_BUILD"

node scripts/characters/rook/optimize_outfit.mjs \
  "$ROOK_JACKET_BUILD/rook-leather-jacket.v1.glb" \
  "$ROOK_JACKET_BUILD/rook-leather-jacket.mobile.v1.glb" \
  frontend/package.json 512
```

`ROOK_SOURCE_DIR` contains the numbered native outfits and
`SKM_SPYMAN_BODY(1).fbx`. The native texture directory contains the clothing
maps consumed by `export_original_outfits.py`; the jacket PBR directory contains
the extracted `MaleJacket01`, `button01` and `Zipper` PNG maps. The texture
preparation step records every original and budgeted image digest. The GLB
optimizer asserts that all non-image buffer views and the rig, material,
hierarchy and attachment metadata remain identical.

## Current runtime assets

The seven native originals are listed in
`packages/wardrobe-catalog/rook-original-outfits.json`, together with the jacket.
The jacket's mobile derivative is a storage row in
`rook-original-outfit-lods.json`, not a separate player outfit.

| Jacket budget | Maximum image size | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Garage | 1024 px | 11,045,868 | `13ca5801815fd9170ff32203d8f0fb2a8623bcde69f8670f34f6389b1871e1e1` |
| Mobile | 512 px | 4,743,468 | `f4d5319d0b58cc8542b143e56e2ffdbe7da1bedc082064f9dfb2e5c071be24e2` |

The mobile derivative changes image payloads only. All 39 non-image buffer
views are byte-identical, including vertices, UVs, skin weights and inverse
binds. Both complete outfits have six meshes and 22,106 vertices after glTF's
attribute splits. No new compressed-image or geometry decoder is required.

## Runtime validation and evidence

`rookOriginalOutfits.ts` verifies the exact native rig contract, a complete
assembly, every declared clothing piece, one matching cut-skin mesh, four-value
skin attributes, bone names and rest transforms before hiding the starter.
An unavailable or incompatible outfit keeps the previously visible coherent
outfit. New skeleton palettes use only the prepared actor's own bones.
Immutable geometry and textures are shared; actor poses, face targets, dyed
materials and disposable palettes remain independent.

The actual private GLBs were loaded through the production Three.js preparation
and appearance functions. All seven originals and both jacket texture budgets
passed exact rest-pose binding (maximum vertex mapping error below
`2.8e-7` metres), 20 samples from four production emotes per export, bounded
finite animated vertices, actor-owned dye materials and retention of the
existing bag prop. Source-safe CI fixtures separately exercise rejection and
resource ownership without redistributing any commercial geometry.

Visual review used the production preparation and emote code in headless
Chromium/SwiftShader. The original coat collection was inspected from front,
side, back and with bent arms. The final leather jacket was inspected close up
at rest and with bent arms after fixing the lining overlap; torso, shoulder,
elbow, cuff, waist and collar coverage were retained. That final jacket review
used a texture-downscaled copy of the unchanged Rook body to limit workstation
memory while retaining the jacket's 1024px maps. It did not alter body geometry,
skin weights, bind matrices or the production preparation path.

These are structural and browser fit checks. They are not physical-phone
performance evidence or a full player walk, steering/pedal, boarding and exit
visual approval. Those player interactions remain separate release evidence.

## Verified staging publication

On 2026-12-03, the seven original outfit exports were sent through the existing
female-wardrobe delivery transport after PR #313. Its main-branch OIDC run
`47119936205` issued the encrypted ticket, and the private sender then verified
the byte length and full SHA-256 of both the immutable digest object and the
named browse object for every outfit: 14 complete object readbacks.

PR #314 added both final jacket budgets to that same transport. Run
`47124799099`, for main commit `1dca24f2d7a15d6ead7530b7753da32bbc7b1cf6`,
issued the replacement ticket. The sender subsequently completed all four
jacket readbacks with the exact sizes and digests in the table above. The
named objects are:

- `staging/objects/outfits/rook-originals/fitted-leather-jacket--13ca5801815f.glb`
- `staging/objects/outfits/rook-originals/mobile/fitted-leather-jacket-mobile--f4d5319d0b58.glb`

Each also has its immutable object at `staging/objects/<full-sha256>` in
`caring-vegan`, `us-west-2`. The private runtime registry admits both catalogs
only after those successful readbacks. The two upload PRs supply assets; the
subsequent runtime PR activates their player-facing outfits and catalog URLs.
Future changes must repeat the full readback procedure in
`scripts/assets/README.md`; a catalog row or ticket alone is not a receipt.
