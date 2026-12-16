# Geographic street density and in-game racing: initial review

Owner decision, 2026-12-15: keep real geography, highway and street
alignment, elevations as close to scale as possible. Only reduce local
street and building density; rivers and lakes may be intentionally
expanded. Keep in-game race opportunities in district design. Do not
expand the world or equalize highway spacing.

This supplements #655. Freeze the regional origin and 0.125 horizontal
factor. Review a **0.125 uniform natural-terrain vertical factor** (rather
than the installed 0.28, which exaggerates natural terrain gradients by
2.24x); no scale or world is installed by this review. Structure
clearances, pavement widths, room/head heights and vehicle physics must
remain usable at the existing vehicle scale. Where source geography and
those constraints conflict, use a separately reviewed local engineering
fit, not a displaced coastline or fake topography.

## Input and output

Use the [regional GIS Roads_All layer](https://geo.sandag.org/server/rest/services/hosted/Roads_All/FeatureServer/0)
under the [provider's data terms](https://opendata.sandag.org/stories/s/Data-Terms-of-Use/gt4z-srr7/).
The read-only Python 3 tool operates on private GeoJSON downloads, not
on installed worlds. The exact pilot source was queried on Dec 15 2026:
`segclass IN ('3','4','5')`, envelope `-117.185,32.675,-117.153,32.704`,
`geometryType=esriGeometryEnvelope`, `inSR=4326`,
`spatialRel=esriSpatialRelIntersects`, `outSR=4326`, `f=geojson`,
`outFields=*`, `returnGeometry=true`, `resultRecordCount=2000`.
Verify count, query bounds and pagination against source before using
any new export. SHA256 of the local unmodified pilot response:
`c8bc63f24e67ccf2b08646971706b8f77f85595271be52a6459a9a6fa06623e1`.

The specification format consists of ordered named intersection pairs
(`checkpoints`), mandatory source road segment IDs (`protectedIds`),
and named access junction pairs (`accessJunctions`). The pilot selected
four junctions bounding a neighborhood loop and three access junctions
around its perimeter. Source segment geometry and IDs are private
candidate output, not shipped assets. No recorded coordinates or
street racing instructions for the real world are supplied here.

```sh
python scripts/gis/review-local-street-circuit.py \
  --roads PRIVATE/roads.geojson --frame PRIVATE/binationalFrame.json \
  --spec PRIVATE/pilot-spec.json --private-output PRIVATE/candidate.json
python -m unittest discover -s scripts/gis -p test_review_local_street_circuit.py -v
```

The tool uses only existing graph edges and actual source node/level IDs.
Geometric line crossings never invent an intersection. Ordinary,
dedicated, maintained, non-pending public street segments with level-1
endpoints and bidirectional travel are the conservative pilot class.
Level 1 is a topology category, **not a surveyed elevation**. Oneway
F/T records are excluded until source travel direction and geometry order
are confirmed; excluded means unresolved, not permission to delete.
The source graph supports directed edges once those semantics are
verified. Ambiguous junctions, endpoint disagreements and disconnected
routes fail closed. It retains arterial/collector segments, an explicit
simple closed circuit, required protected IDs and bidirectional access
paths. Omitted eligible segments are only candidates for density
reduction: no actual removal is authorized by the algorithm.

## Coronado pilot — measured offline

| Measure | Result |
| --- | ---: |
| Source records in local export | 478 |
| Eligible two-way ordinary streets | 467 |
| Unresolved/excluded records (not removal candidates) | 11 |
| Retained eligible segments | 180 |
| Eligible segments proposed for omission | 287 (61.5%) |
| Circuit segments, no edge or node repetition | 59 |
| Circuit length in the unchanged game frame | 502.686 game m |
| Equivalent uncompressed source centerline length | 4,021.484 m |
| Protected access junctions reachable in both directions | 3 |

The first choice of junctions required overlapping return segments and
was rejected; the revised pilot uses a simple closed loop on existing
street centerlines. Eight synthetic tests passed, exercising
directionality, missing access, duplicate IDs, grade-separated crossing
semantics, circuit topology, and malformed sources. Nothing here
demonstrates an installed/drivable track or approves real-world racing.

## Integration gates before any geometry replacement

1. Shoreline: preserve source coastline shape including open ocean,
   San Diego Bay, Coronado/Silver Strand, Imperial Beach, marsh and
   protected land. Water and terrain polygons must agree at the shore.
   Explicit expanded river/lake boundaries are separate, owner-reviewed
   overrides; never erase a real existing connection without a replacement.
2. Elevation: verified horizontal/vertical datums and provenance,
   ground-vs-bridge/tunnel separation, monotone grade/crest fits and
   known reliable heights before assigning a road deck. Maintain physical
   vehicle clearances without changing the world frame.
3. Highway: independent lanes and source intersections; direction/level
   connectivity, no false intersections, seams, shoulders, median,
   supports and route continuity. Coordinate #542 physics gates and rail.
4. Streets: complete source coverage, turn restrictions, crosswalks,
   pedestrian and transit paths, arterial connectivity and stable access
   to every retained home, building, garage, emergency service, school,
   parking lot and loading zone. Designated access IDs must all be
   enumerated before removal. Omitted local streets may become
   landscaped blocks only when no access or drainage dependency breaks.
   Protect parcels by moving or reducing fictional building placements
   within reviewed blocks, not by translating geographic features.
5. Racing: retain multiple legal traffic paths, identify closed-game-event
   circuits with separate non-event routing and emergency access; check
   width, junction turning radii, swept volume, parking/queue capacity,
   visibility, terrain grades, collision and continuous native vehicle
   drives. Mark in-game traffic isolation and multiplayer streaming
   requirements. No racing mode is activated by review data.
6. Build an isolated candidate of the shared world. Compare map
   overlays to source in the same frame; test BRZ and Sierra native
   replays, streaming transitions, save/parking identity, and return
   paths. Do not replace shared draft #638 or release on staging until
   review and exact revision checks are complete.

Next: coordinate neighborhood parcel and access inventory with the urban
street and parking owners, then validate an installed-candidate circuit
against the corrected shoreline, freeway and elevation products.
