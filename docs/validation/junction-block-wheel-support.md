# Canyon T east yield entry to south exit

The static BRZ wheel-track check found continuous sampled support and two
height changes above the 5 mm validation tolerance. The target is #547
`b75106a81b7ace8d4f36576e3c5b5b5da860f9f8`. Its synthetic saved block has
SHA-256 `0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.

From the midpoint of inbound lane 49, the target's directed GPS route goes
through the east yield entry, circulating lane and south exit, crosses lane
76 and ends halfway along lane 133. The fixture casts the four BRZ tire-center
rays at up to 1 mm intervals along the GPS chords. Each of 128,431 poses
per wheel hit the routed roads. A second query including all authored solid
colliders found the following largest adjacent changes at object transitions:

| Wheel | Change | From → to | Station from start |
| --- | ---: | --- | ---: |
| Front left | +7.83 mm | Yield entry → ring | 37.258 m |
| Front right | +5.66 mm | Yield entry → ring | 35.676 m |
| Rear left | −7.90 mm | Ring → exit | 54.737 m |
| Rear right | −5.57 mm | Ring → exit | 56.449 m |

The report names the collider IDs and both adjacent stations. Two runs
produced identical JSON (SHA-256
`cd7c06ac806cf1e6bbddf137714f3f9a12bc9c3f9fbd1651ee08a17f94ac056d`).
On the validation branch with Node 24, use locked frontend dependencies in
both checkouts and set TARGET to the clean #547 revision above:

```sh
node frontend/tests/fixtures/junction-block-wheel-support.mjs "$TARGET" > canyon-t-support.json
node --test frontend/tests/{otay-alternate-support,905-opening-sweep,ysidro-port-wheel-step,ysidro-side-budget}.test.mjs
```

The fixture exits 1 on the height-change assertion. All ten control tests
passed. Changes from validation parent `157e92150cfa58557ed01550c85a4cc704bc3c1c`
are this checkpoint and the standalone fixture. The #547 street owner can
inspect the connector-to-ring mesh heights at the reported stations.
A driven crossing is needed to establish suspension response or chassis
contact. Parking, staging and physical-device behavior were outside this test.

## Independent replay after the ring overlap height change

The 1 mm static sweep passed on #547 `8dbc345e188866a0ff2a29cac7026fb4ea1f2923`.
On the synthetic saved Canyon T, each wheel hit routed pavement at all
128,431 samples from lane 49 through the south socket to lane 133. The
full authored-collider query measured these signed transition steps:

| BRZ track | Original (mm) | Revised (mm) |
| --- | ---: | ---: |
| Front left, entry to ring | +7.832 | +1.306 |
| Front right, entry to ring | +5.657 | +0.943 |
| Rear left, ring to exit | −7.898 | −1.316 |
| Rear right, ring to exit | −5.569 | −0.929 |

On validation parent `f117215bacb2a2dc0cdb10e88288d5c2d6f7e2d2`, the
fixture accepted only the original revision. Its revision-to-layout digest
table now includes both targets. The 5 mm limit, sampling, wheel dimensions,
route and collider queries are unchanged. The revised layout SHA-256 is
`4b148f9371b1d8062c8401e473ee44dfaa2d96f058005a43e64d22d86304a309`.
Two revised runs produced identical JSON with SHA-256
`aa0555ef584b67348cdee2d8f95e65cf9ceec3d5e15d2530a0679559a32fc1e1`.
The original target reproduced its recorded report hash and failed the seam
assertion. All ten geometric controls passed.

From the validation root, use Node 24 and the frontend dependencies, with
TARGET at the clean revised #547 SHA above:

```sh
node frontend/tests/fixtures/junction-block-wheel-support.mjs "$TARGET" > canyon-t-support.json
sha256sum canyon-t-support.json
node --test frontend/tests/{otay-alternate-support,905-opening-sweep,ysidro-port-wheel-step,ysidro-side-budget}.test.mjs
```

Changed files are this checkpoint and the junction-block-wheel-support
fixture. The next test belongs to the driven-replay owner: record moving
BRZ wheel support and chassis clearance across the east entry and south
exit on this saved layout. Staging and device verification remain open.

## N1 return through the south socket to the east exit

Target #547 at `da26e5c6d9d873803ddd5d059845489946195c2a`, saved synthetic
layout SHA-256 `4b148f9371b1d8062c8401e473ee44dfaa2d96f058005a43e64d22d86304a309`.
The optional `return` argument traces lane 132 midpoint → south socket lane
77 → ring → eastbound lane 48 midpoint. The inbound route remains the
default. Run from the validation checkout with Node 24 and locked frontend
dependencies in both checkouts:

```sh
node frontend/tests/fixtures/junction-block-wheel-support.mjs "$TARGET" return > canyon-return.json
sha256sum canyon-return.json
node --test frontend/tests/{otay-alternate-support,905-opening-sweep,ysidro-port-wheel-step,ysidro-side-budget}.test.mjs
```

All four static BRZ tracks hit routed pavement at all 171,895 stations per
track. In the full authored-collider query, the largest absolute height
difference from GPS was 1.784 mm. The largest signed collider transitions
within individual GPS chords were +1.306, +0.943, −1.316 and −0.929 mm
(FL, FR, RL, RR). All passed the 5 mm seam limit. The largest drop was
under the rear-left wheel at station 134.109 m, ring object
`scene-circle-t-1-6` to exit object `scene-circle-t-1-25`.

Two return runs produced identical JSON with SHA-256
`498dae49b7ffb395b7c4ebb1fdeeef466297567762233d4cb8b1b394af86dd18`.
Ten offline controls passed. Changes from validation parent
`79896ed59e573aa48fe492aaf0153af2cecaf2a9` are this checkpoint and
`frontend/tests/fixtures/junction-block-wheel-support.mjs`. The next
test for the driven-replay owner is moving rear-left contact and minimum
chassis clearance at the ring-to-east-exit join. This sweep begins after
reversing out of N1 and provides static geometry evidence only.
