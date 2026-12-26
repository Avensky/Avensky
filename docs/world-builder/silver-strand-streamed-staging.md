# Silver Strand streamed staging terrain

The normal private staging regional entry for `binational_practice` loads the bundled **game-ready terrain mesh** by default. This is not an editor session, a second map, a migration of the old compressed terrain, or a production map replacement.

## Scope and provenance

- Asset: `avenlab-server/src/assets/strand-game-mesh.json`, SHA-256 `5d333d74680c6f83a9ecbd014784b0eaf4c790a654104231b30e555f9b8b4403`, 792,452 bytes.
- Source: USGS 3DEP CA_SanDiegoCo_2_D24 (13–17 November 2024). USGS [3DEP products and services](https://www.usgs.gov/3d-elevation-program/about-3dep-products-services) are available without use restrictions. The bundled file contains only processed, reviewed gameplay mesh vertices and an authored spawn/layout template. The original source rasters, raw 0.5 m windows, acquisition index and private review/archive data are not included.
- EPSG:6340, E0=484724.6151178514 m, N0=3619815.1366035114 m. Game X=E−E0, Z=N0−N, Y=NAVD88−2 m. All axes are 1 m/game unit. The vertical offset is a land-only diagnostic; it is not a registered tidal elevation.
- 351 contiguous 10×10 m windows (35,100 m²; 190×350 m bounding extent), 622 checked shared edges, 160 temporary physical perimeter edges, two fixed supported spawns.
- Native collision uses 1 m gameplay vertices in a bounded resident set; the full render document uses 2 m visual vertices. Against the finer private source lattice, maximum vertex/interpolation deviations were approximately 0.0437 m native and 0.0738 m visual. Collision claims are limited to the reviewed land component.
- Initial diagnostic supports at most two stock BRZ drivers, a 3 m/s horizontal speed cap, no hub walking, custom tuning, roads, buildings, legacy city overlays or registered water.

## Admission, test and rollback

A normal private staging Garage → Enter World join to the canonical regional entry constructs the bundled mesh, validates its pinned bytes, seams, connected component, spawn support, and collider inventory, and installs the resident collision ring. No separate terrain ZIP, storage upload or editor slot is needed. Other room modes and production keep their existing paths. A configured `AVENLAB_STAGING_STRAND_DIR` is an explicit operator override for a verified private pack; invalid override content refuses admission. Do not configure it to an empty string.

The default powered normal-room regression is no longer ignored:

```sh
cd avenlab-server
cargo test --locked regional_strand_live_normal_entry -- --nocapture
cargo test --locked regional_staging_normal_entry_installs_and_reloads_clean_strand -- --nocapture
cargo test --locked bundled_strand_rejects_mutated_revision -- --nocapture
```

With the private reviewed source pack available, run the additional equivalence test:

```sh
STRAND_TRIAL_DIR=/private/verified-strand cargo test --locked bundled_strand_matches_private_source -- --ignored --nocapture
```

Native local checks established identical composed gameplay documents (excluding source-only metadata), all 351 Rapier mesh vertex positions and triangle indices, placement, and reset pins between the private source loader and bundled derived asset. The full default normal entry test exercised both BRZ spawns, positive wheel contacts, powered resident-window crossing, braking, and invalid-override rejection.

Deploy only through the ordinary reviewed main→staging release. Check the matching frontend/server revision and native normal-room entry after publication; browser frame timing and owner driving remain separate checks. Roll back via the prior staged release if necessary; no source archive or old save migration is required. Full Silver Strand coverage, linked roads, shoreline and the Coronado Bridge / Logan Heights / Downtown migration remain separate future increments on this same frame.

## Check an admitted runtime and both homes

An authenticated tester already in the canonical staging Free Drive room can send a `regional_installation_get` social request with its current `world_id`. The reply identifies that socket’s profile and career, the main and regional room, the effective physics map revision, and the SHA-256 and loader of the collision actually loaded. A runtime without native installation evidence returns `native: null`. The action does not edit a save, assign a home, spawn a car or query another player.

For a two-home check, use two dedicated, already enrolled staging testers with different active careers. One tester must have confirmed parking at the Logan Heights home. The other needs confirmed parking at the Imperial Beach home. The check requires the residence-scoped `parking_get` capability. A legacy server, ordinary public parking, an absent residence, a blocked return or a changed native/map revision cannot satisfy it. A positive result measures permission and physical clearance at the time the server answered. It does not traverse the garage door or the circuit.

Each private cookie file contains only that tester’s existing `__Host-avensky-alpha=…` cookie. The utility opens two normal staging sessions, joins the existing server-designated regional room, requests a stock BRZ for each, waits for wheel support and queries the two properties. It makes no ownership grants, reservations, returns or placement edits. Use dedicated test accounts because ordinary game connect/disconnect semantics still apply. The summary excludes cookies, profile and career IDs.

```sh
node deploy/staging-access/regional-home-readiness.mjs \
  "$LOGAN_COOKIE_FILE" "$IB_COOKIE_FILE" "$EXPECTED_COLLISION_SHA256" "$EXPECTED_MAP_SHA256"
```

For isolated checks, use `node --test deploy/staging-access/regional-home-readiness.test.mjs`. Set `AVENSKY_TEST_GAME_BIN` to the built staging-capable server to run the signed two-tester fixture against a disposable local database. Both the existing dry-land package and an unsupported home capability correctly fail home qualification.

### Opt-in mixed-collision normal room

In an isolated private staging server, the configured regional main world can use a reviewed mixed road, terrain and residential layout. Keep the operator-selected Free Drive, both normal BRZ spawns, signed portal admission and career-scoped property checks. With no mixed provider configuration the existing Strand loader continues to own the regional room.

Set both `AVENLAB_STAGING_MIXED_DIR` and `AVENLAB_STAGING_MIXED_SHA256`. The latter is the independently approved SHA-256 of the exact `manifest.json` bytes. The directory contains these four files.

| File | Contents |
| --- | --- |
| `manifest.json` | JSON format `avensky-regional-mixed-room`, version 1, map ID `binational_practice`, AVMIX tile offsets in `frame`, and lower-case SHA-256 fields `collision_sha256`, `document_sha256` and `prefabs_sha256` |
| `collision.bin` | Reviewed AVMIX001 tile meshes and explicit cross-cell ownership dependencies |
| `world.json` | Ordinary World Builder map with the two team spawns and the installed private residential bays. Its single fixed layout has no repeating ground |
| `prefabs.json` | A private `assets` list of measured structural prefab definitions, matched to this room’s model placements by asset and source revision |

The normal room keeps the configured map and structural definitions when it pages nearby physical road and ground. It pins the measured spawn and home support, loads native colliders before removing prior pages, and checks the actual four wheel locations during movement. This is a two-BRZ, 3 m/s diagnostic. The native sector count is a catalog inventory. An individual path still needs driving verification. Render assets and road presentation must be supplied to authorized clients separately.

An older overlay on an explicitly empty base is normalized to a standalone map for admission. The effective map revision is the server’s hash of that installed definition. Read back the effective map revision and source collision digest using `regional_installation_get`. A bad configured candidate fails normal entry. Remove both mixed-provider environment settings and restart the isolated server to restore the original provider.
