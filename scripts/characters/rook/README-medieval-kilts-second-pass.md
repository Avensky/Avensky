# Rook medieval — second private fit pass: Kilts 02–05

**Candidate GLBs only. Not staged, not pose-validated.** Follow-on to #512 and draft PR #529.

The private staging kit was used to inspect the four remaining original kilt GLBs. Every original SHA-256 matched `packages/wardrobe-catalog/rook-medieval-exports.json`. Using `refit_native_glb.py`, four trial revisions were generated without overwriting the source assets.

| Asset | Source width | Candidate width | Reduction | Modified vertices | Triangles | Winding inversions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `kilt-02-vol-2` | 47.29 cm | 45.14 cm | 4.55% | 13,964 | 44,464 | 0 |
| `kilt-03-vol-2` | 50.59 cm | 48.22 cm | 4.70% | 18,683 | 44,474 | 0 |
| `kilt-04-vol-2` | 46.10 cm | 44.05 cm | 4.44% | 21,961 | 44,497 | 0 |
| `kilt-05-vol-2` | 49.91 cm | 47.54 cm | 4.75% | 13,252 | 44,499 | 0 |

## Source and candidate hashes

For exact source SHA-256s, use the repository manifest (the source GLB itself remains private).

```text
```

No garment was scaled globally: the localized X-axis reduction is bounded to 12 mm per side. For each of the four trials, **all Y-up vertical coordinates and all Z front/rear coordinates were verified unchanged**, retaining the original back-panel depth for buttock and hamstring review. Triangle topology and winding were unchanged. The source-preserving fitter checks that skin weights, bind rig, normals, UVs, indices and material/image data remain unmodified.

## Private review package

`Avensky_Rook_Kilts_02-05_Private_Fit_Trials.zip` was supplied in the associated ChatGPT conversation. It contains the four GLB trials, machine-readable per-mesh reports, SHA-256s, a front/side comparison sheet, the fitting script and a readme. **Do not commit or redistribute the licensed GLBs in this public repository.**

## Fit acceptance still required

- Play the four candidates on the real Rook actor skeleton in standing, walking, running, crouch, seated driving, and BRZ boarding/exiting.
- Check hip mounting, hem versus butt/inner-thigh/hamstring/rear knee, panel-to-trouser clearance, top-of-kilt/vest overlap, and belt interference.
- Compare source and candidate material appearance under garage/strong directional lighting; inspect tangent basis after deformation.
- Run exact skin/body and cloth surface collision checks, including moving leg poses; **zero flipped triangles is not proof of zero clipping**.
- Confirm the candidate is compatible with the private signed asset delivery manifest and preserve originals in a separate versioned path.

Only after the pose and visual results are approved may any private model be published into staging. This PR stays a draft and adds only source-safe public code/docs/tests.
