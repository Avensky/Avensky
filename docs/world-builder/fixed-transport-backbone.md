# Fixed transport geography and the La Jolla Shores tunnel

## What this increment does

The regional world must keep the real highway, railway and bus-street network as the framework for buildings. Every verified road carrying a bus is a required main street, including small links, branches, terminal approaches and direction-specific streets. Neighborhood variations may change smaller streets only around that fixed network.

This increment implements **offline source intake, a protected geographic contract, and a fictional road-tunnel screen**. It does not install corridors, carve terrain, change the current trolley pilot, or claim that regional transit coverage is complete. Official source metadata was checked on December 12, 2026, America/Los_Angeles; complete current GTFS/GIS/DEM files were not retrieved in the implementation environment. See the [source register](transport-source-register.md).

The baseline inspected was main `f378be1f1cfec1f882e5052c2dd353e16c881935`. Highway study PR #542 at `e3f02c3da7d48f0607fb21468b5d9f82833d9bd9` was read to avoid replacing its projected-road and interchange tools. This increment adds separate files that can be consumed by that study.

## Repeatable local command

Use Node 24 and Python 3.12 or newer. No npm packages or network calls are required for these commands. Obtain the official files using their published download/export routes and preserve their metadata first.

```sh
node scripts/gis/transport-pipeline.mjs transport-inputs.json --output transport-review
```

The output directory must be new or empty. The manifest references files relative to itself:

```json
{
  "schema_version": 1,
  "service_window": {"start": "2026-12-07", "end": "2026-12-13"},
  "feeds": [{"agency": "mts", "path": "inputs/mts.zip"}, {"agency": "nctd", "path": "inputs/nctd.zip"}],
  "networks": [{"path": "inputs/roads.geojson", "source": "inputs/roads-source.json"}],
  "reviewed_matches": "inputs/reviewed-matches.json",
  "baseline": "inputs/previous-protected-backbone.json",
  "tunnel": "scripts/gis/fixtures/la-jolla-shores-tunnel.concept.json"
}
```

These are illustrative filenames and dates. Set the service window from the downloaded feed validity and intended world date. Omit `baseline` on the first source review and `tunnel` when only importing transit. The sample tunnel path must be adjusted if the input manifest is outside the repository root. On an initial intake `reviewed-matches.json` can contain `[]`; every unresolved bus pattern then appears as a gap. Add `--require-reviewed` when a downstream job must fail on unresolved transport data, baseline changes or a supplied tunnel that has not passed its screen.

The command records input hashes, normalized source networks, transit intake, the proposed protected backbone, baseline differences, the optional tunnel report and a summary. No result can set `runtime_ready` or `production_coverage_verified` to true. The contracts are source preparation artifacts, not world admission receipts.

### Source metadata and normalization

```json
{
  "id": "sangis-roads-snapshot",
  "url": "https://geo.sandag.org/server/rest/services/Hosted/Roads_All/FeatureServer/0",
  "retrieved_on": "2026-12-12",
  "crs": "EPSG:4326",
  "coordinate_order": "longitude,latitude",
  "mode": "road"
}
```

Record the actual retrieval date, original layer metadata, native CRS and transformation used. Optional `sha256` must match the input bytes. The tool computes the input-file hash. GeoJSON must already be WGS84 longitude/latitude; native SanGIS feet and Mexican SHP coordinates are not transformed automatically. Native SanGIS road fields are supported. Other sources require an explicit field mapping into the documented normalized equivalents; no INEGI/ATTRAPI dictionary is inferred from a filename.

`ROADSEGID`/`roadsegid` and source namespace provide stable road identities. `GLOBALID`/`globalid` can identify rail features. Constructed/maintained road statuses C/M are recognized; approved or unknown statuses remain unresolved. SanGIS classes 1 and 2 are protected highway corridors and classes 8 and 9 are protected highway/ramp links. Multipart lines remain separate parts and require explicit topology work. The program never joins lines just because they cross in plan view.

### GTFS intake

The importer takes the union of trips active on any day in the chosen inclusive window, applying `calendar.txt` and `calendar_dates.txt`. It retains weekday/weekend service, branches, directions, ordered stop sequences and ordered shapes. Agency-qualified IDs prevent collisions. Stops and parent stations remain separate. Missing geometry or stop records create gaps; stop-to-stop straight lines are never substituted for missing shapes.

Feed hashes and declared validity remain separate from the chosen service window. A pattern review is bound to its exact feed hash, path and stop sequence. A source refresh cannot reuse an old review silently. The selected service window does not prove coverage of seasonal routes, private/campus shuttles or operators absent from the supplied feeds. The scope/agency audit must account for those separately before claiming all bus stops.

### Reviewed road matches

Each bus pattern needs a reviewed ordered list of physical road edges:

```json
{
  "pattern_id": "agency:pattern:HASH_FROM_INTAKE",
  "pattern_sha256": "DIGEST_FROM_patternDigest",
  "status": "reviewed",
  "evidence": {
    "reference": "recorded source or review reference",
    "reviewed_on": "2026-12-12",
    "geometry_verified": true,
    "topology_verified": true
  },
  "traversals": [{"edge_id": "source:ROADSEGID", "edge_sha256": "DIGEST_OF_NORMALIZED_EDGE", "direction": "forward"}]
}
```

The code checks snapshot identity, constructed-road status, allowed direction, node/level continuity, spatial seams, shape order and whether traversed road sections follow the service path. It rejects reversed paths and unrelated connected detours. A 40-source-metre proximity screen and 20-metre sampling are conservative intake settings, **not a positional-accuracy claim**. A reviewed reference must resolve parallel streets, turn restrictions, transit-only access and ambiguous grade separation. The algorithm does not authenticate the review or independently prove legal turns.

### Fixed geometry and building anchors

Highways, physical rail lines and every accepted bus-bearing edge become protected records. Original longitude/latitude vertices remain unchanged. Projection uses the same constants, origin and scale as `geographicFrame.ts`; it does not smooth bends, select only a longest part or recenter the region.

`validateDerivedAlignment` expects one record per protected edge with identical projected source vertices and topology. Rendering may tessellate surfaces, but the generator must preserve these canonical control points separately and validate before emitting terrain, collision or lanes. A missing edge, shifted vertex or altered direction/level fails. `compareBackbones` checks a separately trusted baseline: changing or withdrawing a bus service must not quietly delete or move an established street or stop.

`frontageAnchor` binds a building to a protected edge, distance along it, side and setback. `reservationConflicts` checks conservative circular building footprints against corridor buffers. Those buffers are provisional game design values, not surveyed legal rights of way. Full parcel footprints, station accesses and all neighboring corridors still need the builder's placement checks.

These functions are implemented and tested in isolation. They have **not yet been wired into the current editor/save/server admission or regional builder**, so they do not retroactively lock the live map. Integration must preserve existing gameplay and make all derived artifacts use the same trusted contract.

## SR 52 hills and the fictional Shores shortcut

The existing Caltrans-derived reference atlas contains 33 generalized SR 52 vertices. The regional generator inspected here builds California I-5 and SR 905; it does not yet generate a complete SR 52 corridor. The atlas is simplified reference data, not both carriageways and all interchange ramps.

Preserve the reviewed SR 52 alignment. Use local terrain refinement, roadside cuts, retaining faces and short structures around that line. The existing regional terrain's coarse 250-game-metre cells are unsuitable for a convincing close hillside cut. Resolve the road's vertical profile with the actual road/deck evidence and an identified terrain datum before carving.

The current world frame has horizontal scale **0.125** and vertical scale **0.28**. Directly scaling a source profile multiplies grade by **2.24**: a 4% source slope becomes 8.96% in the game. Store both measurements and any reviewed game profile adjustment. Do not move the horizontal mainline to hide a grade problem. Smooth transitions and crest contact remain vehicle-runtime checks.

The proposed **La Jolla Shores tunnel is a fictional road branch**. Its intent is a connection from the western SR 52 / La Jolla Parkway approach toward the Shores, with the western approach joining an inland street. Exact attachment streets, portal coordinates, depth and length are unselected. They must come from the terrain and protected-road study, not a fabricated GPS record.

Initial art direction: a two-way, two-lane bore; substantial concrete portals and approach retaining walls; our existing modular viaduct/bridge/tunnel collection; readable ceiling lighting, shoulder space and daylight transitions. Asset fitting and collider clearance come after the design envelope is chosen. The supplied fixture is an illustrative cross-section with no geographic placement or surveyed terrain, not a recommended final grade or tunnel length.

```sh
node scripts/gis/screen-designed-tunnel.mjs scripts/gis/fixtures/la-jolla-shores-tunnel.concept.json --output tunnel-review.json
```

The screen measures grades, roof cover, headroom, source/world elevation transforms, exact endpoint attachment and fixed-road conflicts. Missing terrain, levels or inventories remain explicit gaps. It checks continuous interpolated cover outside declared portal transitions and conservative swept obstacle/exclusion intersections. It requires an interior cross-section, so two portal exceptions cannot establish a covered bore.

`screened` means only that the supplied profile and inventories passed this bounded offline screen. It does not select real portals, verify geotechnical conditions, create collision, authorize a real project, or prove a driveable game tunnel. Runtime and construction readiness remain false for every result. The example must remain `concept` until actual source evidence replaces its illustrative inputs.

## Integration sequence and completion evidence

1. Obtain complete current GTFS and GIS exports, preserve their versions/terms, and reconcile every requested page/feature ID. Resolve Tijuana's route/stop coverage gap and the declared scope of other bus/shuttle operators.
2. Normalize highways, ramps, streets and physical rails in the fixed regional frame. Review service-to-road matches, crossing levels and station/platform identities. Report missing and ambiguous coverage.
3. Persist the protected contract before district roads, terrain and buildings. Connect the alignment/baseline guards to generation, editor export and authoritative installation. Bind building frontages to source edges.
4. Complete the La Jolla / SR 52 sector using refined terrain and actual road-profile evidence. Choose and screen both fictional-tunnel portals without shifting fixed streets.
5. Generate the same revision's surfaces, tunnel cavity/openings, collision, directed navigation, stops and sector ownership. Use existing sector/package work; do not dump the regional inventory into a nearly full editor document or assume packaging has removed runtime limits.
6. Replay both tunnel directions and the complete highway route with the stock car and bus-height envelope. Check wheel support, crests, roofs, road/terrain contacts, two-client visibility, closure detours, reconnects and streaming boundaries. Inspect the art and frame pacing on devices separately.

Local source tests:

```sh
python3 -m unittest discover -s scripts/gis/tests -p 'test_*.py'
node --test scripts/gis/tests/*.test.mjs
```

The separate workflow runs only these offline checks. It does not download public datasets, publish assets, rebuild worlds, deploy, or resume a paused automation.
