# Rook medieval accessories — private fit candidate pass

**Draft only. Do not deploy these GLBs without animated actor collision tests.** Tracks issue #512.

The private 56-file staging delivery archive was recovered from the user's earlier asset work. Every source GLB for this pass was reverified against `packages/wardrobe-catalog/rook-medieval-exports.json` before a trial was generated.

## Actual geometry candidate results

| Family | Pieces | Localized edit limit |
|---|---:|---|
| Hoods | 6 | Up to 12 mm of lateral tightening per side above the shoulder |
| Gorgets and shoulder collars | 3 | Up to 8 mm lateral tightening at the collar's outer edge |
| Waist and hip belts | 8 | Up to 7 mm lateral tightening, retaining metal buckles and dangling straps |
| Bags and pouches | 3 | Chevron bag: 14 mm right, 23 mm lower, 9 mm forward; other two pouches: at most 6 mm forward |

Actual GLB topology check: **20 edited assets**, **203,327 triangles inspected**, **0 reversed triangle windings**. All non-POSITION GLB bytes, indices, skin weights, UVs, material textures, normal maps, skins and original item IDs preserved. The original GLBs are unchanged.

The original `pouch-outfit-01.glb` is **already a separately authored, independently removable asset** with 1,263 vertices (two primitives), positioned at the actor's right-front waist. It does not need its geometry cut out of `outfit-01.glb`. A separate stacked wardrobe PR removes the unnecessary top/belt requirements while preserving the complete Chevron outfit preset.

The full **private** artifact `Avensky_Rook_Accessories_Private_Fit_Trials.zip` contains all 20 GLB candidates, individual JSON reports, source and trial SHA-256s, triangle tests, source-preserving fitting script and before/after projected comparisons. **Never commit the binary contents to this public Git repository.**

## How to reproduce privately

```sh
python -m pip install numpy==2.2.6
python scripts/characters/rook/refit_native_glb.py \
  --input /private/hood-02-vol-2.glb --piece hood-02-vol-2 \
  --output /private/trials/hood-02-vol-2.trial.glb \
  --expected-sha 2a1bc01bb47893a0dc69ebe32765c594925ba5faee3b1596985deb483201df6d
```

Check the candidate's SHA-256 and geometry report, then preview against the live Rook native skeleton. The positions use the original GLB's Y-up metre-space coordinates; **do not apply an arbitrary object/root scale**.

## Explicit blockers

- No authenticated measurement of the complete live Rook actor with the licensed pieces at runtime. Neck/face/hair, shoulders, buckles, belt over vests/kaftans, side and rear pouches remain **unverified** in walking, running, crouching, steering, driver-seat and boarding poses.
- A valid GLB and zero flipped triangles are **not proof of collision-free clothing**.
- Current PBR material quality is unchanged. Metallic/roughness/normal-detail overhaul is a separate milestone.
- The staging and private S3 asset manifest paths must not be overwritten until real visual verification and release approval. Preserve the old assets and use a revisioned private replacement process.

This branch adds only source-safe authored tooling, tests and documentation.
