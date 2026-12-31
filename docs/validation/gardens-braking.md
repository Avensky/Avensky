# Moving stops on the intact Gardens approach

Use this control alongside the [panel closure probe](gardens-footprint.md).
The closure test asks whether a GPS turn retains support after removing a
panel. This replay measures service braking on the intact elevated approach
before the turn. Neither result supersedes the other.

## Reproduce

From a clean checkout on Linux with Node 24, frontend dependencies and the
locked server dependencies cached for stable Rust, run

```sh
node --test scripts/validation/*.test.mjs
export CARGO_TARGET_DIR="$(mktemp -d)"
export CARGO_PROFILE_TEST_DEBUG=0 CARGO_PROFILE_TEST_CODEGEN_UNITS=16 CARGO_INCREMENTAL=0
node scripts/validation/gardens-braking.mjs > "$CARGO_TARGET_DIR/stops.json"
```

Check the exit status. The runner uses a temporary Cargo manifest with
the checkout's server sources and lockfile. It runs one offline Rust test
and writes a JSON report before checking the pairs. Cargo writes to stderr.
Keep the revision, collider SHA-256, GPS endpoints and pose with the results.

The live lane builder must return two flat outbound Gardens lanes above
40 m connecting to ring-0. Choose the lower start Z and move 5 m along
the lane. Check 65 cross sections at 25 cm spacing from that pose against
the lane's bound deck triangles, including synthetic offsets of ±1.5 m.
Settle each vehicle for 120 simulation ticks. Following the
server's exposed braking test, set chassis velocity directly along the lane
at 10 m/s and apply full service brake. This synthetic entry omits the
acceleration phase. The simulation clock then advances from 40 or 120 s.
Wind varies with the weather too.

Measure forward chassis displacement to the first speed below 0.5 m/s.
At each 60 Hz tick check overhead exposure and road wetness at entry
and inspect the four wheel snapshots after stepping. A missing ground
flag or load below 100 N fails the run. The snapshots do not cover every
internal solver substep. The pair needs settled positions within 1 mm,
clear and rainy wetness bands and less than 25% extra distance in rain.
Treat differences up to 1 cm as ties. Reject shorter rain stops outside
that tolerance and require a measurable rain increase on the BRZ.
Ceilings of 8.3 m and 9.2 m round each longer baseline up to the next
decimetre and add one decimetre. These are regression thresholds for this
fixture only. Lateral displacement must stay under 0.5 m.

## Revision comparison

Validation parent `e7598eb2a691e9c6e804644bc2f874dc38d30745` on December 10, 2026.
Compared main `372cebda`, #520 `9ff899a8`, #542 `1831123a` and #547 `efb0f3db`.
All four match the saved collider file, live graph wrapper, deck sampler,
weather cycle and vehicle force implementation. #520 and #547 differ in
regional lane generation and server world setup. #542 separately measures shared pavement and duplicate colliders on synthetic
SR 905 turns. #520 covers retained parking after deck edits, and #547 covers
clearance at editor street entrances. Those tests exercise different roads
and do not establish a braking result on the installed Gardens approach. Only the validation checkout ran here.

## Checkpoint

| Vehicle | Weather | Stop (m) | Ticks | Minimum wheel load (N) | Maximum lateral displacement (mm) |
| --- | --- | ---: | ---: | ---: | ---: |
| BRZ | Clear | 8.1485 | 94 | 2570 | 0.54 |
| BRZ | Rain | 8.1645 | 94 | 2570 | 13.56 |
| Sierra | Clear | 9.0520 | 105 | 4486 | 0.34 |
| Sierra | Rain | 9.0527 | 105 | 4479 | 18.35 |

No loss in 1,592 wheel observations. Wetness held at 0 and 0.58 respectively.
The Sierra difference is inconclusive. The BRZ travelled about 16 mm
farther in rain. These results include wind and do not isolate tire friction.

Node 24.24.0 passed the following suites with zero skips.

```sh
node --test --test-isolation=none frontend/tests/{viaduct-deck-heights,viaduct-route-support,three-city-viaduct-lap,coastal-approach-regression,coastal-shoulder-regression,three-city-viaduct-navigation,viaduct-closure-regression,gardens-footprint}.test.mjs
node --test --test-concurrency=1 frontend/tests/regional-{byte-transport,payload-transport,payload-cache,residency,paired-recovery,replacement-recovery}.test.mjs
node --test scripts/validation/*.test.mjs
```

The 32 road, 48 local recovery and six validation tests are separate
from the Rust replay. The default `node scripts/validation/viaduct-wheel-contact.mjs`
also reproduced the known inbound closure baseline. Turn 3 still loses
support at 36 of 90 static poses with ring-0 removed. No live multiplayer,
browser or physical device was exercised.

Next, use the supported lane entry for a continuous steering replay onto
ring-0, first intact and then with ring-1 removed. Keep the first wheel
loss with GPS position and collider identity before comparing distances.
