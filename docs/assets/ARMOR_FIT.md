# Native armor fit

This pass fits the five native vests and cuirasses to Vesper for optional
roleplaying use. It starts from main
`0f2e85075c86ef891c724afa470564f7127d4549`. The owner identified excessive size;
the result remains an appearance candidate until reviewed on staging.
The separately reviewed kaftans are accepted for NPC and side-character use.

## Why the armor floated

The catalog identifies these pieces as `armor` in the `top` slot. The existing
shirt fitter only accepted `shirt`, and the dress fitter only accepted dresses.
Armor consequently kept its original oversized torso coordinates. Its
shoulders were already reasonably seated, and some bust edges were close to
the skin, so a uniform scale would have moved good attachments inward.

`armorFit.ts` prepares a shared displacement from the full body and the
original armor shell. The five styles keep their original vertical span,
necklines and upper shoulder anchors. The lower torso, waist, back and pointed
hem move closer to the wearer. The facing, lacing, rings and fasteners follow
the same field, retaining their layered relief. Hardware follows the contour
and can change shape locally; it is not a rigid-body simulation.

The field targets structured garment ease, with an inward bound of 55 mm and
an outward bound of 6 mm. It fades out before the upper shoulder. Actual
shell vertices also constrain the nearby field samples, protecting narrow
inward lacing lips that could fall between the regular sample rays. Cubic
interpolation is restricted to its surrounding range so it cannot overshoot
that local protection. This resolved a small 03 side-lacing corner that the
first coarse sampling pass had pulled through the body.

The existing `warpWardrobeGeometry` transforms authored normals and tangents
with the surface. Topology, UVs, original vertical coordinates and separate
UV seams stay intact. Fitting runs once during actor preparation, before
body coverage; dye changes reuse the prepared geometry. Every derived
geometry belongs to that actor and is released by the existing disposer.

## Sleeveless torso anchors

The original exports contain isolated lower-torso vertices driven mostly or
entirely by arm and forearm joints. Raising an arm could stretch a waist
triangle even though its neighbors followed the spine.

`armorSkin.ts` redirects that nonlocal arm weight to a local torso donor below
the shoulder. It casts outward from inside the torso to avoid selecting the
nearby arm, retains existing torso/clavicle channels, and falls back to the
bound spine anchors when necessary. The repair fades from full correction at
1.29 m to unchanged shoulder weights at 1.39 m. Fabric, trim and hardware use
the same preparation. Weights stay normalized within four influences; no
bones or per-frame fitting work are added.

The isolated weight audit covers the nine active source exports and their
20 parts. In the synthetic 105-degree raised-arm stress pose, **2,191 edges**
that previously extended by more than 20 mm become **zero**. The largest
measured extension decreases from **266.00 mm to 7.69 mm**. This stress test
is separate from the actual catalog-motion render review.

## Armor 01 on mobile

The original `armor-01.mobile.glb` has damaged simplified topology. Long
triangle fans connect distant retained points; some triangle centers deviate
by about 29 mm from the intact shell. Hardware was reduced from 4,753 to
76 triangles, losing the shape of rings and rivets. Neutral materials,
recomputed normals and the source's own skeleton all reproduce the defect.

Both tiers of **Riveted vest (`armor-01`)** now select the existing intact
garage export. Its old mobile file remains available for diagnosis/rollback,
but is excluded from active model selection. The other four styles retain
their separate mobile exports. Saved garment IDs and dyes are unchanged.

| 01 source | Original mobile | Intact source selected for both tiers |
| --- | ---: | ---: |
| File bytes | 592,000 | 1,028,484 |
| Vertices | 6,614 | 12,049 |
| Triangles | 9,512 | 18,488 |
| Mesh/material groups | 2 | 2 |
| Rig joints | 88 | 88 |
| Normal texture dimensions | 768 × 768 | 1,024 × 1,024 |

The fallback adds **436,484 download bytes and 8,976 triangles** for this
one style. It does not add an armor material group or another skeleton.
Texture memory and physical-phone frame time have not been measured.
No private model bytes are changed or republished by this code pass.

The source-size baseline is reproducible from the verified private exports:

```sh
python3 - /private/armor/armor-01.mobile.glb /private/armor/armor-01.garage.glb <<'PY'
import json, pathlib, struct, sys
for name in sys.argv[1:]:
    raw = pathlib.Path(name).read_bytes()
    assert raw[:4] == b'glTF'
    size = struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:20 + size])
    parts = [p for mesh in doc['meshes'] for p in mesh['primitives']]
    assert all(p.get('mode', 4) == 4 for p in parts)
    vertices = sum(doc['accessors'][p['attributes']['POSITION']]['count'] for p in parts)
    triangles = sum(doc['accessors'][p['indices']]['count'] // 3 for p in parts)
    print(pathlib.Path(name).name, len(raw), vertices, triangles, len(parts))
PY
```

## Measured contour

All ten original source files matched their registered SHA-256 and byte
counts before fitting. The active contour audit uses the nine unique intact
exports: 01 garage and both tiers of 02–05. The following values are sampled
waist radial clearances in the common bind pose, not garment thickness.

| Style and source tier | Original median | Fitted median |
| --- | ---: | ---: |
| 01, both selections | 32.62 mm | 11.60 mm |
| 02 garage / mobile | 35.85 / 35.63 mm | 12.47 / 11.89 mm |
| 03 garage / mobile | 23.34 / 23.55 mm | 10.12 / 9.62 mm |
| 04 garage / mobile | 29.14 / 29.06 mm | 12.20 / 10.81 mm |
| 05 garage / mobile | 42.41 / 42.00 mm | 12.32 / 12.22 mm |

The final bind-pose audit checks **88,911 vertices and 536,560 triangle-interior
samples**. No sample initially at least −0.25 mm clear becomes deeper than
1 mm inside the body. No existing penetrating sample worsens by over 1 mm.
The four refined triangle grids around 03's narrow lacing tip have no samples
deeper than 0.5 mm inside; its original problematic tip is now 6.39 mm clear.

These are measured sample results, not a continuous collision guarantee.
Existing tight source regions remain, with worst sampled interior clearances
of roughly −1.4 to −5.0 mm. Median hardware relief changes by less than
0.09 mm; individual small fastener edges can deform by about 1 mm. Original
Y coordinates, upper anchors at/above 1.43 m, cached source arrays, donor
geometry and UVs remain unchanged. The final shading basis is finite.

## Regression and visual checks

The focused checks exercise the shared contour, thin-feature clearance,
source immutability, layer relief, shading basis, local skin donors, fully
arm-weighted outliers, all five production catalog routes, independent
actors, dye reuse, disposal, re-equipping and the 01 mobile selection.

```sh
cd frontend
node --test --test-concurrency=1 tests/armor-fit.test.mjs tests/armor-skin.test.mjs tests/armor-integration.test.mjs
node --test --test-name-pattern='each loose female garment' tests/wardrobe-garment-assets.test.mjs
npm run typecheck
```

Actual rendering uses `prepareVillager` and `applyVillagerLook` with the
verified private actor, body donor and selected garment URLs. Review includes
front/side/back, waist and underarm close-ups, alternate dyes, synthetic
raised/reaching arms, and catalog shoulder stretch, friendly wave and casual
walking. Actor-owned geometry must release exactly once, and cached source
attributes must remain unchanged.

Executed validation for the final fit:

- All **13** focused contour, skin and production integration tests passed.
- The catalog's loose-garment/model-tier consistency check passed.
- Strict isolated TypeScript checking and ESLint passed for both new fit
  helpers. The local full-project typecheck was terminated with exit 137
  under the workspace memory limit; the PR's staging build runs the full
  TypeScript build before bundling and must pass before merging.
- **172 final render views** covered all ten style/tier selections, using
  nine unique active exports. Source immutability, dye reuse and single
  disposal passed for every selection, with no production JavaScript errors
  in the completed captures.

The final four mobile captures used the same runtime compiled ahead of time
and a lightweight static server after low host memory interrupted Vite and
browser processes. The 02 mobile front image was byte-for-byte identical
between the two harnesses. Production source hashes and render settings
stayed unchanged. These captures establish visual behavior, not physical
device performance.

Small jagged skin edges can still show directly beneath the armpits during
extreme raised-arm poses. Some source seams and mobile details remain coarse.
The owner appearance review, wider outfit combinations, physical-phone
performance and broader animation coverage remain open.
