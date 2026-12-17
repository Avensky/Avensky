# HUD, input and layout work audit — 2026-12-02

## Result

The ordinary driving and walking HUDs already avoid most pose-only React work. The confirmed remaining opportunity is the open Actions/Comms overlay: **120 pose-only snapshots caused 120 React commits even when its visible text did not change**, including the direct Comms entry where contextual vehicle actions are not displayed. This is a work-count finding, not a measured frame-rate or CPU bottleneck.

No gameplay, input, layout, quest, authority or production React source was changed by this audit. The deliverables are this report, the reproducible [audit harness](../../../../frontend/scripts/audit-hud-work.mjs) and its [JSON evidence](hud-work.json).

## Baseline and reproduction

- Baseline commit: `049b04e67c25b0d481d6ec82c236ff9f674ff96f`, branch `audit/performance-december-02`.
- Runtime: Node `24.22.3`, React `19.2.3`, Vite `7.2.5`, JSDOM `30.1.3`.
- The JSON records the commit, runtime versions, harness SHA-256 and nine relevant source SHA-256 values. Those hashes distinguish this result from a later changed implementation.

From `frontend/`, using the repository's installed dependencies:

```sh
node scripts/audit-hud-work.mjs --output ../docs/performance/audits/2026-12-02/hud-work.json
node --test tests/network-view-groups.test.mjs tests/hud-performance.test.mjs tests/independent-hud.test.mjs
```

The harness mounts the actual `DrivingOverlay`, `TacticalLifecycle` and `TacticalWheel`, rather than replacement widgets. Each scenario sends 120 separately flushed snapshots with six newly allocated vehicle entities. The pose case changes positions while keeping speed, RPM, health, identity, room, quest state and menu capability stable. The telemetry case also changes speed and RPM. Walking additionally replaces the local on-foot actor pose. Initial mounting and layout work are excluded from the counts.

Display intervals advance at logical packet cadences of 30 and 60 Hz. The harness checks the latest source tick, the source's `HUD_UPDATE_HZ` quota, sampler release when the driving HUD is absent, the actual mounted Actions/Comms page, and unchanged nonempty menu content. The accepted First Delivery remains at `collect`, the balance stays at 0 AvenBits, and no Uri loan is created. It never imports `WorldContents` or mounts a world canvas.

**Measurement limits:** this is development React through Vite's SSR module loader, not the client React Compiler transform. JSDOM geometry and `ResizeObserver` are mocked; geometry counts are application read requests, not native reflow costs. Only window intervals advance logically; `performance.now()` freshness and timeouts still use the real clock. Thus four logical seconds are not four measured seconds of WebSocket delivery. The fixture measures React subtree commits and store/layout work counts, not browser paint, memory, network decoding, component execution time, GPU cost, FPS or a physical phone/controller. Whole-subtree commits can include ancillary widget changes; they are not individual component render counts.

## Measured counts

Each row contains 120 snapshots. The 30 Hz column advances four logical seconds; the 60 Hz column advances two. All twelve snapshot scenarios recorded **zero geometry reads, zero new resize targets and zero scheduled layout-frame callbacks after setup** under the mocked layout conditions.

| Actual mounted surface / update | React commits, 30 Hz cadence | React commits, 60 Hz cadence | Telemetry writes, 30 / 60 Hz | Interpretation |
| --- | ---: | ---: | ---: | --- |
| Visible driving HUD, positions only | 1 | 1 | 80 / 40 | Position sampling continues, but nearly all displayed HUD state stays quiet. |
| Visible driving HUD, positions + speed/RPM | 82 | 41 | 80 / 40 | Changing instruments update at the display sampler's quota, with ancillary subtree commits included. |
| Hidden HUD, positions only | 0 | 0 | 0 / 0 | Camera, Actions and direct Comms fallback do not keep the driving sampler alive. |
| Walking HUD, vehicle and on-foot poses | 0 | 0 | 0 / 0 | Stable nearby-target/action labels do not rerender for actor movement alone. |
| Actions root, positions only | 120 | 120 | 0 / 0 | One subtree commit per packet; visible menu content stays unchanged. |
| Direct Comms root, positions only | 120 | 120 | 0 / 0 | Same packet-driven work, although vehicle action tiles are not shown. |

A separate actual touch-stick interaction sent 120 pointer moves: **120 React commits and 120 geometry reads**. This is local gesture work, not network-driven HUD work. No claim is made about the event rate of a particular touchscreen.

## Confirmed opportunities

### 1. Scope contextual action projection to the page that needs it

[`TacticalWheel.tsx:107–139`](../../../../frontend/src/ui/Tactical/TacticalWheel.tsx#L107-L139) subscribes to the complete motion snapshot and complete hub, transition, quest and Uri stores in `useContextActions()`. `TacticalWheel` calls that hook unconditionally, including its Comms and map pages. The hook deliberately uses `"use no memo"` because its adapters read stores imperatively; previous compiler caching could otherwise leave availability stale.

The 120-for-120 unchanged-menu commits are therefore a confirmed subscription footprint. The most contained follow-up is to put the action projection in an Actions-only child while retaining the session lifecycle above all pages. Then evaluate a stable semantic projection for the Actions page itself. Speed crossing the leave-car threshold, nearby target identity, quest generation, ownership, camera scope, room/map revision and career changes must still update immediately.

Do not remove the compiler opt-out or throttle the freshness guards merely to lower this count. Activation must continue validating the original session and pressed action identity. A follow-up should repeat this work-count fixture, run the existing `context-actions-*.test.mjs` suites, and verify speed/target/scope changes in a client-transformed browser build before making a performance claim. Real browser profiling is still needed to rank this work against scene and physics costs.

### 2. Consider touch-stick geometry reuse only if a device trace warrants it

[`HubHud.tsx:24–53`](../../../../frontend/src/game/hub/HubHud.tsx#L24-L53) reads the stick's bounds and creates a new offset state for every pointer move. The fixture confirms one geometry request and one local commit for each of the 120 moves. This identifies the work accurately, but does not establish that it is expensive on a device.

If a touch trace shows material cost, a later change could reuse bounds during an owned gesture and update them on relevant resize/layout changes, or coalesce visual thumb updates. It must preserve input delivery, pointer ownership, cancellation, orientation changes and release behavior. That optimization was not made here.

## Existing protections verified

The three focused suites above passed **18 tests, zero failures**. Their assertions provide useful positive evidence:

| Protection | Confirmed assertion | Source |
| --- | --- | --- |
| Separated network readers | 600 physics snapshots, 200 debug updates and four ping updates notify connection/motion/diagnostic views 0 / 600 / 204 times respectively. Stale debug updates are ignored. | [network-view-groups.test.mjs:5](../../../../frontend/tests/network-view-groups.test.mjs#L5) |
| Stable held input | After initialization, 600 identical held gamepad polls rebuild zero input packets; device priority, release, menu brake and reset behavior remain asserted. This is packet-building work, not a claim about transport send cadence. | [network-view-groups.test.mjs:49](../../../../frontend/tests/network-view-groups.test.mjs#L49) |
| Stable teammate presentation | 100 position/unshown-stat updates preserve squad row identities and portrait elements without extra profiled squad commits; live menus defer cold portrait bakes. | [hud-performance.test.mjs:32](../../../../frontend/tests/hud-performance.test.mjs#L32) |
| Layout observation isolation | 100 text replacements cause no extra HUD-tree scans, observer reconnects or layout passes; actual element additions/removals still trigger the required measurement. | [hud-performance.test.mjs:87](../../../../frontend/tests/hud-performance.test.mjs#L87) |
| Independent climate display | Drivetrain telemetry changes do not commit the climate strip; ambient temperature changes still reach it. | [independent-hud.test.mjs:70](../../../../frontend/tests/independent-hud.test.mjs#L70) |

These results match the source design:

- [`networkViews.ts:6–76`](../../../../frontend/src/store/session/networkViews.ts#L6-L76) shares one upstream listener per active view group, caches projections, and detaches when its last listener leaves. Scalar selectors can remain stable even while the motion group receives each packet.
- [`networkStore.ts:347`](../../../../frontend/src/store/session/networkStore.ts#L347) caches an entity index per snapshot using a `WeakMap`. Repeated `getMe()` calls are not separate linear entity scans.
- [`vehicleTelemetryStore.ts:209–266`](../../../../frontend/src/store/telemetry/vehicleTelemetryStore.ts#L209-L266) samples at the declared 20 Hz display quota, writes only when a projected value changes, and releases the timer with its final owner. The harness observed exactly 80 or 40 writes over the corresponding logical intervals.
- [`DrivingEssentials.tsx:19–34`](../../../../frontend/src/ui/DrivingEssentials.tsx#L19-L34) uses scalar connection/capability selectors. Its [rail layout helper](../../../../frontend/src/ui/drivingEssentialsLayout.ts#L5) responds to layout observations, not motion packets.
- [`UtilityDock.tsx:19–90`](../../../../frontend/src/ui/hud/UtilityDock.tsx#L19-L90) measures the actual upper and physical-control exclusions through [`observeHudLayout`](../../../../frontend/src/ui/hud/observeHudLayout.ts#L4). That helper coalesces measurements into a frame and ignores text-only child replacements. The audit found no packet-driven layout churn in this path.

The direct Comms launcher and persistent Camera/Actions controls therefore do not justify a general HUD rewrite. Keep these existing ownership and layout boundaries, and investigate the isolated open-menu projection first if browser traces show it matters.
