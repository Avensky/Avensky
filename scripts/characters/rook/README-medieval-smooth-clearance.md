# Rook medieval: clearance-aware second fit trials

**DRAFT / PRIVATE ASSETS ONLY.** Follow-up to issue #512 and the proximity HOLDS in draft PRs #529 and #533. The original licensed GLB bytes are not part of this public PR.

## What changed

First trial refits narrowed two vests and the Chevron collar but increased their companion-garment **nearest-vertex** counts within 5 mm. A local adaptive re-fit reduced those counts but reversed some tiny triangle windings; that prototype was rejected.

The new algorithm in `smooth_clearance_vertex_deformation.py` ties duplicate UV seam positions into **one temporary smoothing graph**, blends neighboring adjustment weights, then clips weights by each source vertex's minimum allowed proximity to the original companion. The exported mesh is never welded. Each candidate is rebuilt from its approved original GLB by changing only POSITION data and associated min/max bounds. Original glTF indices, UVs, normals, skin weights, bones, materials and textures remain intact. The private reproducible adapter is supplied with the trial package.

## Measured second-pass candidates (original authoring Y-up bind pose)

| Piece | Option | Original width | Revised width | Source <5mm | Trial <5mm | Source <10mm | Trial <10mm | Flipped / new degenerate faces |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Vest 04 vs Outfit 04 | Fitted | 57.39cm | 55.83cm | 240 | 240 | 1,373 | 1,465 | 0 / 0 |
| Vest 04 vs Outfit 04 | Conservative | 57.39cm | 56.70cm | 240 | 240 | 1,373 | 1,373 | 0 / 0 |
| Vest 05 vs Outfit 05 | Fitted | 53.42cm | 52.02cm | 321 | 321 | 2,039 | 2,246 | 0 / 0 |
| Vest 05 vs Outfit 05 | Conservative | 53.42cm | 52.76cm | 321 | 321 | 2,039 | 2,039 | 0 / 0 |
| Chevron gorget vs Outfit 01 | Fitted | 43.18cm | 43.03cm | 479 | 479 | 1,834 | 1,849 | 0 / 0 |

The <2mm counts also did not increase: Vest 04 14→14, Vest 05 21→21, gorget 33→33. Checks were run both on the generated mesh coordinates and on the re-imported final candidate GLB bytes, covering 26,716 Vest04 triangles, 29,550 Vest05 triangles and 4,789 gorget triangles per variant. Maximum 99th-percentile triangle-normal deviation was below 9 degrees in every candidate. Source UV seam displacement mismatches were zero.

### SHA-256 of each private candidate GLB

- Vest 04 fitted: `3ef33af280bdc1c3c8afd65334c64767678bd08263b3b23717e9bc7f9e22af6e`
- Vest 04 conservative: `af6f148ff0204516f9d07b6b2133b068a4a3bec9ccc0309e567c929427508187`
- Vest 05 fitted: `440525dad880b7a3edf48956d53f43d705d637dbe441649267b62ec77a38ce7c`
- Vest 05 conservative: `effbc1d519c596258a6c25a6a2ec4abdae1b7128fff5fda7c4cf01bcde68e359`
- Chevron gorget fitted: `687fc771b0a4e49099573eb65967e63ba5d58c8c9a66ef2d28b4fa566827c2cd`

## Source safety and verification

- All source garment and companion SHA-256s were checked against the original medieval manifest.
- Original licensed GLB assets were never overwritten.
- Trial GLB output was compared byte-for-byte against its source in all non-POSITION buffer ranges.
- A synthetic source-safe test covers UV seam preservation, strict proximity guarding, and rejection of mismatched seam data and invalid guard parameters.
- Source-safe functionality is in the public `smooth_clearance_vertex_deformation.py` helper. A full end-to-end CLI, all 5 binary trial GLBs, per-piece QA JSON, source hashes, a bind-pose contact profile and a README are supplied directly to the user in the private ChatGPT artifact `Avensky_Rook_Smoothed_Clearance_Private_Trials.zip`. No binaries are committed to this PR.

## Why this is still a draft

**Neither candidate is certified collision-free.** The proximity rule compares original/edited vertices against companion **vertices**, not triangle surfaces, skinned Rook's body, animated poses or clothing contacts in driving. The fitted vests retain more vertices in the 5–10 mm range, and the gorget has many pre-existing close contacts. Some small triangles change their normal direction considerably even without flipping, while original normals were kept unchanged. These all require visual/material and pose checks.

Do not merge the private asset revisions into staging until review of rear strap contact, neck/shoulder clearance, back and chest, crouching and arm lifting, walking/running, sitting, and BRZ entry/exit. Re-test under both garage and directional lighting. The original GLBs must be kept with separately versioned candidate URLs.
