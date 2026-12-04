# First exterior recovery frame audit

This continues the [world recovery audit](WORLD_RECOVERY_AUDIT.md). PR #334
removed scenery batch reconstruction and restored orbit input during temporary
vehicle recovery. Its cold browser run still spent about 1.94 seconds reaching
the first completed exterior frame in Chromium SwiftShader with an explicit
GPU finish. That is a remaining measurement to explain, not a phone performance
result or proof of a disconnect.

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

## Source findings to test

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

These are source-derived candidates, not measured causes. No production warmup,
quality reduction or respawn-policy change is justified by these observations
alone.

## Execution status

The local diagnostic build was killed before launching a browser. A separately
injected attempt using the verified retained bundle observed one real renderer
and reached initial first-person loading frames, then Chromium received
`SIGKILL` before entry-ready or any fatal-impact marker. It recorded no
JavaScript error or page-crash event. The shared host's global OOM counter rose
during these attempts; that counter is not process-specific attribution.

Neither attempt provides a death-transition profile. A focused isolated Actions
run is being used to obtain that evidence. It fetches only the existing tracked
LFS assets needed by the fixture and retains reports and hash receipts. Models,
rendered captures and compiled bundles are excluded from its artifact allowlist.
The runtime remains unchanged pending a valid completed capture.

The focused observer-contract command
`node --test frontend/tests/world-entry-gl-probe.test.mjs` passed all three
tests. It executes the actual observer script with real Three objects and a
simulated renderer/GL boundary, checking native arguments, returns and errors,
existing listeners, nested camera/target ownership, upload accounting, the
single existing finish and cleanup. This is a behavioral check of the measuring
tool, separate from browser rendering or device-performance evidence.
