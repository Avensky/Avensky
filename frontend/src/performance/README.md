# Performance capture and comparison

PerformanceProbe.tsx records bounded numeric samples; measurements.ts owns capture rings/statistics. captureActions/captureArchive own export/persistence. PerformanceOverlay.tsx shows compact/detail panels at 4 Hz.

## How to edit

Use F3 for compact, Shift+F3 for details, F8 for capture, or Debugger → Captures with touch/controller navigation. Controller View cycles the driving camera in gameplay; it toggles recorder details only while the recorder already owns focus. Compare the same car/map/route/range/quality after warmup. Check p95/p99 frame time, draw calls, triangles, packet bytes and server work separately. Menu/settings changes invalidate a capture. Do not claim target-machine FPS from headless/software WebGL.

The Network details distinguish JSON decode, synchronous snapshot store dispatch,
network RTT, and snapshot age. Store dispatch excludes later React/GPU work.
`publishMs` is included in new captures; older captures simply have no samples.
The coalesced counter is cumulative for the current world and counts obsolete
ordinary movement snapshots replaced before rendering, not packet loss. Death,
respawn, vehicle replacement and match boundaries still publish immediately.

Compact climate has a separate tiny frame readout fed by the existing R3F probe.
`frameReadout.ts` averages frames and publishes at most twice per second; it does
not turn on diagnostic recording or start a RAF/timer. Hidden/paused/closed HUD
states clear its accumulator. `CabinPerformance` alone subscribes to those values
and the existing connection ping, leaving HVAC controls out of measurement renders.
Unavailable readings show a dash; this is not a GPU-time measurement.

## Current audit — 2026-12-02

The focused [Vehicle station audit](../../../docs/performance/audits/2026-12-02-vehicle-workshop/README.md)
follows Main → Vehicle → Customize. It compares portrait requests and menu work,
tests the existing bounded-light shader on car/platform materials, and verifies
that a pending vehicle switch retains the painted preview. Its browser fixture
uses actual model assets where stated; it is still not a physical-device FPS
measurement or the full live garage.

The [current performance audit](../../../docs/performance/audits/2026-12-02/README.md)
records a staging bundle baseline, deterministic scene/HUD work, isolated native
server measurements, and their limits at `049b04e67c25b0d481d6ec82c236ff9f674ff96f`.
Its [real WebGL counter fixture](../../../docs/performance/audits/2026-12-02/render-counters.json)
reproduces the pass-coverage limitation: two renders containing three total box
draws leave the default counter at one draw; explicit accumulation reports all
three. This is a counter-correctness check, not a game-scene or GPU-time benchmark.

`audit-scene-work.mjs` follows the current shared `LiveGarage` canvas, the outgoing
garage hold, and the incoming world's separate cover. A loading cover does not
stop the incoming world from preparing its first frame. Older audit assumptions
that every covered canvas uses `frameloop="never"` no longer describe this handoff.

## Capture coverage and whole-frame counters

Initially reviewed at `25988e120d8d8b3a84872aa34d51335b4fef073a` on November 18;
the recording limitations below still apply in the December 2 audit. The audit
does not change recording behavior.

### Preview coverage is still missing

`PerformanceProbe.tsx` installs its recording effects only for the sandbox screen.
`startPerformanceCapture` in `captureActions.ts` returns outside that screen, and
`context.ts` expects gameplay readiness, including current physics snapshots and
collider chunks. The existing recorder therefore cannot substantiate fitting-room
cold-selection, idle-frame, or repeated-browsing comparisons.

Add an explicit preview context before using capture exports for those claims.
Record the selected actor/garments and actual source URLs, garment and actor tiers
separately, viewport/DPR, camera, loading state, playback/held-pose state, and
reflection/bloom quality. The production desktop preview normally combines a
portrait base actor with garage garment assets; a fixture named `garage` is not
automatically an exact reproduction of that route. Keep asset transfer/decode,
synchronous preparation, first application, shader/upload work, and settled-frame
measurements distinct.

### Renderer counters currently have incomplete pass coverage

The probe reads `gl.info.render.calls` and `triangles` from an after-effect. No
application source currently disables `gl.info.autoReset` or owns a once-per-frame
reset. Installed Three r181 resets render statistics during each `render()` call;
its documentation explicitly requires custom accumulation for multiple passes.
See [WebGLRenderer.info](https://threejs.org/docs/pages/WebGLRenderer.html#info).

Garage bloom uses an EffectComposer, and planar reflectors render nested views.
With the existing reset behavior, a sampled counter can describe only the work
since the most recent reset and omit earlier passes/shadow work. It is not a
guaranteed whole-frame draw or triangle total. This limits interpretation of
existing counts; it does not invalidate independently measured CPU intervals.
`gl.info.memory` provides resource counts, not memory bytes, and CPU submission
time is not GPU execution time.

The next instrumentation change should give each renderer one explicit frame
accumulator/reset owner, include the intended shadow/reflection/composer passes,
restore previous settings on cleanup, and define what happens when canvases share
a renderer or no frame is requested. Avoid a global reset that mixes canvases.
Verify known multi-pass counts, nested reflections, shadows on/off, demand-mode
idle and wake, capture start/stop, and cleanup before comparing GPU workloads.

### Existing idle controls to preserve

`FullCanvas` passes a demand policy to the shared `LiveGarage` for paused,
compact and application Reduced Motion previews. The garage uses
`frameloop="never"` while its outgoing frame is held for the world handoff;
entry without a workshop uses demand mode. The compact preview clock is disabled
while paused or under application Reduced Motion. World authoring also uses
demand mode. These policies do not establish an always-running paused preview
bug. The scene audit separately records a building LOD timer that can skip the
last demanded camera movement; a visible missed wake still needs a full scene
reproduction. The [December 2 rendering audit](../../../docs/performance/audits/2026-12-02/render-scene-audit.md)
records the current canvas and motion policy; older world-audit notes describe
the previous preview architecture.
