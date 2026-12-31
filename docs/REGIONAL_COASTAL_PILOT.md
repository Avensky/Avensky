# Connected coastal route pilot

This increment connects the verified road/model dependency pipeline to one
continuous low coastal drive. It is a local authoring and streaming pilot for the
single San Diego–Baja world, not surveyed geography or another installed world.
It reuses the `road_precision` editor admission target.

## Course and measured checks

The harbor and hillside approaches use the existing measured `road_narrow`
LOD0. Three two-column firm terrain ribbons connect their actual asphalt
edges and bend across the bluffs five to seven metres above the ocean. The current model
placement contract supports yaw and scale; graded ribbons supply the curved
elevation change without pretending the flat GLB has pitch or roll. Both ends
have supported turning aprons, so drivers can turn around and return without
teleporting. Two placements share the same café dependency. Two sandy coves
have connected paved pull-offs. The road follows exposed coastal cliffs while
the opposite side rises through lower fields, four outcrops and ravines to an
inland ridge. A shallow channel crosses the marsh behind the road. These are
authored scenic relationships, not a reconstructed real highway alignment.

| Property | Measured result | Acceptance limit |
| --- | ---: | ---: |
| Main road length | 651.28 m | 600–1,000 m |
| Road elevation above mean ocean | 5.00–7.43 m | Low, supported coastal drive |
| Elevation span | 2.43 m | Continuous supported grade |
| Minimum asphalt/ribbon width | 8.50 m | 8.50 m, within float tolerance |
| Maximum physical triangle grade | 1.402% | 8% |
| Rest-stop shelter underside clearance | 6.479 m | 6 m |
| Four pavement joins | Maximum gap 0.000008 m | 0.02 m |
| Two land seams | Maximum gap 0.000005 m | 0.02 m |
| Two mean-water seams | 0 m | 0.001 m |
| Road centre to physical shoreline | 12.71–42.10 m | 94.24% of samples within 35 m |
| Exposed coastal cliff | 652.61 m front; maximum 7.61 m drop | Actual terrain triangles |
| Inland ridge relief | 83.68 m | Inland of the road |
| Sandy coves | 2; 2,225.25 m² dry sand | Actual sand 0.2–2.5 m above ocean |
| Paved beach pull-offs | 2; minimum width 5.50 m | Connected entry, stop and exit |
| Marsh channel | 1,953.21 m²; depth 0.60 m | Non-solid water over physical bed |
| Wetland separation from pavement | Minimum 34.86 m | Preserve dry road support |
| Roadside guardrail panels | 108 | Openings at the pull-offs |
| Regional sectors | 3 | Harbor, bluffs, hillside |

`validateCoastalRouteGeometry` measures the transformed road-catalog and
terrain triangles, shared edges, and the solid overhead deck underside.
Navigation is built from those same authored objects and must connect both
directions. Independent Rapier ray checks cover both lanes, every join,
turnarounds, pull-off entries/exits, the shelter underside, cliffs, dry beaches,
marsh bed and margins, and shore/sector intersections. Deliberate gaps,
excessive grades, low clearance, removed collision, broken seams, a one-way
grade, blocked pull-offs, replaced sand, raised marsh bed and solid water fail.

The source is `frontend/tests/fixtures/regional-coastal-route.json`;
`buildCoastalRouteDocument()` deterministically produces it and three immutable
v3 sector payloads. The world identity is `avensky-u4-coastal-route-pilot`, with
sector IDs `u4-coastal-harbor`, `u4-coastal-bluffs`, and `u4-coastal-hillside`.
The original primitive and measured-model fixtures remain unchanged.

The current source has 191 objects and 5,821 authored shapes/terrain triangles.
Its sector payloads are 75,131, 148,549 and 96,996 bytes. Those three payloads
plus the existing two exact private GLBs total 2,136,868 bytes, within the
16 MiB production cache. The commercial model allowance remains unchanged.

## Scenery rendering and ownership

The three curved firm terrain ribbons receive double yellow centre lines and
white edges from metre distances to their actual banks. This adds no separate
paint meshes or colliders. The existing road models retain their own markings;
rest-stop bays are not painted as through lanes. Rain and wet-surface shading
still apply to the lines.

Fourteen habitat owners derive a deterministic procedural plant layout from
their physical terrain triangles. Plants respect road, rail, structure and
reserved-plot clearances. Wet roots are restricted to shallow marsh reeds;
trees and ordinary grasses require dry support. Tree placement stays inland.
Each sector is capped at 1,200 low plants and 36 trees. Low detail thins the
same stable choices. Shared features do not duplicate foliage owners.

The balanced renderer capture contains 2,962 instances, including 108 trees,
in 45 batches. Its five shared geometries use 180,528 bytes; instance matrices
and colours use 225,112 bytes. The capture measures 781,628 instanced triangles
for this source. These counts are not phone frame-time results. Bounded wind
respects reduced motion. Removing an owner releases its batches, and removing
the final layer releases the shared geometries and materials.

The actual [Swamp Forest OBJ preparation](SWAMP_FOREST_PREPARATION.md) now has
seven private trial exports. They need in-route review, texture/LOD optimization,
private storage readback and runtime admission before replacing this procedural
palette. The trial exports and purchased texture pixels are not in this repo.

## Open it in staging

1. Open **World Editor → Generate → Coastal Route**, or its tile under **Test**.
2. Choose **Drive verified route** to use the original sealed course in your
   isolated editor session. If editor admission is needed, enter the test-drive
   session, reopen World Editor, and choose the same action again.
3. Choose **Create editable draft** to author a local copy. **Test & Save**
   drives those edits through the existing full-document path.

The previous project is saved and remains in World Projects. Editable copies
omit the remote manifest because ordinary editor changes do not publish new
sector bytes. The original verified source stays separate and is applied
verbatim; map export would recalculate metadata and change its identity. A
drive action reuses an untouched pilot project, keeps edited projects, obeys
normal admission, and ignores stale asynchronous completion after navigation.
It does not send a public `world_id` or create a new installed map selector.
Reloading an editor session or importing this preset also makes a manifest-free
copy at the writable document boundary; the sealed server source stays intact.
Other regional documents retain their existing source contracts.

## Delivery and browser identity

The finite staging catalog now contains seven public sector payloads: the
original four and this route's three. Only those exact digest objects receive
conditional writes and full readbacks. The two private model dependencies and
their GET-only scope are unchanged. The combined temporary session policy is
1,518 bytes and contains no wildcard. The staging receiver's sparse checkout
includes the new fixture so receipt validation covers the complete release.

The route's browser entry exposed a numeric identity problem in Vite's native
JSON transform: a measured collider value exactly halfway between two f32
values could be rounded before hashing. The scoped `exactRegionalCatalogs`
plugin preserves the original JSON text for the road and commercial-building
catalogs, so Node, Vite development, and the minified browser build agree.
Fingerprints and stored model receipts are not relaxed or regenerated.

## Evidence and repeatable commands

Generate/check the fixed public documents and run the focused geometry/editor
and publication checks:

```sh
node scripts/build-regional-contract.mjs --check
python3 scripts/assets/test_regional_payload_delivery.py
npm --prefix frontend run typecheck
```

From `frontend/`:

```sh
node --test tests/regional-coastal-*.test.mjs tests/regional-catalog-parity.test.mjs
```

The live test starts two authenticated BRZ drivers. It exercises the complete
coastal course, both pull-offs, the physical turning aprons and the return; each observer checks both
cars' four wheel contacts against the actual authored surfaces. It injects a
stalled/corrupt sector, checks a safe boundary hold while the peer travels,
requires a current readiness token after retry, preserves the vehicle across
reconnection, and checks the warm return without additional HTTP transfers.
At each pull-off the driver must physically stop below 0.2 m/s for 30 observed
ticks while its peer observes the seated car.

```sh
cargo build --release --locked --manifest-path avenlab-server/Cargo.toml
AVENSKY_TEST_GAME_BIN=/absolute/path/to/avenlab-server \
REGIONAL_MODEL_SOURCE_ROOT=/private/verified-models \
  node --test deploy/staging-access/regional-coastal.test.mjs
```

Without `REGIONAL_MODEL_SOURCE_ROOT`, CI still executes the full public-payload
and authoritative-physics replay. With it, the same production byte transport
also verifies the exact model GETs and cache reuse. Node's `presented()` token
is explicitly structural; this replay does not claim to decode textures or
submit a browser frame.

The separate production-renderer review uses the full authored scene and the
exact private models and `WorldAtmosphere`. Its six fixed views cover the harbor
from inland, the shoreline, an airborne overview, the driver's eye, a beach
rest stop and the marsh channel. It records source identity, the render-bundle
hash, framebuffer output, draw counts and resource release. A real React
owner-unmount probe verifies selective foliage release before the full teardown.
Dirty captures are labelled working-tree previews, not clean committed evidence.
Only PNG views and a bounded JSON report leave its
temporary server; no private model source is exported.

```sh
REGIONAL_MODEL_SOURCE_ROOT=/private/verified-models \
CHROME_BIN=/path/to/chrome \
  node scripts/capture-regional-coastal.mjs --output /path/to/coastal-review --quality balanced
```

## Local scenic acceptance checkpoint

The exact-private-byte replay passed with the same optimized release profile
used by CI in 157.35 seconds: one test, no failures, cancellations or skips,
within the unchanged 240-second limit. Both observers checked both BRZs
through the outbound drive, physical turnarounds, warm return and both real
pull-offs. Each driver stopped at both pull-offs below 0.2 m/s; the observers
recorded 35–36 ticks of each stop. All four wheels remained grounded.

The cars travelled 638.95 and 635.28 m outbound, then 789.55 and 793.19 m
through their turnarounds and return. Maximum wheel-bottom error relative to
the actual support triangles was 0.002942 m. Chassis clearance stayed between
0.898737 and 0.903676 m, and both cars traversed the measured 5.00–7.434 m
road elevation range.

After three failed middle-sector transfer attempts, the held car's furthest
footprint remained at x = -128.036383 m before the -128 m boundary. Its peer
continued 18.011 m during the 91-tick hold. Each client fetched both exact
private GLBs. Reconnect returned `PRESERVED`, retained the stopped body and
map revision, and required fresh scene readiness. Both complete warm returns
added zero HTTP requests.

The debug build ran this larger collision scene at about half the intended
simulation rate and exceeded the wall timeout. The release build restored
roughly 58–59 simulation ticks per wall second during the driving phases.
The replay now records phase timing, identifies ready-car stalls and releases
pending HTTP/residency work before driver cleanup. No physics or acceptance
threshold was loosened. These host measurements are not device benchmarks.

The fixture source hash is
`0b374be8d38d43dee5b8219e80c0365cb3e9dc2897298ccff603791acb0086a3`.
The accepted server map revision is
`389da39cefdfa96a1015aab978e2fe99bbbf5a12408cb5853d06722fb1046c6a`.
The earlier twenty-metre climb is the historical [PR #574](https://github.com/Avensky/Avensky/pull/574)
checkpoint; its measurements do not describe this revised scenic source.

## Remaining gates

The static shoreline and airborne cameras are inspection views, not evidence
of a moving cruise ship or aircraft crossing. Physical phone/controller frame
times, stalls and handling still need device runs. Full client source
snapshots and authoritative server collision remain resident. Source reduction,
collision streaming, broader asset/LOD coverage and travel envelopes, real
geography, durable location migration, and property/approval rules remain
separate work. This pilot does not mark the whole U4 milestone complete.
