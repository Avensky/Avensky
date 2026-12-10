# U4 regional contract pilot

U4 is the next step toward one persistent San Diego–Baja world. The U4.1 source slice adds an optional, versioned regional source contract and a reproducible two-sector fixture. It validates a candidate before replacing the active map. The subsequent [regional readiness pilot](REGIONAL_READINESS_PILOT.md) mounts and releases primitive geometry by sector, with authoritative vehicle and walking holds while adjoining geometry is unavailable.

## Implemented boundary

An opted-in map carries `regional_manifest` with a stable world ID, coordinate frame, sector bounds, exclusive object ownership, borrowed object dependencies, shared features, saved-location anchors, and protected object references. Legacy documents omit the field and retain their existing serialized form.

The frontend checks structure during JSON import. The authoritative server checks structure and source fingerprints before admitting installed maps, editor candidates, or saved-world joins. It builds candidate physics and checks each anchor against the actual referenced collider before replacing active state. A failed editor apply or world join preserves the current runtime, player vehicle, saved document, and disk contents.

| Contract | V1 behavior |
| --- | --- |
| World/frame | Stable ASCII IDs; meters, Y-up; explicit origin and horizontal/vertical scales |
| Partition | At most 64 sectors; non-overlapping interiors; each object has exactly one owner |
| Shared features | Every intersecting sector declares the object; borrowed references agree with the single owner |
| Physical extent | Sector coverage includes transformed primitive parts extending beyond an object's nominal box |
| Derivations | Every sector declares the supported geometry, collision, navigation, and water generator contracts |
| Anchors | Surface and deck IDs agree; the referenced solid collider must support the intended position and elevation |
| Protected objects | Referenced objects exist and are locked in the source; this is not player ownership authorization |

V1 accepts only `terrain-grid`, `coastal-water-visual`, and `building` source pieces in a standalone, non-repeating authored tile. External model, vehicle, road-kit, destruction, and tornado inputs remain outside this contract. In particular, `canal-lift` and `highway-guardrail` cannot add intrinsic collision or motion after validation. Future support must version and fingerprint those derivations explicitly.

## What the hashes prove

`source_hash` binds the authored source, world identity, and coordinate frame. Each sector has its own source hash over its owned and borrowed objects. Its four artifact records carry the matching input hash and one of these contract identifiers:

- `authored-primitives-v1`
- `rapier-authored-primitives-v1`
- `driving-lanes-v1`
- `authored-water-v1`

These are derivation **input** hashes. They do not certify independently baked geometry, collision, navigation, or water files. The existing full-document `map_revision` also binds the admitted manifest metadata, including sector bounds and memberships. The v1 readiness path derives client geometry from the admitted full snapshot.

The subsequent [remote payload pilot](REGIONAL_PAYLOAD_PILOT.md) adds manifest v2: every sector declares a versioned primitive payload with an immutable URL, byte count and SHA-256. Those descriptors participate in the full-document revision without changing source fingerprints. V1 rejects descriptors and keeps its original serialization; v2 requires descriptors for all sectors. Unknown versions are rejected. Client geometry then comes from downloaded and semantically verified records, while the full source and server collision remain resident. The [measured model dependency pilot](REGIONAL_MODEL_PILOT.md) adds manifest v3/payload v2 for one measured road LOD and café model. Broader external-model coverage and independently baked collision/navigation/water bundles remain open.

JavaScript and Rust use the same positional projection, default values, and object-ID ordering. Geometry numbers use normalized IEEE-754 float32 bit tokens, avoiding differences between JavaScript and Rust decimal formatting. Coordinate-frame origin and scales use float64 bit tokens so small frame changes remain detectable. Both languages consume the same checked-in JSON fixture to prove compatibility.

Sources: [frontend contract](../frontend/src/world/regionalManifest.ts), [server contract](../avenlab-server/src/world/regional_manifest.rs), and [candidate physics admission](../avenlab-server/src/physics.rs).

## R-F01/R-F02 fixture

[regional-contract.json](../frontend/tests/fixtures/regional-contract.json) is a synthetic local-coordinate fixture with two adjacent sectors and eight authored objects:

- Two graded road sections crossing the sector boundary, with directed lanes in both directions.
- Two land patches and two water reaches using one mean surface and shared world-coordinate wave sampling.
- One diagonal bridge above the road, owned once and referenced by both sectors.
- One locked parcel and a named upper-deck anchor for candidate validation.

The seam validator measures actual generated edges rather than trusting declared witness positions. Regressions cover a 5 cm road lip, lateral and longitudinal gaps, a mismatched water level, and a missing road section. The 5 cm lip still connects in the GPS graph, demonstrating why route connectivity alone is insufficient to establish a physically continuous road. The fixture also checks rendered terrain triangles, Rapier contact probes, upper/lower route separation, and closure behavior.

This fixture is not a surveyed San Diego district, a new installed world, or a complete garage. Its map ID is `road_precision` so it can use the existing editor admission path without adding a selectable map or replacing the installed Road Precision source.

## Reproduce and inspect

From the repository root, using Node 24:

```sh
node scripts/build-regional-contract.mjs --check
node --test frontend/tests/regional-manifest.test.mjs frontend/tests/regional-contract-fixture.test.mjs
cargo test --locked --manifest-path avenlab-server/Cargo.toml regional
```

To regenerate after an intentional fixture change:

```sh
node scripts/build-regional-contract.mjs
```

For an editor inspection, create a separate Road Precision draft and use the collision editor's **IMPORT** control to load the generated JSON. Import changes the draft; existing server admission governs applying it. Changing source geometry invalidates its fingerprints until the candidate is regenerated/resealed. This slice has no automatic resealing UI.

The `World Builder placement` workflow checks fixture reproducibility, runs the regional frontend suites and Rust `regional` tests, and drives the readiness fixture with two authenticated clients. The original contract slice passed 16 regional frontend checks, six Rust contract tests, two server admission-preservation regressions, the existing map/menu checks, TypeScript/lint, and a staging-mode frontend build. The shared fixture contains no commercial models. See the readiness pilot for the subsequent runtime evidence and its limits.

## Remaining exit evidence

This is the first source-compatibility slice of U4.1. It does not complete U4 or establish a device performance budget. The next increments must prove:

1. Extend the now-implemented [versioned primitive sector delivery](REGIONAL_PAYLOAD_PILOT.md) to broader content without changing shared-world identity; reduce full snapshot and collision residency in separately verified increments.
2. Extend two-driver road/readiness acceptance to water, airborne travel, moving decks, towing and passengers. The synthetic bridge has no access ramp; its retained geometry and validated upper anchor do not establish a driven upper-deck crossing.
3. Durable profile/location migration and authoritative parcel permissions beyond source lock metadata.
4. Versioned support for external models and derived artifacts, followed by a small real San Diego–Baja pilot.
5. Measured physical-phone frame times, memory, collision readiness, and visual transitions.

Keep those acceptance items open until their runtime or device evidence exists. Headless geometry/contact checks and rejection-preservation tests are not a substitute for driving the transition on the target devices.
