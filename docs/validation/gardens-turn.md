# Gardens to the inner viaduct

Validation parent `d71e975359800ef026019bd512df5f9719a5e15d`.
The course uses the same [supported approach](gardens-braking.md) as the
braking test. It follows the lower-Z incoming lane onto the lower-Z
outgoing lane and continues 8 m along ring-0. It is 44.538 m long.
The 14 waypoints and their incoming and outgoing deck quads match with
ring-1 open and with ring-1 closed in GPS. The source document is
unchanged. A missing ring-1 collider or missing destination deck fails
the fixture.

Run `node --test scripts/validation/gardens-turn-course.test.mjs`.
The shared lane pilot recognizes both the stationary start and the far
finish. This is a route construction test only. It cannot establish
vehicle contact along the turn.

The preceding braking replay repeated all four stop measurements on
validation parent `e7598eb2`. The inbound static control again had
54 four-wheel, 20 three-wheel and 16 two-wheel poses out of 90 on turn 3
after removing ring-0. This outbound course exercises the separate
ring-1 closure. Check road, direction and closure ID when comparing them.

Next, run the server BRZ with observed poses feeding the shared lane
pilot, then replay the same inputs with ring-1 removed. Record the first
wheel loss, station and nearby fixed collider, separately from GPS reachability.

## Moving BRZ on the outbound turn

Validation parent `c40149bf425c1078cc5370a323ff89628f262485` and main
`372cebda7f0ee3f1dd29edd617692ce8efae2dd7` had identical server source
and lane-navigation trees. Related draft heads inspected were #520
`68911d32` (retained parking), #542 `94bc6b00` (road design checks)
and #547 `47940c3d` (urban editor). The replay runs on the validation branch.

From the root, use Node 24 with Rust and the locked Cargo dependencies
cached. The second pass removes ring-1 only from an in-memory copy.
The intact BRZ feeds its current pose into the existing lane pilot every
60 Hz tick. The closed run receives the exact same 900 input triples.
The command exits 1 when either run loses a wheel or misses the finish.

```sh
node --test --test-concurrency=1 scripts/validation/*.test.mjs
node scripts/validation/gardens-turn.mjs > gardens-turn.json
```

| First ungrounded wheel (server ID) | Tick | Projected route station | Horizontal distance from course sample | Fixed object below wheel | Drop below GPS elevation |
| --- | ---: | ---: | ---: | --- | ---: |
| Intact · FR | 334 | 28.80 m | 6.51 m | pavement-260 | 41.87 m |
| Ring-1 removed · FR | 235 | 26.80 m | 1.25 m | city-paving-475 | 41.88 m |

The closure lost contact 99 ticks (1.65 s) earlier. Both runs missed
the physical finish at 15 s. The closed run's projected station reached
the end of the 44.54 m course despite missing the finish. The deep ray
identifies the fixed collider below an ungrounded wheel. The intact car
was already 6.51 m from its projected course sample, so this result alone
cannot assign the failure to a deck seam.

Map SHA-256 `0674d0f34114d3777361a21dead12a10d71b5bbd3f83a84a36680d30a6fed277`.
Commands SHA-256 `067596d4e739b84346b7ace036222d979745753811e546dd7b352022b5d3c0e4`.
Seven standalone fixture tests passed with zero skips. Evidence comes
from offline server physics. Next compare the first divergence of the two
vehicle poses with the wheel footprints on the intended decks.
