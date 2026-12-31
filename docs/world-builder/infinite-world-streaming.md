# Infinite City: continuous world streaming

## Owner direction

**Reaffirmed 13 December 2026, America/Los_Angeles.** Avensky's original
Infinite City goal is one continuous, expandable San Diego–Baja world. Author
its districts, roads, malls and interiors as reusable, independently loadable
content. Load and simulate the regions required by players and active entities,
then release unused runtime resources while preserving world state.

This is the governing direction for shared-world infrastructure and dependent
content pipelines. The total authored region must be separable from the amount
of geometry, collision, simulation and network data resident at one time.
Runtime budgets protect the active workload; a bounded legacy layout document
must not become the permanent size limit for the whole region. Hardware,
storage, population and delivery capacity still require measured limits.

An **asset instance** reuses a mesh, material or collision definition at an
independent placement. A **streamed sector** is an internal unit of one world.
Neither implies a private multiplayer room. Nearby players share the same
physical place, interaction state and published content revision. The existing
personal Garage and explicitly justified story instances keep their separate
contracts in [world design](../WORLD_DESIGN.md).

This decision starts independent streaming work now. Existing Coronado,
Bay Loop and handling gates remain prerequisites for accepting those routes;
they do not prevent isolated residency, packaging, persistence or budget work.
Road placement and the finite 23-center mall program remain owned by their
existing pipelines.

Track implementation in [issue #622](https://github.com/Avensky/Avensky/issues/622)
and the [current checkpoint](infinite-world-streaming-checkpoint.json).
The initial World Core successor to merged #520 is `pipeline/world-core-streaming`.
The [single-world staging checkpoint](single-world-staging.md) adds the owner's
road-first geography order and review workflow. IW0 shipped in #624; consult
current main and the current IW1 PR (#626 at that checkpoint) rather than
repeating the historical IW0 claim or interpreting its pre-integration receipt
as a new blocker. Native fixtures remain separate from installed-world acceptance.

## Verified starting point and the limits we are measuring

Source inspection baseline: `6030fe8220b9686df8615bfc735b6e45bc43b54f`.
These observations describe code at that revision, not a new native gameplay
run or a staging performance measurement.

| Existing path | What the source establishes | Remaining boundary |
| --- | --- | --- |
| [Block loading](../../avenlab-server/src/physics.rs) and [map validation/spawning](../../avenlab-server/src/world/block_colliders.rs) | `update_loaded_blocks_around_players` reconciles the map's fixed initial tile set and returns once `chunks_ready` is set. A non-repeating authored replacement requires one fixed `[1,1]` tile, which spawns its complete authored layout. | The method name does not establish player-centered collision activation or eviction. |
| Historical `streaming_endless_city` map | The committed [map definition](../../avenlab-server/src/assets/blocks/streaming_endless_city_colliders.json) uses a fixed `[3,3]` grid. | The name records intent; it is not proof of unbounded runtime streaming. |
| [Regional land delivery](../../avenlab-server/src/world_sessions/regional_land.rs) | Opted-in clients receive nearby surveyed terrain from the installed region. The server retains its full Rapier map. | Terrain packet reduction does not reduce authoritative collision residency. |
| [Offline sector preparation](../../scripts/prepare-unified-world-sectors.mjs) | Authored objects keep unique ownership, source identities and overlap coverage. Exports can be verified against their source. | The export explicitly remains offline preparation; it is not a replacement runtime loader. |
| [U4 contract](../REGIONAL_CONTRACT_PILOT.md), [readiness](../REGIONAL_READINESS_PILOT.md), [payload](../REGIONAL_PAYLOAD_PILOT.md) and [model](../REGIONAL_MODEL_PILOT.md) pilots | Versioned sources, shared-object ownership, verified payloads, resource leases and occupied/swept readiness holds exist for bounded pilots. | Full source snapshots and server collision remain resident. The pilots' scope and manifest limits still apply. |

### Correct the counter labels

The legacy layout contract admits **3,584 authored objects**, **20,480 authored
shape/complexity units**, and **8 MiB of serialized layout JSON**. See the
[frontend validator](../../frontend/src/worldBuilder/document/layoutDocument.ts)
and [server validator](../../avenlab-server/src/world/authored_layout.rs).
These are application guards, not an asserted maximum of the physics engine.

The shape total is not the number of live Rapier colliders. Terrain validation
counts triangle faces, while a terrain object can spawn one triangle-mesh
collider containing those faces. Decorative records and other asset families
also need their own accounting. The previously reported `20,471 / 20,480`
therefore describes historical authored-budget consumption; it must not be
presented as a current native collider count or evidence of only nine remaining
physics colliders. A fresh native measurement is still required.

Keep four budgets distinct in every receipt:

| Budget | What it measures | How it is used |
| --- | --- | --- |
| Authored source | Whole-world identities, source bytes, object records and existing complexity accounting | Inventory, migration validation and reproducibility; may grow with regional content. |
| Sector admission | Payload bytes, source complexity, model dependencies and cross-sector references | Bound validation and preparation for each independently delivered sector. |
| Active working set | Unique resident records/resources, native bodies/colliders, triangle data, CPU/GPU memory and network traffic | Govern the union needed by active players/entities, including shared dependencies and overlap during transitions. |
| Runtime performance | Server tick cost, client frame times, loading latency, stalls and cache behavior | Set measured operating targets for supported devices, populations and travel modes. |

Preserve existing guards while introducing a separately validated partitioned
format. Removing a guard from the legacy whole-layout path, increasing a cap to
hide overflow, or dividing its count by a guessed chunk count does not implement
streaming. New sector limits and active-workload budgets must be justified by
measurements and failure behavior. Previously suggested chunk sizes, distance
rings and million-object targets were proposals, not measured capabilities.

## Reuse the working foundations

Use the U4 world identity, source/revision binding, exclusive ownership and
borrowed-feature contracts. Extend
[client residency](../../frontend/src/world/regionalResidency.ts),
[production scene integration](../../frontend/src/world/RegionalWorldStream.tsx)
and [server readiness](../../avenlab-server/src/world_sessions/regional.rs)
in focused increments. Keep the existing valid legacy path available while the
new path is exercised. Do not create a parallel login, save database, regional
map identity or unrelated chunk protocol merely to demonstrate a prototype.

The offline sector exporter supplies a useful inventory and overlap check. Its
current partition is an input to measurement, not a mandatory universal grid
for terrain, city props, interiors and every travel mode. Interior floors may
need explicit vertical coverage and portals; the current horizontal coverage
must not silently stand in for a complete stacked-space contract.

### Native residency and transition contract

1. **Derive interest from authoritative entities.** Include occupied and swept
   vehicle/walker bounds, velocity and braking/turning envelopes, supported
   parked or reconnecting entities, active interactions and required moving
   systems. Preload the approach before it becomes reachable. A distant camera
   cannot release the driver's road or a passenger's support.
2. **Retain the union across players.** Each world object has one owner and stable
   identity. Multiple players or neighboring sectors borrow that same object.
   Create one active representation per identity/revision; release it only when
   no admitted interest, support or interaction still requires it.
3. **Prepare before removing support.** Verify and construct the next region,
   synchronize collision queries, then allow movement across its boundary.
   Retain the previous region through the overlap and release phase. A failed,
   corrupt or late payload must keep the same actor on supported ground with
   recoverable retry; it must not cause a void, reset, teleport or private copy.
4. **Account for geometry across boundaries.** Roads, bridges, water, barriers
   and buildings can overlap several sectors. Coverage follows their actual
   transformed bounds and declared dependencies. Test rotation, negative
   coordinates and upper/lower crossings. A bridge and the road below retain
   distinct collision and navigation identities.
5. **Separate static resources from gameplay state.** A shared collision shape
   can be immutable, but each door, breakable rail, vehicle, tenant and owned
   placement retains independent authoritative state. Persist dirty state
   before eviction and restore it before releasing an actor into that region.
6. **Budget transitions as well as steady state.** Measure the temporary union
   while old and new sectors overlap, two players diverge, or a dense interior
   loads beside a parking structure. Retention delays must be bounded and
   observable; a nominally bounded loader that retains everything is a failure.

Physics activation is distinct from visual LOD, GPU instancing and networking
interest. Reusing one palm mesh does not make all palm collision free. Hiding a
mall does not unload its colliders. Client interest filtering must not remove
server authority or another player's required world data.

The first native slice must preserve original object indexing during partial
spawning. `AuthoredLayout::spawn` currently records `object_index + 1` in body
`user_data`; filtering and reindexing the source would misattribute destruction,
surfaces and anchor support. Retain original stable IDs and source indices as
objects enter or leave the active union, then exercise the existing U4 fixture
on an authorized Rust runner before considering installed-world activation.

The opt-in regional readiness scope also carries the native collision release
identity: a SHA-256 digest of every ordered solid non-vehicle source slot,
stable object ID and collision digest. The server derives this value with the
same routine used when capturing `AuthoredCollisionIndex`; clients validate and
echo it with every readiness request, and receipts retain it. A changed release
therefore invalidates the old renderer scope and is rejected before readiness
state changes. This binds presentation admission to exact collision source
bytes without enabling production collision eviction.

### Persistence, authoring and navigation

Preserve stable world, career, object, parking, tenant, door and parcel IDs.
Version terrain, collision, navigation and model dependencies together. Resume
uses the saved location and compatible content revision to load the required
sector set before exposing movement. Reject incompatible or incomplete bundles
without overwriting the current world or save. Reconnect and server restart
must retain the same player/car and relevant changed state.

World Builder should edit bounded sectors or atomic groups of affected sectors
inside the same world. Validate ownership, dependency updates, cross-sector
joins and undo/save/reopen before publication. A full-document rewrite is not
a scalable substitute for partitioned authoring. Keep source provenance and
licensed derivative assets in the established private delivery path.

Navigation needs a lightweight regional connectivity graph with detailed lane,
parking, floor and doorway data loaded for the active route. Preserve directed
ramps, bridge/tunnel levels, closure behavior and destination anchors while
reducing detailed residency. A route to an unloaded destination can be planned;
travel still waits for its approaching physical region to be ready. Implement
this incrementally with the road/GPS owner rather than replacing its graph.

## Initial implementation sequence

| Milestone | Deliverable | Acceptance before advancing |
| --- | --- | --- |
| IW0 — Source-bound budget inventory | Reproducible whole-world, sector and multi-reader union accounting, with exact source digest and clearly unmeasured native metrics. | Counts preserve object identity, rotations and overlap; shared references are deduplicated; the report never equates authored complexity with live colliders. |
| IW1 — Native region lifecycle | An opt-in, bounded native fixture activates and releases static collision by authoritative interest using the existing readiness and ownership contracts. | Two clients together and apart; approach/cross/return; shared bridge retention; failed load and safe retry; release after the final reference; supported occupied and swept bounds; exact native counts and timing. Existing world behavior remains compatible. |
| IW2 — Partitioned world delivery | Validated authoritative sector storage, bounded source/navigation delivery and spatial client interest, with versioned editor/save migration. | A catalog larger than the legacy single-document budget is admitted sector by sector; active union stays within measured limits; sector edits, stale payload rejection, reconnect and restart preserve IDs/state. No count increase is accepted as the implementation. |
| IW3 — Reusable assets and interiors | Shared mesh/material/collision resources plus independently active mall exterior, parking, shop and floor content. | Enter and leave a measured mall/parking pilot; two players share it; doors and interactions persist after unload/reload; visual, native and saved identities agree; resource release and runtime cost are measured. |
| IW4 — Integrated acceptance | Drive the current regional route through the accepted pilot, separate and rejoin players, park, walk into the shop, leave, reconnect and return. | Exact integrated source/asset/collision/server/deployed revisions; native continuous support and state tests; actual engine captures; cold/warm and stalled delivery; measured server/client performance; supported physical-device review. |

IW0's first source slice is the
[residency budget reporter](../../scripts/report-world-residency.mjs) and its
[focused regression](../../frontend/tests/world-residency-budget.test.mjs).
Its output is an **offline source-accounting report**. It does not activate
native streaming, prove a memory saving or accept a regional destination.
Run it from the repository root:

```sh
node scripts/report-world-residency.mjs
node --test frontend/tests/world-residency-budget.test.mjs frontend/tests/unified-sector-packaging.test.mjs
```

The default uses the installed `binational_practice` source and the existing
exporter's 512 m cells. Optional `--map`, `--cell` and repeated
`--viewer NAME,X,Z,RADIUS_CELLS` inputs make a scenario reproducible. Defaults
sample the source spawn and existing Plaza Bonita anchor; those locations and
radii are accounting scenarios, not accepted streaming distances. The report
binds the source digest and code/script revisions, lists owner sectors and
deduplicated viewer unions, and leaves unmeasured native metrics null. Preserve
its declared coverage and geometry limitations when interpreting the result.

The initial program has a finite finish line: all five gates for the existing
single-world route and one measured mall/parking/interior pilot. Repeating
unchanged tests or inventing progressively larger population/object targets is
not another milestone. The mall pipeline independently retains its frozen
23-center completion contract; broader world coverage follows its own approved
scope. Neither register is expanded automatically by this infrastructure plan.

## Pipeline ownership and handoffs

| Lane | Owns for this program | Handoff |
| --- | --- | --- |
| World Core | IW0 accounting and IW1/IW2 source, native residency, readiness, streaming and persistence implementation | Exact branch/revision, lifecycle contract, test fixture and remaining native gate. Use an active successor to merged #520. |
| Independent validation | Reproduce claimed boundary, support, state and budget behavior against the same inputs | Attributable result, failure reproduction and evidence class; do not duplicate core implementation. |
| Road and GPS | Directed regional connectivity, road/bridge/tunnel coverage, elevation and route transitions | Stable transport/level IDs and cross-sector dependencies for native tests. |
| Driving and towing | Measured wheel/suspension support, vehicle and tow sweeps, recovery and approach requirements | One bounded vehicle-boundary fixture on the accepted core contract; no duplicate core implementation. |
| Urban tools | Bounded editor operations, shared placements, saved district edits and multi-sector joins | Save/reopen and undo evidence with stable world/object identities. |
| Assets and environment | Immutable resource sharing, instance preparation, LOD, loading and measured cache/resource behavior | Source-safe recipes and measured dependencies; licensed geometry stays private. |
| Malls | GE02 door/fit-out and subsequent mall, parking and floor pilot content | Exact static/moving asset revisions, occupied units, public route requirements and state tests. Independent source preparation continues while native activation is gated. |
| Integration coordinator | Current dependency order, shared milestone claims, compatibility and integrated evidence | One compact status record showing next owner and actual missing evidence. |

Keep one claimed milestone per lane with run ID, branch/worktree, exact base,
expiry, current result and next action. Check current main, active PR bases and
current checkpoints before writing; resume or defer overlapping claims. A
merged or closed PR is historical evidence, not a place to continue editing.
Read another lane's work without overwriting its branch. Each lane keeps its
existing publication, staging, asset and paused-task permissions; this document
assigns architecture and work order rather than silently lifting those holds.

Preserve required checks, use focused tests and cached builds, and fix relevant
failures. Do not rerun unchanged expensive proofs merely to keep an automation
busy. If a particular environment cannot run native or device checks, retain
that gate and advance an independent implementation or source-validation step.
Report a completed milestone, a changed actionable blocker or final acceptance.
Every receipt identifies source revision, world/content hash, test command,
environment, measured result, evidence type, remaining gate and next owner.
Staging publication, native movement, rendered captures and physical-device
measurements are separate claims.

### IW1 native reconnect timing

The opt-in U4 reconnect fixture records prepare, abort and commit durations
with live native body/collider counts. Its successor measurement runs eight
warmup steps followed by 64 timed Rapier steps on the committed five-body,
five-collider union. The receipt reports total, mean, minimum and maximum
wall-clock nanoseconds. This fixture measurement does not activate regional
collision eviction in the installed world. Allocation-backed memory remains
a separate native measurement.

At exact head `5710f0e774c6dc3d67166908a7c2049c5f472e00`, three-cities-server
job 151882352330 passed 56 regional tests with two ignored. Its U4 receipt
measured 64 warm native steps at 194,944 ns total, 3,046 ns mean, 2,923 ns
minimum and 3,246 ns maximum while retaining five bodies and five colliders.
The successor also reports a deterministic native inline-storage floor from
the same committed objects. That floor includes the set shells and live Rust
body/collider values. It excludes arena spare capacity, shared shapes and all
other transitive heap allocations, so it cannot be reported as process RSS or
the complete residency cost.

At exact head `29f401aba75149d705e676139c68c841c6cae595`, three-cities-server
job 151928786845 passed 56 regional tests with two ignored. Its receipt
reported a 3,048-byte inline floor: 168 set-shell bytes, 2,000 live-body bytes
and 880 live-collider bytes. The allocation-backed successor wraps the system
allocator only in test builds and counts requested heap bytes on the fixture
thread while one five-body, five-collider U4 union is prepared and committed.
The receipt separately reports total allocations, releases, retained requested
bytes and peak requested bytes. It excludes allocator metadata and size-class
slack, the process/thread baseline, inline Rust values, GPU memory and client
memory. Production allocation and all-spawn behavior are unchanged.

At exact head `5c0bcbdb63942bb40d17c03f0259861f7a5134ab`, the
`three-cities-server` job 151972130102 passed 58 regional tests with two
ignored. The allocation receipt for the committed five-body/five-collider U4
union reported 32,456 requested bytes allocated in 186 calls, 13,010 bytes
released, 19,446 requested bytes retained and a 20,796-byte requested peak.
Source indices `[0, 1, 3, 4, 6]` remained exact and the east reader retained
one reference to shared bridge index 6. The same invocation measured 64 warm
Rapier steps at 183,976 ns total, 2,874 ns mean, 2,516 ns minimum and 3,753 ns
maximum. These are single native CI samples for the bounded U4 fixture, not
process RSS, installed-world activation, staged multiplayer or a capacity
target for the complete region.

### IW1 opt-in model window

The first client model-residency slice uses the installed layout's original
source indices and stable placement IDs. The server emits their ordered window
at initial opt-in and on the same reliable sequence as terrain transitions.
The client validates sorted unique sources, unique model IDs, revision and
sequence before changing its active model render set. Two readers retain
independent windows, and return or reconnect restores the same source/ID
receipt rather than allocating a second world or renumbering placements.

This slice intentionally retains the complete authored source snapshot and all
authoritative collision. It bounds active model rendering only; it does not yet
claim packet-byte savings, native collision eviction, installed-room activation
or device performance. Those gates remain separate from camera distance and
from the later parts- and terrain-backed global object classes.
