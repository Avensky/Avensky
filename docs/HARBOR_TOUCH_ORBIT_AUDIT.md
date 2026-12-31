# Harbor touch-to-orbit audit

Does the first horizontal drag rotate the camera when the Harbor BRZ switches from cockpit to recovery view? The browser replay tests a drag started at defeat and a fresh drag started at the first interactive exterior render. For each, it records whether a complete gesture turned the camera and how long the first changed image took to reach each observable stage.

## Run the comparison

Run the **World recovery cold-frame audit** workflow on the revision under test. Its optional `production_ref` accepts a full commit SHA for verifying production inputs. The touch step uses four fresh browser processes in the order `impact-1`, `exterior-1`, `exterior-2`, `impact-2`. Every process uses the same BRZ and seated driver, clear weather, loaded Harbor roads, 844 × 390 CSS viewport and renderer pixel ratio of 0.5 in headless Chromium with SwiftShader. Each process repeats the gesture on the settled wreck and on a healthy exterior camera at the same car position.

For a local run, install the dependencies and fetch the models listed in the workflow. From the repository root, use a new output directory for each process. Keep the other settings identical and add `--touch-on-first-exterior` for the exterior arm.

```sh
node frontend/scripts/audit-world-entry.mjs \
  --death-audit --cold-recovery-only --road-models --touch-orbit \
  --brz frontend/public/models/vehicles/land/sports-cars/brz/model.glb \
  --hero frontend/public/models/characters/villagers/villager-female/villager-female.portrait.glb \
  --playwright-module "$AUDIT_PLAYWRIGHT_MODULE" --chromium "$AUDIT_CHROMIUM" \
  --output "$AUDIT_OUTPUT" --dpr 0.5 --asset-delay 1800 --no-screenshots
```

| Trial label | What the trial tests |
| --- | --- |
| `touch-first-impact` | The next browser command after the fixture delivers the fatal impact starts contact. Compare `impactToDownMs`, `downOrbitEnabled` and the recorded frames to see when the pointer actually reached the game. |
| `touch-first-ready-exterior` | The probe waits for the first uncovered, connected exterior render with the recovery orbit enabled. The next command starts a new contact. This measures a player starting a drag once the view can accept it. |
| `touch-settled-wreck` | After the game’s recenter action, a stationary no-input sample establishes the wreck’s resting camera bearing. The same drag tests recovery controls after the transition. |
| `touch-healthy-exterior` | After safe spawn, the fixture restores the car to the wreck’s position and selects the exterior chase camera. Its own no-input sample and drag establish the healthy comparison. |

Chromium sends a trusted, single-finger touch 96 CSS pixels to the right over bare canvas. The runner holds contact for five game renders after the move, releases, then records two more. A response requires a main exterior render showing more than 0.5° of horizontal orbit in the expected direction relative to the stationary control. The horizontal criterion excludes the automatic vertical movement as the camera leaves the cockpit.

## Read the report

Open `touch-orbit.json` in each `world-recovery-touch-*` artifact directory. Inspect `trials[].status` before comparing any milliseconds. `responded` means a complete gesture produced a qualifying render. `no-rendered-response` means the swipe arrived and no qualifying render appeared in the observation window. `incomplete-delivery` means Chromium did not deliver a complete uncanceled swipe. A trial with directional movement before touch is marked `unattributable-pre-move-motion`. Count each outcome separately. Keep missing timings empty. If the run itself fails, `touch-orbit-partial.json` preserves the captures available at failure.

| Field | Clock boundary |
| --- | --- |
| `firstMoveToCameraChangeMs` | First delivered move to the first qualifying observed camera change. `firstChangeSource` identifies the orbit-change event or camera-matrix update. |
| `firstMoveToRenderStartMs` / `firstMoveToRenderEndMs` | First delivered move to the start / CPU completion of the first changed main render. `firstMoveToRenderFrames` gives the corresponding render count. |
| `firstDownToRenderStartMs` | Delivered finger-down to that same render. This includes the wait for the first move. |
| `presentation.cases[].moveToBrowserPresentationMs` | First move to Chromium presentation feedback for the same animation frame. A value requires `matched-browser-frame`. Any other status explains the missing measurement. |

Compare each cold gesture with its own settled-wreck and healthy gestures, then compare repeats at the same starting point. Preserve individual timings and presentation-match counts. These runs measure the page and browser on a software renderer. Measuring fingertip movement to illuminated pixels on a phone requires a recording of the fingertip and physical display together.

## Where Chromium delivers the move

The dedicated input run follows the first move upstream from the page marker into Chromium’s native touch-event trace. Use the same command and fixture as above, with `--input-latency` and the impact start. The default launch shares Chromium processes for the historical replay. Add `--touch-multiprocess` for Chromium’s ordinary process layout. The hosted trace uses six fresh processes at the same resolution. It runs single process, multiprocess and alternate-gesture multiprocess in sequence and then in reverse order. For the alternate gesture, set `AUDIT_CHROMIUM_REAL` to the real Chromium executable and pass `frontend/scripts/chromium-input-route.sh` as the executable alongside `--touch-multiprocess --input-route-challenge`. The wrapper enables Chromium’s SyntheticPointerActions feature while preserving Playwright’s existing flags. The hosted workflow also retains the lighter touch recordings for comparison.

Each standard-route process measures the cold, settled-wreck and healthy swipes, then repeats the native input sequence on a plain foreground canvas after unloading the world. The alternate-route processes measure the two wreck swipes. These use the same scene, input sequence and camera behavior up to the end of that comparison. The canvas measures the input path with the game absent. Check the recorded process inventory, viewport, drawing buffer and completed touch before comparing timings.

In each `touch-orbit.json`, `presentation.inputLatency` records how much of the move interval Chromium can attribute to a matching native event. `presentation.inputWorkload` reports the named tasks and scene renders that overlapped that interval. Read the two together. A move can wait for the next frame while the renderer main thread is free. A GPU-process task can also wait on the driver. Its elapsed wall time and measured thread CPU time answer different questions. Times on separate threads can overlap and should never be added. Preserve ambiguous matches and unavailable measurements when reporting results.

Chromium’s standard DevTools web-touch path constructs the timestamped event, requests a compositor visual-state update and resolves its target before forwarding it. A unique named request and reply containing the forwarding call let the report time this part of injection. The alternate DevTools path queues a synthetic pointer action, which can receive its native timestamp later. Use both the host move-command round trip and the native stages when comparing routes. Neither clock starts at a human fingertip. [Chromium input handler](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/content/browser/devtools/protocol/input_handler.cc)

## Follow the first changed render through Chromium

The dedicated comparison runs six fresh multiprocess browsers in mirrored order. Two runs use Chromium tracing alone, two add a WebGL observer around the first main render after the trusted move, and two use that observer with a one-time drain immediately before the render. Each browser uses the same build, impact, 96 CSS-pixel swipe, recentered wreck and healthy exterior. Each trace-only run also measures the empty-canvas input control. The game runs asynchronously at DPR 0.5. The observer and the blocking diagnostic are opt-in preview scripts.

Use the ordinary input-delivery command above with `--touch-multiprocess --input-latency`. For the trace-only pair add `--frame-pipeline-only`. For the observer pair add `--frame-delivery`. For the drain pair add both `--frame-delivery` and `--frame-backlog-drain`. Pass the resulting six `touch-orbit.json` paths in trace, observer, drain, drain, observer, trace order to `node frontend/scripts/compare-changed-frames.mjs`. The workflow includes the individual reports and writes the comparison to its job summary.

- **Camera and compositor.** The signed camera displacement against the stationary control selects the first changed main render. Its render mark identifies the Chromium animation frame. The trace joins the animation frame’s presentation ID to a compositor reporter using the renderer process, begin-frame source and sequence, and the exact endpoint of the presentation stage. A second join follows the main frame that contained the game render, through its commit and activation, and checks whether it reached the very same submission and presentation endpoint. Multiple reporters can share the begin-frame ID. Report receipt, draw and feedback separately and retain missing boundaries. A partial reporter can present while some requested updates are outstanding. [Chromium stage definitions](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/cc/metrics/compositor_frame_reporter.h)
- **WebGL service.** In the trace-only runs, the render start and return marks bound renderer-side command submissions. Matching the flush flow and WebGL command-buffer offsets to service-side events measures how long recorded submissions waited to reach command processing. The report counts earlier batches on that same WebGL handler that reached the service during the first changed batch’s wait. Exact earlier render start and return marks attribute a subset to preceding game frames. It also reports the elapsed time the receiving thread spent making a graphics context current during the wait.
- **Graphics execution.** The observer inserts WebGL2 fences around the matching render and reads an elapsed-time query when available and free of disjoint events. Polls use zero timeout. A signal is observed on the page’s next available polling turn, which can be substantially later than completion. The timer covers the bracketed work on this WebGL context.
- **Earlier queued work.** The diagnostic calls `finish()`, checks the entry fence and uses one synchronous default-framebuffer pixel read when necessary. The report retains the full cost inside the original render-to-feedback interval. A verified readback establishes a synchronization point for that framebuffer. The compositor and display can have additional work in flight.

The browser feedback and GPU intervals can overlap. Browser feedback identifies a compositor presentation in hosted Chromium with SwiftShader. A hardware display and a camera would be needed to measure physical finger-to-pixel latency.

## Limit older frames during the first turn

The in-flight frame comparison asks whether keeping one outstanding main scene submission makes the camera turn visible sooner and whether the player can still follow a continuous drag. It uses six fresh multiprocess Chromium browsers in this order: plain, observe, limit, limit, observe, plain. All six share the same compiled game, vehicle, driver, roads, viewport and touch coordinates.

Add `--frame-pipeline-only --frame-limit <mode>` to the rich multiprocess touch replay above. In `plain` mode the preview records attempted and submitted scenes. In `observe` mode the preview also inserts a WebGL2 fence after an eligible exterior main scene, flushes commands and checks the preceding fence with zero timeout. In `limit` mode it withholds ordinary exterior submissions while that fence is pending. The next admitted frame uses the current camera. Simulation and input continue. Cockpit frames and independent offscreen render calls bypass the gate. Scene, camera, view-mode and defeat transitions admit a frame immediately. After one second with a pending fence the preview resumes ordinary rendering until that fence signals. The report records these fallback periods and any graphics API failure.

The individual swipes measure the first post-impact turn, the settled wreck and the healthy exterior. Read command round trip, native event generation to presentation, delivered move to presentation and render to presentation together. A delay before the game receives the move still matters to the player. The continuous wreck and healthy trials send 12 moves over the same 96 CSS-pixel path on a host-clock schedule. Their three-second windows count distinct camera positions with matching browser presentation evidence, and include the beginning and end of the window when computing the longest pause. The reports also record the input Chromium delivered, movement angle, simulation progress and missing presentation feedback.

Run `node frontend/scripts/compare-frame-limit.mjs` with the six `touch-orbit.json` paths in the order above. The dedicated **Harbor in-flight frame comparison** workflow writes the table and retains the individual receipts. Compare each limited run with both its plain and observer controls. A shorter render-to-presentation interval can coexist with a later first visible turn or longer pauses during motion.

An earlier six-browser comparison also gated cockpit frames and disabled the limiter for the renderer after its first stale fence. Both limited replays skipped one submission, then hit the safety timeout during cockpit entry before the crash. Those swipes exercised the fallback path. [Original comparison and receipts](https://github.com/Avensky/Avensky/actions/runs/47466634151)

## Which draw releases the first swipe

Run the **Harbor first-swipe visual-state audit** workflow to compare two times to issue the same trusted horizontal gesture. The impact arm sends the touch immediately after the destructive snapshot call returns. The ready arm waits for the first interactive exterior render before sending it. Both record when the browser actually delivers the contact, whether orbit is enabled, and when the first changed main frame reaches browser presentation. Each fresh browser repeats the same swipe on the settled wreck. The workflow runs both anchors on Chromium’s default DevTools touch route and its synthetic pointer route, then repeats the four cells in reverse order.

For a local replay, add `--visual-state-audit` to the multiprocess `--input-latency` touch command. Add `--touch-on-first-exterior` for the ready arm. For the synthetic route, use the Chromium launcher and `--input-route-challenge` described above. All four combinations use the same compositor trace categories.

Compare the host move-command-to-presentation bounds alongside the time from the destructive snapshot to the presented turn. The first captures delays inside the injection route even when Chromium timestamps an event late. The second includes any wait to start the gesture and the acknowledgment of the initial contact. The host clock is calibrated against the same page before and after both gestures. The report preserves ambiguous clock offsets and missing originating-frame feedback.

For the default route, inspect the named visual-state reply that encloses forwarding of the matched native move. The trace attempts to follow its exact message flow back to the renderer and identify the compositor action that sent it. Read the reported attribution status for each gesture. A reply alone does not identify a draw, and a draw sending a reply can precede the frame that shows the changed camera. Trace outputs exported by the workflow contain measurements and source receipts.

## Draw deadlines after frame activation

The **Harbor activated frame draw audit** follows the renderer frame that releases Chromium’s default emulated touch. It runs four fresh browsers in the order impact, exterior ready, exterior ready, impact. Each process also measures the settled wreck. Locally, add `--draw-scheduler-audit` to the multiprocess `--visual-state-audit` command. Add `--touch-on-first-exterior` for the two ready trials.

The measurement starts at activation of the identified source tree and ends when its releasing draw starts. It follows earlier submissions on that renderer’s compositor thread and checks whether an acknowledgment cleared the outstanding submission before the draw. Read the time with a previous frame outstanding alongside the observed renderer begin frames, deadlines, draw decisions and recorded skip reasons. A span with a pending submission can include time before the next renderer opportunity. Chromium’s explicit skip reason and the draw decision at an actual deadline provide stronger evidence about that opportunity.

When the renderer callback is inside an identifiable acknowledgment message, the trace follows the message ID back to its sender. The report records whether the send fell within a display draw or surface aggregation and separates transmission time from the time the earlier frame spent downstream.

The report retains the host move and full impact-to-camera-presentation intervals. Missing frame identities, incomplete queue intervals and ambiguous deadline observations stay labeled. Counts of begin-frame sequence increments alone cannot establish how many renderer deadlines fired or how many images the player saw.

## Replay on an accelerated Chromium host

From the repository root on a GPU-equipped host, use the same models, browser and Playwright module as the software run. Point `AUDIT_OUTPUT` at a new directory outside the checkout. This example selects the original on-screen needle gauges in the integrated BRZ and measures the confirmed return to the cockpit.

```sh
node frontend/scripts/audit-world-entry.mjs \
  --gpu-backend hardware --original-hud-respawn --death-audit --cold-recovery-only --road-models \
  --touch-orbit --input-latency --touch-multiprocess --frame-pipeline-only \
  --brz "$BRZ_GLB" --hero "$VESPER_GLB" --playwright-module "$AUDIT_PLAYWRIGHT_MODULE" \
  --chromium "$AUDIT_CHROMIUM" --output "$AUDIT_OUTPUT" --dpr 0.5 --asset-delay 1800 --no-screenshots
```

Read `environment.gpu` in `report.json`. When Chromium explicitly reports WebGL or WebGL 2 disabled or unavailable at startup, hardware mode records that status and exits before loading the game. Missing or inconclusive startup data allows the game to load.

At cockpit readiness, before the fatal snapshot, hardware mode checks the gameplay canvas's unmasked WebGL renderer and Chromium's GPU-process GL renderer. Both must identify hardware, and Chromium must report accelerated WebGL and GPU compositing, for `hardwareVerified` to be true. A missing, masked, virtual or software renderer on either side disqualifies the capture. Use a current fixture build for hardware mode. Older pinned fixtures without a gameplay context accessor report an unknown renderer.

The default remains SwiftShader. For a paired software capture, repeat the command in a fresh output directory with `--gpu-backend swiftshader`. Both modes use a headless browser and record Chromium presentation feedback. Physical display timing requires a separate measurement.

## Read the original needle HUD respawn capture

With `--original-hud-respawn`, open `deathAudit.originalHudRespawn` in `report.json`. Check `status`, `drivingNeedlesVerified`, `restoredNeedlesVerified` and each endpoint’s status. The HUD samples record the original speed, RPM, fuel and coolant needle transforms, their effective CSS opacities and whether the dashboard intersects the viewport.

| Endpoint | Qualifying main-scene render |
|---|---|
| `seat` | The connected, uncovered, drivable BRZ is back at the safe spawn using the original scene and camera. Its eye is within 3 cm of the occupied seat sampled before impact. |
| `seatAndMirror` | The seated frame completed one center-mirror render into the previously warmed texture and drew the mirror face. |
| `seatMirrorAndNeedleDom` | The same seated and refreshed-mirror frame also sampled all four visible original SVG needles in the DOM. |

The clock begins at controlled socket delivery. Eight consecutive main-scene submissions are recorded. Each measured display endpoint requires the render mark, unique Chromium animation-frame feedback and its originating compositor frame. If the earliest qualifying submission has missing or shared feedback, its time stays empty. A later verified observation has its own render number and time. Browser feedback timestamps the scene frame. The separate DOM readings describe needle styles and visibility at submission. Physical pixel appearance requires an optical measurement.

The `previousWreck` record follows the last completed exterior submission before the respawn packet. Its signed return, submission and presentation offsets use the same socket-receipt zero as the seated frames. A positive presentation offset means Chromium reported the old wreck frame after the new spawn arrived. An absent marker, intervening render or ambiguous compositor identity leaves these offsets empty.

### Follow the restored frame into the display swap

Add `--respawn-swap-trace` to the original-HUD command above for a detailed recording. The same flag works with either GPU backend. Choose a fresh output directory with space for the native event stream. Chromium collects additional GPU and compositor events, so compare timings from runs that use the same capture mode.

Read `deathAudit.respawnSwapTrace` in `report.json`. The capture receipt includes a relative NDJSON path, byte count, event count, and SHA-256 digest. Keep the raw trace with the report for offline review. A partial capture can help diagnose an interrupted run. A complete trace and a resolved frame are separate outcomes.

The analysis selects the earliest seated game render with the warmed mirror redrawn and the four original needles visible in the DOM. It reconstructs that render's browser presentation and compositor frame from the trace. The receipt, surface aggregation, swap send, GPU post, finish, and acknowledgment must form a linked sequence before it reports a queue duration.

| Report field | Measurement |
|---|---|
| `snapshotToFeedbackMs` | Confirmed spawn packet to Chromium presentation feedback for that frame. |
| `drawToFeedbackMs` | Browser display draw to presentation feedback. |
| `swapQueueMs` | Display's swap request to the start of the GPU thread task that performed it. |
| `queuedContextActivation` | Overlap of recorded EGL context activation calls with that queue interval on the target GPU thread. |
| `preSwapContextActivation` | Recorded context activation between the task starting and calling the underlying swap API. |
| `dependency` | The synchronization release that made the task runnable, plus the original command and issuing frame when their identities can be followed. |

Context activation wall time includes waits. CPU time covers only the calling thread and only complete events with thread-clock timestamps. Compare `wholeThreadCpuMs` with its `wholeTimedWallMs` coverage. A backend can omit EGL events or use a different graphics API. In that case, the corresponding times are null. A matched queue can still have an unresolved producer. A release identifies the last dependency proven by the trace. Work queued before it can account for elapsed time.

### Locate time after Chromium posts the restored frame

Run the same original-HUD swap replay twice in fresh browser processes. Use `--respawn-swap-trace` for the first run and add `--respawn-gl-calls` for the second. Give each run its own output directory and use the same production inputs, Chromium binary, GPU backend and viewport. The second run enables Chromium's GPU service tracing. Recording individual driver calls adds overhead. Evaluate the frame identity, cockpit, mirror, and eight HUD observations in each run.

`analysis.postSubmit` joins the selected GPU thread's post-submit and finish events with the exact native swap call and the independently matched browser feedback timestamp. It reports when the swap call returned, time within the call, time from its return to completion, and any observed native pixel readback during the measured interval. A synchronous read can wait for previously submitted rendering work. Its wall duration alone cannot identify time spent copying pixels. Thread CPU covers the calling thread.

`analysis.peerPostToFinish` compares the selected swap with other uniquely linked swaps on the same Viz and GPU threads during the capture. The counts distinguish qualifying swaps from excluded sends. Multiple surfaces can share those threads. The selected cockpit has a separate game-frame identity. The median, 90th percentile and maximum describe the qualifying comparison swaps.

Keep the hardware-verification receipt with each result. The endpoint is Chromium's presentation feedback timestamp. Headless software rendering and physical display timing need separate observations.
