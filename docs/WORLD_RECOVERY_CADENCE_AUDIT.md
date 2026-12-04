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

Use a fresh output directory and browser process for each variant. Add `--sync-gpu` for the finish control, `--sync-gpu --gl-attribution` for the GL observer control, or `--sync-gpu --native-cadence-trace` for browser-native event timing. The workflow demonstrates byte-for-byte bundle reuse and invocation of `frontend/scripts/compare-recovery-cadence.mjs`. For a newer production baseline, use its full commit as `--verify-production-ref`. The local build checked all 1,401 compiled nonharness inputs against the revision above.

## Scope of the result

The comparison uses an 844 × 390 CSS viewport, a 422 × 195 drawing buffer, a deterministic clear forecast and simulated transport. The living exterior uses the saved wreck body pose and the game’s ordinary chase camera. The results include actual camera displacement and view angle, which can differ between living and defeated states. Only the three stationary wreck windows provide the same view for the rasterization control. Missing decorative and road GLBs use the fixture’s normal fallbacks. SwiftShader runs graphics in software. Physical-device frame pacing, compositor presentation times and the cost of individual Harbor materials require separate measurements.
