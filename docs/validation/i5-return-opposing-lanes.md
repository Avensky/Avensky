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

## Level-aware repeat

Validation extension parent `f5878b136c7dbb0aeb266d7b78a97b38441d947f`.
Validation then interpolated the candidate and GPS elevations at every clipped
interval endpoint and midpoint without consuming the producer's reported
surface offsets. A synthetic control places a pavement five metres above the
same plan line and verifies that plan overlap remains visible as a 5 m vertical
separation.

| Opposing lane | Minimum candidate − GPS | Maximum candidate − GPS |
| --- | ---: | ---: |
| 4156 | −0.078702 m | −0.007868 m |
| 4157 | −0.086562 m | −0.054823 m |

The candidate is below the opposing GPS centrelines by only 7.868–86.562 mm
through their covered intervals. This rules out interpreting the current input
as an already grade-separated crossing; it does not supply a surveyed datum,
deck underside or clearance envelope for a future grade-separated design. The
actionable hold is therefore stronger: keep this mesh inactive until Road
Integration clears lanes 4156/4157 in plan or supplies a separately validated
deck/underside contract.

The level-only parent JSON receipt SHA-256 is
`2162c75d4544786df56c0cdab10650263720007dc3c9900f14839e8f67ce9fba`.

## Stock BRZ wheel-envelope repeat

Validation run `validation-i5-return-wheel-envelope-20261216T2325PST`
continued from exact remote validation parent
`8bfe83ce98d07043da9b4931829a0ae10f8321b7`. It pins the authoritative
vehicle configuration at the same world revision with SHA-256
`45d798e63afdcf84b5f0519e1e0136dbc7355f78130a8694fa39cc6fc373aedd`:
front/rear axle offsets 1.38/−1.22 m and front/rear track widths 1.68/1.78 m.
The fixture shifts each opposing GPS chord by the corresponding axle and
half-track offsets, then independently repeats the triangle clip and level
interpolation. A narrow synthetic pavement proves centerline coverage does not
imply wheel-width coverage.

| Opposing lane | Stock BRZ wheel | Candidate coverage | Minimum candidate − GPS | Maximum candidate − GPS |
| --- | --- | ---: | ---: | ---: |
| 4156 | Front left | 42.762850 m | −0.079717 m | −0.010344 m |
| 4156 | Front right | 44.918409 m | −0.077311 m | −0.009752 m |
| 4156 | Rear left | 44.029647 m | −0.079591 m | −0.008162 m |
| 4156 | Rear right | 46.297150 m | −0.077228 m | −0.007575 m |
| 4157 | Front left | 4.835162 m | −0.072703 m | −0.038054 m |
| 4157 | Front right | 4.239589 m | −0.102056 m | −0.071940 m |
| 4157 | Rear left | 4.868042 m | −0.071942 m | −0.037064 m |
| 4157 | Rear right | 4.231570 m | −0.102992 m | −0.072966 m |

All eight stock-BRZ wheel-center rails intersect the candidate for more than
4 m. Their candidate surfaces remain only 7.575–102.992 mm below the opposing
GPS levels. This is stronger offline evidence that the inactive mesh occupies
the opposing carriageway envelope at the same level; it is not a driven wheel
contact or chassis-clearance result. The actionable hold is unchanged: Road
Integration must clear opposing lanes 4156/4157 in plan or provide a distinct,
survey-bound deck/underside clearance contract before native replay.

The expanded deterministic JSON receipt SHA-256 is
`80976a3f42e1bd3bce349fb8656fa5b2defcc1d34f672d336999b5aa02630a40`.

Reproduce from the validation checkout with Bash, Node 24 and Python 3. The
temporary directory contains producer source only.

```sh
set -eo pipefail
road=9479b2b2decc37b6282715e3434eac4d6ee29353
world=e5538aceb9724de52be45b7444d93a65ec425bff
git fetch origin "$road" "$world"
src=$(mktemp -d)
git archive "$road" -- frontend/scripts frontend/src/worldBuilder frontend/tests/fixtures/i5-sr905-road-release.json | tar xf - -C "$src"
python3 -m py_compile scripts/validation/i5-return-opposing-lanes.py
OPENBLAS_NUM_THREADS=1 node "$src/frontend/scripts/i5-sr905-return-downstream.mjs" --mesh |
  python3 scripts/validation/i5-return-opposing-lanes.py --road-revision "$road"
```

The script also pins the candidate/GPS level extrema and exercises the elevated
and narrow-width synthetic controls. The independent Coronado stock-BRZ repeat,
effective-room geometry, native wheel contact, multiplayer and physical-device
gates remain open.
