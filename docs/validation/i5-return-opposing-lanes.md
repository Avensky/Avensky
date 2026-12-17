# Independent directed-lane overlap at the I-5 return

Validation parent `da73296c0b4ebcf5f00541814fed961421950f53`.
This standalone regression consumes the 105 emitted faces from Road Integration
head `9479b2b2decc37b6282715e3434eac4d6ee29353` and independently clips each
directed `bi-sr905-west-0` GPS centerline against every projected candidate
triangle. It unions the resulting intervals along each lane, so shared triangle
edges are not double-counted. It does not consume the emitter's reported lane
coverage.

The pinned navigation source is world
`e5538aceb9724de52be45b7444d93a65ec425bff`, SHA-256
`361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f`.
The candidate geometry retains binary64 SHA-256
`d0d5580cb80f06f20a51098a37848076e790f322d4c5eca2609ef81ea8fe9cbe`.

| Directed SR-905 lanes | Direction | Candidate centerline coverage | Ramp 4291 adjacency |
| --- | --- | ---: | --- |
| 4154, 4155 | node 1257 → 1258 | 0 m each | yes |
| 4156 | node 1258 → 1257 | 45.335105 m | no |
| 4157 | node 1258 → 1257 | 4.443921 m | no |

The fixture fails the intended ramp-mouth interpretation: the footprint covers
two lanes traveling opposite the ramp feeders, while neither ramp-feeding
centerline is covered. This is an actionable source-bound plan-overlap result,
not a native collision or driven failure. Road Integration owns a return
alignment clear of lanes 4156/4157, or a grade-separated design after a common
datum and deck/underside clearance contract exists. No installed-world geometry
was inspected or changed.

Reproduce from the validation checkout with Bash, Node 24 and Python 3. The
temporary directory contains producer source only.

```sh
set -eo pipefail
road=9479b2b2decc37b6282715e3434eac4d6ee29353
world=e5538aceb9724de52be45b7444d93a65ec425bff
git fetch origin "$road" "$world"
src=$(mktemp -d)
git archive "$road" -- frontend/scripts frontend/src/worldBuilder frontend/tests/fixtures/i5-sr905-road-release.json | tar xf - -C "$src"
OPENBLAS_NUM_THREADS=1 node "$src/frontend/scripts/i5-sr905-return-downstream.mjs" --mesh |
  python3 scripts/validation/i5-return-opposing-lanes.py --road-revision "$road"
```

The independent Coronado stock-BRZ repeat, effective-room geometry, native
wheel contact, multiplayer and physical-device gates remain open.
