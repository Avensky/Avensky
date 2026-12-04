# First exterior recovery frame audit

This continues the [world recovery audit](WORLD_RECOVERY_AUDIT.md). PR #334
removed scenery batch reconstruction and restored orbit input during temporary
vehicle recovery. Its cold browser run still spent about 1.94 seconds reaching
the first completed exterior frame in Chromium SwiftShader with an explicit
GPU finish. That is a remaining measurement to explain, not a phone performance
result or proof of a disconnect.

The isolated baseline now identifies the remaining blocking work: first-use
initialization of six main-canvas programs for the existing local character's
head and hair. Their mirror variants were already initialized. The change
prepares those selected surfaces during covered world entry. Its isolated
candidate recorded 44.0 ms for the first exterior render in dry weather and
40.0 ms in forced rain, with no new programs or info-log calls in either frame.
The same captures expose separate weather first-use stalls, recorded below.

## Scope and provenance

The initial production baseline is PR #334, commit
`8b8ebe798020af173867b2fd9db4ae5731944dac`. The next main commit, PR #335
(`0743ef697f0b5245ec408cbd96939e21ae1c5887`), changes skid, wet-road and runoff
behavior. A measurement of the earlier baseline must not be relabeled as a
measurement of that newer runtime.

The retained baseline bundle was checked independently: all 1,387 compiled
input hashes match Git blobs at the named baseline, and all 186 emitted files
match their original output receipt. The diagnostic observer, current runner
and served HTML are recorded separately. Reusing that bundle preserves its
original bytes; it is not a new build.

The same installed Harbor Gate layout, complete BRZ and Vesper portrait actor
are supplied explicitly. Their digests and lengths are recorded by the runner.
The browser uses controlled transport and motion, rather than a live multiplayer
server. The cold scenario omits prior exterior views, camera-adjustment tests,
rain/turn warmups and the intentionally failed chunk-loading page.

## Completed isolated baseline

[Actions run 47274673656](https://github.com/Avensky/Avensky/actions/runs/47274673656)
built audit head `b585b938b1f4c94c5bb864402b2e1702c326e9b3`, verified its 1,386
production inputs plus the unchanged fixture against PR #334, and completed
all eight cold recovery checkpoints. Node was `v24.22.3`, Three `0.181.2`,
Playwright `1.62.1`, and Chromium `151.0.7922.34`. The viewport was 844 × 390,
DPR 0.5, shadows disabled, with the existing synchronous GPU finish enabled.

| First exterior-frame measurement | Observed baseline |
| --- | ---: |
| Renderer wrapper wall time | 2,270.3 ms |
| Existing program/shader info-log calls | 2,216.8 ms, 97.6% of wrapper time |
| Hair draw, including its first-use program work | 1,994.8 ms |
| New programs | 6, belonging to 5 existing head materials |
| Buffer allocation calls | 985,684 supplied bytes; about 1.7 ms |
| Existing finish call | Below timer resolution in this frame |
| Impact mark to completed first frame | 2,928.1 ms |

The extra mark-to-frame interval includes approximately 659 ms before rendering
began. Later RAF intervals were often about 600 ms despite much shorter renderer
submission times. This environment therefore establishes the blocking task and
resource ownership, not a phone frame rate or an end-to-end responsiveness cure.

`HAIR_HAIR20`/`MAT_Hair` had already used an offscreen program with exactly the
same mesh, geometry and material identities. Its first main-canvas program was
created at defeat. The other new variants belong to face skin, lashes/brows,
details and the two transparent cornea sides. Each of those five material UUIDs
has one observed object in the complete draw registry; none is shared with an
observed body draw. Info-log calls can synchronize with driver work, so these
durations are **first-use program initialization**, not isolated compiler CPU
or GPU elapsed time.

The first exterior frame revealed 54 previously unseen vehicle draw keys and
four world draw keys (three unnamed meshes and one road-collision surface).
Those identities alone do not establish all four as debris. The six new
programs and the slow initialization calls belong to the head materials.
All seven authored instance meshes survived, with 34 matrix writes and no color
writes. The fatal phase retained its scene, camera, roster and avatar, had no
loading cover or disconnect, and requested no new resources. The sole request
after impact was a later favicon request during touch orbit. There were no
uncaught JavaScript errors, context losses or unexpected browser exits.

This run was dry at full speed and impact. Rain arrived later during touch
orbit. The older local cold-after run had rain 0.58 at impact, so its duration is
not a weather-matched comparison. The default fixture's weather clock advances
with elapsed time; a cold exterior does not imply fixed weather.

The verified artifact is `15812093794`, with ZIP SHA-256
`490fbfdebc1435faf4f996c39f42f588ea3bc584b52bbb2b4e5eda09dae4da7b`.
Its 2,905,834-byte report has SHA-256
`67547ddc9450a9090abe7529e79f5a99d550db994bb4cefa37712a22e8657caf`.

## Instrumentation

`frontend/previews/world-entry-gl-probe.js` is an opt-in observer installed
before application modules. It uses Three's existing renderer observation event;
it does not change the compiled game bundle or any production camera policy.
The runner enables it with `--gl-attribution`, together with
`--death-audit --cold-recovery-only`.

The observer records the first 16 main frames before impact and after the fatal
impact, plus nested render calls. It retains actual renderer, context, camera,
target, object, geometry, material and program identities. Native shader,
buffer, texture and draw calls retain their original arguments and results.
No extra GL queries, fences or `finish()` calls are introduced. When
`--sync-gpu` is already requested, the existing finish call separates render
submission from the subsequent wait.

Buffer upload byte counts follow the supplied offsets and lengths. Texture
`sourceViewBytes` describe the supplied typed view, not necessarily the bytes
transferred or the graphics driver's allocation. Ownership covers geometry,
ordinary material textures, shallow shader-uniform textures and bone textures;
internally generated textures may remain unattributed. Buffer-binding attribution
can be incomplete across VAO changes, and extension multi-draw entry points are
not individually wrapped.

The detailed lists retain the slowest 16 calls/draws and the latest 256 uploads
per captured pass. First-use registries span this finite audit and are not a
general indefinitely bounded profiler. CPU wall time inside a GL call is not
GPU elapsed time. A finish can drain previously queued work, and observer
bookkeeping adds overhead. Compare instrumented runs with the same settings;
do not infer a speedup from an older uninstrumented run.

## Covered-entry preparation

The existing seated-driver mask now exposes a read-only selection of the head
surfaces it would reveal. Selection uses authored pre-mask visibility and live
ancestor/material visibility. It returns the existing equipped meshes, including
unnamed fitted-hair children, without unhiding, reparenting, cloning or disposing
their resources. Registration identity prevents a replaced rig or stale cleanup
from claiming the new driver's preparation.

Both `FirstFrameReady` and `GarageWorldReveal` use the same preparation gate
after their ordinary session, model and applied-camera checks succeed. It works
only in an active covered first-person entry with an occupied supported driver.
Walking, editor/scope views, missing head registrations and ordinary play retain
their existing paths. Temporary defeat does not start a new preparation job.

Preparation borrows each selected draw's actual shader parameters and the live
scene/camera, compiles against the main framebuffer, and restores the prior
target, cube face, mip and material side synchronously. Transparent two-pass
materials retain both variants. It holds the exact program objects because
Three's ordinary async compiler can otherwise observe a material's later mirror
program while deciding whether the main variant is ready.

Ready programs also complete their deferred uniform/attribute initialization
under the cover, at most one per actual R3F frame. This is needed because a
completed compile alone does not eliminate the measured first-use log/link
work. Current native cache keys are rechecked before reveal. The helper adds no
render, fence, timer or promise, and leaves program/resource ownership with
Three. Owner, rig, selection and shader-configuration changes invalidate the
pending work before stale programs can be polled. Errors use the existing entry
failure and deadline owners; the chosen camera must still produce a completed
ready frame before either reveal path proceeds. The helper deliberately uses
the installed Three 0.181.2 internal program-cache record and methods; those
assumptions require review when upgrading the renderer.

The candidate includes upstream PR #335 and PR #336, through main
`0b9c7831835b8f9fc113c96a2ddc0ac76990870b`. Their weather, skid, radio and contact
changes are retained. The larger PR #335 water materials are not instantiated
by this unchanged Harbor Gate fixture; its synthetic wheels also lack the
contact fields needed by the changed skid branch. PR #336 leaves the loading
gate ownership conditions intact. These are source compatibility observations,
separate from the candidate browser measurements below.

## Completed candidate browser comparison

[Actions run 47279463291](https://github.com/Avensky/Avensky/actions/runs/47279463291)
built `b183a92e0d9d57306570863e8e4c11f58550623e`. All 1,394 compiled inputs
(1,393 production inputs plus the unchanged fixture) match that immutable
commit. Separate fresh Chromium processes ran the default and forced-rain
conditions from byte-identical source, output, provenance and verification
receipts. The baseline and candidate use the same Node, Playwright, Chromium,
Three, lockfile, observer, HTML, map and model identities and rendering settings.
The candidate also includes the explicitly documented upstream changes above;
it is not the identical production source with only one line changed.

| Measurement | PR #334 baseline, dry | Candidate, dry | Candidate, rain |
| --- | ---: | ---: | ---: |
| First exterior renderer wrapper | 2,270.3 ms | 44.0 ms | 40.0 ms |
| First-use program/shader info-log waits in that frame | 2,216.8 ms | None | None |
| New programs in that frame | 6 | 0 | 0 |
| Impact mark to first completed scene callback | 2,928.1 ms | 672.9 ms | 613.7 ms |
| First uncovered completed frame after loading mark | 10,394.7 ms | 10,914.2 ms | 10,537.3 ms |
| Covered rendered frames before reveal | 8 | 15 | 16 |

The default candidate was dry at full speed and fatal impact. The forced-rain
candidate had visible rain 1.0 at both checkpoints. There is no matched rainy
baseline, so its 40.0 ms result validates that condition without establishing
a separate before/after rain speedup. These are single runs per condition.

All six eventual main-canvas head programs were created during `world-loading`
before reveal, then reused for their actual fatal-frame draws. Their creation
times on the report's browser clock were 6,445.0–6,462.5 ms in the default run
and 6,029.5–6,043.3 ms in rain. The observer's detailed native-call windows are inside renderer
passes; preparation runs outside those passes. Its individual native-call
duration is therefore not measured. Whole-entry long tasks increased from
six / 3,799 ms total to eight / 5,902 ms in the default candidate and seven /
5,941 ms in rain. Those totals and reveal times include all entry work and
scheduling; they are not isolated shader-preparation costs.

Both candidate runs completed all eight checkpoints. Their 65 and 64 recovery
frames respectively kept the same scene, camera, roster, driver and avatar
identities, with no loading cover or disconnect. Actual mouse and touch gestures
moved the recovery orbit; zero-timer waiting retained recovery, and the confirmed
alive packet restored first person. All seven authored instance meshes and
5,702 slots remained, with 34 matrix writes and no color writes. Neither fatal
phase fetched resources; the only post-impact request in each run was a later
favicon. There were no uncaught JavaScript errors, graphics context losses or
unexpected browser exits.

The verified candidate artifact is `15815625672`, 532,907 bytes, with ZIP
SHA-256 `98b8951e380148c2ba47809a3be09a6bd7eb22d0fcdffb100f97380f8593d1f4`.
It contains exactly twelve allowlisted JSON files. The durable
[measurement receipt](evidence/world-recovery-first-frame-audit.json) retains
the baseline and candidate provenance, report hashes, program ownership,
entry tradeoffs and remaining limitations.

## Remaining weather first-use stalls

The [weather first-use audit](WEATHER_FIRST_USE_AUDIT.md) follows the rain
field through exterior orbit and cockpit return and traces a visible strike.
The measurements in this section come from the earlier driver-shader run.

The forced-rain run directly attributes another blocking task to
`storm-lightning` in `StormLightning.tsx`. At alive render 26, the outer pass
took 2,274.0 ms; 2,263.1 ms was recorded in native program/shader info-log calls
for its first canvas program. Its existing finish call was below timer
resolution, and its buffer allocation supplied only 140 bytes. The source
keeps the bolt hidden until an actual strike pulse. This is a separately
measured weather-program initialization cost, not a driver-head regression.

Three other long callbacks coincide with first `world-rain` program use:

| Phase | Scene-callback duration | First-use registry evidence |
| --- | ---: | --- |
| Default run, mouse orbit, render 47 | 1,588.7 ms | New rain canvas program |
| Default run, confirmed return, render 91 | 919.4 ms | New offscreen program for the same rain draw |
| Forced rain, preparation, render 20 | 2,303.3 ms | New offscreen rain program followed by its canvas variant |

Those phases are outside the detailed native-call windows. Their registries
identify specific first-use candidates, but cannot establish an info-log cost
breakdown. `WorldAtmosphere.tsx` exposes the `WorldRain.tsx` field when rain
becomes positive. The next bounded measurement should add finite detailed
windows for rain preparation, mouse orbit and confirmed return while keeping
the same runtime, quality, cameras and recovery policy.

Median fatal-phase RAF gaps remain near 600 ms even though ordinary renderer
callbacks are much shorter. The controlled software renderer therefore does
not establish phone FPS or explain the full scheduling/presentation interval.
Authenticated wall-impact crash reproduction and physical-phone validation
remain open. The focused change removes the measured head-program stall; it
does not establish that every freeze or weather transition is resolved.

## Other source findings

The recovery transition retains the world, canvas, vehicle, seated character
and cockpit owners. Leaving first person reveals existing exterior and head
meshes, stops the active rear-view capture and hides native cockpit targets.
The normal glass update changes numeric material values; it does not request a
new shader program on every camera change.

A prior mirror draw does not establish readiness of the main-canvas shader
variant. The installed renderer uses different output-color/tone-mapping
parameters for an ordinary render target and the canvas. Program/context and
target evidence must decide whether this matters in the measured transition.

The guardrail impact also mounts a bounded cosmetic debris subtree. That is a
separate possible source of first-use geometry or shader work. The safe-return
search starts only after the recovery countdown and cannot explain an immediate
first exterior frame stall. Its repeated candidate allocation remains a
separate follow-up.

Debris and safe-return allocation remain separate source-derived follow-ups.
The measured head-program result justifies the narrow preparation candidate;
it does not justify whole-world warming, quality reductions or respawn-policy
changes.

## Execution status

The local diagnostic build was killed before launching a browser. A separately
injected attempt using the verified retained bundle observed one real renderer
and reached initial first-person loading frames, then Chromium received
`SIGKILL` before entry-ready or any fatal-impact marker. It recorded no
JavaScript error or page-crash event. The shared host's global OOM counter rose
during these attempts; that counter is not process-specific attribution.

Neither local attempt provides a death-transition profile. The completed
isolated baseline above supplies that evidence. The focused Actions workflow
fetches only the existing tracked LFS assets needed by the fixture and retains
reports and hash receipts. Models, rendered captures and compiled bundles are
excluded from its artifact allowlist. The isolated candidate runtime checks
above passed in both weather conditions.

The candidate workflow builds once, then launches separate fresh Chromium
processes for the default cold scenario and a forced-rain impact. The latter
uses `--rain-before-impact`, verifies visible rain above 0.5 while still in
first person, and repeats that weather check at full speed and fatal impact.
Both captures verify the same compiled-byte receipts. The default run is
classified by its recorded weather; it is not assumed dry.

The 55 focused tests passed with `node --test --test-concurrency=1` from
`frontend/`, selecting `world-entry-gl-probe`, `driver-head-preparation`,
`world-entry-driver-shaders`, `local-hero-seat`, `world-entry-readiness` and
`garage-world-reveal` test files. This includes the production preparation
controller and both actual R3F loading gates. `npm --prefix frontend run
typecheck` and focused ESLint also passed. These code checks, the completed
browser fixture and outstanding physical-device validation are distinct.

The focused observer-contract command
`node --test frontend/tests/world-entry-gl-probe.test.mjs` passed all three
tests. It executes the actual observer script with real Three objects and a
simulated renderer/GL boundary, checking native arguments, returns and errors,
existing listeners, nested camera/target ownership, upload accounting, the
single existing finish and cleanup. This is a behavioral check of the measuring
tool, separate from browser rendering or device-performance evidence.
