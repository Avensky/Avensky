# San Diego–Baja road network, service roads and Mount Soledad descent

**Branch:** `feature/sd-baja-highway-soledad-design` (intentionally separate from one-world migration PR #520 and CI optimization PR #540).  
**Status:** Road design tooling, district clearance checks and GIS provenance intake. No live map, materialized road geometry or staging deployment has changed.

## Existing systems audited

- `frontend/src/worldBuilder/roads/binationalRoads.ts`: reconstructs parts of San Diego I-5 and SR-905 from geographic alignments, along with Tijuana corridors, bridge and tunnel geometry.
- `frontend/src/worldBuilder/generation/binationalGeo.ts`: samples the current regional terrain survey; `binationalFrame.json` deliberately compresses real horizontal distances to **12.5%** and elevation to **28%**. A road's game-grade therefore needs evaluation after scaling, not just copying real elevations.
- `frontend/src/worldBuilder/generation/binationalDistricts.ts`: includes downtown frontage, Barrio Logan, Hillcrest, North Park, Imperial Beach Palm Avenue, paved lots, storefronts and parking-adjacent examples.
- `frontend/src/worldBuilder/generation/regionalRelief.ts`: carves regional ground beneath existing roads but is not yet a comprehensive highway ramp or mountain retaining-wall generator.
- `frontend/src/worldBuilder/generation/roadEdges.ts`: independent breakable rails, but terminals and hillside supports need independent collision tests.
- `scripts/build-binational-practice.mjs`: existing single map generator has a strict 1MB-ish editor payload and 2048-object limit. Do not naively expand a single giant JSON; stream regions under one world ID.

## Authoritative source intake

1. **SanGIS / SANDAG Roads_All**: official road centerline inventory, including active and inactive/private/record-only road segments. https://data.sandiego.gov/datasets/gis-roads-all/
2. **SanGIS Roads_Freeway:** freeway centerlines. https://geo.sandag.org/server/rest/services/hosted/Roads_Freeway/FeatureServer
3. **SanGIS Roads_Freeway_Ramp:** segment class 9 ramp centerlines. https://geo.sandag.org/server/rest/services/hosted/Roads_Freeway_Ramp/FeatureServer
4. **USGS 3DEP:** high-resolution terrain DEM products (1m where available), plus spot elevation point query. https://apps.nationalmap.gov/downloader/ and https://apps.nationalmap.gov/epqs/
5. **INEGI Mexico:** CEM / MDE elevation products for Baja, including available higher-resolution sources; verify geographic grids and vertical datum. https://www.inegi.org.mx/app/geo2/elevacionesmex/
6. **OpenStreetMap (optional supplement):** turn restrictions, `oneway`, `motorway_link`, `service=alley`, `noexit`, `turning_circle`, destination and access information. Attribute and comply with ODbL if used.

GIS centerlines are **not** authoritative legal turning permissions; check constructed status and road signs. Road surface heights must come from DEM or physical survey, not flattened source line Z or guesswork. The coordinate transform and source record must remain attached to each generated link.

## Road assets and junction types to implement

| Class | Functional geometry | Gameplay QA |
|---|---|---|
| 2–8 lane motorway | Divided carriageways, concrete median, shoulders | Continuous through routes, separated directions, guardrail collisions |
| On-ramp | One-way merge lane, acceleration taper, gore and sign | No wrong-way routing, never connects over a grade-separated crossing |
| Off-ramp | Diverge lane, deceleration taper, curb or exit terminal | Correct exit direction, collision-checked end |
| Collector/arterial | Two, four, six-lane streets | 3-/4-way intersections, signals, stop signs, crosswalks |
| Residential | Curved, narrow neighborhood street | Sidewalks, driveways, parked cars, safe U-turn or cul-de-sac |
| Dead-end / cul-de-sac | End bulb or hammerhead, not magically through-connected | Truck/rideshare turnaround and usable driveway access |
| Alleys | Narrow two-way or signed one-way service link | Dumpster/garage access, NPC delivery and garbage truck clearance |
| Shopping center access | Surface lots, curb aisles, deliveries, entrances | Driveable parking spaces and accessible pedestrian entrance |
| Multi-story parking | Ramps, stacked floor colliders, end barriers | Cars don't pass between floors; recover from ramps and prevent spawning under deck |
| U-turns | Legal median openings, intersection movements, turnaround | Reject unsafe freeway U-turns; separate turn permission from geometry |
| Hillside / mountain | Smooth grade transitions, cut-and-fill, retaining walls | Stable wheel contact, no driveway access through race lane |
| Road tunnel | Cut portal, lined ceiling/walls, drainage, lights, exits | All vehicle clearances, tunnel geometry collision, underground streaming |

**Do not infer traffic permission merely because two roads touch in x/z.** A flyover is not an intersection. Every node must carry grade and legal turn directions. The first module, `regionalRoadNetwork.ts`, models nodes, directed links, property access and key audit errors. It is not yet hooked to existing traffic AI or generated map rendering.

## Mount Soledad hillside circuit

Actual **Mount Soledad** and its connected roads provide a strong higher-elevation alternative to the earlier lakeside circuit. The summit memorial describes its vantage at ~822 feet above sea level; elevation at each road point still requires detailed DEM sampling. See https://www.soledadmemorial.org/

Survey **Via Capri, Hidden Valley Road, Soledad Mountain Road and La Jolla Scenic Drive South**. Preserve residential access and property driveways. One-way permissions on specific existing streets must be measured from official routing/OSM signage; do not assert the real street is one-way or a legal race circuit.

Create a **fictional one-way downhill course inspired by the hillside**, branching from the accessible road system and rejoining at the bottom. Design:

- Hilltop panorama and small parking lookout; residential mansions placed with distinct driveways/retaining-wall foundations
- Tight downhill curves, greater vertical relief than Highland Lake, banked road shoulders, continuous double-height rails where warranted
- A separate race spur that does not redirect through traffic into private streets
- Optional short tunnel bored through a hillside where source terrain offers believable overburden, with 5.5m design clearance, portal grading, drainage, ventilation, and lighting
- Upper garage pit and lower tow/repair pull-off; home garages and lots on local streets instead of race shoulder
- Wet storm test, vehicle overheating/fuel, road-to-ground contact and truck rescue turnaround checks

**Important scaling caveat:** The current regional map uses unequal 0.125 horizontal and 0.28 vertical scales. Unchanged contours are amplified in gameplay grade by ~2.24x. Reprofile mountain roads and terrain together; do not simply increase Y values until the car climbs a square road lip.

## Implementable milestones

- **R01**: Ingest small representative SanGIS ramp and road GeoJSON clips into a provenance-stamped review file
- **R02**: Retrieve USGS high-resolution DEM tiles covering Mount Soledad and project to the existing coordinate frame
- **R03**: Reconcile Baja INEGI grid with US terrain seam (units, datum and projected slope)
- **R04**: Validate directed node intersections and ensure flyovers do not become junctions
- **R05**: Build I-5 and I-805 paired directions, cross links and signage
- **R06**: Construct actual entry/exit ramps with shoulder tapers and route logic
- **R07**: Convert existing downtown arterials into 2/4/6-lane street hierarchy with signals
- **R08**: Add median turn-bays, controlled U-turns and road-end turnaround geometry
- **R09**: Add alleys, loading docks, service lanes and truck route restrictions
- **R10**: Build shop-center lots with walkways, marked stalls and delivery loading bays
- **R11**: Build stackable parking garage floors with separated colliders and ventilation
- **R12**: Import Soledad road topology and height contours; preserve driveway/property access
- **R13**: Create fictional Soledad Skyline Descent, connected to the shared road network
- **R14**: Add the optional hillside tunnel with roadbed and excavation/portal mesh
- **R15**: Put structural rail anchors, guardrail posts and safe ends along drop-offs
- **R16**: Run wet/dry single car and 18-wheeler tests on real elevations, fix road-lip transitions
- **R17**: Place garage, tow, fuel and repair service locations with persistent ownership
- **R18**: Add human/NPC wayfinding and dispatch shortest drivable road route, no teleport
- **R19**: Expose in-world site authoring and nearby test start gates
- **R20**: Verify one-world loop, whole-map streaming, checkpoint recovery, and hide old worlds only after archive

## Validation gates for any real geometry release

- No disconnected public streets, incorrect oneway ramp, phantom intersections on viaducts, or illegal motorway U-turns
- Every shopping entrance, parking structure and residence has an accessible road graph node
- 2/4/6 local road lane widths and 2–8 motorway lane counts remain coherent after map scale conversion
- Rail and paved surface colliders match visible meshes; no vehicle can drop through the drawbridge
- No unbounded grade discontinuities, especially tunnel portals, downhill bridges and parking ramps
- All highway ramps can be driven end-to-end in both wet and clear weather with a normal sports car
- Map provenance is documented and original raw GIS/elevation source files remain outside public source as appropriate
- Tests occur inside the single multiplayer world, not by selecting a new standalone map

## How to use the current intake script

After downloading GeoJSON *in WGS84 latitude/longitude*, run:

```sh
node scripts/gis/prepare-road-centerlines.mjs roads.geojson /tmp/sd-ramp-review.json sangis_ramps
```

The output is a **review file** with raw WGS84 coordinates and game-frame elevation samples from the **existing** terrain; it is not a fully surveyed 3DEP height profile or installed road. USGS/INEGI DEM integration and legally correct one-way turns remain separate steps. Never publish paid or restricted input data without a licensing review.

## Boundaries of this branch

- No legacy map deletion; keep PR #520 isolated.
- No deployment, world selection change, multiplayer server persistence or merge to main.
- No claim that independent maps are already merged.
- No fake traffic signs or placeholder roads over real surveyed road data without validation.

## I-5 and SR 905 terrain screen

The December 8 development run queried the [SanGIS ramp layer](https://geo.sandag.org/server/rest/services/hosted/Roads_Freeway_Ramp/FeatureServer/0)
and the [USGS 3DEP bare-earth service](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer).
It returned six line segments and 54 unique vertex locations. The query
rectangle can include nearby ramps and omit connecting segments. No external
payload is checked in. To repeat the bounded review in an empty directory:

```sh
python3 scripts/gis/sample-ramp-survey.py /tmp/avensky-ramp-survey
node scripts/gis/ramp-terrain-review.mjs /tmp/avensky-ramp-survey /tmp/avensky-ramp-review.json
node --test frontend/tests/regional-road-network.test.mjs frontend/tests/gis-centerline-intake.test.mjs
```

| SanGIS segment | Maximum sampled terrain grade | After projection |
| --- | ---: | ---: |
| 132570 | 2.54% | 5.70% |
| 131115 | 1.07% | 2.40% |
| 132586 | 2.01% | 4.50% |
| 132569 | 3.90% | 8.73% |
| 132584 | 2.77% | 6.21% |
| 132587 | 0.38% | 0.84% |

The 0.28 vertical and 0.125 horizontal scales multiply grades by 2.24.
None of these vertex-to-vertex samples exceeds the 12% design review trigger.
The sample points follow the input vertices and can miss grade changes between
them. Terrain underneath a bridge cannot establish its deck grade. Before
building geometry, verify direction codes, layer levels, complete interchange
connectivity, denser profiles, deck elevations, datum and redistribution terms.
The current game connector and other maps remain unchanged.

## R04 district access and clearance review

Run the authoring check on one district at a time with Node 24.

```sh
node scripts/gis/review-road-district.mjs frontend/tests/fixtures/road-district.json
node --test frontend/tests/regional-road-network.test.mjs frontend/tests/gis-centerline-intake.test.mjs
```

The example is a **fictional test interchange**. Copy the [input](../../frontend/tests/fixtures/road-district.json)
and replace the example geometry and vehicle dimensions with reviewed measurements.
Coordinates are [x, y, z] in projected game metres. The command reads the file,
prints a JSON report and exits with 1 when the district needs revision.
A clean report does not install geometry or authorize a drive.

| Field | What to supply |
| --- | --- |
| `network.nodes` | Identify district boundaries with `district_gateway`. Use separate node IDs for separate levels. |
| `network.links` | Provide directed road paths snapped to the junction coordinates. Set integer `fromLevel` and `toLevel` on every link. A ramp can change level along its length. |
| `widthM` and `deckDepthM` | Supply full pavement width including shoulders. At crossings, measure vertically from the upper surface to the lowest overhead obstruction. Unmeasured depth blocks review. |
| `network.destinations` | Reference the actual driveway or entrance node. Each node needs a way in from a gateway and a way out to a gateway. |
| `probe` | Specify horizontal axle spacing `wheelbaseM`, static underbody clearance `groundClearanceM` and minimum overhead space `requiredHeadroomM`, including the desired margin. |

A crossing never adds a navigation edge. The tool clips straight pavement
strips against each other, then evaluates the vertical gap over the overlap.
The report gives zero-based segment indices and the limiting x/z position.
Touching edges alone are ignored. Shared junction arms and consecutive spans
are treated as connected. Check actual intersection meshes, banks, bends,
tunnel linings, piers and rail collisions separately.

The crest check slides a rigid axle pair along each piecewise-linear elevation
profile and through junctions within 30 degrees of straight ahead. Stations
are distances along that profile, starting on the first approach for joined
paths. Author tighter turns as curves. Short links need a full wheelbase for
this screen. The check omits suspension, overhangs, speed, tires and individual
wheel tracks. Graph reachability also assumes turns between directed arms are
permitted. Review turn restrictions and run the server vehicle replays before
using these checks for a playable district.

### Development evidence

The example passed with **6.30 m** under the flyover. Raising the required
headroom to 6.40 m reported `low_headroom` and returned exit code 1.
The tests also include a graded deck that clears 5.50 m on its centerline
but has only 5.35 m at the low edge. A 3 m wheelbase spanning a sharp
+10% to −10% crest needs 0.15 m of static clearance. Easing that crest
clears the example 0.13 m probe. All 13 focused Node tests passed locally.

The example contains no measured vehicle configuration or real freeway
deck. The I-5/SR 905 terrain receipt remains a bare-earth study. Confirm
deck geometry, levels and travel permissions before preparing a district
from it. No live GPS, physics solver, saved maps or deployment changed.

## R05 source coverage checkpoint

The [SanGIS ramp layer](https://geo.sandag.org/server/rest/services/hosted/Roads_Freeway_Ramp/FeatureServer/0)
is limited to class 9. A class 9 survey can miss an entire freeway-to-freeway
connector. Query [Roads_All](https://geo.sandag.org/server/rest/services/hosted/Roads_All/FeatureServer/0)
for classes 1 (mainline), 8 (transition) and 9 (entry/exit). See the county
[road metadata](https://www.sandiegocounty.gov/content/dam/sdc/pds/advance/activetransportationplan/Appendix%20E_Metadata.pdf#page=19)
for the classification and relative endpoint levels. Verify current source
terms and metadata before use or redistribution.

```sh
node scripts/gis/review-interchange.mjs --pilot
node scripts/gis/review-interchange.mjs /path/to/local-roads-all.geojson
node --test frontend/tests/regional-road-network.test.mjs frontend/tests/gis-centerline-intake.test.mjs
```

Use either the bounded I-5/SR 905 query or a local WGS84 export with the same
fields. The tool prints a summary without geometry. It matches constructed
or maintained segments by source node ID **and** relative level, requiring
positions to agree within 1 cm at game scale. It accepts both uppercase and
lowercase source fields. A level is an ordering label, never a deck height.
A match identifies a possible physical connection. Direction codes alone
cannot establish permissible travel. Verify address ordering and legal turns
before creating directed links.

Exit code 1 requires review. Open ends can indicate a clip boundary or a
missing local road. A missing class can also be legitimate. Investigate
before extending the survey. Never connect segments just to silence warnings.

**Next run** — All 17 focused tests passed with synthetic inputs. The local
network denied the live query, so no new source counts, connectivity or
drivable geometry are claimed. Obtain the bounded report when accessible,
trace the open ends to their adjoining roads, and reconcile direction, deck
measurements, datum and usage rights. If source access remains unavailable,
advance independent ramp taper and lane continuity tests on the synthetic
district. Keep external survey files outside the repository.

### R05 adjoining roads · December 10, 2026

Against `133584e`, run `node scripts/gis/review-interchange.mjs --pilot --trace`.
The second request looks up both ends of every road class by node ID, with
no geometry and at most 100 distinct nodes. It checks the original arms are
still present. Only matching relative levels with C or M status count as
candidate continuations. No lookup changes the graph or clears a warning.

The live Roads_All clip returned 29 mainline, 23 transition and 6 entry/exit
records. Three I-5 records had blank status. The first pass found 41 candidate
joins and 16 open ends. The second pass accounted for all 16.

| Same-level evidence | Open ends |
| --- | ---: |
| Highway candidate outside the initial selection | 6 |
| Other road class | 5 |
| Only an unconfirmed record | 5 |

Six of these nodes also had 12 arms at other levels. Connecting by node alone
would admit those candidates incorrectly. Exit 1 remains expected. Verify
the three blank statuses independently before tracing permitted movements.
Check address order against directional evidence and survey actual pavement
and deck heights in a common datum. No permissions or elevations were inferred.

The [City listing](https://data.sandiego.gov/datasets/gis-roads-all/) links
to PDDL. The queried [SanGIS service item](https://geo.sandag.org/portal/sharing/rest/content/items/66ca42638c794646aa85f689a613a5f2?f=pjson)
has its own notice covering scale, attribution and redistribution. In
particular, altered data cannot be represented as an original SanGIS product.
This review retains aggregate results only. No raw survey, derived alignment
or permission to publish a detailed game map is included.

Node 24 passed 26 tests with zero skips using
`node --test frontend/tests/{regional-road-network,gis-centerline-intake,binational-roads,geo-freeway-interchange}.test.mjs`.
Next, measure both connector directions, pavement overlap and grades directly
from the existing game generator while source verification remains open.

### R06 generated connector comparison

Parent `3e0384e`. With frontend dependencies installed, run from the root.

```sh
node frontend/scripts/review-905.mjs --compare-directions
node --test frontend/tests/{regional-road-network,gis-centerline-intake,binational-roads,geo-freeway-interchange,geo-905-review}.test.mjs
```

The report uses the current binational generator, GPS lane turns and Rapier
terrain colliders. The 64.5434 m connector is one two-way ribbon. Both
straight lane tracks had support on all 816 probes. The eight GPS turns
between the connector and its approaches have a different result.

| Scenario | Turn probes | Missed both participating ribbons | Largest vertical separation on overlapping faces |
| --- | ---: | ---: | ---: |
| Generated two-way road | 826 | 14 | 0.1914 m |
| Synthetic one-way toward SR 905 | 374 | 0 | 0.1821 m |
| Synthetic one-way toward I-5 | 394 | 2 | 0.1775 m |

The I-5 approach from `bi-i5-1-0` missed eight times. All eight found the
western SR 905 surface instead. The turn from `bi-sr905-0` missed six times.
One found the western section. Five had no qualifying pilot pavement within
1 m vertically, starting near game x 1110.3562, z 2053.5267 at expected y
6.2572. Overlap separation measures different surface heights at the same
sample, not the size of a step experienced by a moving tire.

The eastern section reaches +10.6496% from 339.9788 to 423.7516 m and
+9.4886% through 491.5689 m. Both exceed the shared 9% motorway screen.
The command exits 1 for the baseline gaps and grades. All 30 tests and
the strict district TypeScript check passed on Node 24.22.3. Tests bound
the existing deficiencies and exercise synthetic failures independently.

Samples use synthetic ±0.85 m offsets on each GPS chord at intervals up to
0.25 m, including chord ends. Counts include repeated endpoints. The two
one-way trials only change traffic and vertex order in separate in-memory
layouts. They change the paths sampled and cannot establish actual direction,
legal turns or lane count. No installed geometry changed. These static rays
do not measure suspension, wheel loads, braking or multiplayer behavior.

Next, use the shared profiles to compare tapered merge and diverge mouths
on synthetic directed arms. Require explicit levels and movement permissions
before real alignment work. Retain the original coastal return failure from
the PR even though the retry on `133584e` passed. Neither outcome verifies
vehicle contact on this connector.

### Coastal road integration review · parent `02f1848`

The [original server failure](https://github.com/Avensky/Avensky/actions/runs/48537108642/job/149119227610)
reports a chassis position and four grounded wheels but omits the wheel
coordinates. To investigate the collider separately, run
`node --test frontend/tests/geo-road-surface-seams.test.mjs`. The probe
intersects a line along the local Z axis of one scaled road asset with
that placement's surface triangles. It reports gaps between covered spans,
excluding the exterior. Keep separate decks and placements separate.

Along game z 42.055 on `u4-coastal-road-hillside`, four gaps measured
0.159–0.189 mm. The closest to the reported chassis lies at x 249.554972,
between surface part 0 faces 1722 and 1279. Both the route lookup and a
downward Rapier ray against the isolated collider missed all four midpoints.
Each returned support 1 mm to either side. A separate synthetic fixture
distinguishes an actual gap from nested and adjoining triangles.

The previous 30 tests plus both new probes passed under Node 24.22.3.
These checks bound existing defects. They do not certify continuous contact.
This cross-section uses the chassis z as a reference, with no reconstructed
wheel pose. It cannot establish the reason for the server failure. Preserve
the four grounded wheels and per-wheel support assertions. On recurrence,
capture each wheel center, radius and tick before comparing to these faces.
Evaluate coincident boundary alignment in the shared road collider preparation
path before changing geometry. Keep intentional gaps and separate levels intact.

### R06 · Synthetic directed ramp mouths · parent `5d8afcef36b923907d42ac427dad7afa78661af6`

Run `node --test frontend/tests/geo-ramp-mouth.test.mjs`. Each trial uses a
24 m common arm, one through lane and a right-hand branch on a plane rising
4% along local +Z. The assumed level, movement permission and slope apply
only to that fixture. The freeway profile supplies a 3.65 m lane and 1.45 m
shoulders. The 12-chord cubic moves one pavement width sideways. Navigation
uses three temporary ribbons. Only the widening apron goes to Rapier. Never
install these two representations together as solid objects.

| Taper | Peak chord angle to main | Static probes per direction | Missing | Max vertical difference |
| --- | ---: | ---: | ---: | ---: |
| 36 m | 15.13° | 856 | 0 | 8.9 mm |
| 72 m | 7.70° | 1,496 | 0 | 4.6 mm |

Both merge and diverge retained the through route when the ramp closed.
Only the merging ramp yielded to through traffic. The R06 track screen
covers trimmed lanes and steering arcs. It compares an offset ray to
centerline height, so the slope contributes to the difference. These are
synthetic design comparisons, with no wheel, server or device verification.
All 35 focused Node tests passed. TypeScript reported zero diagnostics for
the module with JSON resolution disabled. The full dependency check ran out
of local memory.

Next, test the outer rail sweep against both paths, including the fork,
and check separate deck identity before considering installation. Real
directions, allowed movements, levels, publication rights, vertical datum
and deck observations remain open. Preserve the R06 connector findings.

### R06 · Outer rails and stacked paths · parent `a5b618352c57f1e7c0634e00dce0be8b868c02ab`

The same four trials now use the shared graded guardrail panels on both
outside shoulders. The 36 m and 72 m tapers use 38 and 62 panels respectively
including the common arm. Each panel follows its local rise. A 0.20 m
horizontal inset is assumed. Across the four trials, 6,240 outward rays
at up to 0.10 m spacing hit rail. All 472 fixed-heading Rapier box sweeps
cleared the rails. The 8 m wide negative control hit in each trial. The
1.9 × 4.6 m and 2.6 × 10 m footprints are synthetic. These tests sample
rail coverage and chord clearance without rotation between chords.

Two copies of the diverge occupy the same plan at assumed heights 0 and
6 m at the fork. Height is a separate input from the level identifier.
Each GPS path stayed on its own deck, both cross-deck requests failed,
and closing the lower ramp preserved the upper one. All 28 lane starts
hit the intended apron first. The mainline headroom check remains unknown
without depth and returns 5.2 m with an assumed 0.8 m depth. No underside
collider or surveyed height is implied.

Reproduce under Node 24.22.3 (45 + 8 passed, zero skipped). The second
command runs the rail rebuild tests in one process to fit local memory.

```sh
node --test --test-concurrency=1 frontend/tests/{regional-road-network,gis-centerline-intake,binational-roads,geo-freeway-interchange,geo-905-review,geo-road-surface-seams,geo-ramp-mouth,geo-freeway-survey,world-rail-runs}.test.mjs
node --max-old-space-size=145 --max-semi-space-size=1 --test --test-isolation=none frontend/tests/world-rail-rebuild.test.mjs
```

The same focused TypeScript check passed. Source gates above still apply.
Next, verify joins to separate through and branch pavements at the wide
end, including the transition from shoulder panels to independent rails.
Keep installed layouts unchanged. Server wheel contact, braking, wet
handling and two-player recovery are unverified for these fixtures.

### R06 · District clearance for a shared apron · parent `d532b6cd287046c213675504c290f41ba1c97cd7`

Running the district review on the 36 m trials exposed 11 false crossings
per direction. The independent rectangular strips treated the two GPS
paths as stacked pavement. Reproduce with the two commands above, now
47 + 8 tests passing. The negative control omits the apron declaration.

On a single-lane right-hand ramp, `taperBeside` names the straight
one-way through link. The two share one plane, width, structural depth,
level and exactly one directed endpoint. Stationing must advance along
the through link and the offset must change monotonically between zero
and a full pavement width. The through strip covers its original width.
The ramp adds only the widening polygon at each station. Invalid references
or geometry block review with `invalid_taper`. Ordinary links keep their
existing rectangular checks. Do not use this field for banking, curved
mainlines or a ramp that has begun changing level.

Both synthetic mouths now produce zero internal crossings. An independent
overhang outside the through strip still fails at 4.16 m for a 4.5 m probe,
including after rotation and translation. Lowering it across the apron
reports a surface conflict. Moving it clear removes the conflict. The
district modules passed strict TypeScript locally. GitHub's frontend type
check passed on the parent. No change to source permissions, real survey
evidence or runtime placement. Next, continue the wide-end seam and rail
transition checks above.

### R06 · Wide-end seams · parent `a3544bd673accea7da646ff64b29a92623f3d84b`

Add `node --test frontend/tests/geo-ramp-end-seam.test.mjs` to the commands
above. All 58 focused tests passed locally without skips. Frontend lint and
type checking passed in [parent CI](https://github.com/Avensky/Avensky/actions/runs/48558153215/job/149193075905).

The four synthetic tapers now have independent 24 m test extensions.
All eight joins routed to the correct arm. The 952 static track samples
found support. Moving each arm 20 mm away along the 4% grade also passed
GPS and all 952 samples. A ray at each gap midpoint missed. The new
`rampEndSeam` comparison measured the 20 mm plan separation and 0.8 mm rise
from the actual terminal rows. It checks both halves of a straight,
equal-width join including both interior corners. Keep this check alongside
the sampled track screen. Sixteen horizontal rays 1 cm before and after
the outer rail joins hit the expected panel owners.

No live alignment, survey or driving evidence changed. Next, check the
independent arms through a change in grade, including axle clearance
across the join and intentional negative cases. Keep the R05 evidence
requirements and the existing generated connector failures open.

### R06 · Axle clearance across the wide end · parent `05222ae14b95d5d80ccdea5dfe0f7fbed3f9e885`

Use `rampEndSeam` first, then `rampJoinProfile` on each directed link
and its continuation. The review follows the actual terrain row centers
in travel order and slides the axle chord across the seam. Detached,
reversed or short approaches cannot establish clearance. Check both
the road class grade and the remaining clearance margin.

The synthetic 72 m taper rises at 9% along local +Z. The outgoing
through lane falls at 9% and the branch at 12%. The comparison eases
each grade change over the first 12 m of its extension with a parabola
sampled every metre. Reversing the travel direction gives the same
intrusion to the precision shown. All terminal rows meet within 0.01 mm.

| Centerline | Low car, 2.6 m wheelbase | Truck, 6 m wheelbase |
| --- | ---: | ---: |
| Through, abrupt → eased | 117.0 → 14.3 mm | 270.0 → 68.4 mm |
| Branch, abrupt → eased | 136.5 → 16.6 mm | 315.0 → 79.8 mm |

Assumed clearances are 100 and 300 mm. The abrupt branch fails both,
despite meeting the class grade limits. The eased profiles clear both.
This is a static comparison. It omits suspension, bank, overhang and
driver input. No real alignment, direction or deck height is established.

All 60 focused tests across the eleven suites above passed without skips
under Node 24.22.3. To fit local memory, run each separately with
`node --max-old-space-size=96 --max-semi-space-size=1 --test --test-isolation=none frontend/tests/geo-ramp-end-seam.test.mjs`
as the example. Next, compare GPS turn heights against the physical
grade break on both continuations. Keep the R05 gates open.

### R06 · GPS at grade breaks · parent `d3234fb6bf625371703aef6f07356e38dc447599`

The same synthetic trials now compare the existing GPS steering arc with
`projectRampTurn` in `frontend/scripts/ramp-end-seam.mjs`. The offline
candidate retains the plan coordinates, splits each chord at triangle
edges and reads heights only from the apron and designated arm. It rejects
a detached seam, unsupported spans and endpoint heights on the wrong deck.
The negative control shifts the GPS path 6 m vertically.

| Maximum absolute track difference | Through | Branch |
| --- | ---: | ---: |
| Existing arc, abrupt grade | 222.6 mm | 44.5 mm |
| Existing arc, eased grade | 9.3 mm | 3.8 mm |
| Projected arc, either grade | 0.0 mm | 2.0 mm |

These values are rounded to 0.1 mm. The two offset probes compare to
centerline height, so cross-track slope contributes. On the abrupt branch
the existing arc was 32.8 mm low at the exact join. The projected arc
crossed the join at design height. Rays 1 mm on either side identified
the correct physical owners in all eight cases. The abrupt grade still
fails the separate axle screen. No runtime routing or geometry changed.

All 61 focused tests passed with the same one-suite-per-process command.
Next, check closure and opposite-level exclusions when more than one
apron occupies the same plan. Preserve the source gates and require
vehicle replays before making handling claims.

### R06 · Directed turns on stacked aprons · parent `87b422944ad801265cdb73649f156b538bd4dc68`

`projectOpenRampTurn` in `frontend/scripts/ramp-end-seam.mjs` resolves
the requested incoming and outgoing road IDs before height projection.
Supply both link-to-arm bindings per mouth, the explicit level and the
same closed-ID set used for GPS. A link or outer-arm closure excludes
that movement. Closing an apron excludes both movements on that deck.
A reversed turn, ambiguous ID, mismatched arm or other level cannot
substitute for a closed route. This is an offline review helper.

Run `node --test --test-isolation=none frontend/tests/geo-ramp-turn-ownership.test.mjs`
under Node 24. Six tests passed. Synthetic merges and diverges used
72 m tapers and 4% grades. The 0 m and 6 m deck trials gave 48 matching
Rapier owner hits across eight movements, probing 1 mm, 25 cm and 75 cm
either side of the join. Equal-height negative controls isolate the
level check. These are static rays. The tests supply short synthetic
paths and do not demonstrate a vehicle drive or full GPS route search.

The network and GIS suites passed 19 tests. Nine larger suites were
terminated by the local memory limit before completion. The previous
head's four GitHub workflows passed. Keep R05 rights, direction, datum
and surveyed deck gates open. Next, exercise the selector against actual
lane adjacency after closures and screen stale route requests. No live
world, server replay, browser, device or multiplayer results changed.

### R06 · GPS adjacency after closures · parent `30d507ca42d7675460c862856614b62b53c19afa`

`projectMappedRampTurn` resolves a directed pair of stable road IDs
against the current driving map. It requires one legal next lane and
uses the existing `laneTurn` curve. The closure set can reject stale
adjacency even before a map rebuild. The rebuilt graph also rejects the
missing movement with an empty closure set. Closing the lower branch
or its extension renumbered the upper lanes in both synthetic layouts.
The other three projections retained the same coordinates and owners.
Duplicate and missing exits were rejected.

Run from the repository root with Node 24.

```sh
node --test --test-isolation=none frontend/tests/geo-ramp-gps-turn.test.mjs
node --test --test-isolation=none frontend/tests/geo-ramp-turn-ownership.test.mjs
```

For the eight generated steering arcs, 496 merge and 496 diverge Rapier
track probes at ±0.85 m lateral offsets found the selected pavement.
The largest reported absolute height difference was 0.6 mm. These static
samples omit suspension and tire dynamics. The fixtures use assumed
heights and contain no surveyed alignment.

The nine memory-limited suites from the preceding pass all passed on
retry. Across the eleven earlier suites and two new suites, 69 tests
passed with zero skips. Local runs used separate processes, a cache of
Node-stripped TypeScript, reduced heap sizes and more frequent garbage
collection. No runtime map, shared save or installed geometry changed.
Next, check a closure on the common stem across a full directed passage.
A legal wide-end turn alone cannot establish end-to-end reachability.
R05 evidence and authoritative vehicle replay requirements remain open.

### R06 · Common stem reachability · parent `bfc0dbfb447576dd1ae24545bba07946cf0324c5`

`reviewRampPassage` now follows legal GPS exits from the shared stem
to an outer arm or in the reverse direction for a merge. The search
allows only the three bound road IDs. It requires one terminal lane at
each end of this synthetic single-lane design. The through passage uses
three lane segments and the curved passage uses fourteen successive lane segments.

Closing the lower stem left both local wide-end turns intact but removed
both complete lower passages. Both upper passages retained their original
results. Tests also cut the stem adjacency while retaining its lane and
substituted a stem from the wrong deck. Both checks rejected the passage.

All 71 Node 24 tests passed together across 13 serial suites with no
skips, including the previous memory-limited cases. To reproduce with
normal memory, run from the repository root in Bash.

```sh
for suite in regional-road-network gis-centerline-intake binational-roads geo-freeway-interchange geo-905-review geo-road-surface-seams geo-ramp-mouth geo-freeway-survey world-rail-runs world-rail-rebuild geo-ramp-end-seam geo-ramp-turn-ownership geo-ramp-gps-turn
do
  node --test --test-isolation=none "frontend/tests/$suite.test.mjs" || exit 1
done
```

Next, check both GPS steering arcs at the narrow fork against
the shared apron, including off-center contacts. Keep these offline trials
separate from real interchange geometry until the R05 gates clear.

### R06 · Narrow fork steering arcs · parent `785841671652321d70a063963efba14c90ecb220`

The passage review now projects the common-stem turn selected by lanePath
onto the shared apron alone. It uses the same triangle-edge splits as the
wide-end check. Closing the sibling lane left each selected fork unchanged.
A stale endpoint six metres above its owner failed projection.

Across eight synthetic arcs on two levels, 508 merge and 508 diverge
Rapier probes at ±0.85 m found the named apron. Maximum reported height
difference was 0.6 mm. Pinching the pavement to 40 cm on one side left
the centerline intact but exposed missing track support, even with another
collider at the same height. Moving that edge across the centerline also
failed the interval check.

The 13 suites above passed together on Node 24.22.3 with 74 tests and
zero skips. Repeat the new cases with
`node --test --test-isolation=none frontend/tests/geo-ramp-gps-turn.test.mjs`.
These are offline tests with assumed design heights. R05 permissions,
directions, datum and measured decks remain open. Next, screen the full
path between turns, including the curved link's internal steering arcs.
No installed geometry, vehicle replay, multiplayer or device changes.

### R06 · Continuous passage coverage · parent `c3afd1c2ceb3978bd948f8dbbdd4e20806528436`

Before this change, a synthetic shortcut between the first and last
curved-link lanes reduced the passage from fourteen lanes to four and
still passed review. Raising an intermediate lane endpoint by 6 m also
passed. Both mutations now fail in each direction. The check uses the
single-lane trial's one-lane-per-chord contract and shared junction IDs.

The review returns three consecutive runs in travel order. Only the
wide-end turn admits both the selected outer arm and apron. The remaining
runs follow their respective collision faces through the trimmed lane
ends and internal GPS turns. The test also rejects a displaced outer
endpoint and checks that the three runs meet within 0.01 mm.

Node 24.22.3 passed 76 tests across the same 13 suites with no skips.
The eight complete synthetic passages had zero missing owner hits over
4,288 merge and 4,284 diverge probes. Maximum reported vertical difference
was 4.6 mm at the ±0.85 m offsets. The probes compare offset pavement
height with centerline height. They do not measure suspension travel.

Next, reject stale merge priorities after adjacency rebuilds. Check yield
targets against the surviving through lane on the selected deck. R05
source and surveyed deck requirements remain unresolved. No real alignment,
server replay, browser, multiplayer or physical-device evidence was added.

### R06 · Merge priority after closures · parent `168f433de11eae66db71e197eec4795b1fd75e1d`

The synthetic passage review resolves the yield target against current
lane indices and returns the through road's stable ID. The target must
enter the same junction, remain non-yielding and connect to the same
stem. Removing the through link removes that target. Closing just its
outside arm leaves local priority intact.

The two new tests failed on the parent. Reusing a prior index after a
lower closure, selecting another level, repeating or omitting the target,
disconnecting the through lane and adding a yield to a diverge now fail
review. All 78 tests passed together on Node 24.22.3 across the 13 suites
above, with zero skips. These checks do not simulate traffic behavior.
No surveyed geometry, live edits or authoritative driving evidence.

Next, check whether lateral track coverage stays continuous between the
quarter-metre samples on tight forks. Keep source permission, direction,
datum and surveyed deck verification independent of synthetic results.

### R05 · Native endpoint order and Z coverage · December 10, 2026

Parent `7a227f45c6211dd3584cc88269b5e75b037b517e`. Run from the root.

```sh
node scripts/gis/review-interchange.mjs --pilot --native
node scripts/gis/review-interchange.mjs --pilot --trace
```

The first command reuses the bounded pilot envelope and requests native
EPSG:2230 geometry with Z. Compare both ends of each line against the
recorded from/to coordinate pairs in both orders. The 0.01 US survey foot
limit tests internal consistency only. It cannot establish field accuracy.
The [layer](https://geo.sandag.org/server/rest/services/hosted/Roads_All/FeatureServer/0)
advertises Z and labels F as From. All 58 records carried F. All 58 matched
the forward coordinate order only, with a maximum horizontal discrepancy
below 0.000524 US survey foot. This checks digitization. Travel permission
and allowed turns still need independent evidence.

All 1,221 returned Z ordinates were zero. No surveyed deck height or
vertical datum follows from those values. Neither Z support nor a nonzero
coordinate enables the deck gate. Three records still lack confirmed
status. Both commands exited 1 as expected. The repeated trace matched
byte for byte with 41 candidate joins and 16 open ends. Only aggregate
findings are retained here. The City listing and service-specific notice
linked above remain separate evidence for the rights review.

All 81 tests passed across the 13 suites above on Node 24.22.3. Synthetic
controls cover reversed, displaced, ambiguous and missing endpoints,
nonzero Z, measures without Z, wrong frames and incomplete responses.
Next, reconcile candidate node flow against independent travel-direction
evidence and investigate the three unconfirmed records. The narrow-fork
track interval study remains available independently. No real alignment
or map changes, vehicle replay, browser or device verification.

### R05 · Westbound SR 905 to northbound I-5 · December 10, 2026

Parent `eef8b36676eae6f91f625c404638c0dcb42eab39`. The [Caltrans SR 905
report](https://roads.dot.ca.gov/?roadnumber=SR-905) at 02:16 Pacific on
December 10 named this connector in a temporary construction restriction.
The report is dynamic. It corroborates the movement, without establishing
individual GIS segment permissions, availability or a permanent closure.

Run `node scripts/gis/review-interchange.mjs --pilot --native`. Among
55 eligible F-coded records, the shortest candidate chain contained six
segments in recorded order. The opposite interpretation yielded no match
within the query bounds and named connector subset. The search includes
class 1 ramp records, requires matching nodes and relative levels and checks
the actual endpoint separation in native coordinates. It emits no geometry
or route IDs. These are alternative interpretations of one named movement,
not a reverse driving test.

Both live queries matched. Exit 1 remains expected for three unconfirmed
statuses. All 83 tests passed with zero skips across the same 13 suites.
Synthetic controls reverse the source order and break individual joins.
Next, seek independent corroboration for the remaining movements and
resolve blank status records. Keep the datum, measured decks and rights
gates open. No installed layout, physics replay or device result changed.

### R06 · Continuous narrow-fork track checks

Parent `365edecbf54d3641a7c86728797efad2c5fb234f`. A synthetic right-edge
notch passed all 156 static Rapier probes at the existing spacing. Splitting
both ±0.85 m tracks at the selected apron's triangle edges exposed a
12.366 mm unsupported interval from z = 0.090066 to 0.102432 m. The new
test compares its length against the two edge slopes. An overlapping
collider cannot supply the missing apron.

`reviewRampPassage` now reports `fork.tracks.gaps` with signed offset,
endpoints and horizontal length. Consecutive chord offsets are joined by
straight segments. The interval check uses the existing surface lookup
tolerance and ignores splits below one micrometre. Keep the separate
Rapier normal and height checks. All eight synthetic fork paths across
two levels, both directions and both arms had zero gaps.

Node 24.22.3 passed 84 tests across the 13 suites above with zero skips.
No installed layout, wheel replay or device result changed. Next, extend
the interval comparison to the wide end where two pavement owners meet.
R05 still needs direction, status, rights, vertical datum and deck evidence.

### R06 · Track ownership through the wide end

Parent `4e60504a3b1e8b726214d205f2c15f873383b4da`. Each of the three
runs now checks its own footprint. Only the wide-end turn can use both
the apron and its bound outer arm. Shifting the synthetic centerline
3 m toward the sibling leaves the center supported but puts one track
over that sibling for exactly 1 m. Both merge and diverge reported the
missing metre with the sibling open and closed.

All 86 tests passed across the same 13 Node suites with zero skips.
Within the eight nominal passages, 932 merge and 932 diverge intervals
had no horizontal gaps. The separate 8,572 Rapier probes retained their
4.6 mm maximum vertical difference. Next, check lateral continuity across
the boundaries between runs when their chord headings differ. R05 survey
gates remain open. This is offline synthetic coverage only.

### R05 · Both I-5 approaches to eastbound SR 905 · December 10, 2026

Parent `4bfe2e6b70d2aa13b8163c43f7c5b843e03eb5cc`. The [August 4 Caltrans
notice](https://dot.ca.gov/caltrans-near-me/district-11/news/20260804-i5sr905closure)
identifies the northbound connector and describes the southbound connector
in its detour. It is historical evidence for the movements. It does not
establish current availability or authorize individual links.

Run `node scripts/gis/review-interchange.mjs --pilot --native`, then
repeat with `--native-east`. The first query misses the northbound
connection. At its class 8 exit, an adjoining-node lookup found two
class 2 SR 905 eastbound records at the same relative level. The second
query adds only that class and road name inside the original bounds. The
search requires a named ramp before class 2 and follows it to a class 1
destination without switching back to another ramp.

| Candidate movement | Original 58 records | Expanded 65 records |
| --- | ---: | ---: |
| SR 905 west to I-5 north | 6 segments | 6 segments |
| I-5 north to SR 905 east | no match | 5 segments |
| I-5 south to SR 905 east | 11 segments | 11 segments |

No opposite-order matches. The expanded summary repeated byte for byte.
All 1,237 Z values were zero. Three class 1 records still had blank
status (two I-5 north, one I-5 south) and stayed excluded. Both commands
returned 1 for unresolved review. All 88 tests passed across 13 suites
on Node 24.22.3. No source geometry retained or installed. Next, check
the westbound-to-southbound movement independently. Keep source rights,
segment directions, vertical datum and measured deck gates closed.

### R05 · Westbound SR 905 connections · December 10, 2026

Parent `dcd09ce54c84ec14d45e380cfcf1100a614af3be`. The [September 8 Caltrans
notice](https://dot.ca.gov/caltrans-near-me/district-11/news/20260908-sr905closures)
names three movements. The notice describes temporary closures and does
not certify the status or direction of individual records.

Run `node scripts/gis/review-interchange.mjs --pilot --native-905`. This
adds nine westbound class 2 records to the eastbound query, in the same
bounds. Class 2 may extend either named mainline on its own side of the
ramp. Require class 1 endpoints, a named connector, matching levels and
matching source nodes and coordinates. Exclude an apparent shortcut via
an eastbound on-ramp.

| Candidate movement | Forward source order | Reverse |
| --- | ---: | --- |
| SR 905 west to I-5 south | 16 segments | None |
| I-5 north to SR 905 west | 17 segments | None |
| I-5 south to SR 905 west | None | None |

The earlier three counts remained 6, 5 and 11. Both runs produced identical
summaries and exited 1 for unresolved review. Of 74 records, 71 qualified
and three lacked confirmed status. All 1,263 Z values were zero. Keep
publication rights, travel direction, datum and actual deck heights open.
No geometry was saved. Next, trace why the southbound exit lacks a match
without permitting an opposite-direction detour.

All 90 tests passed locally across the 13 Node suites. Separately, the
[parent coastal CI replay](https://github.com/Avensky/Avensky/actions/runs/48588472343/job/149301643731)
failed its four-wheel check on the warm return at [299.68802, 7.899948,
37.967896] and 12.07 m/s. Reproduce with the regional server fixture and
`node --test deploy/staging-access/regional-coastal.test.mjs`. That route
is outside this survey. No new driving or device result.

### R06 · Track continuity between runs

Parent `0927339b6c096767bedb2aec078bbffc362d756b`. Inspect both
`reviewRampPassage(...).joins` in travel order alongside the three runs.
Each join checks the straight sweep between the two chord offsets using
only the shared pavement ID. Mismatched owners and disconnected 3D
endpoints reject the review. A straight join has no sweep to check.

Both separate runs passed on a synthetic right-angle corner with a notch.
The new join check found 0.471020 m of unsupported track in each travel
direction, with the signed offset reversing as expected. The eight
nominal passages across two levels had 16 joins, 16 nonzero track
intervals and no join gaps. The 8,572 static Rapier probes still had a
maximum vertical difference of 4.6 mm. All 91 tests across the same
13 suites passed on Node 24.22.3. No server or physical-device result.

Next, check vertical steps along both offset tracks across the two
pavement owners, including where their plan footprints meet but heights
differ between samples. R05 still needs the southbound exit review and
independent source, direction, datum and deck evidence.

### R05 · Southbound exit convergence

Parent `ad4492f2cbf7e53b02baf8180fa134cb9c7b5f01`. On December 10, 2026,
`node scripts/gis/review-interchange.mjs --pilot --native-905` reported
one shared off-ramp entry in forward source order and zero in reverse.
The southbound approach uses two class 1 records labelled as eastbound
on-ramp before the class 9 southbound exit. That exit and the westbound
mainline feed the same class 9 westbound off-ramp at the same relative
level. This explains why treating a meeting node as a permitted turn
would give a misleading result.

The new `south5SharedExit` count stops at convergence. All six mainline
results stayed unchanged and the command exited 1. The southbound to
westbound mainline movement remains unresolved. The next survey check
is the onward connection to Tocayo Avenue, with independent evidence
for turn permissions. Rechecked the [service item](https://geo.sandag.org/portal/sharing/rest/content/items/66ca42638c794646aa85f689a613a5f2?f=pjson)
modified December 1. Its notice addresses fine-scale accuracy and
attribution at the 1:24,000 threshold. Retain aggregate evidence only
pending rights review. No deck heights or vertical datum inferred.

Node 24.22.3 passed 92 tests across 13 suites with zero skips, including
synthetic reversed flow, wrong level, unknown status and wrong road
controls. No new vehicle, multiplayer or device evidence.

### R06 · Vertical steps across turn tracks

Parent `c7732603cbd7336876cf94b74906a126d1323ce2`. Compare the upper
surface immediately before and after each collider edge on each offset
track. Reset at a gap. A synthetic 4 cm overlap between ray stations
revealed a 40 mm step in either direction and 44 mm maximum separation.

`node frontend/scripts/review-905.mjs --compare-directions` still exits 1.
The eight generated turns span 232 intervals, with 2.957683 m summed
unsupported length across both offsets. The ramp to `bi-i5-1-0` has the
largest step (90.28 mm) and overlapping surface separation (191.41 mm).
These are offline layout defects. No surveyed elevations or gameplay
results. Node 24 passed 94 tests across 13 suites without skips.

Next, locate the worst steps by track and owner for join repair. R05
still needs Tocayo connectivity, permissions and deck evidence. Separately,
[parent server CI](https://github.com/Avensky/Avensky/actions/runs/48595785105/job/149328114440)
reported three grounded wheels on the warm coastal return at offset 1434.
Capture individual wheel evidence before attributing this to a seam.

### R06 · Locate turn steps by collider

Parent `4344cc8ab6b671f120e2bb974bac3d328a4aafb1`. The continuous
review now records signed rises above 0.01 mm in magnitude, track offset,
XZ and the owner on each side of a seam. Rapier checks both adjoining
intervals up to 1 cm inside each edge, limited to half the interval.
The ray delta includes local grade. A separate unfiltered ray identifies
other surfaces covering the join.

On the eight generated turns, the six step locations agreed with Rapier
on all twelve owner IDs. The largest was a 90.28 mm drop from
`bi-i5-905-ramp-0` to `bi-i5-1-0` on the +0.85 m track at
(1053.505, 2079.628). The owner-filtered ray drop was 90.42 mm.
`bi-sr905-west-0` covered both probes, with only 0.21 mm between its
heights. A topmost-only test would conceal the owner transition.
These are generated game coordinates. Actual wheel support and surveyed
deck heights remain open.

`node frontend/scripts/review-905.mjs --compare-directions` repeated
byte for byte and still exited 1 for unresolved geometry. Node 24 passed
101 tests across 15 files without skips, including a synthetic 6 mm
landing under another road, both directions and a missing owner.
Next, compare the covering ribbon's actual overlap with legal turn
ownership before changing any grade. R05 still needs Tocayo turn rights
and independent deck and datum evidence.

### R06 · Competing pavement over the connector

Parent `90866ec7d4695d8f6e78e3068b37987c04377c30`. The same review
now records a foreign top surface above a valid movement collider
separately from missing support. It uses the existing two-metre ray
window and excludes height ties within 0.01 mm. Counts include repeated
chord ends and are not length percentages.

On the generated two-way connector, `bi-sr905-west-0` was higher at
816 of 816 lane probes and 536 of 826 turn probes. Maximum separation
was 105.0 mm on the connector and 170.5 mm on the turn to `bi-i5-1-0`.
Both synthetic one-way trials retained 408 of 408 covered lane probes.
Direction alone cannot resolve the stacked pavement. Next, compare the
connector and westbound ribbon footprints against shared-exit evidence
before assigning a separate ramp or a shared carriageway. Neither this
overlap nor an unfiltered ray establishes real turn permissions, deck
elevation or moving tire contact.

All 101 Node tests from the preceding checkpoint passed again with zero
skips. The comparison report repeated byte for byte and exited 1 as
expected for the unresolved geometry.

### R06 · Connector footprint and surface order

Parent `cdd219922d5fd76f686d43afd8fb7b74d56b4106`, December 10, 2026.
Run `node frontend/scripts/905-footprint.mjs` and
`node --test frontend/tests/geo-905-footprint.test.mjs` from the root.
The review clips the generated solid triangles in XZ, partitions shared
area at the ±0.01 mm height thresholds and rejects self-overlapping meshes.
The tests independently sample both extrema with `landSurvey`.

Of 761.602 m² on the connector, 761.364 m² overlaps the western SR 905
ribbon. SR 905 is higher over 756.990 m², lower over 4.285 m² and tied
over 0.088 m². Its height relative to the ramp ranges from −1.97 mm
at XZ (1108.458, 2051.294) to +131.04 mm at (1056.498, 2091.361).
Thus a blanket elevation adjustment could worsen the opposite end.
Removing the connector would leave 0.238 m² outside the western ribbon
and would require a separate GPS and approach support review.

R05 found a common off-ramp entry in source order. That does not prove
these two generated surfaces represent the same legal travel path.
Keep installed geometry unchanged. Next, compare the existing directed
movements against a synthetic shared-surface trial, including the uncovered
edges and both I-5 joins. Tocayo connectivity, rights, vertical datum and
independent deck observations remain open.

Node 24.22.3 passed all four new tests with local esbuild transpilation
of TypeScript imports. Two CLI outputs matched byte for byte. Direct Node
TypeScript loading and the larger Rapier suite hit local memory limits.
No new server, driving, multiplayer or device evidence.

### R06 · Synthetic shared collider trial

Parent `3c6683e8a84d9f41515de32b4a3a75e6a77fbcdf`. Run
`node frontend/scripts/905-shared-trial.mjs` to compare identical GPS
paths with the installed connector owner and a synthetic substitution
of the western SR 905 collider. No new lane, turn permission or deck
is created. Both directions retain the same sampled paths. The existing
continuous ±0.85 m track review includes sweeps around chord corners.

All four I-5 turns and both connector runs had zero measured gaps and
steps in the trial. Total unsupported turn track fell from 2.957683 m
to 0.924209 m, all entering the connector from `bi-sr905-0`. The first
gap starts at XZ (1110.802, 2055.176) on the −0.85 m track. Returning
to that section still encounters 9.62 and 18.19 mm upward steps. The
larger one sits at (1112.086, 2060.054). This rules out a simple collider
swap as a complete repair.

The new test `node --test frontend/tests/geo-905-shared-trial.test.mjs`
passed locally with the preceding Node 24/esbuild setup. Two reports
matched byte for byte and exited 1 as intended for residual defects.
Next, test a synthetic common terminal cross section at the eastern
join and check through traffic alongside these eight turns. Keep legal
directions, vertical control and moving wheel contact as separate gates.

### R06 · Synthetic common SR 905 terminal

Parent `33866bd3f248e6a2986af44ec172c49793506bb3`, December 10, 2026.
Run `node frontend/scripts/905-terminal-trial.mjs`. The comparison fixes
the generated GPS paths and substitutes the western collider for the
connector. The two connector runs, eight turns and both SR 905 through
movements now share one test. The prior trial plus through traffic had
1.854813 m of summed unsupported track and nine missing Rapier probes.

Each alternative copies one SR 905 terminal edge onto the other ribbon.
The unrounded cases closed all sampled gaps. Repacking at the generator's
usual precision displaced a corner by up to 1.33 mm and introduced
steps up to 0.0252 mm. The anchored cases enclose the grid in millimetre
bounds and encode both terminal rows to nine normalized decimal places.
Interior rows keep five places. The point arrays grew by 46 bytes keeping
the west edge and 45 keeping the east. Both ends stayed within 0.001 mm
of their target coordinates before Rapier conversion.

For each anchored trial all 1,926 static Rapier rays found an allowed
owner. Continuous track checks reported no gaps or steps above the
existing thresholds. CLI success screens the join only. The largest
offset-track height difference from GPS on the turn from `bi-i5-0-1`
was 0.2636 m keeping west or 0.2805 m keeping east, near XZ
(1061.622, 2087.7235). Through traffic peaked at 0.0402 m and 0.0186 m
respectively. Next, separate centerline height error from lateral slope
at the I-5 join and check the adjoining runs before choosing a profile.
No direction, level, survey rights, datum or deck evidence changed.
No installed geometry, moving wheel, server, multiplayer or device results.

Node 24.22.3 passed 69 tests without skips. Two reports matched byte
for byte. Changed-file ESLint passed. Reproduce from the root in Bash.

```sh
node --test --test-concurrency=1 frontend/tests/geo-{905-*,binational-survey,freeway-*,ramp-*,road-surface-seams}.test.mjs frontend/tests/regional-road-network.test.mjs
cd frontend
node_modules/.bin/eslint scripts/905-terminal-trial.mjs tests/geo-905-terminal-trial.test.mjs
```

### R06 · Separate GPS height from lateral rise

Parent `7a17e73b805047ff0d030c65adc4091183eb2d34`, December 10, 2026.
The terminal trial now casts a third static ray at the GPS station.
It reports the signed center and lateral contributions at the worst
track sample, with both collider owners. A synthetic split deck with a
higher foreign surface verifies that unsupported centers remain unknown.

Both anchored alternatives supported all 963 center probes in addition
to the 1,926 offset probes. On the turn from `bi-i5-0-1`, at center XZ
(1060.9256, 2088.2109), the western ribbon was 244.2 mm above GPS when
keeping west and 260.6 mm above GPS when keeping east. Moving 0.85 m
laterally added only 19.5 and 19.9 mm respectively. Values are rounded
individually. Both rays hit `bi-sr905-west-0`. This is predominantly a
centerline mismatch in the synthetic ownership trial.

The preceding command passed 70 Node tests with zero skips. ESLint also
passed on `frontend/scripts/review-905.mjs` and both terminal trial files.
Repeated CLI outputs matched. Next, project the fixed connector GPS
profile onto the candidate owner and measure signed grades and axle
clearance through both I-5 joins. Keep the installed network unchanged
until directions, Tocayo access, rights and vertical control are verified.

### R06 · Project a fixed connector path across overlapping pavements

Parent `f977e94591bfc6f1ea859c6204ef0d26e3eab2a9`, December 10, 2026.
`connectorProfile` in `frontend/scripts/ramp-end-seam.mjs` takes a GPS
polyline and exactly two ordered, non-folded pavement owners already
bound to the same junction level. It retains XZ, cuts chords at physical
triangle edges and splits again where overlapping planes exchange which
one is higher. The signed grades follow travel order. An unsupported
interval, step over 0.01 mm, unresolved submillimetre span or unexpected
endpoint owner blocks the static axle calculation. This does not infer
levels or certify a survey.

Three synthetic cases passed in isolated V8 using the branch's geometry
and crest functions with TypeScript annotations removed. On a deliberately
sharp +20% to −10% crest the assumed low car and truck lost 95 mm and
150 mm of clearance respectively in either direction. The valley test
switched owner at 6.667 m inside a face interval. A 2 mm gap and a
50 mm step both rejected the profile. These are fixture values only.

The shell disconnected during baseline setup. Recheck with Node 24
and ESLint before applying this helper to both anchored alternatives.

```sh
node --test frontend/tests/geo-905-join-profile.test.mjs
cd frontend
node_modules/.bin/eslint scripts/ramp-end-seam.mjs tests/geo-905-join-profile.test.mjs
```

Next, include the adjoining lane runs in all four I-5 turns, identify the
two physical owners in travel order and compare worst signed grades and
minimum margins against the unprojected GPS paths. The trial must report
unsupported joins explicitly. No installed edits, real turn measurements,
Rapier rerun, moving vehicle, multiplayer or device results here.

### R06 · Full I-5 approach profiles

Parent `9520a877373bcb1cc687bdb87b2fac5e4b6baf33`, December 10, 2026.
Extending each GPS turn to include both complete lane runs exposes one
vertical step per movement in **both synthetic ownership trials**.
The isolated turns still pass their terminal check. Reproduce with
`node frontend/scripts/905-terminal-trial.mjs --strict-joins` (exit 1).
Inspect `trials[].movements[].join` on the two anchored alternatives.
The default terminal-only gate exits 0 and emits the same JSON.

| Travel relative to connector | Worst signed GPS grade | Keep west step | Keep east step |
| --- | ---: | ---: | ---: |
| From bi-i5-0-1 | +6.40% | +296.2 mm | +312.8 mm |
| From bi-i5-1-0 | +2.59% | +24.1 mm | +14.1 mm |
| To bi-i5-0-1 | −2.59% | −166.6 mm | −180.4 mm |
| To bi-i5-1-0 | −3.45% | −145.4 mm | −132.7 mm |

Peak absolute grade within a projected face stayed below 2.46%.
The solver keeps the jump separate. Static Rapier hits 1 cm either
side confirmed both owners and all eight signed changes within 0.3 mm.
The largest switch is at XZ (1064.1521, 2090.5561), from bi-i5-0-1 to
bi-sr905-west-0. The GPS paths alone gave at least 83.8 mm low-car and
256.4 mm truck margin. Projected clearance remains unknown at every step.

The previous helper passed Node and ESLint on retry. The R06 focused
command now passes 75 tests without skips on Node 24.22.3. ESLint
passed for both scripts and their tests. No installed changes, surveyed
deck conclusions, server driving or physical-device results. Next, try
a shared synthetic apron across these four owner switches, preserving
the I-5 through lanes, then rerun the full profiles and offset tracks.

### R06 · Static shared apron across I-5

Based on `6c96a24cde63106783a3102569957972b21a7202`. Run
`node frontend/scripts/905-apron-trial.mjs` on Node 24.22.3.
The synthetic comparison retains both anchored SR 905 alternatives,
the generated GPS plan and the shared western collider. Baselines
also exposed two offset gaps (0.418 and 0.974 m) from bi-i5-1-0
to bi-i5-0-1, with six missing track hits and four center misses.
No axle estimate crosses that gap.

The trial shares the northern I-5 edge at assumed game Y 4.57 m,
holds 30% of each adjoining I-5 cell flat and varies the flat
fraction of the last western cell. At 50%, the east-aligned variant
still separates by 22 mm at a corner outside the tracks. At 52% both
variants agree throughout the overlap. All four turns and both through
movements had continuous profiles, zero track steps or gaps and no
missing static Rapier hits (9,906 offset and 4,953 center probes per
variant). Minimum static centerline margins exceeded 96 mm for the
low car and 292 mm for the truck. The fixed GPS heights still differ
from track hits by up to 0.576 m. Next, compare projected GPS heights
on the same directed routes and check the transitions beyond the apron.

The focused suite passed 77 tests without skips, ESLint passed for
the changed scripts and test, and two JSON runs matched byte for byte.
Exact trial vertices only. No survey, deck or datum inference, installed
changes, server replay, multiplayer or device verification.

### R06 · Project both junctions onto synthetic pavement

Parent `7f2a79643a057ba63241a308a6d88471eb878870`. Rerun
`node frontend/scripts/905-apron-trial.mjs` and inspect `projections`
for each continuous trial. Preserve every GPS plan bend, insert face
and owner crossings, then ray-test the projected heights. The two
west/ramp reversals use one explicitly bound collider. All other
movements still require two ordered owners.

At 52% the west- and east-aligned variants covered 12 directed
movements with 7,893 and 7,898 center probes respectively. Maximum
center error rounded to 0.0 mm at 0.1 mm precision. No missing hits,
offset gaps or steps. Track-to-center differences reached 7.3 mm on
two-owner movements and 33.7 mm on the two shared-owner reversals.
The latter change heading by 179.22 degrees in the generated GPS graph.
A continuous vertical profile cannot authorize these turns. Next, test
directed exclusions for those two reversals while preserving both
through routes, legal alternatives and collider identity in isolation.
Independent Tocayo direction, rights, datum and deck evidence remain open.

Node 24.22.3 passed 78 focused tests without skips. ESLint passed on
the changed scripts and tests and repeated CLI JSON matched. Offline
synthetic comparison only. No installed route edits or driving evidence.

### R06 · Directed local routing and closure comparison

Parent `f47507990b84d8871e97a47da847f8a50e2affd4`. Run
`node frontend/scripts/905-directed-trial.mjs`. Both synthetic 52%
alternatives use the existing lanePath turn filter and rebind each
arm at the connector's actual junction. A changed lane index is fine.
A different node, GPS chord, height or collider invalidates the evidence.

Allowing all supported turns connects all 12 ordered arm pairs locally.
Excluding just the two 179.22° reversals leaves eight. I-5 and SR 905
each retain both through directions, and I-5 retains four movements
to/from the east. All four I-5 to/from west pairs lose their local
path. Closing the GPS ramp alone retains four through movements.
Closing its shared western collider retains only the two on I-5.
No global detour or real turn permission follows from this local trial.

The R06 suite plus `frontend/tests/gis-centerline-intake.test.mjs`
passed 99 tests without skips on Node 24.22.3. ESLint and repeat CLI
comparison passed. No installed edits or driving tests. Next, keep
the missing western movements explicit while tracing the R05 shared
exit onward to Tocayo. Check named, level-matched evidence separately
from travel permission and deck heights.

### R05 · Shared exit contact with Tocayo Avenue

Parent `e229327a556ccfcc8664df9ed1f706b264c3e168`. On December 10, 2026,
`node scripts/gis/review-interchange.mjs --pilot --native-tocayo`
queried the same Roads_All clip with only named class 3 Tocayo records
added. Of 76 records, two were eligible bidirectional Tocayo streets.
Tracing the shared class 9 westbound exit in source order reached one
of those streets by node, relative level and XY within 0.01 US survey
feet. Reversing the highway records reached none. Street contacts never
extend a motorway path.

Exit 1 remains expected. Three records lack confirmed status and the
southbound I-5 to westbound SR 905 mainline search still has no chain.
All 1,434 Z values were zero. This establishes neither turn permission
nor deck elevation. Only aggregate results retained. Next, cross-check
the destination and permitted movements against independent Caltrans
evidence before changing any graph. Rights and vertical control remain
open. No gameplay or installation changes.

Node 24.22.3 passed all 100 focused tests without skips, including
synthetic controls for wrong level, name, status, direction, node and
coordinate separation. Syntax and test ESLint checks passed.

### R05 · Distinguish westward street access from mainline access

Parent `f8afd6b4e1b38a97853d48c43dfdb1ba6e655256`, December 10, 2026.
The [November 20 Caltrans notice](https://dot.ca.gov/caltrans-near-me/district-11/news/20261120-sr905i5closure)
separately names southbound I-5 to westbound SR 905 and the westbound
movement from I-5 to Tocayo Avenue. The [September 8 notice](https://dot.ca.gov/caltrans-near-me/district-11/news/20260908-sr905closures)
also identifies the Tocayo exit. These historical closures corroborate
the destination. Neither assigns a permitted turn to specific source rows.

On `node scripts/gis/review-interchange.mjs --pilot --native-tocayo`,
the new `westwardTocayo` diagnostic found two consecutive shared exit
records followed by two reachable Tocayo street records. Require each
endpoint chord to decrease grid easting by more than 0.01 US survey
feet, matching node, relative level and plan coordinates at each join.
Only bidirectional Tocayo streets may be reoriented. Never return to an
exit from a street. This is a local geometric screen, independent of
the six motorway searches.

The command still exited 1 with three unconfirmed records, no southbound
to westbound mainline chain and no nonzero Z observations. Keep these
movements separate in #542. Next, review the proposed off-ramp versus
mainline destination binding against the directed GPS alternatives.
Publication rights, segment permissions, datum and deck heights remain
open. No installed graph changes or vehicle evidence.

Node 24 passed 133 focused tests without skips including an east-facing
mirror, a level mismatch and attempted exit re-entry. Syntax and test
ESLint checks passed. Only aggregate survey results are retained.

### R06 · Southbound exit destination and diverge comparison

Parent `28575b89980973178ef53ae22e25d5b75e85b122`, December 10, 2026.
Run `node frontend/scripts/905-exit-trial.mjs`. The trial splits only the
southbound approach in a disposable lane graph. A one-way stub ends
2 game metres before the western lane endpoint on a distinct terminal
node. This models a possible destination for the Tocayo exit. It does
not connect to an actual Tocayo street. The other three approaches
cannot enter the stub. All 12 existing local route decisions stayed
unchanged, including the missing southbound to westbound mainline path.
Closing the shared western collider blocks the stub. Closing just the
original connector lane leaves the stub reachable.

Both 52% apron alternatives used four upstream setbacks and three
western lane reaches measured from the end of that lane. Across the
24 synthetic cases, 12,996 projected center probes and 25,992 lateral
probes found support with no track gaps or steps. At 4 m reach, moving
the split 8 m upstream reduced the largest GPS chord heading change
from 30.05° to 10.20°. The minimum three-point radius rose from 2.22 m
to 7.68 m. Static 2.6 m and 6 m axle clearance margins were 96.6 and
292.1 mm. Sample radii depend on GPS spacing. Next, check swept vehicle
width and rear axle off-tracking before choosing a layout.

The R05 native Tocayo query repeated the two exit and two street records,
three unconfirmed statuses and 1,434 zero Z values. Exit 1 remains
expected. The service still identifies the SanGIS item linked above.
Keep publication rights, legal turns, datum and deck elevations open.
No installed changes, vehicle replay, multiplayer or device verification.

Node 24.22.3 passed 104 tests without skips using the R06 suite above
plus `frontend/tests/gis-centerline-intake.test.mjs`. Changed-file ESLint
passed and two exit trial reports matched byte for byte.

### R06 · Southbound exit wheel paths

Parent `6df85f6932496c1b2a5b93ba9ef3ef442f42afed`, December 10, 2026.
Run `node frontend/scripts/905-exit-trial.mjs`. The existing synthetic
GPS polyline now guides the front axle midpoint. The rear axle follows
a planar no-slip model, integrated analytically along each straight
chord. Each of four wheel paths uses the same two pavement owners and
triangle boundary checks as the connector. The 0.1 m spacing bounds
front travel per sample. Wheel trajectories between samples use chords.

Across 24 options and two assumed wheelbase/track pairs (2.6/1.7 m
and 6/2.3 m), 241,748 wheel intervals had no gaps or steps. At 4 m
reach the 8 m setback reduced peak rear axle deviation from 1.021 to
0.441 m for the short profile and from 3.161 to 1.978 m for the long
one. The latter still needs 41.74° peak equivalent steering. Reducing
the spacing to 0.025 m changed the two selected peaks in deviation
by less than 5 mm. This screen excludes body overhang, steering rate
and suspension. Next compare the actual vehicle envelopes and steering
limits before selecting a split.

Node 24.22.3 passed 107 tests with no skips in the R06 suite plus GIS
intake. Changed-file ESLint passed and both trial outputs matched byte
for byte. Repeating `node scripts/gis/review-interchange.mjs --pilot --native-tocayo`
returned exit 1. The 76 records still include three unconfirmed statuses,
1,434 zero Z values and no southbound to westbound mainline chain.
Source publication rights, legal directions, datum and measured deck
heights remain open. No installed edits, driving replay or device results.

### R06 · Chassis overhang and steering limits

Parent `e3f11874bbf0cdf60884e0ddb3003d4cdab326ab`, December 10, 2026.
`node frontend/scripts/905-exit-trial.mjs` now also compares stock
BRZ and Sierra collider corners. Dimensions and steering limits are
a snapshot of `avenlab-server/src/vehicle_setup.rs` at this parent.
The BRZ inherits 0.60 rad via GT86 and AE86. Sierra uses 0.66 rad at
low speed. Recheck those values when the vehicle definitions change.

All 241,875 corner intervals retained pavement with no vertical steps.
For either synthetic apron, only 4 m reach with 8 or 12 m setback kept
both equivalent steering angles within stock limits. At 8 m setback
the peaks were 23.93° and 30.42° respectively. At 4 m setback the
Sierra required 39.08°, above its 37.82° limit. The CLI requires
at least one supported pair within both limits on each apron. The
tighter cases remain in the comparison.

Node 24.22.3 passed 109 tests with no skips. Two trial reports matched
byte for byte. Changed-file ESLint passed. Reproduce from the root in Bash.

```sh
node --test --test-concurrency=1 frontend/tests/geo-{905-*,binational-survey,freeway-*,ramp-*,road-surface-seams}.test.mjs frontend/tests/{regional-road-network,gis-centerline-intake}.test.mjs
(cd frontend && ./node_modules/.bin/eslint scripts/905-{wheel-paths,exit-trial}.mjs tests/geo-905-{wheel-paths,exit-trial}.test.mjs)
```

These are static plan checks. Steering response, speed-dependent pickup
lock and collisions inside the footprint remain untested. Next, check
the two surviving alternatives against rail ends and divider clearance
before any server replay. All R05 source restrictions still apply.

### R06 · Rail openings on the synthetic exit

Parent `0b483c671710cc3856822d57a1e1b5df84adfa3b`, December 10, 2026.
Run `node frontend/scripts/905-exit-trial.mjs` and inspect
`chassis[].barriers` on the 4 m reach with 8 and 12 m setbacks.
The generator currently paints the centreline here. The screen adds
hypothetical 0.40 m rail strips on both edges and a 0.84 m median foot
on each flat approach for comparison only. Each run starts at the first
row of its flat cell. Distances follow that edge in vertex order.

Both vehicles cross edge 1 on both roads in both apron alternatives.
The other edges and medians stayed clear of the screened rectangles.
At 8 m setback the Sierra on the retained west alignment intersects
the I-5 strip near 4.14 m and the SR 905 strip near 16.61 m. The
conservative spans are approximately 4.01–7.08 m and 16.45–19.62 m.
Use the unrounded JSON for that candidate. Keep the approaches separate.

`sampled` clips the entire chassis rectangle against the finite strip.
`exclude` pads across and along it for motion between samples using
the maximum corner radius from the guided axle and the no-slip yaw
bound. Use this to reserve space for the modelled vehicle
sweep. It includes no driver tolerance or rail terminal treatment.
No rails have been installed. Next combine exclusions across permitted
movements and check trimmed panel colliders in Rapier, including end
caps. Source and deck gates remain open.

Node 24.22.3 passed 112 tests without skips with the previous command.
ESLint passed for all changed scripts and tests. Two JSON reports were
byte-identical. No moving vehicle, network or device tests ran.

### R06 · Fitted exit panels and end caps

Parent `70cb451dc0386f861035947ae0112ca7cc6f7162`, December 10, 2026.
Run `node frontend/scripts/905-rail-trial.mjs`. This synthetic comparison
combines BRZ and Sierra exclusions for the two 4 m reach exit paths
(8 and 12 m setbacks). Each alignment gets its own cuts. Both flat caps
sit inside the remaining rail lengths. Distances follow edge 1 from its
first vertex. Use the JSON for full precision.

| Alignment | I-5 opening (m) | SR 905 opening (m) |
| --- | --- | --- |
| Retain west | 4.000–7.126 | 15.916–19.620 |
| Adjust west | 4.000–7.126 | 15.905–19.613 |

Each alignment used 10 I-5 and 13 SR 905 fitted panels plus four flat
caps. The intact positive controls registered 2,838 intersecting poses.
The trimmed runs had zero in 78,200 Rapier plan-box queries at up to
0.025 m spacing. A separate reversed run checks both cap faces with rays.
These are sampled chassis footprints extruded through rail height. They
do not establish driver tolerance, crash safety or dynamic wheel support.

Node 24.22.3 passed 128 tests without skips. Run the previous R06 test
command with `frontend/tests/world-rail-{runs,rebuild}.test.mjs` appended.
Changed-file ESLint passed and two trial outputs matched byte for byte.
No installed edits, server drive or device verification. Next check the
remaining through and connector movements against both fitted edges
before selecting an opening. R05 permissions and deck evidence remain open.

### R06 · Through traffic and connector rail clearance

Parent `020718da24fd9133adc8707803a55ffdae196d3f`, December 10, 2026.
Run `node frontend/scripts/905-rail-trial.mjs`. On each synthetic
alignment, the four through and four filtered connector routes now
carry BRZ and Sierra headings continuously over the shared lane.
The exit-only rails intercepted 4,258 sampled poses across both layouts
(`edges[].local`). Eastbound SR 905 occupies the start of the I-5 run.
Both I-5 through directions cross the SR 905 run.

The combined fit reserves all eight movements plus both exit setbacks.
It drops the upstream I-5 remnant and cap, leaving stations 0–7.126 m
open. SR 905 needs 15.916–25.476 m with west retained or 15.905–25.493 m
with west adjusted. See `edges[].combined` for unrounded cuts. Across
both layouts the 586,020 sampled Rapier plan boxes hit no refitted
panels or caps. This checks only the two edge-1 runs.

Five of 16 local vehicle paths per layout exceed steering lock.
Both vehicles fail northbound I-5 to eastbound SR 905 (73.42° BRZ,
80.37° Sierra) and westbound SR 905 to northbound I-5. The Sierra
also fails westbound SR 905 to southbound I-5. Next ease the tight
northbound departure and recheck pavement, steering and barriers.
Keep R05 rights, permitted turns, datum and deck evidence open.

Node 24.22.3 passed 129 tests without skips using the previous suite
with test concurrency 2, including separate reruns of the surface seam
and regional network files after fetching their JSON fixtures.
Changed-file ESLint passed and two reports matched byte for byte.
No installed changes, dynamic drives, server replays or device checks.

### R06 · Northbound I-5 to eastbound SR 905

Parent `986eb4b8263e7c405f0301c11e82632578cf1c4f`, December 10, 2026.
Run `node frontend/scripts/905-rail-trial.mjs` and inspect
`alternatives[].eased`. The synthetic trial trims the two directed
tangents and inserts a circular arc sampled at most one degree apart.
It preserves the remainder of the shared lane and the second GPS turn.

| Radius | BRZ peak steer | Sierra peak steer | Static lock screen |
| --- | ---: | ---: | --- |
| 5 m | 30.83° | 42.58° | Sierra exceeds lock |
| 6 m | 25.83° | 36.25° | Both pass |
| 8 m | 19.42° | 27.59° | Both pass |

Both apron variants supported all four chassis corner tracks at 0.1 m
sampling. Neither existing edge-1 opening needed widening. The opposite
SR 905 edge intercepted 2,269 poses for the 6 and 8 m turns. Refitting
that edge separately for each radius and alignment gave zero hits in
584,610 Rapier plan-box queries across the four fits, each carrying
20 vehicle paths at up to 0.025 m spacing. For 6 m the edge-0 opening
runs from 26.114 to 35.867 m with west retained or 26.086 to 35.880 m
with west adjusted. At 8 m its far end moves to 37.403 or 37.435 m.
The two median strips and remaining I-5 edge cleared the new turns
with padding for motion between samples.

Node 24.24.0 passed 131 tests without skips using the preceding suite
with concurrency 2, including a separate rerun of the 21 GIS tests
after fetching the missing scripts/gis modules. Changed-file ESLint
passed and two JSON outputs matched byte for byte.

Next ease westbound SR 905 to northbound and southbound I-5 against
these same openings. Reproject the selected paths for grade, crest
and wheel checks before proposing any installed change. These plan
trials establish neither steering rate nor driving performance.
R05 rights, legal turns, vertical datum and deck elevations remain open.
No installed GPS changes, server replay, multiplayer or device evidence.

### R06 · Shared openings for both westbound turns

Parent `1d663009aea318d666f94bd75412aa6197e4f092`, December 10, 2026.
Run `node frontend/scripts/905-rail-trial.mjs` and inspect
`alternatives[].shared`. This synthetic comparison uses the 8 m radius
for all three tight turns. Both westbound movements retain the first
GPS turn and trim only the far end of the connector. Steering and
rear axle heading carry through the two junctions.

| Westbound SR 905 exit | BRZ peak steer | Sierra peak steer |
| --- | ---: | ---: |
| Northbound I-5 | 19.17° | 26.43° |
| Southbound I-5 | 19.42° | 27.59° |

All three eased paths retained chassis corner support on both aprons.
The five local steering limit failures fell to zero per alignment.
The four rails reserve prior cuts and all 20 paths including both exit
setbacks. I-5 edge 0 needs an opening from 0 to 2.472 m. SR 905 edge 1
needs another 0.153 m with west retained or 0.156 m with west adjusted.
The other two cuts held. Across both fits, 1,167,808 Rapier chassis
queries hit no fitted panel or cap at a maximum step of 0.025 m.
Median exclusions are padded plan estimates only. No divider was built.

Node 24.24.0 passed the same 131 tests at concurrency 2 with no skips.
Changed-file ESLint passed. Reports matched byte for byte and the
previous alternatives stayed identical. The native Tocayo survey
command again returned exit 1 with 76 records, three unconfirmed
statuses and 1,434 zero Z values. Publication rights, legal movements,
datum and surveyed deck heights remain open.

Next project the three complete eased paths across their bound surfaces
and check grades, crests and wheel tracks. No installed change, driving
replay, multiplayer or physical-device verification.

### R06 · Eased turn grades, crests and wheel tracks

Parent `62ea08549bc8aa3dd4dd0376364205f8294b883a`, December 10, 2026.
Run `node frontend/scripts/905-rail-trial.mjs` and inspect
`alternatives[].shared.turns[].profile`. Project each 8 m turn across
three bound synthetic ribbons. Reject missing owners, triple overlaps,
gaps and vertical steps before computing crest clearance across joins.
The plan can omit Y. Only the bound collision triangles supply height.

Across six paths the steepest absolute grade was 3.9721%. The minimum
crest margins were 96.35 mm for the 2.6 m wheelbase with 100 mm clearance
and 291.83 mm for the 6 m wheelbase with 300 mm clearance. The 1.7 m
and 2.3 m track fixtures covered 105,872 wheel intervals without a gap
or step. All 19,017 static Rapier centre and lateral samples had support.
These generic probes are separate from the stock chassis sweeps.

Keeping the original connector collider alongside the shared surface
covered 4,332 lateral samples. The largest rise was 0.5765 m near
X 1072.1671, Z 2072.8745 on the adjusted alignment. Reproduce using
`duplicateControl`. Keep the connector's GPS identity and use only the
shared west pavement in the synthetic candidate. The old collider stays
in the negative control. Nothing changed in installed geometry.

Node 24.24.0 passed 133 tests with zero skips using the preceding suite.
Changed-file ESLint passed. Previous rail results matched exactly.
Next exercise the shared binding in an isolated server suspension replay
with stock wheel mounts, comparing the duplicate control at identical
poses. R05 source rights, legal direction, datum and deck heights remain
unresolved. No server drive, multiplayer or physical-device results.

### R06 · Offline stock suspension comparison

Parent `6981582f6c0cd2282beb9483c731354886dd35bc`, December 10, 2026.
With Node 24, frontend dependencies and the locked stable Rust
dependencies cached, run from the repository root

```sh
export CARGO_TARGET_DIR="$(mktemp -d)"
export CARGO_PROFILE_TEST_DEBUG=0 CARGO_PROFILE_TEST_CODEGEN_UNITS=16 CARGO_INCREMENTAL=0
node frontend/scripts/905-suspension.mjs > "$CARGO_TARGET_DIR/905.json"
```

Keep the exit code, revision and input digest. The temporary test crate
uses the checkout's server modules. The 8 m synthetic turns guide the
front axle at intervals up to 0.1 m. Convert the stock front offset and
heading to a chassis position at nominal ride height, with zero pitch and
roll. The server refreshes suspension snapshots without advancing time.
The same poses run with and without the extra ramp collider. Counts are
indexed by number of grounded wheels from zero to four. A loss in the
shared candidate fails the command. The duplicate is diagnostic only.

Both vehicles kept four contacts at all 26,364 shared poses across
both alignments. With the duplicate present, the BRZ lost at least
one contact at 20 poses with west retained and 19 with west adjusted.
The Sierra kept four throughout. Inspect the northbound departure at
index 1344 near X 1072.973, Z 2079.129 for the first left front loss.

The offline Rust probe and the existing exposed braking test passed.
Changed-file ESLint passed. Next compare settled moving approaches with
steering rate limits and measured wheel loads. The snapshot result
does not establish handling, multiplayer, browser or device performance.
The synthetic geometry remains isolated pending R05 evidence.

### R06 · Moving suspension at the duplicate connector

Parent `efd03c6ca734ae2b53b42dbabcd9745a775b5e47`. The previous
static probe still reproduced the first BRZ loss at pose 1344. To
exercise that location in motion, run the same command with
`--moving`. It uses the same generated input and input SHA-256
`776ae6071fad54ad616751dc4b8930a93ca38709b9f600cdcde6a32ebd25c6da`.

The fixture settles each stock car for 120 server ticks, starts it at
4 m/s, and steers from 17 m before the diagnostic point to 8 m beyond
it. After launch, only normal control packets move the car. The driver
uses 3 m lookahead and a normalized steer input slew of 1.5/s. Each
duplicate-collider run replays the exact shared-pavement control packets.
Station measures progress along the sampled game path. This is one
synthetic approach, using both west alignments, in dry offline physics.

| Vehicle | Shared ticks per alignment | Lowest wheel load on shared pavement | Lowest with duplicate | Duplicate progress deficit at final tick |
| --- | ---: | ---: | ---: | ---: |
| BRZ | 368 | 2,295 N | 0 N | 1.90–2.00 m |
| Sierra | 378 | 3,951 N | 0 N | 1.00 m |

All four grounded flags stayed set on every sampled outer tick even
with the duplicate present. The force readings distinguish the two
surfaces. Both shared runs per vehicle finished within 0.46 m of the
path throughout. Peak measured rack rates were 51.44°/s for the BRZ
and 56.65°/s for the Sierra. The command fails a shared run on contact
loss, zero wheel load, missed finish or more than 1 m of path error.
Duplicate results are reported separately.

The 120 road, ramp and GIS tests plus 17 binational road and rail tests
passed without skips. Changed-script ESLint passed. The native Tocayo
reference again reported 76 records, three unconfirmed statuses and
1,434 zero Z values. Rights, legal movements, datum and deck survey
remain unresolved. No installed geometry, GPS, vehicle tuning or live
data changed. No browser, multiplayer or physical-device run.

Next, locate the first zero-load tick by wheel and surface on both
alignments. Exercise the two westbound approaches before extending a
driving claim beyond this 25 m section.

### R06 · Which wheel unloads at the overlap

Parent `3d45363e399f484c65e338385a680edf4b8364ec`. The moving command
now counts zero-load ticks by wheel and records the first incident with
the chassis position and four post-step wheel centers. A vertical query
at each center lists upward-facing fixed collider hits by authored object
ID and height. It samples the integrated pose and does not identify the
contact responsible for the preceding substep's force.

On both duplicate alignments, the BRZ first unloaded its right front at
moving tick 124. A ramp face lay at Y 4.889 m below that wheel, above
the two shared faces at 4.570 m. The Sierra first unloaded its left rear
at tick 147. Only shared faces at 4.570 m lay below that wheel. The other
three wheels had a higher ramp face below them. Each affected wheel logged
eight zero-load ticks even though its grounded flag stayed true. No shared
run recorded a zero load. Coordinates and heights are synthetic.

The moving replay passed all eight rows. Earlier measurements remained
identical. Changed-script lint passed. Next apply the same diagnostics
to the westbound exits under matched inputs. This result does not
authorize a real connector, establish wheel contact on a surveyed deck,
or verify a multiplayer or device drive.

### R05 · Structure identifiers for the deck survey

Parent `9ed5418c6dda34278328f7a915067ec1ee545804`. Run
`node scripts/gis/review-interchange.mjs --pilot --structures` to
look up candidate structure records in the existing pilot envelope.
The [Caltrans State Highway Bridges inventory](https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/State_Highway_Bridges/FeatureServer/0)
describes a March 12, 2024 extraction. The lookup requests only bridge
number, structure name and facility, with geometry disabled.

On December 10, 2026 the service returned seven records. Four names
identified candidates for locating dated plans or survey control.

| Structure number | Inventory reference |
| --- | --- |
| 57 0782L | Westbound 905 to northbound 5 connector undercrossing |
| 57 0783F | Southbound 5 to eastbound 905 connector overcrossing |
| 57 0784L and 57 0784R | Route 905/5 separation |

Both separation records list the facility as westbound. Keep both
identifiers and do not assign an eastbound deck from an L/R suffix.
The inventory gives no deck elevations in a named vertical datum and
does not establish current legal turns or publication rights. The query
does not write source data, change the lane graph or replace Roads_All.

All 22 focused GIS tests passed. A synthetic test excludes the unrelated
905/805 separation and rejects incomplete or repeated records. Next use
the four numbers to cross-check an authorized profile or as-built revision
with stationing and vertical control. Keep generated heights separate.

### R06 · Both westbound exits under matched steering and pedals

Parent `1831123a17796d0cefc61cf05c8220ff1fca818c`. Reproduce with
`node frontend/scripts/905-suspension.mjs --moving-west` using the same
offline Cargo setup as the eastbound replay. Each synthetic alignment
uses the existing server BRZ and Sierra. Start 17 m before the overlap
reference and drive 39 m past it onto each separate 8 m radius turn.
Record controls on the shared pavement and replay the same packets with
the duplicate ramp collider present. Input fixture SHA-256 is
`776ae6071fad54ad616751dc4b8930a93ca38709b9f600cdcde6a32ebd25c6da`.

All eight shared-pavement runs finished 56.00–56.07 m with four grounded
wheels under positive load throughout 6,465 moving ticks. Maximum path
error stayed below 0.132 m. Minimum individual wheel loads were 2,441 N
on the BRZ and 4,942 N on the Sierra. With the extra collider, peak
path errors ranged from 3.240 to 4.328 m across the eight matching runs.

| Duplicate collider, three-wheel ticks | Northbound I-5, both alignments | Southbound I-5, both alignments |
| --- | --- | --- |
| BRZ | 22 / 24 | 11 / 12 |
| Sierra | 11 / 12 | 0 / 0 |

On both southbound Sierra trials three separate wheels reached zero load
during the drive despite their grounded flags. The eastbound replay
retained its previous results. All 138 focused road and GIS tests and
changed-script lint passed. These are offline server-physics results for
generated pavement. They establish neither surveyed deck heights nor legal
turns. No world installation, browser, multiplayer or device run occurred.
Next compare clearance against fitted rails along the driven paths. The
survey still needs a permitted, dated deck profile with vertical control.

### R06 · Rail clearance along the driven chassis paths

Parent `91d6f2ba3d5840a921429116ae7b37ce008fb692`. Add `--rails` to
either moving replay command. The server records the stock chassis
collider's world transform after each tick, including its centre offset,
pitch and roll. A separate Rapier scene measures signed separation from
the fitted panels and caps. The same poses also run against the four
uncut rails. A negative separation means the shapes overlap at that tick.
These are sampled poses. Neither rail impulses nor motion between ticks
are simulated by the clearance query.

| Movement on shared pavement | Closest BRZ clearance | Closest Sierra clearance |
| --- | ---: | ---: |
| I-5 to eastbound SR 905 | 0.939 m | 0.397 m |
| Westbound SR 905 to northbound I-5 | 0.645 m | 0.176 m |
| Westbound SR 905 to southbound I-5 | 0.435 m | 0.179 m |

Values are the smaller result across the two synthetic alignments.
All 12 shared-pavement trials cleared the fitted rails at every sampled
tick. All 12 intersected the intact control. The duplicate road collider
caused the northbound BRZ trajectory to overlap fitted rails on 61 ticks
in each alignment and the Sierra on 82 and 83 ticks. All 24 suspension
results matched the previous reports exactly with the rail fields removed.

Both replay commands, all 45 focused junction tests and changed-script
lint passed. No installed or surveyed road, median, multiplayer session
or device was tested. Next examine motion between ticks near the pickup's
narrowest opening before changing the fit or proposing installation.

### R05 · Historical bridge-deck returns near the four inventory markers

Parent `c04eaa2b716e212dda3e7a86dfa3e9999dda84ea`. The
[reproducible deck-source review](i5-905-deck-source-review.md) found
eligible class-17 returns in every marker window on the QL2 delivery.
The script verifies the input hashes, coordinate systems and point flags.
Two offline tests passed. The dated bridge log also distinguishes the
two separation structures by the postmile of I-5 under each one. Neither
the observed heights nor the log establishes a current ramp profile.
Next isolate each deck along its station line. No real geometry was installed.

### R05 · Why the nearest road cannot select a deck

Parent `a82e8ef453463f047f3a2e2131306f96479d41e3`. The
[structure-to-road comparison](i5-905-deck-source-review.md#which-road-lines-are-near-the-markers)
keeps line parts and levels separate. At 57 0784R the nearest line's
direction label conflicts with the structure inventory. At 57 0784L three
lines enter the search radius. The live public query matched a local
replay byte for byte. The two synthetic matching tests and all 184
geographic Node tests passed with zero skips. This does not identify a
deck surface owner. Next obtain an independent footprint or station line
for the two separation records before assigning lidar to either carriageway.

### R06 · Clearance between recorded chassis poses

Parent `1db2916412cfce35f5aa12b6d1eee6dd1f027247`. The moving replay's
`--rails` report now checks every consecutive pair of recorded poses.
It interpolates the chassis centre linearly and the orientation along
the shortest quaternion arc. For an interval with translation length
*d*, rotation angle *a* and chassis corner radius *r*, every point is
within *d*/2 + 2*r* sin(*a*/4) of its position at the nearer endpoint.
Subtracting this distance and a 1 mm numerical allowance from the smaller
endpoint clearance gives a lower bound. A positive bound clears the interval.

Otherwise the check measures the midpoint against the fitted rail scene
and repeats on the two halves. A measured overlap records the rail ID,
bounding ticks and fraction. After eight subdivisions an unproven interval
stays unresolved. Either outcome fails the shared-pavement fitted-rail
check. `minCertifiedM` covers cleared intervals only. This measures the
interpolated trace from the first recorded tick onward. Physics substeps
and rail impact responses remain unmeasured.

Both moving server replays completed on Node 24.24.0 with the locked Rust
dependencies. All 7,945 interpolated intervals in the twelve shared-pavement
trials cleared the fitted panels and caps. All twelve trajectories overlapped
the uncut control. Across both alignments, the conservative lower bounds
in metres (rounded down to millimetres) were:

| Movement | BRZ | Sierra |
| --- | ---: | ---: |
| I-5 to eastbound SR 905 | 0.891 | 0.347 |
| Westbound SR 905 to northbound I-5 | 0.604 | 0.135 |
| Westbound SR 905 to southbound I-5 | 0.389 | 0.130 |

Reproduce with `node frontend/scripts/905-suspension.mjs --moving --rails`
and `node frontend/scripts/905-suspension.mjs --moving-west --rails` using
the preceding replay setup. All 46 focused junction tests and changed-file
lint passed. Fixtures cover contact confined to a quarter tick, rotation
through a rail, equivalent signed quaternions, a clear parallel sweep and
an unresolved near-touch.

The next synthetic integration check is to include the terminal median
in the same clearance review. The survey still needs independent deck
ownership and station evidence for 57 0784L/R. No geometry was installed.

### R06 · Terminal median foot and top

Parent `94bc6b00d6a55a62702a1ae567606e70a69285c0`. The moving rail review
now also builds both hypothetical terminal medians in its isolated Rapier
scene. Each uses the same two solid boxes as the freeway generator: a
0.84 m wide, 0.29 m high foot beneath a 0.50 m wide, 0.60 m high top.
The fit retains only the portions outside the existing 20-path exclusion.
A cut starting at station zero has no upstream remnant.

Use the two preceding moving replay commands and inspect `rails.medianFitted`
and `rails.medianIntact` separately. The test probes both cut ends, both
tiers and the empty opening on a reversed run. The 50 junction and freeway
study tests passed. Across 11 corridors, three lane counts and two deck
settings, all 66 generated study outputs matched the parent exactly.

The BRZ and Sierra completed all 12 nonduplicate synthetic moving runs
(three movements and two median layouts). Every fitted median interval
cleared the interpolated chassis and all four wheels stayed loaded. The
tightest case was the Sierra turning from westbound SR 905 to southbound
I-5. Its smallest sampled gap to the median foot was 39.3 mm at tick 498.
The conservative between-tick clearance bound was 2.12 mm. Leaving that
median intact produced 131 chassis contact ticks on the same poses.
These are postprocessed server poses; the hypothetical divider did not
apply forces to the vehicles. This does not establish a survey clearance.

Next localize the controlling between-tick interval and distinguish its
conservative bound from the sampled distance before revising the opening.
Deck ownership and measured station elevations for 57 0784L/R remain open.

### R06 · Locate the controlling interval at the terminal median

Parent `d10b6305221a9bd81165ab83a196e6aaac1a4232`. In the synthetic
westbound SR 905 to southbound I-5 Sierra replay with `keepWest=true`,
ticks **492–493** control the fitted median clearance certificate. At tick
493 the chassis was 44.246 mm from the outgoing median foot. Subtracting
41.122 mm of possible rigid-body motion and the 1 mm numerical allowance
gives the 2.124 mm lower bound for that interval. The smallest recorded
chassis-to-foot distance was 39.261 mm five ticks later, at tick 498.
The lower bound and the sampled minimum answer different questions.

Both moving replay commands above completed. All 12 nonduplicate runs
retained four loaded wheels and certified every fitted median interval.
Each report now includes the controlling tick pair, fractional interval,
limiting endpoint, collider ID and motion allowance under
`rails.medianFitted.intervals.controllingClearInterval`. The 48 focused
905 tests, six freeway tests and changed-file lint passed. These results
cover recorded offline server poses and interpolated chassis screening.

Next subdivide the near-minimum intervals to narrow the clearance range
before deciding whether the synthetic opening needs adjustment. Surveyed
deck ownership and station heights for 57 0784L/R remain outstanding.

### R06 · Bound the minimum between recorded poses

Parent `e424d5ba6d237d69f26087b92236f5c2d57eae13`. Both moving replay
commands above now request a 3 mm bracket for each fitted median. The
screen subdivides intervals whose motion allowance could still affect
the minimum. It reports the achieved lower and sampled upper bounds,
including whether the requested width was met at the subdivision limit.

All 12 nonduplicate BRZ/Sierra runs met the requested width, retained four
loaded wheels, and matched their parent server measurements. Across the
runs the smallest minimum was bounded between 36.180 and 39.146 mm,
rounded outwards. It belongs to the Sierra turning from westbound SR 905
to southbound I-5 with the western layout retained. The controlling lower
bound came from the first sixteenth of ticks 501–502. The largest bracket
width across all runs was 2.996 mm. All 55 focused tests and changed-file
lint passed. These values apply to the specified interpolation of offline
server poses against the synthetic divider.

Keep the opening for a force-coupled replay with the divider physically
present. This study supplies neither a construction clearance criterion
nor the missing lane-level deck survey for 57 0784L/R.

### R06 · Drive against physical terminal medians

Parent `9e410bcb5d8df8c20c816235bac101dc24e2528e`. Both divider tiers
now participate in the isolated server simulation. The replay counts ticks
with an active Rapier contact between the chassis and a loaded fixed
divider. Run these alongside the earlier interpolated clearance screen:

```sh
node frontend/scripts/905-suspension.mjs --moving --solid-median
node frontend/scripts/905-suspension.mjs --moving-west --solid-median
node frontend/scripts/905-suspension.mjs --moving-west --intact-median
```

Six fitted colliders loaded in each layout. Across the three movements,
two layouts and two vehicles, all 12 nonduplicate runs reached their
target. All four wheels stayed loaded for all 7,957 ticks, with zero
chassis-to-median contact ticks. The lowest wheel load was 2,306 N and
the largest path deviation was 0.452 m.

The intact control loaded four colliders. On the westbound SR 905 to
southbound I-5 turn, the Sierra touched at tick 466 or 468 depending on
layout and remained in contact for 735 or 728 ticks respectively out of
1,200. The BRZ also struck that divider. Both vehicles cleared the
northbound turn. All 55 junction/freeway tests and changed-file lint
passed. This establishes physical collision behavior on the synthetic
4 m/s approach. Site deck ownership and surveyed station elevations
remain outstanding. Next add the fitted side rails and their terminal
caps to the same force-coupled review before placing district geometry.

### R06 · Westbound clearance fixture for independent validation

On `feature/sd-baja-highway-soledad-design`, based on
`2281462eb2a63ba1f1e6199fa53fd549a9570cff`, fixture
`r06-sr905-west-to-i5-south` exports the western apron at fraction 0.52
and the 8 m design turn. From a clean checkout of the fixture revision:

```sh
node frontend/scripts/905-westbound-clearance-fixture.mjs > /tmp/r06-westbound.json
node --test frontend/tests/geo-905-westbound-clearance-fixture.test.mjs
```

The JSON envelope gives the checkout revision and SHA-256 of the compact
JSON fixture payload. Expected payload digest:
`7490750afd16c7c254838401278e053115bf895176f4ef55822087f54e03bb50`.
It includes the directed road IDs, three supporting pavement objects,
42 fitted panels, six terminal caps, six fitted median pieces, and a
separate four-piece intact median control. Panel IDs are expanded runtime
IDs. Load the fitted objects directly in the collision fixture. Each
vehicle pose gives center X, synthetic pavement Y, center Z and body yaw
in radians from +X toward +Z. The connector uses the western pavement
owner without adding a second collider.

Offline Rapier acceptance: all 2,299 BRZ and 2,284 Sierra center rays
found the three pavement owners in route order and agreed with the
fixture heights within 0.005 m. The plan footprint extended vertically
from 0.5 m below to 1.5 m above pavement overlapped no fitted barrier at
any sampled pose. Restoring intact medians in the control produced 110
overlapping poses for the BRZ and 137 for the Sierra.

Next owner: independent validation (F), reproduce the fitted and control
results against the exported revision and digest. B retains the
force-coupled side-rail/cap replay. These synthetic samples establish
neither continuous clearance between poses nor wheel loads, site deck
elevations, staging behavior or physical-device results.

### R06 · Authored layout for the westbound clearance replay

On parent `23482110ff703206dabab9ddc15a5312ff8b284f`, submitting the
expanded guardrails as layout objects failed the piece-ID check at
`@bi-i5-1-0-edge-0-out:0`. The optional authored-layout export of
`r06-sr905-west-to-i5-south` now includes the six original rail chords.
Alongside the three supporting pavement objects, six caps and six median
pieces, these form a 21-object standalone synthetic layout. Parsing its
serialized layout and expanding those chords reproduces all 42 previously
tested panel IDs, dimensions, orientations and collision parts.

```sh
node frontend/scripts/905-westbound-clearance-fixture.mjs --authored-layout > /tmp/r06-authored.json
node --test frontend/tests/geo-905-{rail-trial,westbound-clearance-fixture}.test.mjs
```

The authored fixture payload SHA-256 is
`d41e983654952c5105ebe01da3c0d902766d3ca7734ff8db8554b9c85c8d2c8b`.
Validation can load `fixture.layout` through the authored-layout reader
and compare its expanded collision geometry with `fixture.fitted`. The
default export keeps the earlier payload digest. The two scripts and
the westbound fixture test named above contain the changes.

Acceptance covers offline layout parsing, panel equivalence and the
sampled BRZ/Sierra clearance check. B's next test is the moving server
replay with those side rails and terminal caps loaded together. This
fixture supplies no surveyed deck elevations or physical-device evidence.

### R06 · Moving chassis clearance with fitted side rails

On #542 parent `5f49b6d622e0040c1f8965039b530c2e8f912156` the native
Rapier replay loaded the synthetic `r06-sr905-west-to-i5-south` layout
(digest `d41e983654952c5105ebe01da3c0d902766d3ca7734ff8db8554b9c85c8d2c8b`).
The wrapper supplies test spawns, settles each stock vehicle in a fresh world
for 120 ticks and launches at 4 m/s. Both reached the exit using steering
and pedal inputs. The probe resolves native body tags against the expanded
layout, including the 42 enabled guardrail panel colliders and six caps.

| Vehicle | Distance along path | Four grounded wheels | Lowest wheel load | Maximum path error | Chassis contact ticks with panels, caps or six median colliders |
| --- | ---: | ---: | ---: | ---: | ---: |
| BRZ | 56.070 m | 801/801 ticks | 2,566 N | 0.130 m | 0 |
| Sierra | 56.047 m | 815/815 ticks | 4,970 N | 0.115 m | 0 |

From the repository root with Node 24, frontend dependencies and locked
Cargo dependencies available offline:

```sh
node frontend/scripts/905-authored-west.mjs
node --test frontend/tests/geo-905-{rail-trial,westbound-clearance-fixture}.test.mjs
```

The native check and six offline geometry tests passed. Changes are in
`frontend/scripts/905-authored-west.mjs`, the shared `905-native-runner.mjs`,
`905-moving.rs`, both suspension harness files and this checkpoint.
Independent validation can replay this named fixture and compare the
collider counts, wheel loads and path completion. Next smallest test for B
is a side-panel strike control on the same compact rail layout. Surveyed
deck elevations, wet handling, staging and physical devices remain open.

A separate two-client coastal CI run on the parent recorded three grounded
wheels at (289.34253, 7.90016, 42.03879), speed 11.55 m/s, on the outbound
leg. Reproduction uses `node --test deploy/staging-access/regional-coastal.test.mjs`
with the workflow's release server binary. Keep that result with the
coastal replay owner. [Failed CI step](https://github.com/Avensky/Avensky/actions/runs/48794047248/job/150014382679)

### R06 · Positive control for side-panel contact

From parent `126950cb90c6125fe058622fcbf3692f486142d0`, run
`node frontend/scripts/905-authored-west.mjs --strike-control`. This test
moves only the existing chord `bi-i5-1-0-edge-0-out` across the BRZ guide
in memory. It uses the same steering and pedal controller and native collider tags
as the clear-layout command above. The fixture digest identifies the original
export and the report's `strikeControl` flag identifies the variation.

Both vehicles first contacted panel `@bi-i5-1-0-edge-0-out:5`. Native
Rapier reported active chassis contacts with the side geometry on 113 BRZ
ticks and one Sierra tick. Neither chassis contacted a median. Removing the
control restores the original 42 fitted panels and their geometry. The two
checks together distinguish a clear turn from a detector that misses panels.

This batch changes the authored-west runner, moving contact probe and this
record. Independent validation owns reproduction of the original and control
on the same revision. B's remaining real-site dependency is a permitted,
datum-referenced deck/soffit source with a confirmed carriageway association.

### R06 · Portable native input for the clear and strike-control runs

On parent `fa060c955dced4f11b59ba190c7ba4639c2c4c02`, both native reports
identified the same base fixture digest. Independent validation can now
export the exact native input for either case, including the spawns, rail
poses and heading conversion. The regular replay also reports its input
digest. The clear and strike-control exports differ only in the position
and yaw of `bi-i5-1-0-edge-0-out`.

From the repository root with Node 24 and locked frontend dependencies:

```sh
node frontend/scripts/905-authored-west.mjs --export-input > /tmp/r06-clear.json
node frontend/scripts/905-authored-west.mjs --strike-control --export-input > /tmp/r06-strike.json
sha256sum /tmp/r06-clear.json /tmp/r06-strike.json
node --test frontend/tests/geo-905-{replay-input,westbound-clearance-fixture,rail-trial}.test.mjs
```

| Native input | SHA-256 | BRZ side-contact ticks | Sierra side-contact ticks |
| --- | --- | ---: | ---: |
| Clear | `eeb22eb3e89ba05ff29d68d3e16ff6936741d0ae55e9ffe05d07baadcefa43f4` | 0 | 0 |
| Strike control | `3957d0577717efe570039c5530be8f86df15c40970150085977cdbdd9ce7afbe` | 113 | 1 |

The two exports were consumed directly by the existing offline Rust
`junction::authored_west` test binary using `JUNCTION_INPUT`. Both vehicles
first struck panel `@bi-i5-1-0-edge-0-out:5` in the control. Neither hit a
median. The changed files are the authored-west runner, its new replay-input
test and this checkpoint. The next owner is independent validation, which
can regenerate both inputs and check contact identity without reconstructing
the moved rail. The real site still needs carriageway-specific soffit
evidence with a vertical datum. These synthetic replays cover local server
physics only.

### Internacional deck to Ysidro Port · direct exit feasibility

Road integration tested World Core `5f37deeefb270ef87936c33d2631cf844f3134b0`
(map blob `6a1fb1df60a31d0362bb5683525f90302a0285dd`) from #542 parent
`2f2ef36784baa92f0d3927459be7a444dbef3b5c`. #542's own installed map
has a different blob and lacks the Palm curb destination. The source-only
fixture `internacional-ysidro-exit-21-22` runs the target checkout's lane
builder and route finder against its committed installed map. It isolates
the directed deck-to-port turn from the garage seam to the Palm curb.

At fraction 0.615 the solid parapet top is Y 17.450 m, the upper pavement
16.650 m and the port pavement 15.185 m. The upper pavement ends at fraction
0.636181, at X 1551.713, Z 2425.410. Even with a rail opening, the lower
surface there is 1.493 m below the deck. Rejoining unchanged port pavement
at waypoint 22 would descend 1.972 m in 5.119 m, a mean grade of 38.51%.
Using the generator's 11.5% approach grade budget requires at least 17.144 m
before adding a crest or toe transition. Of the remaining emitted port
waypoints, the least demanding tie is waypoint 48 at 12.95%. Its existing
55.951 m run needs at least 7.051 m more. These are distances on the game
route and elevations of authored triangles.

**Acceptance:** the existing straight-chord opening fails the profile check.
Keep the parapet in place. B owns the next candidate: fit a longer turn and
descent in the port approach, preserving the adjacent deck barrier and the
I-5 tie. Check the full width, grade transitions and chassis sweep before
handing a driven trial to World Core. Actual native contact attribution,
turn authorization at the real site, staging and device results remain open.

From the #542 checkout with Node 24 and the locked frontend dependencies,
set `CORE` to the isolated #520 checkout at the revision above:

```sh
node --test frontend/tests/geo-{ysidro-exit-profile,ramp-end-seam,road-surface-seams}.test.mjs
node --test "$CORE/frontend/tests/regional-garage-trip-route.test.mjs"
node frontend/scripts/ysidro-exit-profile.mjs "$CORE"
```

The JSON reports the target revision and blob, both waypoints, barrier
witness, deck edge and downstream tie-in budgets. The script, its two
focused tests and this checkpoint constitute the branch handoff.

### Internacional terminal-mouth descent to port waypoint 47

Road Integration rejected the source-only one-way fixture
`candidate-internacional-mouth-to-port-47` for installation. The alternative
continues along the incoming lane to the terminal deck mouth, makes a 20 m
radius right turn and rejoins the port lane tangent at waypoint 47. It leaves
the side parapet at the original 21–22 chord intact.

On World Core `c6c2e7f5da359af3bd1ba3e2f666be3898fd8498`, the 3.6 m wide
trial has 100.660 m of run. The greatest sampled longitudinal grade across
the two edges and center was 8.746%, within the 11.5% design budget. Clearance
failed. At station 9.741 m (X 1570.295, Z 2437.886), the candidate is at
Y 16.339 and the solid Aeropuerto pavement is at Y 16.650. Its surface
lies 0.311 m above the proposed pavement there. The probe also
flags the airport parapet and Centro pavement for review. It samples authored
triangles every 0.25 m or less along three tracks. Distances describe the
game mesh. Native vehicle contacts, a directed GPS integration, real-world
turn permissions and a driven crossing remain outstanding.

From the #542 checkout, set CORE to the #520 checkout above, with Node 24
and locked frontend dependencies in both. Run in Bash:

```bash
flags=(--v8-pool-size=1 --wasm-num-compilation-tasks=1 --liftoff-only --max-semi-space-size=1 --max-old-space-size=128)
run=$(mktemp -d)
AVENSKY_GARAGE_TRIP_ROUTE="$run/route.json" node "${flags[@]}" "$CORE/frontend/tests/regional-garage-trip-route.test.mjs"
for suite in frontend/tests/geo-{ysidro-mouth-candidate,ysidro-exit-profile,ramp-end-seam,road-surface-seams}.test.mjs; do
  node "${flags[@]}" "$suite" || exit 1
done
node frontend/scripts/ysidro-mouth-candidate.mjs "$CORE" "$run/route.json"
node frontend/scripts/ysidro-mouth-candidate.mjs "$CORE" "$run/route.json" --mesh > "$run/candidate.json"
```

The route export and 11 focused checks passed. The report and mesh are
diagnostic exports. The three changed files from parent
`750e9e4331243c9dbd1d42d5f3e28989d4b2907d` are the candidate script,
its clear/blocked control test and this checkpoint. Independent Validation
can replay the named mesh against the Aeropuerto pavement at the reported
station. Road Integration retains the connector: next test a departure on
the port side of the junction with a local opening and enough run to ease
both ends. World Core's driven crossing still depends on a clear connector.

### Receiving grade for a port-side opening

The source fixture `internacional-ysidro-exit-21-22` now reports the outgoing
grade on three tracks across a 3.6 m receiving lane. Each track samples the
first 0.25 m along the next port segment. The final waypoint has no outgoing
port segment and is excluded. These measurements use the installed game mesh.

On World Core `746b99e07df095840efd5a4aa58920160a372abc` (map blob
`6a1fb1df60a31d0362bb5683525f90302a0285dd`), 18 of 26 waypoint toes
met the 11.5% grade budget on all three tracks. At waypoints 32 and 39 the
center descends 9.90% and 7.17%, respectively, but the positive-offset edge
descends 13.74% and 14.08%. Reject both ties for a tangent-matched descent.
Waypoint 47 descends 9.45% on all three tracks and remains eligible for a
port-side profile. A toe check by itself establishes neither an opening nor
a clear path. All parapets remain installed.

From #542 with Node 24 and the locked frontend dependencies, set CORE to a
clean checkout of the World Core revision above, then run:

```sh
node --test frontend/tests/geo-{ysidro-mouth-candidate,ysidro-exit-profile,ramp-end-seam,road-surface-seams}.test.mjs
node frontend/scripts/ysidro-exit-profile.mjs "$CORE"
```

All 12 offline tests passed, including the missing-edge and excessive-edge-grade
controls. The World Core GPS route test passed separately. This batch changes
the exit-profile script, its focused test and this checkpoint from #542 parent
`f4156286a09ce78543165574af8c2fc79c664fc6`. Road Integration owns the
next profile from a local side opening to waypoint 47, matching its outgoing
grade and checking clearance before World Core drives it.

### Port-side alignment from waypoint 19 to 47

The source-only fixture `ysidro-side-alignment` starts on the port side of
the existing turn, with the incoming tangent at waypoint 19 and outgoing port
tangent at 47. Its 36 cubic paths vary each endpoint handle from 8 through
48 m in 8 m increments. For each path the exit-profile command reports
sampled minimum centerline radius and the downhill distance available after
each of three tracks leaves the installed deck. The grade calculation uses
the full 11.5% budget with no allowance for easing. It samples the centerline
at roughly 0.1 m intervals and uses the last supported sample on each track.

**Offline result on #520 `746b99e07df095840efd5a4aa58920160a372abc`:**
none of the 36 paths matched both the prior study’s 20 m radius and the
minimum descent distance across the lane. The 24/32 m handles gave the
widest minimum radius (19.173 m), but one edge lacked 4.982 m of run.
Only two curves had enough run on all tracks. The gentler of those, 40/48 m,
tightened to 7.328 m radius. These results cover this family of illustrative
game paths only. No barrier opening or installed geometry was changed.

With CORE set as above, reproduce from #542:

```sh
node frontend/scripts/ysidro-exit-profile.mjs "$CORE"
node --test frontend/tests/geo-{ysidro-side-alignment,ysidro-mouth-candidate,ysidro-exit-profile,ramp-end-seam,road-surface-seams}.test.mjs
```

All 14 focused offline tests passed. The new alignment script and its
controls, exit-profile integration and this checkpoint are the changes from
`23efc21b0d1b2883e9bfb727a737e95cce072d8e`. Independent Validation can
reproduce the 24/32 m edge budget. Road Integration retains the connector:
move the departure earlier on the incoming tangent or use a compound curve,
then test a locally bounded opening, eased grade and chassis clearance.
World Core's driven crossing remains pending.

### Internacional deck to Ysidro Port — compound turn and descent budget

Road Integration tested forward right-arc, straight, left-arc paths on the
route through waypoints 21–22. Each path matches the incoming and outgoing
lane tangents with a 20 m centerline radius on both arcs. Turns of 180 degrees
or more are excluded. These are candidate game alignments. Heights come from
the installed road meshes on World Core commit
`746b99e07df095840efd5a4aa58920160a372abc`, map blob
`6a1fb1df60a31d0362bb5683525f90302a0285dd`.

The sweep paired departures 1–21 with the 18 receiving waypoints that passed
the existing three-track toe-grade check. Of 378 pairs, 61 admitted this turn
geometry and 47 yielded budgets on all three tracks. None provided sufficient
descent distance across the lane at the 11.5% grade limit, even before easing.
Each track was sampled at intervals of at most 0.02 m along the centerline.
The distance budget starts at its last supported deck sample.

Independent Validation can reproduce **ysidro-compound-19-44-r20**, the
closest fully supported candidate. Its −1.8 m edge had 45.524 m available
and required 51.835 m. The center and +1.8 m edge lacked 5.483 m and
4.868 m respectively. Moving departure earlier to waypoint 17 and tying at
47 also failed. At game X 1562.519, Z 2438.385 the +1.8 m departure edge
had no support from either Internacional deck mesh.

From #542 with the locked frontend dependencies and Node 24, set CORE to a
clean checkout of the World Core commit above and run:

```sh
node --test frontend/tests/geo-ysidro*.test.mjs
node frontend/scripts/ysidro-exit-profile.mjs "$CORE" --sweep-port-ties > port-ties.json
node -e "console.log(require('./port-ties.json').compound.find(f => f.fixture === 'ysidro-compound-19-44-r20'))"
```

Eight focused tests passed, including synthetic tangent, edge-support and
signed-distance controls. Changes from parent
`4c413ee64f6d279996d5a71615c3a32e65ed8f01` are the compound-turn script
and test, the exit-profile command and this checkpoint. Road Integration's
next test is a longer port-side path with an intermediate tangent that adds
at least the measured deficit and room for easing. Check neighboring pavement
and parapets before proposing a local opening. World Core's driven crossing
is pending. This offline screen establishes neither native contact attribution
nor a traversable connector.

### Internacional exit — verify the port movement before selecting an opening

On World Core `746b99e07df095840efd5a4aa58920160a372abc`, the garage-to-Palm
route follows four consecutive GPS segments on `bi-ysidro-port-0` from
`chaparral` to `i5-san-ysidro`. The authored section lists the endpoints
in the opposite order. The installed pavement allows two-way traffic. The
source labels the alignment illustrative and the lane count an authoring
preset. The new probe independently matches the route's entry and exit
junctions to the projected source endpoints. The differences are 0.000492
and 0.000322 game metres. These compare two representations in the game.

**Direction evidence outstanding.** GSA's completed-project fact sheet
identifies the realigned southbound I-5 vehicle connection to Mexico's El
Chaparral facility and separately describes the northbound inspection lanes.
It supplies no authorization for a private vehicle to take the reverse of
the schematic approach directly from the Internacional deck. The geometry
budget and permission for that particular movement are both unresolved.
Keep the parapet at the 21–22 chord for this handoff.
[GSA San Ysidro fact sheet](https://www.gsa.gov/system/files/Overarching%20San%20Ysidro%20Fact%20Sheet%20-%20Dec%2011%202019.pdf#page=1)

Independent Validation can reproduce `chaparral-to-i5-port-direction`
from #542 using Node 24, the locked frontend dependencies, and CORE set
to the World Core SHA above:

```sh
node --test frontend/tests/geo-ysidro*.test.mjs
node frontend/scripts/ysidro-exit-profile.mjs "$CORE" > port-profile.json
node -e "const r=require('./port-profile.json'); console.log(r.revision, r.mapBlob, r.movement)"
```

Ten offline tests passed. Controls cover both travel directions, an
incomplete route, a discontinuous lane chain and ambiguous endpoints.
The new movement probe and its test, the exit-profile command and this
checkpoint are the changed files from parent
`261d7ebe0932dd5ead37e875e100f9e7a682fcb6`. Road Integration's next
test is to match a documented northbound passenger-vehicle approach and
permitted turn to these endpoints before fitting another descent. World
Core's driven crossing and native parapet attribution remain pending.

### Paseo de los Héroes approach to the northbound I-5 lanes

On World Core `746b99e07df095840efd5a4aa58920160a372abc` (installed map blob
`6a1fb1df60a31d0362bb5683525f90302a0285dd`), the synthetic network has
three lanes on the authored Paseo approach ending at Centro. All nine routes
from those lanes to the three receiving northbound I-5 lanes go through
`bi-chaparral-centro-0` and then `bi-ysidro-port-0`. The immediate incoming
road for each receiving lane (3576–3578) is exclusively `bi-ysidro-port-0`.
Starting the route on the named boulevard therefore still uses the reverse
schematic port movement. This result concerns this specific game crossing.

The municipal pilot notice identifies Paseo de los Héroes for general
traffic. A northbound travel guide identifies the westbound approach from
the CECUT roundabout. These are survey leads. The directed lane transitions
between that approach and passenger inspection, their levels, and the
permitted connection from the Internacional deck remain unresolved.
[Municipal notice](https://apps.tijuana.gob.mx/webpanel/comunicado/comunicadoCompleto.aspx?iIdComunicado=+35804)
· [Northbound approach guide](https://www.bajabound.com/travel-guide/border-crossing/san-ysidro-tijuana-northbound)

**World Core and Independent Validation handoff.** Reproduce the source-only
fixture `paseo-centro-to-ysidro-northbound` from #542 with Node 24, locked
frontend dependencies and CORE at the SHA above:

```sh
node --test frontend/tests/geo-ysidro*.test.mjs
node frontend/scripts/ysidro-exit-profile.mjs "$CORE" > port-profile.json
node -e "const r=require('./port-profile.json'); console.log(r.revision,r.mapBlob,r.paseoApproach)"
```

Eleven offline tests passed, including a control that gives only one
northbound lane a second approach. Changed files are the port movement
module, exit-profile command, port movement test and this checkpoint.
Road Integration owns tracing the westbound general approach through
inspection to the receiving I-5 road in reuse-cleared, directed source
geometry. The 21–22 connector, native parapet attribution and driven
crossing remain open.

### Internacional exit 21–22 and the Otay detour

Road Integration fixture `garage-seam-to-palm-with-port-restrictions`,
from #542 parent `11df20b5ffef2e0ac3168fd5a00ea75604ea7a30`.
Tested World Core `160cff9bd59b09d1f431bb28122f1b9929976952` and map blob
`6a1fb1df60a31d0362bb5683525f90302a0285dd`. From lane 176 at the garage
seam to lane 5110 at `curb-park-bin-ib-palm-3-0-0`, the installed GPS found
the same 86-lane alternative under two restrictions. One excludes the deck
exit onto the first port segment. The other excludes entry to all eight
lanes across the four segments used in reverse on the schematic Ysidro
approach. Both retain the opposing direction. The alternative follows the
Aeropuerto deck, airport road, Otay port and SR 905 to I-5 and Palm.
Otay port access is itself schematic.

| Centerline screen at deck departure | Direct Ysidro | Toward Aeropuerto |
| --- | ---: | ---: |
| Lane pair | 184 → 3486 | 184 → 188 |
| Samples, at most 0.25 m apart horizontally | 145 | 79 |
| Samples overlapping the named parapet in plan | 2 | 0 |
| Samples outside the two participating pavement meshes | 0 | 3 |

The direct trace overlaps `bi-internacional-deck-parapet--1-20`. At the
first missing deck sample on the alternative, game coordinates
(1561.697, 16.650, 2440.580), a separate solid terrain mesh
`bi-chaparral-centro-0` lies 0.056 m below the GPS centerline. This
point lookup leaves wheel support, chassis clearance and the rest of the
Otay trip unverified.

Reproduce from #542 with Node 24 and the locked frontend dependencies.
Set CORE to an isolated checkout at the World Core revision above.

```sh
node --test frontend/tests/geo-ysidro*.test.mjs
node frontend/scripts/ysidro-exit-profile.mjs "$CORE" > port-profile.json
node -e "const p=require('./port-profile.json'); console.log(p.revision,p.mapBlob,p.detours,p.departuresAtDeck)"
```

All 13 offline tests passed. Changes are in the port movement and exit
profile scripts, the port movement test and this checkpoint. Independent
Validation can replay the fixture at these revisions. Road Integration
still owns the direct connector. Its next test needs a reuse-cleared
northbound general-traffic alignment through passenger inspection.
World Core's original-spawn trip and native contact attribution remain open.

### Chaparral through-deck trial and direct-exit control

Road Integration fixture `internacional-aeropuerto-through-miter` fits a shared
edge to copies of the two through decks on World Core
`160cff9bd59b09d1f431bb28122f1b9929976952`, map blob
`6a1fb1df60a31d0362bb5683525f90302a0285dd`. The trial uses the existing
road-edge miter at the 16.65 m authored landing. It replaces the two end
rows in memory. The export contains only those two candidate pavement
objects. This is game geometry with an assumed deck height.

Across the interior 98% of the seam, the test probes 99 stations on each
of two lines 2 cm from the joint. Initially 98 probes missed both decks
and 98 hit both. After fitting, all 198 hit exactly one deck within 5 mm
of the landing. Rebuilding GPS preserved the direction and connectivity
of all 5,160 lanes. The original 184 → 188 trace has 11 waypoints and the
rebuilt trace has 10. All 79 original and 77 rebuilt centerline samples
landed on the trial pavement at the route height.

**Direct exit remains blocked.** The rebuilt 184 → 3486 trace still overlaps
`bi-internacional-deck-parapet--1-20` at two plan-view samples. Native contact
attribution and the legal alignment through passenger inspection remain open.
The September account from the local civil engineers' college identifies a
descent for traffic arriving from Playas and a separate ascent from the US.
It narrows the search to the Centro descent without supplying lane geometry,
elevations or permitted turns to northbound inspection.
[September 6 interview](https://afntijuana.info/informacion_general/181319_proponen_adecuaciones_al_viaducto_elevado)

Parent on #542 was `8d0f08093e31a72ea0c3eb4441523fe0edeb2ce4`.
Changed files are this checkpoint, `frontend/scripts/ysidro-through-deck.mjs`
and `frontend/tests/geo-ysidro-through-deck.test.mjs`. With Node 24,
locked frontend dependencies and CORE at the World Core SHA above:

```sh
node --test frontend/tests/geo-ysidro*.test.mjs
node frontend/scripts/ysidro-through-deck.mjs "$CORE" --export-pavement > through-deck.json
```

All 15 focused offline tests passed. Independent Validation's next test is
to replay the four BRZ wheel tracks on both exported decks alongside the
original Centro pavement and parapets. Road Integration retains the direct
exit survey. World Core's original-spawn drive awaits a traversable route.

### Airport Road to Otay port pavement check

Road Integration screened the installed detour at each road change between
garage seam lane 176 and Palm bay lane 5110 on World Core
`160cff9bd59b09d1f431bb28122f1b9929976952`, map blob
`6a1fb1df60a31d0362bb5683525f90302a0285dd`. At each GPS sample the two
participating solid terrain ribbons are queried separately. Either road can
support the route within the 5 mm tolerance. The probe includes both lane
segments of each transition with at most 0.25 m between samples. Heights
are authored game coordinates.

Of 18 road changes, 14 used supported terrain shapes. Across 5,650 samples,
14 missed both ribbons and another 13 differed by more than 5 mm from every
available ribbon. Four Palm transitions use other shape families and remain
unmeasured. The Aeropuerto deck-to-approach and approach-to-airport-road
transitions passed at all 103 and 317 samples respectively.

**Independent Validation fixture:** `otayJoins`, directed lanes 3448 → 3518,
Airport Road → Otay port. Of 453 samples, eight missed both ribbons and
five differed in height. The first miss is game XYZ (2624.098, 43.036,
2356.671). Next test: cast the four BRZ wheel rays on both roads and nearby
installed pavement around that point. Additional surfaces could supply
support. These are geometric findings without a driven replay.

From #542, with CORE at the pinned revision, use Node 24 and locked frontend
dependencies. The 18 focused tests passed. Changes from Road Integration
parent `c88fdc5cb9edf0d2358d8b687723e2a0180f644b` are this checkpoint,
the detour-joins script and test, and its call from the exit profile.

```sh
node --test frontend/tests/geo-ysidro*.test.mjs
node frontend/scripts/ysidro-exit-profile.mjs "$CORE" > port-profile.json
node -e 'const p=require("./port-profile.json"); console.log(p.revision,p.otayJoins.find(j=>j.pair[0]===3448),p.departuresAtDeck.baseline)'
```

World Core's direct Ysidro gate remains open. The municipal police crossing
directory identifies separate SENTRI and FastLane entrances. It supplies
no general-traffic turn or reusable deck-to-inspection alignment for
waypoints 21–22. Road Integration retains that survey. The source-only
profile still reproduces the two direct parapet overlaps.
[Municipal crossing directory](https://policia.tijuana.gob.mx/UbicaGaritas.aspx)

### Bay Loop native replay input · Coronado village exit

Road Integration parent `5e031b66a9fb65d95a0fc3cf0038c9d59920180d`.
The #520 PR records completed native crossings of 184 → 188 and 3448 → 3518.
The next missing road replay is Coronado Bridge → village, lanes 4600 → 4602.
Independent Validation's commit `1f2737b19bc7f009e34fd9b718a365162f025f38`
locates the first solid 2.450 m below one GPS centerline sample on main
`049693aadd0088fc8f367fa82ab0d535b3114602`.

The installed #542 export has 2,764 lanes and lacks both named roads. The
tested main export has 5,160 lanes. The new source-only fixture checks
both installed Git blobs before resolving either lane, verifies directed
junction identity, and emits approach and departure endpoints plus the
validation station. Run from #542 using Node and Git:

```sh
target=049693aadd0088fc8f367fa82ab0d535b3114602
git fetch origin "$target"
node frontend/scripts/coronado-village-replay-input.mjs "$target"
```

The target resolved successfully. Substituting the #542 parent failed
on navigation blob identity as intended. No native run was possible here:
this runner lacks Cargo and rustc, and its permitted network destinations
exclude static.rust-lang.org. Road Integration's next run belongs on the
authorized Windows Work Rust runner after confirming its toolchain against
the target. Use the full installed target scene and a moving stock BRZ,
enter from lane 4600, follow the directed turn and leave on lane 4602.
Record travel past the station, the four per-wheel contacts and supporting
collider IDs, and minimum chassis clearance across the turn. This fixture
supplies coordinates for the replay; its output contains no physics result.

### Coronado 4600 → 4602 · deployed candidate handoff

The original replay-input resolver rejected the repaired collider export.
The resolver now takes an explicit `candidate` profile for the merged #608
map. The default remains the failing control. Both profiles require the same
installed navigation blob and directed junction. The candidate requires
collider blob `0971d06a474bbdd1637dfcbd9231a6f936e66b6b`.

From the updated #542 checkout, verify the two targets before running the
Windows driver in a separate checkout of the candidate:

```sh
control=049693aadd0088fc8f367fa82ab0d535b3114602
candidate=e6d1551542d539bbd05ad2a8afd8a86578916ca0
git fetch origin "$control" "$candidate"
node frontend/scripts/coronado-village-replay-input.mjs "$control" control
node frontend/scripts/coronado-village-replay-input.mjs "$candidate" candidate
```

Verified offline with Node 24.24.0 on validation inputs from the two SHAs.
Both commands resolved lanes 4600 and 4602. Swapping the profiles rejected
both targets on collider identity. The legacy one-argument control invocation
passed and an unknown profile failed. No installed scene files changed.

Independent Validation owns the moving stock-BRZ repeat on the candidate,
using the Windows driver's original start pose, inputs and diagnostics. Retain
the launch command, stepwise per-wheel collider IDs, minimum chassis clearance,
waypoints reached and reset count. The resolver provides input identity only.

### Road/GPS handoff for the Coronado sector boundary

From tooling parent `e3f02c3da7d48f0607fb21468b5d9f82833d9bd9`, compare the
two installed exports in a clean checkout with both Git commits available:

```sh
candidate=e6d1551542d539bbd05ad2a8afd8a86578916ca0
integrated=16cbe9ca503392f5c0fda531d6a8c12732e41a24
git fetch origin "$candidate" "$integrated"
node frontend/scripts/coronado-sector-connections.mjs "$integrated"
node --test frontend/scripts/coronado-sector-connections.test.mjs
```

The fixture fingerprints the directed mode, authored road IDs and XYZ endpoints,
plus the shared junction coordinates for turns. Its IDs can be compared across
array renumbering. The receipt includes exact source hashes and each named
support object's home cell and authored-record digest.

| Directed connection | #608 lane indices | Integrated lane indices |
| --- | --- | --- |
| West cell → east cell, within a lane | 4577 | 4391 |
| East cell → west cell, between connected lanes | 4574 → 4576 | 4388 → 4390 |
| Bridge → village, within west cell | 4600 → 4602 | 4414 → 4416 |

Both boundary directions reference the west-owned `bay-bridge-1`; the village
handoff also names `bay-village-0` and `coronado-village-apron`. Two Node
tests passed offline, including a changed elevation and a disconnected junction
at identical coordinates. World Core can use these references for its approaching
and returning actor fixture. Independent Validation still needs the original
driver trace and exact #608 inputs for the stock-BRZ contact replay.

### Named current-main I-5/SR-905 control release

Road/GPS parent `e8b4310b7485ffad9c54184c333db1a900d2b31f`. The named
source-only release `south-bay-i5-sr905-control-v1` binds the existing upper
road control to current main `734b08ea2425db616b4d0e41e6132f7e1406d1a0`.
It does not copy #542's older map into the shared world. The receipt pins
navigation SHA-256
`361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f`
and collision SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.

The installed graph contains one movement in each direction on
`bi-i5-905-ramp-0`. Lane 4290 joins both named I-5 approaches to both named
SR-905 approaches; lane 4291 provides the reverse directed adjacency. Their
authored lane grades are +2.5874% and -2.5874% over 50.5444 m in game space.
Those values are generated-map evidence, not a surveyed real-road grade or
deck observation.

| Firm support owner | Home cell | Cells crossed by its authored terrain |
| --- | --- | --- |
| `bi-i5-0-1` | `2,4` | `2,4` |
| `bi-i5-1-0` | `1,3` | `1,3`; `1,4`; `2,3`; `2,4` |
| `bi-i5-905-ramp-0` | `2,4` | `2,4` |
| `bi-sr905-west-0` | `2,4` | `1,3`; `1,4`; `2,3`; `2,4` |
| `bi-sr905-0` | `2,4` | `2,3`; `2,4` |

The receipt records exact 3D bounds, stable movement hashes, the five support
record hashes and two route-set IDs. The same movement and support identities
survived the larger installed array at current main relative to staged #608
`e6d1551542d539bbd05ad2a8afd8a86578916ca0`. A changed lane elevation changes
the movement identity. Removing a directed successor or changing the connector
away from a firm surface rejects the release.

Reproduce from this branch with both revisions available:

```sh
node frontend/scripts/i5-sr905-road-release.mjs 734b08ea2425db616b4d0e41e6132f7e1406d1a0
node --test frontend/scripts/i5-sr905-road-release.test.mjs \
  frontend/scripts/coronado-sector-connections.test.mjs
```

Node 24.24.0 passed all four focused tests with no skips. This is offline
installed-source evidence only. The release status is
`blocked-pending-road-evidence`: legal turn permission, explicit level identity,
surveyed deck height and vertical datum, native wheel/chassis contact, staged
driving and multiplayer recovery remain open. Independent Validation can use
`frontend/tests/fixtures/i5-sr905-road-release.json` as the exact control input.
The authorized integrator must keep it inactive until those gates pass. Road/GPS
next needs reusable legal-direction/level and deck-height evidence; bare-earth
terrain cannot clear that gate. No installed geometry, save, live room, release
or cadence changed.

### I-5/SR-905 ramp footprint at the receiving seam

Road Integration checked whether the west SR-905 ribbon can own the full ramp
footprint after the height discrepancy recorded by Independent Validation at
`2e22544f41082e599e7e2caac7dbbf1986f83a13`. The tool clips the two ramp
triangles against the authored SR-905 terrain triangles in the horizontal
plane, using the terrain grid's collision diagonal.

On main `f786ff72879b2acc134aae3755ae703cfd0e4f34`, the west ribbon covers
761.362752 of 761.602250 square game metres. Of the remaining 0.239498,
the adjoining `bi-sr905-0` covers 0.239492. Both receiving ribbons belong
in the elevation-fit candidate. Retain the current ramp support while Road
Integration fits the receiver seam in a disposable candidate. The next
test compares heights on both sides of that seam before native wheel and
chassis verification. These measurements describe the source footprint.

Run from the Road/GPS tools checkout with the named main revision fetched:

```sh
node --test frontend/scripts/i5-sr905-support-footprint.test.mjs
node frontend/scripts/i5-sr905-support-footprint.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
```

### Disposable I-5/SR-905 receiving-seam fit

Road Integration generated `south-bay-i5-sr905-receiver-fit-v1` on the map from
main `f786ff72879b2acc134aae3755ae703cfd0e4f34`, against the named
`south-bay-i5-sr905-control-v1` release. Replacements array SHA-256:
`09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa`.

The east receiver's first cross-section now uses both endpoints of the west
receiver's last cross-section in the disposable fixture. This moves the outer
edges of the east mouth in plan. Subsequent east rows retain their world
coordinates. The four ramp corners retain their horizontal coordinates and
take height from the joined receivers. Both replacements retain their IDs and
terrain properties. The generator emits these two collision replacements plus ten Y-only\nnavigation replacements at the receiving junction. The navigation replacements\nretain X/Z, road IDs and graph topology and remain part of the disposable\ncandidate rather than the installed export.

| Offline measurement | Control | Candidate |
| --- | ---: | ---: |
| West/east receiver overlap in plan | 13.470561 m² | 0 m² |
| Maximum ramp/west height difference on overlap | 128.991 mm | 15.141 mm |
| Maximum ramp/east height difference on overlap | 43.460 mm | 1.043 mm |
| Ramp area outside both receivers | 0.000005718 m² | less than 0.00000001 m² |

The west and east sections meet at both endpoints at identical heights. The
height extrema above include all vertices of the clipped terrain triangles.
A four-corner ramp still spans a diagonal change in the western pavement.
Retain ramp support for vehicle testing.

From the road tools checkout with current main and PR history available:

```sh
node frontend/scripts/i5-sr905-receiver-fit.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 > receiver-fit.json
node --test frontend/scripts/i5-sr905-{receiver-fit,support-footprint,road-release}.test.mjs
```

Seven Node tests passed, covering geometry, source binding and the serialized
fixture. The changes are the receiver-fit tool and its focused test, two
reused polygon exports in the footprint tool, and this checkpoint.
Independent Validation can substitute the two named replacements in memory
in its pinned fixture, retain all surrounding colliders, and compare its
original seam and wheel-path stations. Check outer-mouth support, GPS export
and paint after the east edge moves. Native stock-BRZ wheel IDs, chassis
clearance and forward progression still require a replay. Integrator status
remains source-only and held from installation.

### SR-905 receiving-mouth approach grades

Road Integration measured three longitudinal chords through the receiver join on
`south-bay-i5-sr905-receiver-fit-v1`, generator `9753ebfdd6f88821f88f8941001a13e50097f0e0`,
using the pinned main and replacement digest above. Grade is rise divided by
horizontal run between consecutive authored cross-sections in game metres.

| Cross-section station | Before-fit endpoint separation | Incoming grade | Original outgoing grade | Fitted outgoing grade |
| --- | ---: | ---: | ---: | ---: |
| First edge | 2.342 m | 2.363% | 3.399% | 3.601% |
| Center | 0.001 m | 2.412% | 3.337% | 3.337% |
| Second edge | 2.343 m | 2.462% | 3.278% | 3.110% |

The fitted endpoints coincide within 1e-8 m at all three stations. The center
grade scarcely moves while the first edge gains 0.202 percentage points.
Endpoint separation measures the difference between corresponding authored
stations. The original ribbons overlap in plan.

From the draft checkout with the pinned main available, run
`node --test frontend/scripts/i5-sr905-{mouth-profile,receiver-fit,support-footprint,road-release}.test.mjs`.
Eight offline tests passed. The new fixture is `frontend/scripts/i5-sr905-mouth-profile.test.mjs`.
Independent Validation owns the GPS and paint check at the shifted mouth.
Native wheel contact, chassis clearance and staged driving remain open.

### Current-main road release IDs and collision readers

Road/GPS parent `f311e2ca52ea68859198413a12b00d5a5b322749`.
The named `south-bay-i5-sr905-control-v1` receipt now separates two durable
connection IDs from their revision-bound movement hashes:

- `south-bay-i5-sr905-control-v1:i5-to-sr905`
- `south-bay-i5-sr905-control-v1:sr905-to-i5`

Changing an endpoint elevation changes the movement hash while retaining the
connection ID. This lets a compact regional graph keep the same directed
connection name while detailed lane geometry is revalidated. Both movements
still carry an explicit unverified vertical reference: game-local Y metres,
unreconciled datum, no accepted from/to level. That field cannot be promoted
from bare-earth terrain or generated map height.

The release also names one collision-reader contract,
`south-bay-i5-sr905-control-v1:collision-readers`. Its five unique firm support
placements produce twelve conservative 512 m cell references from their
authored terrain bounds. Three supports cross their owner cell boundary:
`bi-i5-1-0`, `bi-sr905-west-0` and `bi-sr905-0`. The route sets reference this
contract, so World Core can retain the same ramp/approach support from every
crossed cell instead of treating each cell as an independent road copy.

Reproduce against current main:

```sh
node frontend/scripts/i5-sr905-road-release.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-road-release.test.mjs \
  frontend/scripts/i5-sr905-mouth-profile.test.mjs \
  frontend/scripts/i5-sr905-receiver-fit.test.mjs \
  frontend/scripts/i5-sr905-support-footprint.test.mjs
```

Node 24.24.0 passed all eight focused offline tests. Changed artifacts are the
road-release resolver, its focused test, the exact JSON fixture and this
checkpoint. This is installed-source identity and conservative reader coverage,
not native collision activation, a legal-turn determination, accepted road
levels, surveyed deck height, staged driving or physical-device evidence.
Independent Validation receives the named fixture unchanged. World Core owns
the reference-counted native reader lifecycle. Road Integration's next smallest
test is the disposable receiver candidate's GPS/paint continuity at the shifted
outer mouth before any native stock-BRZ replay.


### Fitted receiver GPS-height gate

The follow-up alignment tool sampled the ten current-main GPS lanes meeting
junction 1258 at no more than 2 m spacing. A first comparison found that the
collision-only receiver fit moved the ramp surface as much as 0.101902 m from
the unchanged GPS elevation. The control's maximum residual was 0.017074 m.

The disposable generator now emits ten revision-bound navigation replacements
that change only endpoint Y. They preserve lane X/Z, direction, road ID,
successors and junction identity. This reduced the candidate maximum residual
to 0.032152 m, but it did not restore the control envelope. Lane 4158 worsens
by 0.024705 m because one straight GPS segment crosses the non-planar fitted
surface between its corrected endpoints. The candidate status is
`blocked-gps-height-residual`; it is not ready for the stock-BRZ replay.

Color, `firm` surface, `two-way` traffic and trail metadata remain unchanged.
That is source metadata continuity, not a rendered paint inspection. Reproduce:

```sh
node frontend/scripts/i5-sr905-mouth-alignment.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{mouth-alignment,mouth-profile,receiver-fit,support-footprint,road-release}.test.mjs
```

Node 24.24.0 passed all eleven focused offline tests. The focused suite records
this as an actionable blocked candidate rather than weakening the comparison.
Road Integration next needs either a navigation segment split that follows the
fitted surface while preserving directed route identity, or a revised receiver
surface that restores the current GPS envelope. Independent Validation should
continue using the accepted current-main control fixture until a replacement
passes this gate. No installed geometry, navigation, save, staging room or live
physics state changed.

### Profiled GPS overlay for the fitted SR-905 receiver

Road Integration checkpoint on draft #542, parent
`82d10a7486f7d68ab8e28fb2cb4b9675c7c43eff`. Candidate
`south-bay-i5-sr905-profiled-navigation-v2` uses world
`f786ff72879b2acc134aae3755ae703cfd0e4f34` and the two collision replacements
from receiver-fit v1. The v1 generator remains available as the failing control.
The new fixture consumes its geometry and follows the pavement triangle edges
with six split lane chains, twelve directed segments and six appended junctions.
Each original lane index remains its chain entrance; its last segment leads to
its original successors. Other lanes and junction indices keep their identities.
The stable road release ID and collision replacement digest remain in the receipt.
Navigation overlay SHA-256:
`bfdf291f13e739fc34660d3c0f8d4f81560fac94b408ee4b7bb1d32c4ca167e0`.

The new test checks that both ends of each full segment lie in a common
assigned pavement triangle. The largest endpoint height difference was
1.78e-15 m. Linearity bounds the interior of each segment by the same error.
Lane 4158 follows its original entry index, then appended lane 10811, then its
original successor 4162. Independent Validation can compare this chain against
its v1 source witness of 33.047 mm.

**The candidate remains inactive.** Of 32 existing directed handoffs touching
these six lanes, movement 3600 → 4290 increases its absolute endpoint height
difference from 0.170242 m to 0.272144 m across 2.875509 m in plan. This
measures GPS elevations at distinct stations. It does not establish a wheel
step, a collision gap or a legal turn. Road Integration owns the next check:
sample the intervening path against both named supports and measure its
longitudinal grade before changing the connector or considering native replay.
Independent Validation owns a separate repeat; the integrator retains the
release hold.

Run from the source checkout on Node 24 with the pinned revisions present:

```sh
node frontend/scripts/i5-sr905-profiled-navigation.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{profiled-navigation,mouth-alignment,mouth-profile,receiver-fit,support-footprint,road-release}.test.mjs
```

Fourteen offline tests passed without skips. The changes are the chord helper
in the receiver-fit script, the profiled-navigation generator and test, and
this checkpoint. Survey datum, native driving, staging and device review remain open.

### I-5 exit approach and shared pavement elevations

Road Integration parent `e470fbbe46118f5bbfc899558c74e8a1a222f736`.
The gate `blocked-no-equal-height-tie` applies to the disposable
`south-bay-i5-sr905-profiled-navigation-v2` on world
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The separate validation fixture
at `8a454b60764f3d6c6f59b9e3048357492d8bed0c` sampled the connector.
This check extends upstream and clips every fitted ramp face against every
I-5 face to test whether the two pavements meet anywhere in their shared area.
Signed height difference is affine on each intersection polygon.

The fitted ramp sits **0.104803–0.581968 m above I-5** throughout their
164.874913 m² overlap. In the source control, the ramp ranges from 0.008165 m
below to 0.491774 m above I-5 and crosses its elevation within the overlap.
A point of equal height alone does not establish a driveable transition.
Along the straight segment between GPS endpoints 3600 → 4290, the GPS chord
grade is +9.4642%. The individual authored pavement grades are −0.0813% on
I-5, +0.9060% on the fitted ramp and +0.8881% on the west receiver.

| First overlap along incoming lane 3600 | Metres before lane end | Game X, Z (m) | Height above I-5 (m) |
| --- | ---: | --- | ---: |
| West SR-905 receiver | 6.282318 | 1066.080704, 2091.803039 | 0.324080 |
| Fitted exit ramp | 0.925961 | 1061.748012, 2088.653701 | 0.258005 |

Road Integration owns the next disposable geometry test: start the transition
upstream of the west receiver's first overlap, then check both carriageways
and the ramp across their full widths. Moving the GPS point within the current
fitted overlap cannot produce an equal-height tie. Independent Validation can
reproduce these bounds; the integrator keeps the candidate inactive.

```sh
git fetch --depth=1 origin f786ff72879b2acc134aae3755ae703cfd0e4f34 e6d1551542d539bbd05ad2a8afd8a86578916ca0
node frontend/scripts/i5-sr905-exit-grade.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{exit-grade,profiled-navigation,mouth-alignment,mouth-profile,receiver-fit,support-footprint,road-release}.test.mjs
```

The exit-grade script and its test use the receiver-fit geometry helpers.
Sixteen offline tests passed on Node 24. The measurements describe authored
game-space surfaces. Native wheel contact, surveyed elevations, staged
driving and physical-device acceptance remain open.

### Full-footprint upstream transition envelope

Road Integration added the source-only
`south-bay-i5-sr905-upstream-transition-envelope-v1` gate after Independent
Validation reproduced the raised fitted ramp. The gate retains current-main
world `f786ff72879b2acc134aae3755ae703cfd0e4f34`, directed connection
`south-bay-i5-sr905-control-v1:i5-to-sr905`, collision overlay
`09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa`
and navigation overlay
`bfdf291f13e739fc34660d3c0f8d4f81560fac94b408ee4b7bb1d32c4ca167e0`.

Instead of sampling only the GPS centerline, the tool clips every fitted
receiver/ramp triangle against every I-5 triangle. It evaluates the height
difference at all clipped polygon vertices, projects those full-footprint
samples onto incoming lane 3600, and computes how far upstream a future tie
must begin to stay at or below the selected longitudinal grade.

| Raised pavement over I-5 | Shared plan area | Full-width vertices | Limiting rise | Required start before lane end at 12% |
| --- | ---: | ---: | ---: | ---: |
| West SR-905 receiver | 359.869942 m² | 15 | 0.645855 m | 18.156517 m |
| Fitted exit ramp | 164.874913 m² | 17 | 0.581968 m | 12.053001 m |

The receiver first reaches the incoming centerline 6.282318 m before the lane
end. The limiting envelope therefore starts 18.156517 m before that end, at
game X/Z `(1075.685600, 2098.784627)`, rather than attempting a tie inside the
already raised overlap. Tightening the design screen to 8% moves the required
start farther upstream. The grade cap is an explicit disposable design input;
it is not a surveyed legal standard or an accepted road level.

Reproduce on Node 24:

```sh
node frontend/scripts/i5-sr905-transition-envelope.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{transition-envelope,exit-grade,profiled-navigation,mouth-alignment,mouth-profile,receiver-fit,support-footprint,road-release}.test.mjs
```

All 18 focused offline tests passed. This milestone fixes the minimum source
envelope for the next disposable apron generator; it does not create or install
that apron. The generator must next preserve both carriageway boundaries,
verify lateral slope and gore/barrier clearance, and retain the named directed
connection before native replay. Survey datum, deck level, legal turn review,
native stock-BRZ contact, staging, multiplayer and physical devices remain open.

### I-5 exit apron across the existing carriageway

Road Integration generated the inactive fixture `south-bay-i5-sr905-transition-apron-v1`
from main `f786ff72879b2acc134aae3755ae703cfd0e4f34`, using the envelope from
`e0818e0c888633b177e2d4f42ef139a0f1122039`. Its reproducible terrain object has
SHA-256 `376058c00e14686d178a3aa2999367928f7dd3c334e8db9da4809d1ba6b6c4bc`.
The generator takes its two side boundaries from the installed I-5 ribbon and
ends them independently at the diagonal edge of the original west SR-905
receiver. It emits the terrain object and measurements to stdout.

| Offline measurement | Result |
| --- | ---: |
| Apron area on I-5 | 399.855963 of 399.855963 m² |
| Interior overlap with west SR-905 | 0 m² |
| Maximum absolute longitudinal grade / cross slope | 11.842377% / 2.253455% |
| Maximum start / receiver edge height mismatch | 0.000557 m or less / below 0.000001 m |
| Apron height relative to retained freeway across clipped faces | −0.133872 to +0.645855 m |
| Maximum GPS height difference on lane 3602, same interval | 0.000379 m control / 0.535306 m apron |

**Blocked for native replay and installation.** A full-width transition preserves
the named exit connection but crosses six freeway lane traces, including
opposing traffic. Even at the fixed receiver edge, the new surface is 0.512688 m
above the original freeway on lane 3602. Changing only the upstream start or
smoothing the two faces cannot remove that endpoint discrepancy. The receipt
includes XYZ at each lane's receiver tie for an independent reconstruction.

```sh
node frontend/scripts/i5-sr905-transition-apron.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905*.test.mjs
```

Node 24.24.0 passed all 20 focused offline tests. Independent Validation can
check the lane 3602 receiver tie directly from the two original ribbon meshes.
Road Integration's next design gate is a separate exit path or revised receiver
footprint that preserves through-lane support before checking the gore and
barriers. Native wheel contact, driving, multiplayer, save/reconnect and
physical-device gates remain open. No installed geometry or navigation is
generated by the test run.

### Outer shoulder at the I-5 exit

The disposable fixture `south-bay-i5-sr905-outer-shoulder-v1` uses the
pinned main world below and the start station from the full-width control
at road parent `504f65bcb0922b7cafa017c567211f01bffcc0a5`. Its inner edge
reserves half the measured 3601–3602 lane-center spacing beyond lane 3602.
Its outer edge follows the existing freeway ribbon. Each side ends at its
own intersection with the original west SR-905 receiving pavement.

| Offline measurement | Result |
| --- | ---: |
| Through-lane centerlines on the strip | 0 of 6 |
| Width perpendicular to traffic, entry / receiver | 3.350043 / 3.350017 m |
| Neighboring lane-center spacing | 3.650000 m |
| Strip area | 20.950451 m² |
| Maximum absolute face grade / cross slope | 11.842377% / 6.670396% |
| Maximum height difference at either end seam | below 0.000001 m |

Geometry SHA-256: `5926027d9088031c9c8ee9f4080c4f2d20fdf2b88c5ce29476ac3718702fb14c`.
Changed tools: `i5-sr905-transition-apron.mjs`, its focused test, and
`i5-sr905-receiver-fit.mjs` (shared triangle height lookup).

```sh
node frontend/scripts/i5-sr905-transition-apron.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --outer-shoulder
node --test frontend/scripts/i5-sr905*.test.mjs
```

Node 24.24.0 passed all 21 focused offline tests with zero skips. A shallow
checkout also needs the historical control commits referenced by those tests.
The shoulder is about 0.30 m narrower than one existing lane before adding
gore or barrier clearance. The fixture identifies 3600 → 4290 as its reference
movement only. Independent Validation can repeat the width and face measurements.
Road Integration's next test is a laterally widened exit with a continuous
taper from the outer through lane and measured clearance to roadside barriers.
Native driving and installation remain gated on that connected geometry.

### Lane 3602 exit taper and remaining turn

Road Integration's disposable `south-bay-i5-sr905-outer-lane-taper-v1`
starts centered on outer through lane 3602, shifts one lane outward, and
ends at the diagonal west SR-905 pavement edge. Geometry SHA-256 is
`31af69d625251c934f320f2ab11403d7eccfe51ef4aae26fef6eaff85e282788`.
The tool and tests use main `f786ff72879b2acc134aae3755ae703cfd0e4f34`
and the shoulder fixture at Road Integration parent
`d875f4120e3ff4b09f2ec7bcdcb266a190087437`. The study uses a synthetic
12-interval lane change and compares two climb starts on the same pavement.

| Offline measurement | Prior shoulder station | Climb one lane width earlier |
| --- | ---: | ---: |
| Width perpendicular to freeway at every section | 3.650 m | 3.650 m |
| Maximum absolute longitudinal face grade | 12.348372% | 7.205650% |
| Additional area outside the existing freeway | 4.814288 m² | 5.788902 m² |
| Start and receiver seam error | <0.000001 m | <0.000001 m |

The earlier start meets the 12% study grade. Maximum cross slope is
5.285613%. The closest of 40 installed plastic barrier boxes is
`end-sr905-west-0`, 91.008619 m away in plan. All 12 named solid parapets
are at least 261.428671 m away by enclosing bounds. This measures the named
authored fixtures only. It supplies no proposed gore/rail layout or vehicle
underbody clearance.

**Open connection.** Lane 3602 lists 4290 as a directed successor, but the
taper mouth center is 8.228048 m from that ramp segment and their headings
differ by 116.711970 degrees. The mesh ends on the receiver with zero interior
overlap. A drive through the turn needs a supported continuation.

```sh
node frontend/scripts/i5-sr905-exit-taper.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node frontend/scripts/i5-sr905-exit-taper.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --shoulder-station
node --test frontend/scripts/i5-sr905*.test.mjs
```

Node 24.24.0 passed all 24 focused tests with zero skips. Changed files are
the exit taper script and test, the shared apron face/seam measurements, and
this checkpoint. Independent Validation can reproduce the taper; Road
Integration owns the next full-width turn fit to 4290. The authorized
integrator's installation and native replay gates remain open.

### Outer-lane turn to ramp 4290 — heavy-truck footprint fails

Road Integration tested `south-bay-i5-sr905-receiver-turn-v1` against the
taper at `af19f107c2c29b3ee25e6b5fff50cf6b1b20e902` and the same pinned
main inputs. A 0.949741 m straight run-in lets the entire oblique mouth
enter the receiver. The short circular turn tangent to both headings then
joins 4290 at 17.779106 m along the directed segment. The 32-chord strip is
3.65 m wide and covers 41.294178 m², all on the west receiver within numerical
precision. Maximum outer chord deviation is 0.003503 m. At the join the
west receiver is 0.058733 m above the installed ramp and 0.008459 m below
the earlier disposable fitted ramp. These are authored game heights.

The turn has a 5.091161 m center radius. Using the server's staging truck
fixture `stage-heavy-truck-01` with a 7.0653 m wheelbase, even placing the
inner rear wheel center on the inside boundary puts the outer front wheel
center **1.876372 m outside** the strip during steady circular travel.
This rejects this constant-radius lane footprint for the truck. Adjacent
pavement may carry a wheel outside it. No vehicle was driven.

On the same tangent lines the optimistic wheel-center minimum is 13.850029 m
radius. It would start 14.212861 m upstream of this turn and join at station
31.991967 m. Road Integration's next layout must fit the earlier curve to
pavement, grade, through lanes and receiver support before native replay.
Independent Validation can reproduce the directed turn and truck bound;
the authorized integrator should keep this candidate inactive.

```sh
node frontend/scripts/i5-sr905-receiver-turn.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905*.test.mjs
```

Node 24.24.0 passed 26 focused offline tests with zero skips. Changes are the
receiver-turn generator and test, the shared pavement triangle accessor and
this checkpoint. Native stock-BRZ/truck contact, staging, multiplayer and
physical-device evidence remain open.

### Earlier I-5 exit arc to ramp 4290

Road Integration parent `3bb2fb4789452eb46d45928f660e6d719c80bcc5`.
Disposable fixture `south-bay-i5-sr905-early-truck-arc-v1` uses the
`binational_practice` collision SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`
from main `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
The 15 m study radius shifts the arc start 16.078899 m upstream and joins
directed ramp 4290 at station 33.858005 m. The analytic outside front
wheel-center margin is 0.115400 m under the previous optimistic steady-turn
placement. Maximum outer chord deviation is 0.008522 m.

Of the 111.450891 m² arc footprint, 27.852727 m² is outside the union of
the lane 3602 freeway ribbon and `bi-sr905-west-0`. The two ribbons have
zero shared area inside this arc. At the join the west ribbon sits 0.030533 m
above `bi-i5-905-ramp-0`. These checks cover the specified ribbon footprints
in plan and one endpoint elevation. The upstream taper, continuous 3D
surface, tread and chassis clearance still need a fit.

Run from the road branch with Node 24 and the pinned main and historical
control commits available locally:

```sh
node frontend/scripts/i5-sr905-receiver-turn.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --early-truck-arc
node --test frontend/scripts/i5-sr905*.test.mjs
```

All 27 focused tests passed. The changed files are the receiver-turn
generator, its test and this checkpoint. Independent Validation can clip
the emitted rows against the two pinned ribbons. Road Integration owns the
earlier taper and elevation fit over the uncovered area. The integrator
should keep the study inactive pending continuous support and native replay.

### Directed freeway-exit signage contract and inventory

Road Integration added the source-only fixture
`binational-practice-freeway-exit-signage-audit-v1` on draft parent
`63b91239d151946daf37e0b139ac6479be1ab5b6e`. It reads the directed lane
graph from pinned source revision `f786ff72879b2acc134aae3755ae703cfd0e4f34`
and navigation SHA-256
`361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f`.
It discovers freeway-to-ramp branches by stable road, node and lane indices;
opposite approaches that share a ramp node remain separate movements.

| Offline inventory | Result |
| --- | ---: |
| Directed freeway-to-ramp approaches | 27 |
| Retained-through forks | 24 |
| Lane drops | 3 |
| Sign contracts ready for object generation | 0 |
| Blocking signage regressions | 27 |

The named I-5/SR-905 pilot approach is
`I-5:bi-i5-0-1:1162>1163:bi-i5-905-ramp-0`. Feeder lanes 3600–3602 reach
ramp 4290 while through lanes 3606–3608 remain available. The contract
therefore requires green advance, decision and gore-confirmation panels and
forbids a yellow `EXIT ONLY` panel. No exit number, destination copy, route
direction or lane-arrow assignment was inferred: those fields and a
revision-bound placement-clearance receipt are blocking regressions. This
prevents invented sign text, prevents permissive GPS adjacency from being
misread as a painted lane arrow, and does not mistake a graph fork for a lane
drop.

Restricted or quest-only connectors fail closed: they cannot emit public
advance/decision/gore panels or reveal public GPS, and they require a local
access warning. The current audit only classifies the named I-5/SR-905 pilot
as public; the other 26 approaches remain unclassified until their access and
authoritative sign metadata are pinned. Bay Link and tourist/rest-area exits
are not claimed complete by this inventory.

```sh
node frontend/scripts/freeway-exit-signage.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/freeway-exit-signage.test.mjs
```

Node 24 passed all five focused signage tests with zero skips. This is offline
source evidence only: it creates no layout objects, changes no installed map,
publishes no GPS route and supplies no native readability, collision, staging
or physical-device acceptance. The next Road Integration slice is to bind
authoritative copy and roadside/overhead clearance to one named approach,
then hand the same receipt to Independent Validation before object generation.

### SR-54 terminal lanes and EXIT ONLY eligibility

Road Integration checkpoint on `feature/sd-baja-highway-soledad-design`,
parent `15d5d1d04696da7be159b734a91e1658bedb685f`. Independent
Validation supplied four arriving lane ends in [its SR-54 continuity
fixture](https://github.com/Avensky/Avensky/blob/8109b14f1483bfde81e67c7a8157b4c36be5831b/docs/validation/exit-approach-continuity.md).
The existing signage audit now checks all parallel approach lanes sharing the
same directed road and nodes. A yellow panel requires an exclusive ramp
feeder, a continuing same-route lane on the approach, and a public metadata
record that passes the audit with the yellow panel explicitly assigned to
eligible lanes. Unresolved terminal siblings hold the classification open.
Reverse links, other modes and disconnected decks cannot prove continuation.

| Pinned navigation at `f786ff72879b2acc134aae3755ae703cfd0e4f34` | Before | After |
| --- | ---: | ---: |
| Directed exit movements | 27 | 27 |
| Forks with retained through travel | 24 | 24 |
| Movements classified as lane drops | 3 | 0 |
| Unresolved lane-drop classifications | 0 | 3 |
| Ready sign contracts | 0 | 0 |

The three unresolved records are two eastbound branches at node 2301
(arriving lanes 10235/10236 terminate) and one westbound branch at 1947
(10574/10575 terminate). The report exposes the terminal lane indices and
uses `laneDrop: null` to keep the ambiguity visible to consumers.

Changed files are `frontend/scripts/freeway-exit-signage.mjs`, its adjacent
test, and this checkpoint. Reproduce on Node 24:

```sh
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
git fetch origin "$world"
node frontend/scripts/freeway-exit-signage.mjs "$world"
node --test frontend/scripts/freeway-exit-signage.test.mjs
```

Seven focused tests passed, including a positive dedicated-lane fixture and
a two-ramp terminal split with populated synthetic metadata. These are
offline directed-graph and sign-contract checks. Road Integration next needs
the intended termination/merge treatment for those four lanes, authoritative
panel copy and a revision-bound placement clearance measurement. Independent
Validation can run its same 25-approach check against the new report. Placed
signs, effective-room identity, native readability and vehicle clearance
remain unverified.

### I-5/SR-905 public arrow direction review

Road Integration reproduced a false ready result at parent
`c8201c0fee22c0e0124d9836c99c6bb7fc2524ef`. With complete synthetic
public metadata for lane 4154 → 4291, the audit accepted an entry whose
first ramp segment points 179.22° back along the feeder. The new audit
exposes each directed ramp entry's plan heading change and blocks a public
arrow assignment if any of its ramp links points back along the approach
(negative plan dot product), or its heading cannot be measured. This is a
screen for manual alignment review. A curved ramp requires checking the
actual taper before interpreting its lane-segment headings as a driving path.

Independent Validation's [pinned witnesses](https://github.com/Avensky/Avensky/blob/844998ee3b905b0944b248ce308f85f575ed81d6/docs/validation/exit-arrow-heading.md)
cover I-5 lanes 3600–3602 → ramp 4290 (116.71°) and SR-905 lanes
4154–4155 → ramp 4291 (179.22°). The navigation input is binational_practice
at `f786ff72879b2acc134aae3755ae703cfd0e4f34`. All five links now block
even with otherwise complete test metadata. The production registry still has
zero ready records out of 27.

Changes are confined to the existing freeway-exit-signage script, its adjacent
test and this checkpoint. On Node 24.24.0, all eight offline tests passed.
Reproduce from the branch root:

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/freeway-exit-signage.test.mjs
```

Road Integration next needs a measured taper and intended lane assignment
for each approach before proposing a graph or placement change. Effective
room, placed sign clearance/readability and native driving remain unverified.

### Bay Loop district branches in the exit inventory

Road Integration, parent `f81160678ed94df925242e7268b1641ab53952e8`.
On the same binational_practice graph, the existing sign audit now recognizes
the South Bay I-5 connector IDs as mainline continuations. A directed road
branch leaving a continuing freeway enters the inventory even when its ID
does not contain “ramp”. New candidates require access classification before
public guidance. Rail links, reverse links and links on other nodes cannot
create a district fork.

The pinned inventory grew from 27 to 33 movements. Six new approaches serve
three district roads (Palm, Downtown and Hillcrest). All six await access
classification. The Independent Validation checker previously reported three
missing links at 1167 to Palm lane 4922 and three at 1168 to Downtown lane
4865. With the same checker and graph it now exits zero with an empty missing
list. Nine focused Node tests passed. Three newly inventoried approaches
have entry angles over 90°; inspect their intended tapers before assigning
arrows. The report has zero ready sign records.

Changed files: the existing freeway-exit-signage script and adjacent test
under frontend/scripts, and this checkpoint. To repeat with Node 24 and Bash:

```sh
set -o pipefail
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
validation=716f996f21092e48b650cbfff65ae69f685cbf2e
git fetch origin "$world" "$validation"
node --test frontend/scripts/freeway-exit-signage.test.mjs
dir=$(mktemp -d)
git show "${validation}:scripts/validation/bay-loop-exit-inventory.mjs" > "$dir/check.mjs"
node frontend/scripts/freeway-exit-signage.mjs "$world" | node "$dir/check.mjs"
```

This is offline coverage of directed lane records. The next Road Integration
step is to bind authoritative access and destination metadata to these
movements. Installed signs, room overrides, native readability and vehicle
clearance remain unverified.

### Palm Avenue sign placement evidence across opposite approaches

Road Integration extended the existing offline sign audit from parent
`d5b9a409a841b33b69df73c57eda9b297ee64c20` on draft #542. A public
placement clearance attachment must identify the audited world revision,
directed exit ID, assigned arrow lanes and SHA-256 of its supporting evidence.
The audit checks those identifiers. Independent review of the referenced
measurement and sign placement remains necessary.

On graph `f786ff72879b2acc134aae3755ae703cfd0e4f34`, Palm lane 4922
has approaches from opposite directions. A synthetic receipt naming the
10745 approach was rejected for the 3624 approach even when the arrow list
matched. The matching synthetic control passed. The default inventory still
reports 33 blocked movements. Source files are
`frontend/scripts/freeway-exit-signage{,.test}.mjs`.

Run `git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34`, then
`node --test frontend/scripts/freeway-exit-signage.test.mjs` from the repo
root. All ten offline tests passed. Independent Validation can use Palm
4922 as the opposite-approach control. Road Integration still needs the
authoritative access classification, sign copy and measured placement for a
real receipt. Native, staging and device acceptance remain open.

### Continuing lanes beside an exit

On validation parent `1fb33281b629a2b25ff16337b269f8e23d584900` the exit
audit used all approach lanes to determine a lane drop, then exported through
destinations only for lanes that could reach the ramp. In a synthetic split
this produced an EXIT ONLY decision with an empty list of through lanes.
The audit now exports each directed mainline connection in `throughLinks`
and its unique destination indices in `throughLaneIndices`. Ramp feeders and
arrow eligibility still come from their own directed ramp entries.

For Independent Validation, use I-5 north at H Street, node 2995 → 2514,
on `binational_practice` revision `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
Lane 7267 can exit or continue to 7271. Its three siblings continue from
7264–7266 to 7268–7270 respectively. Across 20 movements the audit now
retains 56 distinct through links from siblings without a link to the
respective ramp. All 33 movements still have outstanding signage blockers.

The change and its regression are in `frontend/scripts/freeway-exit-signage{,.test}.mjs`.
With the pinned world commit fetched, run
`node --max-old-space-size=96 --test --test-isolation=none frontend/scripts/freeway-exit-signage.test.mjs`. Eleven offline
tests passed, including withdrawal of the yellow panel when the synthetic
continuing sibling loses its onward link. Road Integration still needs the
authoritative sign copy and measured placements for a public installation.

### Directed exit endpoint offsets

On tooling parent `a89a5de0ae3fcb2e401e1b9f8abfc25c933c96ba`, ramp entries
reported heading but omitted the distance and height between the two saved
lane endpoints. The signage audit now reports plan distance, signed distance
along the feeder heading and signed rise from feeder end to ramp start.

For Independent Validation, replay `binational_practice` navigation at
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. Across 51 directed entries,
the largest absolute endpoint height difference is 1.134 m uphill on
3716 → 4878 across 9.497 m in plan. Palm 3624 → 4922 measures 10.959 m
ahead and 0.124 m down. Palm 10745 → 4922 measures 1.954 m behind and
0.024 m down. These are source navigation coordinates. A collider sweep
across 3716 → 4878 is needed to establish pavement support.

Changed files are this checkpoint and `frontend/scripts/freeway-exit-signage{,.test}.mjs`.
Fetch the pinned input commit and run
`node --max-old-space-size=96 --test --test-isolation=none frontend/scripts/freeway-exit-signage.test.mjs`.
All 12 offline tests passed. Effective room, sign placement and native driving
verification remain open.
