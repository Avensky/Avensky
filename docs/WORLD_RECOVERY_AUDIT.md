# World loading, impact and recovery audit

## Scope and baseline

This follow-up starts from main `1dd6bd4ede8b761d0448a885aa14ff223c4ed431`
(camera placement PR #330). The reported symptom is a frozen view when a
full-speed collision disables the car. Recovery is a temporary state inside
the same world, with a working camera, rather than a new admission.

Before the candidate build, main advanced to
`2dcc1d3275728620908a40a36e8a70466360eacc` (mountain/tunnel PR #331).
That change was integrated first. The installed Harbor Gate map is unchanged;
the overlapping renderer preserves the fitted tunnel pipeline and selection.
Tunnel fitting receives its own stable visible floor/roof/wall subset, so a
guardrail impact cannot refit unrelated tunnels or discard their resources.

Main subsequently advanced to `f0037b7bde11e99344d59009f8d33ec026532e35`
(landscape weather PR #332). The release integrates that change too, including
the live-wind flag on the retained pine subgroup. The controlled comparison
below uses the frozen `2dcc1d3` candidate; a separate weather compatibility build
uses `f0037b7` plus this patch and preserves both upstream changes.

The release base then advanced to `ecd725fd89044f67c713df625cefab464db90637`
(radio PR #333). Those disjoint files were fast-forwarded without rewriting the
radio change. Its new top-lane ambient captions yield while a recovery banner
is visible, then return; conversations retain their existing visibility.
This small CSS integration was verified in Chromium at 844 × 390. The separate
cold first-recovery check uses this latest base, rather than relabeling the
earlier compiled bundles as a newer revision.

The audit separates three mechanisms:

- **Camera/input ownership:** the old camera action and controller path required
  `canDrive()`, which correctly rejects a defeated vehicle. The seated camera
  stayed attached to the stationary car, and the recovery UI showed only a number.
- **Impact rendering work:** changing destroyed IDs filtered the entire authored
  object array. The resulting arrays rebuilt generic instance batches and
  reuploaded unrelated groups. A changed instance count recreated the mesh.
- **Session/loading:** the existing defeat packet retains its player, room,
  vehicle body and driver appearance. It does not itself reset the socket,
  world entry, canvas, roster or local character. Missing-body recovery and
  actual transport loss remain distinct paths.

## Temporary recovery presentation

While the connected local vehicle is defeated, an in-memory camera owner uses
an exterior orbit around the existing interpolated wreck. Drag rotates;
pinch or scroll zooms. On a controller, the right stick rotates and LB/RB zoom.
The Camera button, C/F6 and View recenter that orbit. Vehicle and combat input
remain released. Menus, typing and focused diagnostics own input while open.

The previous camera mode returns only when the same vehicle's server health
explicitly becomes alive. A zero countdown, missing packet or missing health
does not grant recovery. Player, vehicle, room, account/career, walking and
connection changes invalidate the old return view. No saved camera profile or
world admission is written by this state.

During incomplete same-session packets, driving remains blocked and ordinary
camera shortcuts cannot fall through to another mode. The orbit's controller,
target, viewpoint and last confirmed sinking policy survive those gaps.
Controller driving requires the normal neutral/re-engagement handoff after
confirmed recovery; an accelerator held throughout defeat does not restart it.

The perspective camera, vehicle, world and windshield owners remain in place.
The windshield is hidden outside the seat. The HUD retains its mounted control
family through the exterior handoff, hides driving controls, and shows a small
recovery countdown and orbit hint. A recovered packet cannot briefly mount a
legacy wheel before the native cockpit's next projected frame. The countdown
also remains available when optional instruments are hidden. Chat and navigation
already in the ordinary HUD can remain visible. A native-cockpit recovery does
not create the floating minimap, radio or climate widgets at impact; existing
Mission Log access stays mounted.

### Delayed vehicle updates

The recovery camera can still orbit when the last vehicle update ages past
500 ms. Previously the HUD removed the entire banner at that boundary. During
a confirmed local defeat, the banner now keeps the orbit and zoom hints and
shows “Waiting for an update”. Only fresh packets can display seconds, revival
progress or the safe-spawn state. A packet with nine seconds left resumes at
nine. The client never advances the timer or grants a respawn on its own.

The existing shared freshness deadline tracks the player, room, vehicle, match
and defeat count. The delayed hint requires the attached recovery camera.
A stale first packet cannot establish a defeat for the hint. Disconnecting,
leaving the room, hiding the HUD or receiving a healthy vehicle clears it.
The recovery HUD regression covers both sides of the deadline and a 2.5 s gap.

The browser audit now records WebGL lines alongside triangles. Watch both
counts when the replay omits road models and uses wireframe surfaces. Compare
like-for-like asset sets and camera positions before attributing a slow frame
to the vehicle.

## Incremental scenery destruction

`AuthoredWorld` now supplies the stable installed object list and destroyed IDs
separately. Generic shape batches retain their authored instance slots. Only the
changed object's matrices collapse; repair restores exact canonical matrices.
Geometry, materials, color data and conservative bounds are retained. A fully
hidden batch stops drawing. Unchanged water, scenery, light and model groups
keep their input arrays. Real authored edits still rebuild the appropriate data.

### Reproducible operation counts

The same headless React Three Fiber/Three fixture renders installed Harbor Gate
in geometry mode and destroys `harbor-38`. Private model loaders and cosmetic
debris are omitted to isolate the authored batches.

| Operation | Baseline | Updated |
| --- | ---: | ---: |
| Matrix writes, including constructor initialization | 2,270 | 1 |
| Instanced mesh disposals | 1 | 0 |
| Main box batch | Replaced: 1,134 → 1,133 slots | Same mesh and buffer: 1,134 slots |
| Unchanged four-slot deck batch | Uploaded again | Unchanged |
| Changed-slot matrix upload | Rebuilt buffer | 16 floats / 64 bytes |

These are operation counts, not a phone FPS claim. Single-run headless commit
timings were 125.75 ms and 5.03 ms; host scheduling and omitted renderers make
those unsuitable as device speedup figures.

The regression uses the installed `WebGLAttributes` implementation with CPU-backed
GL calls. It proves that the initial full upload clears its pending range,
destruction and repair upload one slot, unchanged health sends no upload, and a
same-size authored edit plus destruction retains a complete upload. Raycasting,
exact transforms, colors, bounds, resource ownership and editor behavior are
checked separately.

Keeping canonical matrices costs about 64 bytes per generic instance plus ID
indexing. Hidden instances retain vertex slots until the authored batch changes.
This bounded cost avoids reconstructing the batch at impact; it is not a general
LOD, draw-call reduction or deferred world-compaction system.

### Fitted Harbor rail destruction

With a local fence kit installed, a broken panel previously left the fitted
object list. The new list length forced React Three Fiber to replace the
instanced mesh and rewrite the transforms for every surviving segment.
The fitted batch now keeps stable slots and uses the same visibility updates
as the generic shapes. A damaged panel retains its original ID and position.
Repair restores its transform. World Builder edits still rebuild the affected
batch, including full uploads when a neighbor moves while a panel is hidden.

The baseline at `b7062c8` used the installed Harbor Gate straight rails and
stand-in fence geometry. The regression in `authored-world-destruction.test.mjs`
exercises the live snapshot path, with Three's attribute uploads recorded by a
CPU-backed GL fixture. The counts include constructor initialization.

| One fitted panel | Previous behavior | Stable slots |
| --- | ---: | ---: |
| Matrix writes on impact | 2,206 | 1 |
| Instanced mesh disposals on impact | 1 | 0 |
| Matrix bytes submitted on impact | 70,592 | 64 |
| Matrix writes on repair | 2,208 | 1 |
| Matrix bytes submitted on repair | 70,656 | 64 |

The test checks the nonzero slot for `harbor-40-4`, all 1,104 original
transforms on repair and no upload for unrelated damage. The canonical matrix
copy costs 69 KiB for this batch, plus the index of panel IDs. A collapsed
segment keeps its vertex slots while other segments are visible.
The ordinary browser replay has no local fence kit, so this measurement
cannot explain the long presentation intervals in that replay or predict
a frame rate on a phone.

### Building proxy transitions

The separate cold first-recovery run exposed another batch-reconstruction path.
One building's 15 parts crossed the existing 160 m near-tier boundary as the
confirmed body moved 23 m and the recovery camera pulled outside. The far and
near proxy lists changed from 509/100 visible parts to 494/115. Both proxy meshes
were recreated, adding 1,218 matrix writes and 609 color writes to the four
guardrail matrix writes. The scene and connection remained alive throughout.

Both proxy tiers now use the same stable canonical building-part list and hide
only the IDs assigned to the other tier. The real close facade model, grouping,
asset loading, 160/180 m hysteresis and 0.25-second distance sampling are unchanged.
An unavailable facade asset can retain an empty fallback tier for its next LOD
transition; available assets and the editor preserve their original empty-tier
behavior.

An actual React Three Fiber regression at the recorded camera positions verifies
the same 509/100 to 494/115 visible parts, with 30 matrix writes, no color writes,
and no mesh, geometry or material disposal. Both 609-slot proxy buffers survive.
The tests also cover empty-to-populated-to-empty fallback transitions, selection,
exact restored transforms and colors, and available-asset empty-tier behavior.

In the missing-facade fixture, this retains 1,218 proxy slots instead of 609
populated slots. The source-derived additional capacity is 46,284 bytes of
matrix/color attributes and 77,952 bytes of canonical-matrix copies: about
121.3 KiB of CPU typed arrays and 45.2 KiB of corresponding GPU attribute capacity.
ID maps, sets and graphics-driver overhead are additional and unmeasured. Hidden
degenerate instances still consume vertex processing, and conservative bounds can
reduce culling. This trades retained capacity for less transition-time allocation
and upload work; it does not establish a phone GPU or FPS improvement.

## Browser evidence and limitations

The opt-in `--death-audit` mode in `frontend/scripts/audit-world-entry.mjs` records
render and animation-frame heartbeats, long tasks, asset requests, scene/camera/
roster/avatar identities, instance writes and actual transport state. It includes
simultaneous guardrail destruction and defeat, real orbit gestures, moving
confirmed snapshots, zero-timer waiting, repeated recovery and separate socket
loss. Build source hashes and compiled output hashes preserve baseline provenance.

The first baseline run captured the fatal impact: it remained connected, with the
same scene, camera, roster and avatar, while a 4,392-slot scenery batch was replaced
with a 4,388-slot batch. Other authored batch matrix versions also advanced.
Chromium then exited without a JavaScript error or page-crash event. A second
baseline run exited at the entry-ready screenshot before any collision. These
process exits cannot be attributed to the reported death issue. Partial reports
are retained, and later diagnostics record process exits and checkpoint before
each interaction.

A later run with screenshot capture disabled completed all 17 checkpoints,
three zero-timer/confirmed-recovery cycles, mouse and touch drag, explicit socket
loss/reconnect and a world remount. There were no JavaScript errors or page-crash
events. The old camera stayed in first person and its camera action was disabled,
as expected for the baseline. The fatal-impact phase retained every world,
camera, roster, driver and avatar identity, stayed connected, showed no world
loading cover and fetched no new assets. It performed 9,477 matrix writes and
5,089 color writes across the authored batches. Chromium's maximum sampled RSS
was 1,184,496 KiB. Its process termination during intentional cleanup is separate
from runtime failure.

Software rendering also produced an unrelated cold pre-impact frame of about
53.8 seconds. That makes operation counts and ownership checks the defensible
comparison, rather than interpreting the recorded render durations as phone
performance or attributing every observed stall to death.

### Controlled rendered candidate

The `2dcc1d3` candidate completed all 17 checkpoints with zero contract deviations
and all three confirmed recoveries restoring first person. Real mouse and CDP
touch gestures moved the recovery orbit without driving input. Explicit socket
loss remained a separate path, and fresh world admission started in first person.
There were no uncaught JavaScript errors, page crashes, WebGL context losses or
unexpected browser exits during the completed run.

The simultaneous fatal hit and four-part `harbor-38` destruction produced:

| Rendered authored-batch operation | Baseline `1dd6bd4` | Candidate on `2dcc1d3` |
| --- | ---: | ---: |
| Matrix writes | 9,477 | 4 |
| Color writes | 5,089 | 0 |
| Replaced instanced meshes | 1 | 0 |
| Total authored instance slots | 5,093 → 5,089 | 5,093 retained |
| Existing authored mesh/geometry identities retained | 6 of 7 | 7 of 7 |

Map, BRZ and hero content hashes match. This counts instanced matrix/color work,
not all world CPU/GPU work. In particular, PR #332's new shore spray uses point
buffer attributes, outside this counter's scope. The weather compatibility run
includes its ordinary rendering without attributing its cost to the rail fix.

Two warm phone-viewport review screenshots were captured after the measured
trace. They show the compact recovery presentation and restored cockpit. Optional
road GLBs are absent from this bounded fixture and appear as blue collision
fallback lines; these images do not establish finished scenery quality. The
controlled candidate encountered 15 contained optional-scenery misses compared
with 14 in the baseline, because exterior orbit requested another scenery LOD.

The `f0037b7` compatibility run also passed all 17 checkpoints and three recovery
cycles. Its measured recovery phases retained scene, roster, driver and avatar
identities for 111 frames, with no cover/disconnected frames or new resource
requests. It again recorded four matrix writes, no color writes, and all seven
mesh/geometry identities. The corrected mobile review captured both states with
the touch hint. Its first attempt completed the main audit but failed an optional
review assertion: this standalone fixture omits `App`'s device-activity tracker,
so desktop Chromium did not change its fallback hint on a touch event. Mobile
user-agent emulation in the isolated review phase corrected the fixture context;
production code and the frozen bundle were unchanged for that rerun.

These three comparison runs visit Chase before the measured fatal impact.
Their zero-new-resource result therefore describes an exterior view already
visited; it does not prove cold first-use shader or LOD performance. The
`--cold-recovery-only` path separately starts from a fresh page directly in first
person, skips the injected chunk failure and all warm diagnostics, and defeats
the vehicle before the first exterior view.

The browser fixture uses controlled JSON transport, the installed BRZ/Vesper,
software rendering and a reduced private-asset scene. This separates presentation
evidence from a real server collision, full private scenery, production audio,
physical phone GPU behavior and authenticated staging play.

### Cold first recovery on the release base

The paired cold runs use `ecd725f` plus the recovery changes, before and after
the building-proxy optimization. Only `HarborStructures.tsx` and `LayoutMeshes.tsx`
differ between their frozen compiled-input receipts. The installed map, BRZ and
hero hashes match, and all 1,387 compiled inputs in the final run match the
submitted checkout. Each run starts a new Chromium process and page directly
in first person. Browser/OS disk caches and software-driver caches are not purged.

The before run completed all eight state captures and gestures but **failed**
the unchanged all-authored-batches-stable assertion because its two proxy meshes
were replaced. The after run passes that assertion and the full cold-recovery
contract: all 93 pre-impact rendered frames are first person; all 63 recovery
frames retain world/roster/driver/avatar identities without a loading cover or
disconnect; real mouse and touch orbit work; a zero timer stays in recovery;
confirmed alive returns to first person. No uncaught JavaScript error or app
crash occurred, and no new resource requests were observed after impact.

| Cold impact operation | Before proxy fix | After proxy fix |
| --- | ---: | ---: |
| Total authored matrix writes | 1,222 | 34 |
| Total authored color writes | 609 | 0 |
| Replaced instanced meshes | 2 | 0 |
| Existing mesh/geometry identities retained | 5 of 7 | 7 of 7 |
| Total authored slots retained after impact | 5,093 | 5,702 |

The final 34 writes consist of four guardrail matrices plus 15 hidden far-tier
and 15 restored near-tier building matrices. Both proxy tiers now retain their
609-slot buffers. Where both proxy batches draw, the browser's submitted triangle
count rises by 7,308; hidden collapsed triangles still reach vertex processing.

**The cold timing did not improve in these single software-rendered runs.** The
first complete post-impact frame took 1,809.1 ms before and 1,941.2 ms after; the
maximum measured render took 1,363.5 ms and 1,840.6 ms respectively. These results
prove reduced reconstruction and stable ownership, not lower first-exterior
latency, faster phone rendering or a resolved physical-device freeze. First-use
render/driver work remains a target for hardware profiling.

The public [measurement receipt](evidence/world-recovery-audit.json) includes the
frozen source/output/report hashes, differences, parity checks and limits for
the warm comparison, weather compatibility run and both cold runs. It contains
no commercial asset bytes or private download credentials.

## Verification record

Local checks passed on the integrated candidate:

| Check | Result |
| --- | --- |
| Actual R3F camera runtime and recovery session tests | 36 passed, including dry/underwater packet gaps, input ownership, saved view and disconnect |
| Actual keyboard/controller input tests | 14 passed, including fresh accelerator input during incomplete recovery packets |
| Authored destruction, fitted tunnel parity and native cockpit HUD tests | 41 passed, including delayed projection reattachment; latest authored/proxy suite separately passes all 8 tests |
| Game boundary, menu routing, pose import and driving essentials | 21 passed |
| Health visibility/settings tests | 7 passed |
| Changed TypeScript source and preview lint | 18 files, zero errors or warnings; final proxy refinement also passed focused lint |
| Full staging build on the `2dcc1d3` integration | Passed, including TypeScript; no raw GLBs in the bundle |
| Latest `ecd725f` integration build | TypeScript and all 2,025 module transforms completed; process exited 137 during chunk rendering, so this local attempt is not a full-build pass |
| Weather integration (`f0037b7`) | Full TypeScript check, renderer lint and 10 authored/weather tests passed |
| `ecd725f` radio/recovery overlap | Chromium verifies ambient captions yield only while recovery is visible |
| Cold first-recovery browser audit | 8 state captures passed, real mouse/touch orbit, 34 matrix / 0 color writes, all 7 meshes retained |
| Working and staged whitespace checks | Passed |

The earlier health-HUD, recovery-action, destroyed-ID and world-layout tests
also passed. An older health-visibility assertion expected a fatal-hit flash;
the existing production code already suppresses that flash during recovery.
That assertion now matches the intended behavior; the final visibility/settings
run passed. Separate nonfatal damage-flash coverage remains intact.

Executed commands (from `frontend`, except the staging build at repository root):

```bash
node --test --test-concurrency=1 \
  tests/recovery-camera.test.mjs tests/driving-camera-runtime.test.mjs
node --test tests/driving-essentials-input.test.mjs
node --test --test-concurrency=1 \
  tests/authored-world-destruction.test.mjs \
  tests/world-fence-placement.test.mjs tests/world-cockpit-controls.test.mjs
node --test --test-concurrency=1 \
  tests/game-boundary.test.mjs tests/menu-routing.test.mjs \
  tests/pose-pack-import.test.mjs tests/driving-essentials.test.mjs
node --test --test-concurrency=1 \
  tests/health-visibility.test.mjs tests/world-cockpit-controls.test.mjs

RAYON_NUM_THREADS=2 NODE_OPTIONS=--max-old-space-size=1280 \
  npm --prefix frontend run build -- --mode staging \
  --outDir /tmp/world-recovery-staging-build
```

The successful `2dcc1d3` build took 79.37 seconds with a maximum sampled
child-process RSS of 1,652,716 KiB. One earlier build process was killed while
type-checking; a 768 MiB retry hit Node's heap limit. The subsequent 1,280 MiB run
passed. The latest-base 1,280 MiB attempt completed TypeScript and all 2,025
module transforms, then exited 137 while rendering chunks after 65.45 seconds,
with a maximum child-process RSS of 1,480,812 KiB. The resource-constrained local
build failures are separate from game runtime evidence. The existing large-chunk
advisory remains.

The full local staging build above precedes PR #332; the weather integration
has its own TypeScript check and fresh rendered-audit bundle. Repository CI must
also build the exact submitted source before the PR is merged.

### Reproduce the rendered comparison

Use installed, licensed BRZ and Vesper GLBs, Chromium and Playwright. Keep outputs
outside the checkout. For the baseline, use an isolated checkout of `1dd6bd4`
with this change's `frontend/previews/world-entry-audit.tsx` and
`frontend/scripts/audit-world-entry.mjs` copied into it. Leave production runtime
source at the baseline revision. Install that checkout's locked dependencies.

Build once, then verify the frozen output receipt when measuring the baseline:

```bash
node frontend/scripts/audit-world-entry.mjs \
  --brz "$BRZ_GLB" --hero "$VESPER_GLB" --chromium "$CHROMIUM_BIN" \
  --output /tmp/world-death-orbit-baseline --build-only
node frontend/scripts/audit-world-entry.mjs \
  --brz "$BRZ_GLB" --hero "$VESPER_GLB" --chromium "$CHROMIUM_BIN" \
  --output /tmp/world-death-orbit-baseline --reuse-build --pinned-build \
  --asset-delay 1800 --dpr .5 --sync-gpu --death-audit \
  --observe-death-orbit --no-screenshots
```

Run the candidate from its own checkout and output directory. Omit
`--observe-death-orbit` so missing orbit/stable-batch behavior fails the audit.
Omit `--pinned-build` so source hashes must match the current checkout. The
optional `--review-captures` takes warm phone screenshots only after the measured
trace is frozen; screenshot work is excluded from the timing comparison.

Both measurement runs use two build workers, a 512 MiB runner heap, DPR 0.5,
the same delayed assets and synchronous GPU probing. A successful but superseded
deployment workflow is not publication evidence: release verification requires
the `staging-published` receipt for the actual merged commit.

For cold first recovery, build the candidate into a fresh output directory, then
run the same frozen build without any exterior-camera warm-up:

```bash
RAYON_NUM_THREADS=2 NODE_OPTIONS=--max-old-space-size=512 \
  node frontend/scripts/audit-world-entry.mjs \
  --brz "$BRZ_GLB" --hero "$VESPER_GLB" --chromium "$CHROMIUM_BIN" \
  --output /tmp/world-death-orbit-cold-after --build-only
NODE_OPTIONS=--max-old-space-size=512 \
  node frontend/scripts/audit-world-entry.mjs \
  --brz "$BRZ_GLB" --hero "$VESPER_GLB" --chromium "$CHROMIUM_BIN" \
  --output /tmp/world-death-orbit-cold-after --reuse-build \
  --asset-delay 1800 --dpr .5 --sync-gpu --death-audit \
  --cold-recovery-only --no-screenshots
```

## Remaining audits

Cosmetic debris is bounded to 16 pieces and 3.4 seconds; first-use geometry,
material or shader work may still be worth measuring on hardware. The server's
safe-return placement repeats candidate construction on blocked-pad retries;
its cost has not been established as the reported freeze. Neither observation
justifies a speculative rewrite or a claim that the physical-device crash is fixed.
The cold exterior frame remained slow in this software-rendered comparison
after the batch changes. The follow-up [first exterior-frame audit](WORLD_RECOVERY_FIRST_FRAME_AUDIT.md)
attributes the blocking work to six first-use main-canvas programs for the
existing driver's head materials and documents their selected preparation
under the entry cover. Its source receipts and browser measurements are
separate from the historical runs above. Physical-phone and authenticated
wall-impact validation with the full installed scene remain outstanding.
