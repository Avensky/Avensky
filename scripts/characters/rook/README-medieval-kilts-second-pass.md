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

| Piece | Approved source SHA-256 | Private trial SHA-256 |
| --- | --- | --- |
| Kilt 02 | `4c78f6eba0f2174928880fab022b8bd71707e863177c91fcc9ff6314161a7563` | `1e9ffb85d027c5785b51afc6d5f1ba1ed3874506b743c82c615e1e9a870816ee` |
| Kilt 03 | `766dacfc8a1b300b4789f74db05198be3edcfb59af43a0bd8468b07b4c4a4f77` | `5f9378d40143d7dd53b0a362f66ef5bdd31cfcf0fc8ed396208556ae07ebcb31` |
| Kilt 04 | `474ae263e979e2613c49e1fd9b1b575827b0ab5cc54f6b8d49c53982717943a2` | `4a463ea00229c2fb935b233475d414d7b32da59a53dd4b9d4a442cb8daa6c63c` |
| Kilt 05 | `b7cbac3e50d47adbea1836b937f96659c9219560bd288a30ce55b2cba0db3607` | `f3dfb23f4b348e8b3aa8616c36cde10f9975620fa3d64c6793038c4e475d411d` |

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
