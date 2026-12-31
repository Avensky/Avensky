# Harbor frame cadence during defeat

A BRZ hits the Harbor rail, the camera leaves the cockpit, the player orbits the wreck, and the server fixture confirms a safe spawn. This audit measures the interval between actual browser animation callbacks throughout that sequence. It follows the [weather first-use audit](WEATHER_FIRST_USE_AUDIT.md) on production revision `9fc959c44f640dd3346bd67e18d657a2e8894c3b`.

## Why measure outside the scene callback?

In the [preceding Chromium 151 captures](https://github.com/Avensky/Avensky/actions/runs/47301664616), the three replays had median browser animation timestamp gaps of about 600–633 ms during defeat. The independent page heartbeat advanced once per sampled scene frame. The median share of each interval from the end of one scene callback to the next browser animation timestamp was 96–97%. The healthy cockpit was also slow. A 12 ms scene callback therefore gave an incomplete picture of responsiveness.

## Measurements

The fixture mounts the production game with the real BRZ, driver and Harbor layout. It drives a controlled local transport and records the first fatal transition separately from the steady windows. Each steady window contains 13 consecutive rendered frames and 12 complete intervals. The runner waits for real scene completions, with no full scene-state reads during the measured intervals. Four disjoint measurements account for elapsed time between successive entries to the game’s native animation callback.

| Interval | Boundaries |
| --- | --- |
| Before the main renderer | Native callback entry to the start of the main `WebGLRenderer.render` |
| Main renderer | Entry to return of that render, including nested work inside the call |
| After the main renderer | Renderer return to native callback return |
| Between callbacks | Native callback return to entry of the next game callback |

The report also records when the next callback was requested, browser frame timestamps, R3F subscriber work, transport callbacks, page visibility, long tasks and Chromium main-thread counters. These timings can overlap. For example, subscriber work can include an offscreen mirror render. Adding those counters to the four disjoint intervals would double-count work.

The wreck control measures normal rendering, enables WebGL2 `RASTERIZER_DISCARD`, then restores normal rendering, all within one living scene. The simulation, input, render submissions and camera continue during the control. Suppressing rasterization removes the visible image and can change how the driver processes queued work. It answers whether downstream graphics work contributes to the delay. It does not measure an individual material, thermal behavior or a shippable quality setting.

## Hosted comparison on Chromium 151

The [dedicated GitHub run](https://github.com/Avensky/Avensky/actions/runs/47377143422) completed the four fresh cadence replays and three existing recovery/weather replays. The [raw reports and comparison](https://github.com/Avensky/Avensky/actions/runs/47377143422/artifacts/15863738136) identify the exact head, Chromium 151.0.7922.34 and the 422 × 195 drawing buffer. All four cadence processes retained every measured frame, verified both orbit gestures and recovered without an application error or browser crash.

| Median browser interval | Ordinary WebGL | With explicit finish | With finish and GL observer |
| --- | ---: | ---: | ---: |
| Healthy driving cockpit | 1,094 ms | 1,089 ms | 1,094 ms |
| Stationary wreck, normal rendering | 691 ms | 685 ms | 689 ms |
| Same wreck, rasterization disabled | 102 ms | 103 ms | 101 ms |
| Same wreck, normal rendering restored | 685 ms | 685 ms | 685 ms |
| Restored cockpit | 1,101 ms | 1,100 ms | 1,100 ms |
| Living exterior at the wreck location | 720 ms | 719 ms | 727 ms |

Across the three untraced processes, suppressing rasterization shortened the wreck’s median interval by about 85%. Each measured wreck checkpoint retained its camera pose, 372 submitted draws and 370,678 triangles. In the ordinary run, 97.8% of elapsed wreck time fell after the game’s callback had returned and before the next one began. The main renderer took 13.9 ms at the median and the R3F subscribers took 1.0 ms. The first fatal transition was measured separately. Its next callback arrived 1,078.6 ms after the fatal phase marker and its first exterior render took 40.4 ms.

In the separate native-traced process Chromium spent 8.859 s of a normal 8.992 s wreck window inside graphics-thread `SkiaOutputSurfaceImplOnGpu::SwapBuffers` spans. That fell to 1.262 s in the 1.334 s discard window and returned to 8.830 s in the 8.961 s restored window. The 12 wholly contained normal swaps spanned 8.175 s with 6.7 ms of CPU time on the calling thread. The delay is sensitive to producing the image in this software renderer and surfaces as a wait during presentation. These captures cannot attribute those milliseconds to one draw, shader or hardware device. The local Chromium 158 result below shows why this distinction matters.

## Quiet windows on Chromium 158

One complete local process used ordinary asynchronous WebGL submission with the per-draw observer off. The browser, scene, camera and transport were recorded throughout. Medians below use the nearest-rank rule on 12 complete intervals per row. The final column uses total time across the 12 intervals.

| View and control | Frame interval p50 | Main renderer p50 | Share of elapsed time between callbacks |
| --- | ---: | ---: | ---: |
| Healthy driving cockpit | 1,710 ms | 19 ms | 98.6% |
| Stationary wreck, normal rendering | 1,536 ms | 38 ms | 96.9% |
| Same wreck, rasterization disabled | 2,082 ms | 33 ms | 97.8% |
| Same wreck, normal rendering restored | 301 ms | 23 ms | 91.1% |
| Restored cockpit at safe spawn | 1,389 ms | 25 ms | 98.6% |
| Living exterior at the wreck location | 2,344 ms | 25 ms | 98.3% |

The three stationary wreck windows submitted 372 draws and 370,678 triangles per checkpoint with identical camera position and direction. Disabling rasterization gave the longest median of the three. Normal rendering after the switch was also much faster than the first normal window, so rendering order or changing driver state matters in this sample. The living exterior had the same car and camera position as the wreck, and its chase camera looked 12.27° higher. It submitted 373 draws and 370,690 triangles. The healthy view also exhibited long gaps.

At first impact, 2,334.5 ms elapsed between the fatal phase marker and the next game animation callback. The first exterior renderer call took 115.5 ms and completed 2,466.6 ms after the marker. During the steady wreck window, the next callback was already requested, the browser heartbeat advanced once per interval, and a median of 15 synthetic transport callbacks ran between frames. All 72 measured intervals were retained, the mouse and touch orbit checks passed, and the safe-spawn snapshot returned the player to the cockpit. An earlier local attempt overlapped another software-rendered browser during warm-up and hit the fixture deadline. The table uses the isolated retry.

## Native trace of the first impact

A separate Chromium 158.0.8127.0 SwiftShader run traced from immediately before applying the lethal snapshot to completion of the first fatal checkpoint. This exploratory trace used the original polling fixture, WebGL call observation, an explicit `gl.finish()` and a CPU profiler. The window includes the transition, subsequent frames and checkpoint collection. It is distinct from the quiet steady windows above.

| Recorded activity | Time in the 16.703 s impact window |
| --- | ---: |
| GPU service thread with an instrumented event active | 16.036 s |
| Renderer thread with an instrumented event active | 1.787 s |
| GPU service thread recorded with no overlapping renderer event | 14.311 s |
| GPU service thread inside `GLContextEGL::MakeCurrent` | 15.551 s |

Events crossing either marker are clipped, and overlapping events on a thread count once. The 78 complete `MakeCurrent` calls with thread-clock measurements spanned 14.373 s of wall time and consumed 67.6 ms of CPU time on that thread. That gap is consistent with waiting, descheduling or delegated graphics work. Chromium can record a long graphics call even when its calling thread uses little CPU. The trace cannot identify elapsed hardware GPU time or a particular material.

## Reproduce the dedicated comparison

Run the **World recovery cold-frame audit** workflow manually, or open a pull request that changes the cadence probe, analysis, tests or workflow. It builds once and reuses those bytes in four fresh Chromium processes. The first three compare ordinary submission, explicit GPU finish, and finish plus per-draw GL observation. A fourth process collects the native Chromium trace so tracing overhead stays out of the first three. The job summary contains the comparison, and the workflow artifact includes `world-recovery-cadence-comparison.json` and each process’s `cadence.json` and `report.json`.

For one local run, use the installed complete BRZ model and adjacent near/medium LODs, the Vesper portrait GLB, the locked frontend dependencies, and the Playwright installation that owns your Chromium executable. Set the five paths below for your machine. The output directory must be outside the checkout.

```bash
node frontend/scripts/audit-world-entry.mjs \
  --brz "$BRZ_GLB" --hero "$VESPER_GLB" \
  --playwright-module "$PLAYWRIGHT_MODULE" --chromium "$CHROMIUM_BIN" \
  --output "$AUDIT_OUTPUT" --death-audit --cold-recovery-only --frame-cadence \
  --dpr .5 --asset-delay 1800 --no-screenshots \
  --verify-production-ref 9fc959c44f640dd3346bd67e18d657a2e8894c3b
```

Use a fresh output directory and browser process for each variant. Add `--sync-gpu` for the finish control, `--sync-gpu --gl-attribution` for the GL observer control, or `--sync-gpu --native-cadence-trace` for browser-native event timing. The native-only observation also measures three windows that forward, suppress, then forward WebGL geometry draws again. It counts ordinary, instanced and available multi-draw entry points and checks that clears continue. Scene rendering, buffer work and browser presentation can continue when geometry calls are suppressed. The workflow demonstrates byte-for-byte bundle reuse and invocation of `frontend/scripts/compare-recovery-cadence.mjs`. For a newer production baseline, use its full commit as `--verify-production-ref`. The local build checked all 1,401 compiled nonharness inputs against the revision above.

## Scope of the result

The comparison uses an 844 × 390 CSS viewport, a 422 × 195 drawing buffer, a deterministic clear forecast and simulated transport. The living exterior uses the saved wreck body pose and the game’s ordinary chase camera. The results include actual camera displacement and view angle, which can differ between living and defeated states. Only the three stationary wreck windows provide the same view for the rasterization control. Missing decorative and road GLBs use the fixture’s normal fallbacks. SwiftShader runs graphics in software. Physical-device frame pacing, compositor presentation times and the cost of individual Harbor materials require separate measurements.

## Harbor road streaming follow-up

Earlier recovery replays omitted the road models from the compiled release.
That exercised the missing-asset path for every street, even after the world
was ready. In a stationary Harbor chase view on `b23db4f`, 53 visible road
segments submitted 106 transparent wireframe draws. They accounted for
531,600 of 531,960 lines. Each segment drew both sides of its triangle mesh
as lines with depth testing disabled.

A local Chromium 158 SwiftShader probe held the healthy BRZ, camera, clear
weather and scene fixed at Harbor entry. It suppressed one draw group at a
time and used a one-pixel readback after each main render to include pending
graphics work. The first sample after each switch was excluded. These are
medians of five render-plus-readback measurements per group.

| Draws omitted | Calls | Lines | Wall time |
| --- | ---: | ---: | ---: |
| None, opening control | 384 | 531,960 | 1,826 ms |
| Wireframe roads | 278 | 360 | 323 ms |
| Coastal water | 383 | 531,960 | 1,356 ms |
| Sky | 383 | 531,960 | 1,325 ms |
| Local vehicle | 198 | 531,960 | 1,886 ms |
| None, closing control | 384 | 531,960 | 1,997 ms |

These controls change the image. The readback can stall the browser and
includes queued work. It was used only for diagnosis. The most useful
finding is the cost of a specific asset fallback in the old test scene.
The table cannot establish the cost of a fully loaded street or predict
phone frame rates.

Live roads now use shared opaque asphalt and concrete materials on the same
filtered collision geometry until the visual model is available, including
when a request fails. The editor and explicit collision views keep their
existing visualization. The test in `frontend/tests/road-streaming-fallback.test.mjs`
exercises model transitions and switching between live and editor views.

A second pair of local processes used ordinary asynchronous submission and
kept all visible groups enabled. Each settled on the same chase camera for
19 consecutive renders with the road assets omitted. The median of 18
render-start intervals was 1,642 ms with the old fallback and 571 ms with
the solid fallback. Draw calls fell from 384 to 331, lines from 531,960 to
360, and triangles rose from 381,406 to 470,006. Both replays returned to
the cockpit with a connected, drivable vehicle. These are single runs on a
software renderer. More than 98% of each sample's elapsed time was still
between renderer return and the next render.

### Reproducing the loaded-road audit

The hosted workflow now materializes the three narrow and three wide road
LODs used by Harbor Street. For the same setup locally, materialize the six
Git LFS files under `frontend/public/models/roads/Road_Narrow_Oneway` and
`frontend/public/models/roads/Road_Wide_Twoway`. Add `--road-models` to
both the build and every replay of the command above, using the current
commit for `--verify-production-ref`. Omit the flag in a separate clean
build to exercise missing roads.

The runner checks each road against the collision catalog, registers it
in the browser release, and records its URL, byte count and digest. Reuse
rejects a different road set. The GL observer counts actual model and fallback
draws separately for each pass. The recorded exterior impact check requires
visible road model submissions and zero fallback submissions on the last
captured main pass. Early loading frames can still contain temporary surfaces.
