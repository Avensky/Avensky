# Independent surface separation at the I-5 return

Validation parent `84cce021ee8f6efdf2a3e302fc692782b5402762`. The offline test consumes the 105 emitted faces of Road Integration candidate `b843b00fafcdf9010aa2080eb5631b04a0316dbb` and reads the original navigation and collider blobs from world `e5538aceb9724de52be45b7444d93a65ec425bff`. It verifies their digests and the 4291 → 3608 directed connection. For each overlapping source/candidate triangle pair, linear programming minimizes and maximizes the signed height difference using independent convex weights at a common X/Z. The test ignores the emitter’s reported extrema.

| Source collider | Minimum source minus candidate (m) | Maximum (m) |
| --- | ---: | ---: |
| 214 · I-5/905 ramp | −0.052654 | +0.000000001 |
| 193 · I-5 receiver | −0.396399 | +0.000000000 |
| 208 · SR-905 west | +0.007274 | +0.186568 |

All three comparisons passed. The old ramp protrusion is resolved within 1e-8 m on this candidate. The smallest SR-905 separation occurs on candidate face 0 at X/Z (1102.900321, 2055.790852). These are authored top-surface elevations. Road Integration owns the next decision on the intended crossing level and the corresponding pavement join or deck underside. Effective-room geometry, native wheel contact and the independent Coronado replay remain open.

Run in the validation checkout with Bash, Node 24, NumPy and SciPy (tested with SciPy 1.17.0). The temporary directory holds producer source only.

```sh
set -eo pipefail
road=b843b00fafcdf9010aa2080eb5631b04a0316dbb
world=e5538aceb9724de52be45b7444d93a65ec425bff
git fetch origin "$road" "$world"
src=$(mktemp -d)
git archive "$road" -- frontend/scripts frontend/src/worldBuilder frontend/tests/fixtures/i5-sr905-road-release.json | tar xf - -C "$src"
export OPENBLAS_NUM_THREADS=1
node "$src/frontend/scripts/i5-sr905-return-downstream.mjs" --mesh | python3 scripts/validation/i5-return-downstream-separation.py
```
