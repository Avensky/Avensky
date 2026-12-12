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
