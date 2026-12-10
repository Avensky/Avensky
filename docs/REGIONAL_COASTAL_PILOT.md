# Connected coastal route pilot

This increment connects the verified road/model dependency pipeline to one
continuous coastal climb. It is a local authoring and streaming pilot for the
single San Diego–Baja world, not surveyed geography or another installed world.
It reuses the `road_precision` editor admission target.

## Course and measured checks

The harbor and hillside approaches use the existing measured `road_narrow`
LOD0. Three two-column firm terrain ribbons connect their actual asphalt
edges, bend across the bluffs and climb twenty metres. The current model
placement contract supports yaw and scale; graded ribbons supply the curved
elevation change without pretending the flat GLB has pitch or roll. Both ends
have supported turning aprons, so drivers can turn around and return without
teleporting. Two placements share the same café dependency.

| Property | Measured result | Acceptance limit |
| --- | ---: | ---: |
| Main road length | 648.98 m | 600–1,000 m |
| Elevation gain | 20.00 m | Continuous supported climb |
| Minimum asphalt/ribbon width | 8.50 m | 8.50 m, within float tolerance |
| Maximum physical triangle grade | 6.467% | 8% |
| Minimum overhead underside clearance | 6.592 m | 6 m |
| Four pavement joins | Maximum gap 0.000008 m | 0.02 m |
| Two land seams | Maximum gap 0.000006 m | 0.02 m |
| Two mean-water seams | 0 m | 0.001 m |
| Regional sectors | 3 | Harbor, bluffs, hillside |

`validateCoastalRouteGeometry` measures the transformed road-catalog and
terrain triangles, shared edges, and the solid overhead deck underside.
Navigation is built from those same authored objects and must connect both
directions. Independent Rapier ray checks cover both lanes, every join,
turnarounds, and the overhead underside. Deliberate gaps, excessive grades,
low clearance, removed collision, broken seams and a one-way grade fail.

The source is `frontend/tests/fixtures/regional-coastal-route.json`;
`buildCoastalRouteDocument()` deterministically produces it and three immutable
v3 sector payloads. The world identity is `avensky-u4-coastal-route-pilot`, with
sector IDs `u4-coastal-harbor`, `u4-coastal-bluffs`, and `u4-coastal-hillside`.
The original primitive and measured-model fixtures remain unchanged.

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
climb, the physical turning aprons and the return; each observer checks both
cars' four wheel contacts against the actual authored surfaces. It injects a
stalled/corrupt sector, checks a safe boundary hold while the peer travels,
requires a current readiness token after retry, preserves the vehicle across
reconnection, and checks the warm return without additional HTTP transfers.

```sh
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
exact private models. It records fixed harbor-from-hillside, shoreline and
airborne inspection cameras, source identity, framebuffer output, draw counts
and resource release. Only PNG views and a bounded JSON report leave its
temporary server; no private model source is exported.

```sh
REGIONAL_MODEL_SOURCE_ROOT=/private/verified-models \
CHROME_BIN=/path/to/chrome \
  node scripts/capture-regional-coastal.mjs --output /path/to/coastal-review
```

## Local acceptance checkpoint

The live private-byte replay passed in 146.3 seconds with no skipped case.
Each car drove about 632.9 m outbound plus 787.1 m through its physical
turnaround and return. Both observers checked both cars throughout; all four
wheels remained grounded. Maximum wheel-bottom error relative to the actual
support triangles was 0.000691 m, and chassis clearance stayed between
0.89759 m and 0.91390 m.

After three failed middle-sector transfer attempts, the held vehicle's furthest
footprint remained at x = -128.036735 m before the -128 m boundary. The peer
continued 17.98 m during the 91-tick measured hold. Each client fetched both
exact private GLBs. Reconnect returned `PRESERVED`, and the complete warm
return added zero HTTP requests for either client. The BRZ model, stopped
position and map revision survived reconnect, and the server reported
`PRESERVED`; the connection/player identifier correctly changed.

The fixture source hash is
`83fd21c3c506c9704b0edff416236b818cd9d298f5e76647b578d71423f7734c`.
The accepted server map revision is
`0313ce67366f070a19d2642a2e7c536d6538f4be2781a77bab19b06f863f4198`.

## Remaining gates

The static shoreline and airborne cameras are inspection views, not evidence
of a moving cruise ship or aircraft crossing. Physical phone/controller frame
times, stalls and handling still need device runs. Full client source
snapshots and authoritative server collision remain resident. Source reduction,
collision streaming, broader asset/LOD coverage and travel envelopes, real
geography, durable location migration, and property/approval rules remain
separate work. This pilot does not mark the whole U4 milestone complete.
