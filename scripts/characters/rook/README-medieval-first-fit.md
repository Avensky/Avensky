# Rook medieval: first geometry refit candidates

**This is a private-asset authoring tool, not a staging activation.** Issue #512.

The user-owned 56-GLB staging kit was available to the model-authoring session. We verified original SHA-256 records against `packages/wardrobe-catalog/rook-medieval-exports.json` and created the first three private **trial** revisions. Do **not** add the commercial GLBs or associated textures to this public repository.

## First measured revisions (native garment bind frame)

| GLB | Full width before | Trial width | Change |
| --- | ---: | ---: | ---: |
| `vest-outfit-04` | 57.39 cm | 53.79 cm | -6.27% |
| `vest-outfit-05` | 53.42 cm | 49.82 cm | -6.74% |
| `kilt-01-vol-2` | 47.23 cm | 45.08 cm | -4.54% |

Trial SHA-256: vest04 `03ed8ddcbc0758ffdedf2bd86a243aa819cedf65c321668f38c863efc5c32b93`; vest05 `c90fbc995f95be6490f8d48fa3474e2263ff181effcfd7feae45d2e25f74cb21`; kilt01 `ed355cc8e7fa1ff960982b9a181e80565c389ad932248eb14fa29f5fee1affde`.

The source geometry was inspected directly. There were **zero reversed triangle windings** across 26,716, 29,550, and 44,465 triangles respectively. The fitter changes only float32 POSITION arrays and the matching glTF min/max bounds; it preserves PBR images, normals, tangents, UVs, skin weights, indices and rig nodes byte-for-byte. Vest05's longest hem points were raised by up to 15 mm. No garment was pushed inward along its rear-depth axis.

## Reproduce in a private workspace

```sh
python -m pip install numpy==2.2.6
python scripts/characters/rook/refit_native_glb.py \
  --input /private/vest-outfit-04.glb --piece vest-outfit-04 \
  --output /private/refits/vest-outfit-04.trial.glb \
  --expected-sha 18c5b4d2f940d44255678c61578c87a58676643c80d5ea8f5da5a35a803664b8
```

The same script supports the other vest, all five kilt shapes, and five kaftans. **Do not bulk publish those changes** without separately inspecting each pose and binding. The first pass focuses on vest 04, vest 05 and kilt 01.

## Before the private trial can become a production replacement

1. Compare the revised model against Rook's real actor in the native rest pose, standing, walking, running and arm lift. Test back seams, harness, belt, shoulder, hem, buttocks and backs of the thighs.
2. Inspect BRZ boarding, seated steering and exiting; mesh intersection and cloth-to-skin clearance are still **unverified**. The source user's private kit did not include the complete live Rook actor or animation clips.
3. Validate tangent/normal lighting after deformation. The original wardrobe assets contain a 1024px normal map but **no base-color or packed metallic-roughness texture**; the material-detail overhaul is a separate milestone.
4. Verify the candidate's GLB rig contract, delivery manifest, private S3 upload, source provenance and staging screenshot tests before any release.
5. Release revisions to the approved **private** asset pipeline only after review; never overwrite the original GLBs.

The current source-level automated tests verify bounded deformation and non-POSITION byte preservation, not physical fit. The first private trial ZIP is distributed directly in the conversation, not in Git.
