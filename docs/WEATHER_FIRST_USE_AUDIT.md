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

Fresh world entry and garage departure can use already-covered frames to
prepare one rain program shared by the main view and the installed rear camera,
plus the main view's lightning program. Required driver shaders have priority. Weather
uses the actual materials, cameras and render target. It polls parallel shader
completion where available. The WebGL2 fallback submits a fence and polls it
with zero timeout before querying shader locations. If the optional work
cannot finish under cover, the game can reveal and use its ordinary draw path.
The storm scheduler and both motion preferences govern visible flashes. The
rain material converts its fixed tint for each target at draw time. The mirror
and canvas can therefore use the same native program while retaining their
respective output colors.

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

### Why weather preparation must be optional

[The integrated baseline](https://github.com/Avensky/Avensky/actions/runs/47295959940)
used Chromium 151. In the exterior-first sequence the canvas rain, rear-camera
rain and canvas bolt took 1,498.5, 820.2 and 2,135.6 ms for their respective
first draws. In the mirror-first sequence rain took 2,285.9 ms in the mirror.
During twelve wet cockpit frames before impact, all twenty-four rain draws
uploaded the 256 KiB roof texture, for 6 MiB in the captured frames.

The first implementation required all three weather programs to finish before
entry. On a local Chromium 158 SwiftShader run, the unmodified BRZ entered in
11.81 s. One run of the combined queue submitted its programs around 18.3 s.
At 33.36 s, the rear-camera rain program's first program-log query blocked for
26.17 s. The world missed its 45 s loading deadline. This is wall time inside a
native graphics call and can include earlier GPU work. It demonstrates the
admission risk on an implementation without parallel shader completion.

The [first candidate CI run](https://github.com/Avensky/Avensky/actions/runs/47298972123)
completed all 25 checkpoints. Its first exterior rain, cockpit-return mirror
rain and scheduled bolt drew in 0.8, 0.4 and 0.2 ms, with zero program or
shader log queries. First uncover in that sequence grew from 10.95 to 15.69 s.
The mirror-first and natural sessions also took longer to uncover. Together
with the local timeout, this prompted separating weather work from admission.

[The continuing comparison in PR #342](https://github.com/Avensky/Avensky/pull/342)
records measurements for the revised optional preparation and the staging
decision. The original twelve-frame cockpit sample and the three integrated
baseline sessions are reproducible with the commands above.


A separate pixel comparison used the previous and revised production rain
materials with the same drops, camera, time and shelter on a 96 × 64 surface.
All 196,608 RGBA channel samples matched across the sRGB canvas and linear
half-float mirror target, open sky and a partial roof, and both draw orders.
Every case had visible translucent rain, and the roof cut the number of wet
pixels in each view. This comparison used Chromium 158 SwiftShader. The
in-repository material test also switches canvas, mirror and canvas again to
check the output tint and transparent depth behavior.

The [Harbor frame cadence audit](WORLD_RECOVERY_CADENCE_AUDIT.md) follows the long intervals between browser animation callbacks observed during defeat and seated driving.

## First strike after a fast asset load

A three-strike replay reproduced a path left open by the optional preparation
in [#342](https://github.com/Avensky/Avensky/pull/342). Both programs linked
before the first world render. The WebGL2 fence timed out twice and signaled
before render 2 (zero-based). Rain used that opportunity. Lightning's program
was still missing its initial log and location checks when the cover lifted.
On the first visible strike, the same native program spent 1,049.3 ms in
`getProgramInfoLog` and 1,852.0 ms across two `getShaderInfoLog` calls.
The following 13 bolt submissions took at most 0.1 ms each.

The revised loop initializes up to two ready weather programs on a covered
frame when the required driver has used no initialization slot. The driver
retains priority. The existing zero-timeout fence or per-program parallel
completion check still applies. If neither effect is ready before reveal,
ordinary first use can still incur the cost. No extra render or wait for
weather is required to enter the world.

| Local capture | Rain / bolt setup render | First uncovered render | First bolt draw | Main render containing it |
| --- | --- | --- | ---: | ---: |
| Baseline `82b6822` | 2 / 28 | 12 | 2,903.1 ms | 2,925.5 ms |
| Ready pair | 2 / 2 | 12 | 0.1 ms | 19.0 ms |
| Ready pair, second cold start | 2 / 2 | 12 | <0.1 ms | 18.8 ms |

The local harness extended the world-entry fixture to advance to three
distinct scheduled strikes (slots 7, 8 and 11) after rain started. It used
Chromium 158 with SwiftShader, DPR 0.5, zero injected asset delay and a
stationary, healthy BRZ in Harbor chase view. It matched the WebGL program
bound at each native draw to the material and recorded info-log calls under
cover and inside the draw. The camera, scene and program stayed stable within
each sequence. The car remained connected and drivable through cockpit return.
Of 1,411 production inputs, only `prepareDriverShaders.ts` differed.

All three runs uncovered on render 12. From first world render to uncover
they took 5.72 s, 6.53 s and 5.81 s respectively. The bolt's covered program-log
call took 0.9 ms in each revised run. All 28 revised bolt draws skipped
info-log queries. Frame delivery remained slow. Median intervals between
consecutive main renders within a strike were 1,333, 1,297 and 1,249 ms
respectively (11 intervals per capture).

These timings include variable browser and graphics queue delays.
A separate baseline control had already prepared both
programs on different frames, yet a diagnostic one-pixel readback before
the first bolt took 31.15 s. That artificial synchronization is excluded from
the table. No readback was added to the game. The result isolates deferred
first use and leaves overall frame pacing and phone performance unresolved.

Run `node --test tests/world-entry-driver-shaders.test.mjs` from `frontend`
to reproduce the one-opportunity case deterministically with a renderer
double. It covers both completion APIs, driver priority, a late program and
the cap on additional variants. The controlled browser runs above exercise
actual draws with a longer artificial asset delay.
