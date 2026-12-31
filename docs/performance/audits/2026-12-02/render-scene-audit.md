# Rendering and scene-work audit

Production source: `049b04e67c25b0d481d6ec82c236ff9f674ff96f`. This change updates
audit tooling and documentation; it does not change the game's rendering policy.

## Confirmed: draw statistics do not cover the whole frame

The [probe](../../../../frontend/src/performance/PerformanceProbe.tsx) samples
`gl.info.render.calls` and `triangles` after rendering. Application code leaves
Three's automatic counter reset enabled. The installed Three r181 renderer
resets statistics inside each `render()` call, after its shadow-map pass.

The [browser fixture](../../../../frontend/tests/fixtures/render-counter-audit.html)
renders two opaque boxes in one pass, then one in a second pass. On Chromium
158 / SwiftShader, its [recorded result](render-counters.json) is:

| Measurement | Draws | Triangles |
| --- | ---: | ---: |
| First render, two boxes | 2 | 24 |
| Default counter sampled after both renders | 1 | 12 |
| Same two renders with an explicit reset/accumulation owner | 3 | 36 |

This verifies the counter limitation with real WebGL calls. It does **not**
measure how much the current game undercounts, GPU execution time, or device
FPS. A full-game frame can contain shadows, nested planar reflections, and
composer passes, so its omitted work is scene dependent. Memory geometry/texture
counts also remain object counts, not byte totals.

The next instrumentation task should give each renderer one frame-boundary reset
owner, restore prior settings on cleanup, and validate nested/shadow/composer
passes before using draw counts as an optimization acceptance gate. Preserve
the independently useful frame interval, JSON decode, store dispatch, and
network measurements.

## Confirmed: preview captures are not implemented

[Capture actions](../../../../frontend/src/performance/captureActions.ts) refuse
to start outside `sandbox`; the probe also installs recording effects only
there. [Capture context](../../../../frontend/src/performance/context.ts)
requires fresh gameplay snapshots and installed collider chunks. Existing
exports cannot establish character-selection, wardrobe browsing, or garage
idle performance. Add a distinct preview context with source asset/tier,
viewport, camera, pose, and effect settings before making those comparisons.

## Scene work and current idle policies

[scene-work.json](scene-work.json) executes the current production frame
callbacks extracted from TypeScript, using explicit Three-only fixtures. It
records source/callback hashes and inventories 12 installed map documents.
These are counts; they are not frame times, draw counts, or a mounted game.

The current Harbor Gate document contains 1,209 authored placements, including
10 kit modules, six model placements, and 46 generated building placements.
An authored placement is not a draw call. In 60 synthetic frames:

| Work | Recorded count | Interpretation |
| --- | ---: | --- |
| Ten kit modules, distance checks | 600 | Each module checks every rendered frame |
| Kit ancestor matrix updates/composes | 4,200 each | Seven-node synthetic hierarchy; renderer work excluded |
| Kit state publications | 10 | Initial detail selection only; unchanged camera causes no further publications |
| Six model placements, normal mode | 4 scans / 24 distance checks | Existing sampling already reduces continuous-mode work |
| Six model placements, demand mode | 60 scans / 360 checks | Each requested frame catches up; this is not an idle loop |

Caching static world-space kit bounds is a possible small improvement, but no
measured CPU result makes it a leading bottleneck. Collision-only and forced
detail paths correctly perform zero kit distance checks in this fixture.

Prepared city assets independently compute camera/light visibility. A synthetic
four-building-asset scene repeats four light collections, visits 4,040 nodes,
and updates 32 light-shadow matrices per frame. This is a scaling example,
**not the current Harbor map workload**. With the installed city's usual
`blocks` + `roads` pair, the fixture performs only one shadow collection because
roads already skip it; with shadows off, it performs none. Harbor Gate declares
no streamed city visual assets. Cache shared visibility only if a representative
scene capture shows a material cost.

The shared [LiveGarage](../../../../frontend/src/game/preview/LiveGarage.tsx)
uses demand rendering for entry without a workshop. Compact, paused, and
application Reduced Motion previews also receive a demand policy. The compact
preview clock targets 30 Hz; this is a configured scheduling limit, not a
measured achieved frame rate. During departure, the outgoing garage holds its
frame with `frameloop="never"`, while the covered incoming world renders its
first scene. Preserve that handoff rather than stopping the hidden incoming
world and preventing admission completion.

The reflection gate preserves at most one timed planar capture per scene/frame
in the fixture. Over two synthetic seconds, the desktop fitting case performs
24 floor and 36 wall captures; zero requested frames perform zero captures.
The untimed single demand-frame path performs one per reflector so both update.
These counts exclude actual render passes, pixels, occlusion, and GPU cost.

## Candidate: last demanded building LOD update can be skipped

`HarborBuildingLods` samples at quarter-second intervals without scheduling a
follow-up invalidation. The callback fixture moves the camera at 0.1 s after a
sample: the old near-building set remains until another requested frame at
0.3 s. The source behavior is reproduced, but no full-scene visual pop or frame
stall is established. Verify the final camera move in the World Builder before
changing its wake behavior.

## Reproduction and validation

From the repository root with Node 24 and frontend dependencies:

```sh
node frontend/scripts/audit-scene-work.mjs --output scene-work.json
node frontend/scripts/audit-render-counters.mjs --output render-counters.json
```

The browser audit requires a separately installed Playwright and Chromium. Its
header documents optional module/executable paths and browser arguments. This
run used Chromium 158.0.8127.0 with SwiftShader. It does not require commercial
models or a live server and must not be presented as a phone graphics benchmark.

The scene audit was repaired to follow `LiveGarage`, rather than the obsolete
assumption that `FullCanvas` owns every preview. Its city callback context now
includes the actual visual identity so roads' shadow exclusion is exercised.
Neither repair changes product behavior.

Executed from `frontend`:

```sh
node --test tests/performance.test.mjs tests/city-render-budget.test.mjs \
  tests/city-render-capture-compare.test.mjs tests/capture-recording.test.mjs \
  tests/capture-controls.test.mjs
```

Result: 47 passed, zero failed, one explicitly skipped because the real Git LFS
road GLBs are unavailable locally. Tests cover statistics, invalid comparisons,
capture boundaries/export/input ownership, geometry batching, and shadow
culling. They are correctness checks, not a performance score.
