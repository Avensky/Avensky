# Rain and lightning on the first draw

This audit follows the [driver recovery investigation](WORLD_RECOVERY_FIRST_FRAME_AUDIT.md).
It measures the first draw of `world-rain` and `storm-lightning` on the main
canvas and in the BRZ rear-view mirror. The game revision under examination
is `9cd4a2a51e7426662fbabd99227cc8b89435c113`. The audit changes the
standalone browser fixture and observer.

## Verified measurements

When rain began in exterior orbit, its first main-view draw spent **2,644.5 ms**
in program and shader info-log calls. On returning to the wet cockpit, the
mirror needed its own rain program and spent another **1,212.9 ms** in those
calls. A scheduled lightning strike then spent **3,978.1 ms** in the same
calls on its first main-view draw. These were three distinct frames in the
same recovery. [Captured audit run](https://github.com/Avensky/Avensky/actions/runs/47294216982)

| Session | First draw | Render | Draw wall time | Info-log time inside draw |
| --- | --- | ---: | ---: | ---: |
| Natural weather | Rain in mirror | 25 | 1,737.5 ms | 1,735.8 ms |
| Natural weather | Rain on canvas, same frame | 25 | 2.1 ms | 1.4 ms |
| Rain before impact | Rain in mirror | 18 | 1,903.6 ms | 1,902.2 ms |
| Rain before impact | Rain on canvas, same frame | 18 | 5.4 ms | 4.5 ms |
| Rain during exterior orbit | Rain on canvas while dragging | 43 | 2,646.1 ms | 2,644.5 ms |
| Rain during exterior orbit | Rain in mirror on cockpit return | 93 | 1,214.0 ms | 1,212.9 ms |
| Rain during exterior orbit | Lightning on canvas after return | 98 | 3,978.8 ms | 3,978.1 ms |

Draw order affected where the player encountered the delay. In the two
cockpit-first sessions the mirror drew rain before the canvas in one frame.
In the exterior-first session the render targets first drew rain 50 frames
apart, each creating a distinct program. The next captured use of every
program in the table issued zero info-log calls and took at most 0.3 ms in
the draw wrapper. These single samples identify which draws owned the waits.
The graphics driver's internal cache behavior remains unmeasured.

In the natural session, the first canvas lightning program appeared during
a 1,350.3 ms touch-orbit callback outside the detailed capture windows. The
registry records its first use. Its share of that callback is unknown. The
rain-before-impact session recorded no lightning draw. The targeted session
confirmed the bolt on the main canvas during the real pulse for strike slot 7.
None of the sessions recorded a mirror lightning draw.

| Recovery observation | Natural weather | Rain before impact | Rain during orbit |
| --- | ---: | ---: | ---: |
| Rain at fatal checkpoint (0–1) | 0.580 | 0.615 | 0 |
| First exterior renderer wall time | 48.2 ms | 57.3 ms | 74.5 ms |
| Median frame gap during fatal phase | 1,091.6 ms | 1,079.4 ms | 1,092.8 ms |
| First uncovered frame after loading began | 17.38 s | 15.70 s | 15.09 s |
| Checkpoints passed | 8/8 | 8/8 | 9/9 |

The first exterior render created zero new programs and issued zero info-log
calls in all three sessions. Mouse and touch orbit moved the camera, scene and
driver identities persisted, and the confirmed recovery restored first person.
The fatal phase requested zero resources. All seven authored meshes and 5,702
instance slots survived. No page crash, graphics context loss or uncaught
browser error was recorded. The roughly 1.1-second median gaps between frames
remain unexplained by the measured draw durations.

The capture used fixture revision `5ab2a3b018fe138406405080f92f20ec3ac68df1`.
All 1,393 compiled production inputs matched the immutable game baseline above.
Of the 1,394 compiled input hashes, only `frontend/previews/world-entry-audit.tsx`
differed from the prior recovery audit. All three sessions used the same 186
emitted files. Artifact `15820659378` contained 21 JSON reports and receipts.
Its verified ZIP SHA-256 was
`7d4d412e3622c0491cb3ff4c4c59ab5bcdf887b365b8217c0433ddb8cd99867e`.
[Build and capture job](https://github.com/Avensky/Avensky/actions/runs/47294216982/job/144909683118)

## Reproduce the measurement

Run the [World recovery cold-frame audit workflow](../.github/workflows/world-recovery-audit.yml).
It builds the browser fixture once and starts three separate Chromium processes
with the same Harbor Gate map, BRZ and local driver. The three sessions use
the following weather conditions.

| Session | Weather and camera sequence |
| --- | --- |
| Natural weather clock | Drive, lose the vehicle, orbit the wreck and return to the cockpit while the fixture clock advances. Actual rain at impact is recorded. |
| Rain before impact | Seek to sustained rain while driving in first person, then perform the same recovery. The mirror can draw the rain before the main canvas does. |
| Rain during exterior orbit | Start clear and introduce rain while looking at the wreck. Confirm recovery into the wet cockpit. Then seek to a scheduled lightning strike inside the restored driver's field of view. |

For the third session, add `--weather-first-use` to the existing
`--death-audit --cold-recovery-only --gl-attribution` runner command. The fixture
feeds increasing sample times to the production weather and lightning code.
It briefly pauses synthetic pose packets twice while the vehicle is stationary
so the interpolator can accept a forward jump in simulation time. It records
each actual gap and opens the measurement window with the first new packet.
The time inside the weather draw excludes the deliberate wait before that packet.
Real mouse and touch drags, the existing recovery countdown and the confirmed
first-person return run in all three sessions.

The observer counts shader and program info-log queries inside each named
weather draw. The BRZ mirror renders inside the main view. Its time is already
included in the duration of the enclosing frame. The per-draw results identify
which view owned each native call. Six named phases each retain up to 16 main
frames and their nested renders. Each pass keeps up to eight weather submissions
and records any overflow. A program outside those windows can still appear in
the first-use registry. Such entries carry no timed draw evidence unless a
matching submission was captured.

To summarize a downloaded report locally, run
`node frontend/scripts/summarize-weather-first-use.mjs report.json weather-first-use.json`.
The output includes the report SHA-256, source revision, actual conditions,
first uses by target, measured draw and log times, and coverage information.

## Measurement scope

An info-log query can make the browser wait for graphics-driver work. Its
recorded wall time describes the observed synchronous delay. Draw and frame
durations include additional work. The audit uses Chromium SwiftShader at
844 × 390, DPR 0.5, with the fixture's synchronous finish enabled. Physical
phone frame times, live server wall collisions and end-to-end presentation
latency require separate measurements.

## Next runtime experiment

Prepare the rain programs for the canvas and the installed rear-view target,
and the lightning program for the canvas, while the normal entry cover is
visible. The rain roof mask must still use each draw's actual camera, and the
bolt must still obey its scheduled pulse, submersion and reduced-motion rules.
Verify actual rain submissions in both orders and the visible strike, checking
that each reuses a prepared program. Compare repeated cold phone loads before
and after the change, including time to reveal the world, the longest covered
task, memory and first-weather frame times. This audit provides the baseline
for that experiment.

## Covered entry and the cockpit rain mask

The runtime experiment adds canvas rain and lightning and the installed local
vehicle's rear-camera rain program to the existing covered-entry preparation.
The entry cover uses the same queue for driver and weather shaders. Three.js
creates the programs for the actual materials and targets and the queue checks
readiness, finishing at most one pending program per frame. The compiler uses material and camera state directly. The storm scheduler and
both motion preferences govern visible flashes. A car without a rear
camera only prepares the main-view variants.

The rear camera is parented to the vehicle. Its local translation previously
centered the rain shelter mask near the world origin, while the cockpit used
the car's location. With the car away from the origin, the two views alternated
between distant mask centers. Sampling the actual rendering camera's world
matrix keeps both views centered on the car while preserving the mask's usual
movement threshold and roof-edge clipping.

The controlled audit now verifies both possible orders for the first rain and
matches the first real draw on each target to a program created and initialized
under the loading cover. The exterior-first scenario also requires a scheduled
bolt. Add `--verify-prepared-weather` to the two controlled runs. In the JSON
summary, `entry` measures the interval up to the first uncovered canvas
callback, the longest observed browser long-task overlap with that interval,
and renderer resource counts at the ready checkpoint. Each phase's
`roofHeightTransfers` counts captured texture updates attributed to the live
rain material's roof-height uniform. Its byte total measures source views, and
counts apply to the retained passes.
