# I-5/SR-905 named control support · December 13, 2026

Independent Validation targeted published Road/GPS revision
`2cdb09d18e4574f0aa9a34d3c7664c9f0415db1f`, release ID
`south-bay-i5-sr905-control-v1`. Its tree
`93b7d25208dfaa2dfe56ff50a99890d3ed069330` is byte-identical to the
earlier local checkpoint `da0988697de9ccc899b3936439da7f352227a7de` used
for the initial probe. The installed source was current main
`f786ff72879b2acc134aae3755ae703cfd0e4f34`.

The current-main navigation and collision blobs are byte-identical to the
release receipt's pinned source `734b08ea2425db616b4d0e41e6132f7e1406d1a0`:

| Input | SHA-256 |
| --- | --- |
| `navigation/binational_practice.json` | `361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f` |
| `blocks/binational_practice_colliders.json` | `afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9` |

## Independent result

The standalone Rapier probe traces static stock-BRZ wheel centers every 25 mm
over each 50.544 m directed connector chord. All 8,092 samples in each
direction found firm support among the five declared source objects. This is
offline source/collider evidence, not suspension contact or uninterrupted
native driving.

The independent check also reads navigation lanes 4290 and 4291 from the
pinned current-main export. Their road, from/to nodes and three-dimensional
endpoints match the release fixture. Each retains every recorded outgoing road
level, with no additional level, at authored grades +2.587% and -2.587%.

The probe also reproduces an actionable source discrepancy. Both
`bi-i5-905-ramp-0` and `bi-sr905-west-0` cover every sampled tire position,
but their overlapping surfaces are not coincident:

| Direction | Maximum difference | Samples over 20 mm | Samples over 50 mm |
| --- | ---: | ---: | ---: |
| I-5 → SR-905 | 105.962 mm | 6,755 / 8,092 | 3,444 / 8,092 |
| SR-905 → I-5 | 84.603 mm | 6,555 / 8,092 | 2,719 / 8,092 |

The combined world attributes all sampled top hits to `bi-sr905-west-0`; the
lower overlapping ramp remains a second solid collider. This does not prove a
wheel snag, chassis strike or driven failure. It does establish that the named
control cannot yet claim a single matched pavement/support elevation across
the connector.

## Reproduce

Use Node 24 with frontend dependencies installed. Keep the exact Road/GPS
checkpoint in a clean separate checkout:

```sh
ROAD_RELEASE_CHECKOUT=../Avensky-road-gps \
  node --test scripts/validation/i5-sr905-control-support.test.mjs
```

The test has an identical-surface synthetic control. It produces zero
disagreement, so the reported difference comes from the two pinned authored
surfaces rather than ray or tire geometry.

## Handoff

Road Integration owns deciding which firm ribbon is authoritative and fitting
or removing the duplicate overlap without changing the named directed
movements. Independent Validation then repeats this exact source check on the
new revision and requests the bounded stock-BRZ native run with four wheel
contact IDs, minimum chassis clearance, forward progress and no resets.

The exact Coronado 4600→4602 native repeat remains separately blocked because
the original Windows launch, pose, input trace and logs are not mounted in this
runner. The accepted `c89ae247` offline apron probe was not repeated.
