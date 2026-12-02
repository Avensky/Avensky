# Avensky performance audit — December 2, 2026

**Audited game revision:** `049b04e67c25b0d481d6ec82c236ff9f674ff96f`.
This establishes a current baseline, not an optimization before/after claim.
The changes in this audit are reproducible tooling, measurements, and findings.
They preserve the game's visuals, input behavior, physics, and asset selection.

Publication was rebased onto `02f0cba` after the garage-departure audio update
(PR #227). The measurements remain tied to the audited revision above; they do
not measure that later audio change.

## Findings to act on

| Order | Finding | Evidence and next action |
| --- | --- | --- |
| 1 | Collision catalogs enter screens that need only lightweight metadata | The existing startup guard fails. Split metadata from triangle data and separate editor-only dependencies; rerun the same bundle guard and route closure comparison. |
| 2 | Open Actions and Comms reproject on every motion packet | Each commits 120 times for 120 pose packets with unchanged panel text. Narrow subscriptions while preserving current availability, target identity, session guards, and input ownership. |
| 3 | Draw counters are not guaranteed whole-frame totals | An actual two-pass WebGL fixture ends at one draw by default versus three with accumulation. Repair counter ownership before accepting draw-count optimization claims. |
| 4 | Successful source-art retention has no general budget in inspected paths | This is source behavior, not a measured leak. Measure repeated vehicle/outfit browsing with real assets before choosing an eviction policy. |
| 5 | Some scene work can be shared or cached, but its current cost is unproven | Static kit bounds and repeated city visibility calculations are candidates. Preserve the existing demand rendering, culling, batching, and reflection gates. |

The [startup/assets report](startup-assets-audit.md), [HUD report](hud-audit.md),
[rendering report](render-scene-audit.md), and [server report](server-audit.md)
give source references, commands, and limits for each finding.

## Startup baseline

| Static dependency closure | Raw JavaScript | Gzip JavaScript | Gzip CSS |
| --- | ---: | ---: | ---: |
| Initial application | 2,668,081 B | 712,537 B | 32,832 B |
| Through Main / GameUI | 4,185,895 B | 1,218,701 B | 74,021 B |
| Main + WorldContents + DrivingHUD, deduplicated | 9,027,796 B | 2,513,708 B | 88,119 B |

These are emitted-file sizes using Node zlib gzip. They exclude runtime models,
images, sounds, decoder requests, and further dynamic descendants; they are not
network transfer timings or a user-visible loading duration. Optional route
increments share dependencies and must not be added without deduplication.

The confirmed Main import path is `GameUI → TacticalWheel → Minimap →
drivingLanes → roadCatalog → road-colliders.json`. Other consumers also reach
that catalog. The flagged emitted chunk is 384,030 raw / 71,019 gzip bytes; no
exact fraction is attributed to collision triangles alone.

World/HUD/editor paths also share a 4,100,248-byte raw / 991,172-byte gzip chunk
named `vehicleCatalog`. It includes a much larger dependency graph than that
small vehicle registry. Editor document/store imports reach the commercial
building collider catalog. Separate actual runtime requirements from editor
data before selecting a loading boundary; merely renaming or splitting emitted
files will not reduce required route bytes.

See [startup-bundle.json](startup-bundle.json) for all 27 dynamic route closures.
The staging compilation succeeded; the existing collider guard subsequently
returned a failure. That failure is a confirmed audit finding, not a failed
compilation and not an assertion that world admission is broken.

## HUD update counts

The deterministic fixture mounts production UI components with JSDOM and Vite's
SSR loader. For 120 individually flushed pose-only snapshots:

| Surface | React commits | Geometry read requests | Observer additions |
| --- | ---: | ---: | ---: |
| Visible driving HUD | 1 | 0 | 0 |
| Hidden HUD | 0 | 0 | 0 |
| Walking HUD | 0 | 0 | 0 |
| Open Actions | 120 | 0 | 0 |
| Open direct Comms | 120 | 0 | 0 |

The same counts occur at logical 30 Hz and 60 Hz packet cadences. Virtual
display clocks retain the telemetry quota of 20 updates/second; actual changing
speed/RPM produces the expected display work. The open-panel text stays
unchanged. Quest stage, AvenBits, and loan state are preserved.

This is subscription/commit evidence, not a browser paint or frame-time
measurement. The client React Compiler is not applied by this fixture; the
Actions projection itself explicitly opts out of memoization to preserve
reactivity. Any narrowing must keep live exit/interaction eligibility and
session safety. The separate touch-stick fixture reads geometry and commits
once per pointer move; its cost on a device remains unmeasured.

See [hud-work.json](hud-work.json) for source hashes, all rows, and parity checks.

## Rendering and existing work limits

The actual WebGL counter experiment rendered two boxes, then one box. Sampling
the default counter after the second pass returned one draw / 12 triangles;
explicit accumulation returned three / 36. The renderer was Chromium 158 with
SwiftShader. This confirms statistics behavior, not game GPU performance.

The current capture recorder only admits gameplay (`sandbox`), so it cannot
measure wardrobe selection or garage idle. It also reports geometry/texture
object counts rather than allocated bytes. The full-game amount of omitted
render-pass work has not been measured.

The scene census confirms safeguards worth retaining: sampled model LOD,
collision-only/forced-detail early exits, road shadow exclusion, demand-mode
entry/compact previews, held outgoing garage frames, and bounded timed planar
reflection captures. The installed Harbor Gate map has 1,209 authored
placements; that count is not a draw-call total. Detailed candidate work counts
and the final-demand-frame building LOD caveat are in
[render-scene-audit.md](render-scene-audit.md).

### Driver update microbenchmark

Three sequential repetitions used the existing production `createDriverFleet`
update, 400 warm-up frames and 2,000 measured frames per scenario. Other build,
browser, and server tasks had ended before the measurement window. Container
scheduling remains uncontrolled.

| Synthetic occupants | Visible drivers | Median update time across repetitions | p95 update time across repetitions |
| --- | ---: | ---: | ---: |
| 16 in view | 16 | 0.0067–0.0132 ms | 0.0173–0.0202 ms |
| 64 in view | 64 | 0.0257–0.0260 ms | 0.0439–0.0635 ms |
| 128 in view | 128 | 0.0479–0.0499 ms | 0.0693–0.1151 ms |
| 128 outside range | 0 | 0.0019–0.0031 ms | 0.0197–0.0356 ms |

These are small, warmed Node CPU updates with tightly packed synthetic poses.
They exclude React, interpolation, network delivery, GLB preparation, rendering,
and GPU execution. They do not establish a supported player count or FPS. This
workload does not presently justify prioritizing a driver-updater rewrite.

Reproduce from the repository root with Node 24:

```sh
node frontend/scripts/benchmark-gameplay-drivers.mjs
```

Run three times sequentially on an otherwise idle machine. Raw repetitions and
the script/environment fingerprint are in [gameplay-drivers.json](gameplay-drivers.json).

## Server audit and its limit

The native server built successfully in the unoptimized development profile,
and four bounded Harbor Gate runs completed. They exercise the current map,
vehicle physics, and snapshot encoding with one or six drivers. Their timings
are documented in [server-audit.md](server-audit.md), separately from deployment
performance; they do not establish production capacity or a server regression.

Two attempts to build the exact optimized release profile were terminated by
`SIGKILL`, first in a dependency and then in the final server compilation. The
second attempt ran without competing frontend work. Disk/time safeguards did
not trigger, and the available logs do not prove the cause of termination.
There is no release executable or optimized server timing from this runner.

The source audit still found an observability issue: scheduler `total_ms`
measures dispatch/reaping, `work_ms` ends before publication, `physics_ms`
includes some later gameplay work, and `lock_ms` is passed zero. Those fields
must not be combined into a claimed full live-tick profile. Measure worker
completion, publication, and transport explicitly on a runner that can finish
the release build before setting a shared-world population target.

Compact snapshot output was smaller than legacy output in the bounded harness,
but its byte counter describes unique encoded room packets. It excludes
recipient fan-out, WebSocket/TLS overhead, and real client traffic; its reduction
combines format changes with the compact path's lower publication rate.

## Asset and device coverage

The local character/vehicle inventory checked 320 paths: 307 Git LFS pointers,
13 missing paths, and zero materialized GLBs. That blocks fresh character-fit,
decoded-texture, and full-scene asset-residency measurements here. It does not
establish a broken staged asset release. Catalog availability, bytes on disk,
decoded memory, and assets resident in a running scene are separate quantities.

The existing inventory's active-garment summary also omits newer fitted garment
and hair inputs. Current release selection includes seven more garments and 20
fitted hair entries. Extend coverage before treating the old summary as a full
runtime inventory. The raw inventory and release-metadata comparison are linked
from [startup-assets-audit.md](startup-assets-audit.md).

No physical phone, controller, sustained thermal run, production network, or
authenticated live world was profiled in this audit. These gaps must stay
visible when comparing future measurements.

## Next capture on the target phone

Use the same staged release, BRZ, camera, quality preset, viewport/orientation,
and Harbor Gate route for each comparison. Save the exact settings in the
capture, including DPR, shadows, reflections, and view distance. Record player
population and whether the device is charging or already warm.

1. Capture a warmed, repeatable drive from the AVENSKY TECH Yard through the
   delivery route, with the usual driving HUD. Use Debugger → Captures, or F8
   on a keyboard; it includes a three-second warm-up. Export JSON.
2. Repeat the same route and compare p95/p99 frame intervals, long tasks,
   snapshot age, decode, and store-dispatch time. Treat current draw totals as
   incomplete until pass accumulation is fixed.
3. Inspect Actions and Comms under continued nearby player motion using the
   browser profiler. The current recorder invalidates captures when menus open,
   so it cannot supply an honest open-menu comparison on its own.
4. Profile cold entry separately from warmed driving. Use a browser network and
   performance trace for initial requests, parsing, preparation and first world
   reveal; a warmed F8 capture does not measure cold admission.
5. Once preview context and real assets are available, compare repeated
   character/outfit/vehicle changes and a sustained session for memory growth,
   reclaimed resources, context loss, and thermal throttling.

These are remaining measurement tasks, not passed device checks. Prefer the
smallest supported data/subscription fixes first, then repeat matched captures
before reducing accepted visual quality or changing physics.

## Validation record

| Check | Outcome |
| --- | --- |
| Capture, city batching, comparison and controls suites | 47 passed, zero failed, one explicit LFS asset skip |
| Network views, HUD performance and independent HUD suites | 18 passed, zero failed |
| Deterministic HUD and scene audit assertions | Passed, with raw evidence and source fingerprints |
| Real WebGL two-pass counter fixture | Passed; Chromium 158 / SwiftShader |
| Current staging Vite compilation | Succeeded; subsequent collider-import audit guard failed as documented |
| Frontend TypeScript check | Passed when run alone; an earlier concurrent attempt was terminated |
| Native development build and bounded runs | Built successfully; four runs completed |
| Optimized native build | Both attempts terminated; no optimized timing claim |
| Physical-device and live multiplayer performance | Not measured |

Exact commands and workload restrictions are in each linked domain report.
The performance README also corrects the controller shortcut description and
links this current audit instead of relying on an absent historical report.
