# One Avensky world: San Diego–Baja consolidation (migration start)

This change records a **non-destructive migration inventory**, not a completed map merge. No runtime map IDs, player saves, world spawns, private meshes, or public world-picker options change in this PR. Machine-readable source: `frontend/src/worldBuilder/generation/unifiedWorldMigration.json`.

## Goal and first route

One persistent multiplayer world with editable/streamed districts. Current `binational_practice` is the **candidate host**, not yet proven to be the final save/persistence ID. Retain all existing maps as rollback sources until the coordinate systems, server map loading, and vehicle respawn behavior are verified.

Rebuild the Harbor Loop as **Downtown San Diego → Coronado Bay Bridge → Coronado → Silver Strand / SR-75 → Imperial Beach → I-5 → Downtown**. The Coronado Bridge is not a short local loop; use matching approach roads, elevation, lane direction and collision. Do not route cars onto the Bayshore Bikeway. If full-scale route length exceeds current editor limits, stream tiles under the same world ID rather than shrinking a cell until bridges overlap.

## Harbor capture the flag

Archive `harbor_canal_blue`, `harbor_canal_red`, and `harbor_canal_fleet` before retiring them from player selection. Rebuild a **San Diego Bay** CTF district with land-side team bases, navigable bridges and marina approaches. The ship that previously obstructed the middle must be placed in a **valid deep-water berth** outside driveable corridors and CTF lanes. Do not move any live shared-session object until validated. Preserve gameplay/team spawning and player-safe collision; verify boat-to-shore distance, ship hull waterline, bridge clearance and flag-route fairness.

## Scenic libraries

- Animated trees: reuse staging tree catalogue and Torrey pine entries; verify their referenced GLB content and LODs are reachable in production. Avoid old bare-crown placeholders.
- Rails: `highway-guardrail` currently provides independent 3.6 m breakable proxy colliders. Keep proven impact physics while fitting Road Fence Kit visuals, continuous curved joins, anchored posts and safe end terminals.
- River: `riverValley` already generates banks, water surface, roads, crossings and trees procedurally. Add terrain-matching placement, tributaries, bridges and cut/fill rather than replacing working river logic.
- River Mountain Scene: `Scene 91.blend` and foliage textures are private purchased assets. Audit/export chosen meshes to private GLBs and test collision, wind, texture integrity, LOD and instancing first. Do not commit purchased source or models publicly.
- Highland and Lake Aster: both become reachable destinations connected to the common road graph. Highland Pass 7 remains a **local structural trial**; do not promote as the production circuit without dynamic wheel-contact and rain tests.

## San Diego-inspired lake tracks

Prioritize Lake Hodges, San Vicente, Lower Otay, El Capitan, and Lake Cuyamaca; Lake Aster remains fictional. Use a reservoir's geographical setting as inspiration, but build an **engineered game circuit** with smooth spline curvature, appropriate banking, vertical easements, retained drainage and safe guardrails. Race roads are invented; do not misrepresent real reservoir access roads or water facilities as actual raceways.

## Order of operations

1. Capture immutable source map snapshots, spawn IDs and asset manifest; compare authoring and server assets.
2. Pick the authoritative single-world ID and regional coordinate projection; migrate one low-risk district as a proof.
3. Connect Downtown, Coronado, Silver Strand, Imperial Beach and I-5 into a continuous road graph.
4. Move CTF logic into a playable bay district, with stationary vessels berthed clear of gameplay lanes.
5. Connect Lake Aster and Highland; add reservoir-inspired races as district routes, not new worlds.
6. Fit rails, animated trees, River Valley and approved private River Mountain Scene models.
7. Stream sectors with shared multiplayer state; build a single-button Test Drive workflow for selected district.
8. Hide old worlds from the public picker **only after** saved content and gameplay tests pass. Archive sources rather than deleting.

## Required acceptance checks

- Vehicles can complete the Bay Loop without map changes, teleports, invisible road lips, or session restart.
- Multiplayer users see the same world, weather, flags, CTF objects, parked cars and boats.
- Vehicle spawn/respawn, fuel, tow, garages and recovery work across district boundaries.
- No vessel intersects a bridge, navigation lane, race road or capture route.
- No road shoulder/rail collision mismatch and no tyre penetration at banked transitions.
- Public source contains **no** privately licensed asset binaries or storage credentials.
- Editor offers **one world**, **district selection** and **Test Drive**; legacy prototypes remain recoverable.

## Sources inspected

- `frontend/src/store/selection/generated/maps.json`
- `frontend/src/store/selection/worldCatalog.ts` and `worldCatalogCore.ts`
- `frontend/src/worldBuilder/generation/riverValley.ts`
- `frontend/src/worldBuilder/generation/lakeAster.ts`
- `frontend/src/worldBuilder/generation/harborPieces.ts`
- `frontend/src/worldBuilder/props/stagingScenery.ts`, `torreyPines.ts`
- `frontend/src/worldBuilder/document/mapDocument.ts`

These are implementation notes and archive labels; actual backups and server-side migrations are separate verified operations.

## Regional terrain delivery trial

Use a development client with `?regionalStream=1` and join an installed
`binational_practice` room. The client asks for regional land version 1 during
snapshot negotiation. A normal URL, older peer, edited map or unsupported
survey layout uses the complete setup. A room can host both kinds of client.

The server keeps all collision and gameplay objects. It sends each opted-in
driver the terrain overlapping a 19 × 19 window of 512 m cells, initially at the
team pad. At 10 Hz it checks the authoritative car position. A cell change sends
the ordered list of visible tile IDs and only the newly required land geometry
on the reliable queue. The client swaps the land slice atomically, preserving
the full road graph, airport data, water, object order and map revision. A
missing dependency triggers recovery. A stale room or map packet is ignored.
The offline sector manifest remains a separate migration tool. Its source-file
hash is not the server's normalized map revision.

The opt-in renderer uses regional land cover and ground triangles to place
nearby shrubs. Districts in World Builder now show matching surveyed locations,
sector coordinates, ground height and cover where available. These pins have
no spawn or routing authority.

### Repeatable checks

- Run `node scripts/prepare-unified-world-sectors.mjs --check` and
  `node --test frontend/tests/unified-*.test.mjs frontend/tests/geo-coastal-scrub.test.mjs`.
- Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml -- regional_land world_resume parking_is_exclusive --nocapture`.
  With the 2,046-object source, the red team's setup measured 1,248,728 bytes
  versus 1,517,967 unfiltered. Moving its body east one cell sent 21,958 bytes.
  The test moves bodies directly and checks return ordering and peer isolation.
- Build the server and run `AVENSKY_TEST_GAME_BIN="$PWD/avenlab-server/target/debug/avenlab-server" node --test deploy/staging-access/regional-land.test.mjs`.
  Local WebSocket clients received 1,502 and 2,046 objects in the same room
  with identical collider lists. Both BRZs established four-wheel contact.
- Run `AVENSKY_TEST_GAME_BIN="$PWD/avenlab-server/target/debug/avenlab-server" node --test deploy/staging-access/regional-crossing.test.mjs`.
  Two local WebSocket drivers used normal steering, throttle and brake inputs.
  The streaming BRZ drove 98.03 m from Matadero onto the El Soler approach
  while its full-map peer drove 104.73 m on Internacional. Both clients reported
  four grounded wheels on both cars at each observation. Maximum observed
  offsets from the pilot paths were 0.19 m and 0.08 m respectively. The eastward
  crossing at x = 1,024 m added 21 tiles. The resulting 399-tile window matched
  the expected slice of the peer’s complete layout, in order. This debug run
  used automated drivers without a renderer. It does not measure real-time
  performance, mobile frame times or visual seams.

Keep this trial off by default pending high-speed returns, remote cameras,
extended flight views, reconnect at distance,
client mesh rebuild and server tick timings, and physical phone review. The
Bay Loop, garage restore and legacy map transforms remain separate work.
