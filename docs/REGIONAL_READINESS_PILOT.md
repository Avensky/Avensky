# U4 regional readiness pilot

This increment makes the two-sector [regional contract fixture](REGIONAL_CONTRACT_PILOT.md) exercise a live geometry lifecycle. The client prepares nearby primitive sectors, observes a completed world draw, and reports readiness for its admitted room and map revision. The authoritative server keeps the same car or walking actor on supported ground until the required sectors are ready.

The original v1 path described here derives geometry from the **already admitted full snapshot**. The subsequent [remote payload pilot](REGIONAL_PAYLOAD_PILOT.md) adds v2 sector downloads, byte/semantic verification, a bounded persistent cache and fetched-record rendering while preserving this readiness protocol. Both paths retain the full source snapshot and full server collision. Existing maps without `regional_manifest` retain their current rendering and movement paths.

## Runtime behavior

| Boundary | Implemented behavior |
| --- | --- |
| Source | Verify the full source fingerprint once per mounted scope, then each sector's owned and borrowed source inputs before preparation completes. Keep the full source snapshot for navigation and revision checks. |
| Work budget | Two concurrent preparation jobs by default, six-second preparation timeout and three attempts with bounded backoff. A cancelled job retains its slot until it settles. Explicit Retry restarts failed preparation in the same admitted world. |
| Preload | Actor position and bounded velocity prediction request intersected sectors ahead of travel. Server-required sectors take priority. Camera movement alone cannot release the actor's support. |
| Rendering | Mount a deduplicated union of prepared objects. Only the current scene, renderer and active camera drawing to the canvas can mark the committed object set ready. Reflection targets and frame callbacks without a draw cannot acknowledge it. |
| Shared objects | The bridge keeps one object identity and one mounted geometry while either retained sector refers to it. |
| Release | Keep accepted, pending and uncertain readiness resources mounted. An acknowledged removal plus the retention interval permits the departing geometry to unmount and dispose. |
| Server authority | Full collision stays in the existing Rapier world. Check swept chassis and wheel extent before and after integration, including reverse, sideways velocity and external pushes. Hold horizontal motion without replacing the body; allow vertical suspension settling. |
| Walking | Check the swept capsule for movement and fall recovery. Keep the parked car and airborne recovery location in the required set. |
| Failure | A failed adjoining sector holds that player while other ready players continue. A compact Retry preserves the room and body. Initial entry keeps the existing 45-second recovery deadline. |
| Lifetime | Renderer suspension withdraws readiness. Reconnects and map replacement use a fresh server epoch; old callbacks and receipts cannot restore an earlier ready set. |

The full source has eight fixture objects. Its west resident union has five, both sectors have eight, and the east union has four. These are deterministic fixture counts, **not a measured memory or frame-time budget** for the eventual city.

Finite sector coverage is also a world boundary. If every required sector is ready but the swept footprint would leave the authored coverage, the server holds at that boundary; reporting all sectors ready does not authorize driving through a gap or outside the fixture.

## Readiness exchange

The server sends a separate `regional_state` after the map snapshot. It is per connection, never part of the cached shared map packet. State contains:

```ts
{
  type: "regional_state",
  world_id: number,
  map_revision: string,
  source_hash: string,
  collision_index_digest: string,
  epoch: string,
  accepted_seq: number,
  ready: string[],
  required: string[],
  held: boolean
}
```

The client replaces its ready set with:

```ts
{
  type: "regional_ready",
  world_id, map_revision, source_hash, collision_index_digest, epoch,
  seq: number,
  ready: [{ id: string, source_hash: string }],
  suspended?: boolean
}
```

Sequences are positive JavaScript-safe integers that increase within the server epoch. At most 64 distinct known sectors may be advertised. Room, revision, manifest hash, epoch and each sector input hash must match. The socket determines the actor; the request cannot grant readiness to another player.

`regional_receipt` carries the current state plus `request_epoch`, `seq`, `ok` and an optional rejection message. The client accepts only the exact pending scope and sequence and verifies that a successful receipt agrees with the requested replacement. Its single request owner makes at most three attempts with an eight-second acknowledgment timeout per attempt. A missing receipt never authorizes geometry disposal.

Ordinary release cannot remove accepted sectors still required by occupied or swept support. A valid explicit `suspended: true` request must have `ready: []`; it withdraws the renderer's claim even at the occupied location and holds the same body there. Spawn itself does not wait for rendering: the admitted body exists and settles while presentation is prepared.

Readiness is an authenticated client's presentation claim. Source validation and server movement constraints do not constitute independent GPU attestation.

## Focused acceptance

Run frontend commands from `frontend` so the Vite-based fixtures resolve their source imports:

```sh
node ../scripts/build-regional-contract.mjs --check
node --test tests/regional-*.test.mjs
```

Set `CHROME_BIN` to a working Chrome/Chromium executable when the default executable is unavailable or its launcher is broken. The local WebGL run used `CHROME_BIN=/tmp/chromium`. The helper skips only when no candidate Chrome path exists; a candidate that cannot launch fails the check.

From the repository root:

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml regional
cargo build --locked --manifest-path avenlab-server/Cargo.toml
AVENSKY_TEST_GAME_BIN="$PWD/avenlab-server/target/debug/avenlab-server" \
  node --test deploy/staging-access/regional-readiness.test.mjs
```

The existing `World Builder placement` job runs these regional tests, reuses its release server build for the socket drive, and retains the existing Three Cities route checks.

| Evidence | What it establishes | Limit |
| --- | --- | --- |
| Residency controller regressions | Bounded preparation, current-draw tokens, west→both→east object union, acknowledged release, cancelled late work, timeout and retry, repeated traversal | Pure lifecycle tests do not prove a rendered frame. |
| Production React scene integration | Real `AuthoredWorld`→`LayoutInstances`→`TerrainSurface` ownership, stable bridge geometry, actual geometry disposal, no-draw/offscreen denial, suspension and stale epoch rejection | The test renderer controls draw completion; this is structural evidence. |
| Chromium WebGL smoke | The production canvas observer runs after a real primitive draw, ignores the offscreen target, preserves the prior callback, and releases the geometry allocation | SwiftShader is software rendering, not phone GPU or frame-time evidence. The test skips explicitly when no candidate Chrome path is found. |
| Rust regional regressions | Scope/hash/sequence rejection, full swept support, independent clients, walking recovery, body-preserving resume and legacy behavior | Simulation checks do not prove client geometry residency. |
| Two authenticated live clients | One BRZ is held before its full footprint reaches an unready sector while the peer crosses; all sampled tires retain support; stale updates reject; valid retry crosses; reconnect preserves the body with a fresh epoch; reverse returns across the seam | The clients deliberately control readiness at the socket. No rendered or phone claim, water crossing, or driven upper bridge is implied. |

### Local milestone result

The 28 regional frontend tests passed, including the real Chromium/SwiftShader draw and disposal smoke. The existing world-entry readiness checks, ten required menu/pose smoke checks, TypeScript and changed-file ESLint also passed. The nine new Rust readiness regressions passed after independent review corrected fall recovery and intermediate held-rotation coverage.

The authenticated two-client drive passed against the normal debug server build in 47.3 seconds. The west-only car remained held for 371 simulation ticks while its peer advanced 42.19692 m. Its furthest sampled chassis/wheel footprint stayed at X = −0.03662 m, west of the seam. Both clients observed four grounded wheels; valid retry crossed east, reconnect reported `PRESERVED` with a new epoch, and the real cockpit Reverse command returned the same car west. These values describe this fixture run, not a performance target.

The admitted fixture revision was `665f4870a448df03ecbf1472da3fedb61ce67fd5fd19091c424ec6c991d64ebc`, with source hash `fdbcc837ae81a8487a4fe5042ff4027db677f892859c379ba9398286846e3460`. The fixture itself is unchanged from the source-contract milestone.

## Remaining pipeline

1. The [remote payload pilot](REGIONAL_PAYLOAD_PILOT.md) now delivers independently cached primitive sector bytes and exercises real HTTP delay/failure. General external-model bundles, snapshot reduction and collision residency remain open.
2. Extend the primitive contract to selected measured external models, then author a small real coastal district with stable geography and anchors.
3. Prove boat, aircraft, towing, passenger and moving-deck transitions with their own occupied/support envelopes.
4. Add durable saved-location migration and authoritative parcel permissions; source lock metadata is not a player ownership system.
5. Record physical-phone portrait/landscape entry, controller travel, frame times, memory and transition visibility on staging. Keep those device gates open until measured.

Implementation: [residency controller](../frontend/src/world/regionalResidency.ts), [production scene adapter](../frontend/src/world/RegionalWorldStream.tsx), [transport](../frontend/src/net/regionalStreamClient.ts), [server readiness](../avenlab-server/src/world_sessions/regional.rs), and [live two-client fixture](../deploy/staging-access/regional-readiness.test.mjs).
