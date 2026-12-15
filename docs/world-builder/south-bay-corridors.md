# South Bay corridors in the San Diego–Baja world

## Scope and status

This change authors the reviewed Plaza Bonita district in the existing
`binational_practice` map. It does not create another selectable world. The
native candidate starts from main `f378be1f1cfec1f882e5052c2dd353e16c881935` and
the accepted green study with SHA-256
`ea4cb147d4656c3402e298b2c4a4a754f2e1aa85df52066b2a2928d716ea9a0a`.

The source contains 135 road alignments, 39 ramps, 176 directed route edges,
257 declared movements and 27 review trips. I-5 and I-805 have four lanes per
carriageway in that source. The imported SR-54 and SR-125 have three. For the
replacement SR-54 layout use the [four-lane design](#sweetwater-freeway-design) below.
H / East H, Bonita, Sweetwater, Plaza Bonita, Otay Lakes and Gotham provide
the local connections. SR-54 and SR-125 are state routes in the labels.

The initial native implementation remains subject to the source-bound checks
below. A generated map, a static triangle test, a headless BRZ replay, a browser
view and a physical-device drive provide different evidence. Do not describe
one as proof of the others.

## Sweetwater freeway design

[Regional shoreline and bike paths](south-bay-waterways-preview.png) ·
[Installed interchange, river banks and deck profiles](sweetwater-installed.svg) ·
[Earlier alignment study](sweetwater-freeway-plan.svg)

The supplied photos establish the sequence of the exits, the bridge
order, the fenced trail beside the freeway and the shape of the hill
approaches. All heights and clearances below are fitted game metres.
The photos do not give survey elevations.

| Carriageway | Through | Auxiliary | Emergency shoulders |
| --- | ---: | ---: | --- |
| SR-54 west along the north bank | 4 | 0 | Both edges |
| SR-54 east after the south-bank merge | 4 | 0 | Both edges |
| I-5 south approaching the exit | 4 | 2 | Both edges |
| I-5 north receiving the hill connector | 4 | 2 | Both edges |

The divided sections use 3.65 m lanes and 3 m shoulders. The one-way
southbound exit leaves on the marsh side, the right-hand pair seen in the
approach pictures, then takes the inside two lanes on eastbound SR-54.
The lower deck passes under the high return. Its first eastbound span
crosses the river with just two lanes. The second pair arrives on the
south bank from I-5 north and E Street. The two feeds stay a lane apart
as the inside shoulders taper. Both pairs land on a single raised bench
before the four-lane road starts at (460.69, 935.25), 19.8 m above game
water. The two inside lanes continue from I-5 south. I-5 north and E
Street take the two outside lanes. Each lane has its own successor.

Looking south at z = 1045, the trolley is on the left. The I-5 north
exit bends toward SR-54 east beside it. E Street traffic heading for
I-5 north passes over this exit at approximately (395, 1109). The
pavements are 7.17 m apart at the centre crossing and at least 5.59 m
apart across the sampled overlap. These are road surface separations.
Continue right across I-5 north and south to Exit 8B and the separate
westbound return. The Blue Line approaches are visual extensions of the
physical river crossing. The game adds no scheduled service here.

Westbound drivers can climb the grassy hill to I-5 north or take the
two-lane high bridge to I-5 south. That bridge crests at 22.6 m, clears
the eastbound exit and descends to its own fork. Follow the two I-5
lanes under Exit 8B, then climb to the receiving lanes on the southbound
side. Six lanes narrow to five. Move left to continue in the four through
lanes before the remaining auxiliary lane leaves for H Street.

### E Street and the regional grade check

[Installed road and bank profiles](sweetwater-installed.svg) ·
[Proposed Silver Strand](silver-strand-review.svg) ·
[Proposed smoother interchange](sweetwater-curves-review.svg)

The right fork from SR-54 west passes the bikeway and meets the two-lane
approach to E Street. An additional 72 physical triangles carry the hill
through the merge. Its west toe leaves the inlet at z = 1200 open through
x = 362. The traffic signal heads are scenery. They do not control traffic.
The crossing above I-5 still needs an open span.

Run `node scripts/build-regional-banks.mjs` after rebuilding the road
mesh. Use `--check` to verify the installed drawing. The calculation
measures the centre of each carriageway at intervals up to nine metres
apart. It treats pavement less than 38 cm above the terrain as near
ground. Banks fill the visible sides of dry approaches and stop before
conflicting pavement, paths, rails and water. Elevated stretches outside
the height thresholds and rejected intersections remain for review.
The game draws these extra bank faces as scenery. Only authored terrain,
such as the E Street hill, carries wheel loads outside the pavement.

| Corridor | Carriageway km | Near ground, km | Side slopes drawn, km | Remaining, km |
| --- | ---: | ---: | ---: | ---: |
| I-5 | 10.55 | 1.16 | 7.65 | 1.75 |
| SR-905 | 2.93 | 0.00 | 2.08 | 0.85 |
| Ramps | 13.03 | 0.89 | 5.40 | 6.75 |
| I-805 | 4.38 | 0.00 | 4.05 | 0.33 |
| SR-125 | 3.23 | 0.03 | 2.87 | 0.33 |
| SR-54 | 2.87 | 1.99 | 0.20 | 0.68 |

### Silver Strand and curve study

The [source patch](silver-strand-curves.patch) applies to this draft.
Its alignment and the two review diagrams are separate from the installed
driving assets. The spacing reference is the cross-section at Sweetwater,
with approximately 495 game metres on each side of I-5. Village Drive
and Palm Avenue keep their sockets. The plan includes two parks, 36
waterfront exteriors, three residential streets and a 3.8 m bikeway.

The curve study reduced the largest change in heading at a sampled road
joint from 18.51° to 5.42°. The SR-54 west hill's first trial exposed a
36 cm drop at the edge of the shared road. Raising the approach grade
restored wheel contact in the local two-car hill test. The combined build
with the new E Street hill still needs a full native replay.

For a combined test, apply the patch in a clean checkout and refresh the
generated assets in the same world.

```sh
git apply --check docs/world-builder/silver-strand-curves.patch
git apply docs/world-builder/silver-strand-curves.patch
node scripts/build-binational-practice.mjs
node scripts/build-driving-map.mjs binational_practice
node scripts/build-regional-banks.mjs
node scripts/draw-installed-sweetwater.mjs
node scripts/draw-sweetwater-freeway.mjs
node scripts/draw-south-bay-waterways.mjs
node --test frontend/tests/strand-*.test.mjs frontend/tests/sweetwater-*.test.mjs frontend/tests/south-bay-*.test.mjs frontend/tests/binational-*.test.mjs frontend/tests/regional-grades.test.mjs frontend/tests/e-street-verge.test.mjs
```

### Southbound Exit 8B to E Street

On I-5 south, pass Exit 9 and take the next pair on the right. Stay level
at 7.2 m across the Sweetwater and under SR-54 east. The climb starts
on the south bank. The ramp clears the southbound return at 14.05 m,
then reaches the E Street hill. On SR-54 west, the separate right branch
at the fork also leads to E Street. It joins the outside lane of the
two-lane signal approach **after** the crossing. The left lane continues
to the E Street bridge. The right serves the west local approach.

[Caltrans District 11 bridge log, page 11](https://dot.ca.gov/-/media/dot-media/programs/maintenance/documents/f0009158-logd11-a11y.pdf#page=11)
identifies structure 57 0792K and lists 5.18 m below it. The [I-5 exit
list, page 21](https://dot.ca.gov/-/media/dot-media/programs/safety-programs/documents/exit/f0017888-5.pdf#page=21)
distinguishes E Street from the earlier SR-54 east exit.

| Upper road | Lower road | Minimum game clearance below concrete |
| --- | --- | ---: |
| SR-54 west to I-5 south | I-5 south to SR-54 east | 9.59 m |
| SR-54 east | Exit 8B | 7.03 m |
| Exit 8B | SR-54 west to I-5 south | 5.79 m |

The installed triangle test clips the underside of each rendered rib
and plate against the pavement below. At the driven lane intersection
(x 324.99, z 1094.66), the two pavements are 6.85 m apart. On a shared
server tick in the latest steering test, both clients saw the two cars
within 2.94 m of that point and 6.85 m apart vertically. Each car must pass its own road and height
checkpoints. Both merges are tested in both directions for a lip under
5 mm. A separate test keeps the H Street ramp clear of the early exits.

The automatic guide begins each outer-lane merge 36 m before the two
westbound lane drops. The heading check follows each steering curve
through the first straight segment of the receiving lane. The largest
change was 10.58° on the westbound links. The rebuilt graph contains
13,975 connections among 11,705 lane segments. It keeps both I-805
directions reachable from either eastbound approach.

### Ground, road detail and scale

On the dry approaches, graded banks come up to the deck edges of I-5,
SR-54 and the two landings. The river, the lower road, bike passages
and rail reserve keep their openings. The builder limits lateral error
on the woven ramps to 7 cm. The game uses road stations to carry slab
joints, wheel wear and markings through bends. The nearer terrain uses
soil, rock, grass and wet sand, fading out detail from 65 to 210 m.
A separate check samples the slab edge every 5 cm at six dry locations
and limits the step to 6.5 cm. Bridge edges and steep side slopes still
require a designated exit. The barriers, green cycle fences and gantries are visual props.

A 24 m-wide return area on the inland side of the SR-54 east landing
rises from dry flats to the pavement. The steepest sampled grade is
13.24%, with a 4.8 cm lip at the road. The native test drives two BRZs
up from the flats, bends onto the outside lane and checks wheel contact.
A separate run starts both cars 8 m off opposite I-5 shoulders. These
returns rely on terrain and ordinary vehicle controls. The channel walls
and overpass edges remain steep where a lower road or bike path needs room.

Run `node scripts/measure-road-scale.mjs` for the one-kilometre example.
The current footprint is about 11.18 by 20.18 game km. A kilometre of
source alignment maps to 125 m before local fitting. The frame scales
elevations by 0.28. Lane and shoulder dimensions stay in vehicle metres.
The example with four through lanes and two auxiliary lanes is 27.9 m wide.

Pass a JSON file as the first argument to measure a proposed corridor.
Use longitude, latitude and optional elevation in metres. The optional
`fit` box specifies the maximum game width and depth for the entire
region. A single horizontal factor preserves bearings. This previews
a fit without moving existing roads, homes or terrain.

```json
{"points":[[-117.105,32.657,5],[-117.104,32.649,7]],"through":4,"auxiliary":2,"maxGrade":0.08,"fit":[12000,21000]}
```

The output gives projected control points, source and game distances,
lane centres and the extra run each grade would require between level
ends. Exit code 2 flags a short approach. Exit 8B uses the same grade
check during generation. Its 6.85 m rise needs at least 95.14 m with
the 8% limit and eased ends.

### Bayside and river bike paths

The 3.7 m concrete path follows the west edge of I-5 beside Exit 8B.
Its green fences open at the level junction with the SR-54 bike path
north of the river. The second path heads inland along the north bank.
Together the two paths measure 983.5 m. Both have physical decks,
yellow centre dashes and no car navigation edges.

Open **Sweetwater · Old marsh trail** in the regional place directory and
choose **View former trail**. This camera bookmark points to open bay
water at the former south-bank approach. The abandoned truss is a separate
landmark. Open bay water now reaches the west side of I-5. The inland
tidal arms, freeway banks and Marshlight quay stay in place. The
[installed map](sweetwater-installed.svg) marks the two paths in green
and the former trail with a dotted leader.

### River mouth and shoreline

The National City vehicle terminal forms a hard north bank with a
recessed marina. A tidal creek winds between the yard and I-5. The
breakwater leaves a southern entrance to the berths. A low sandy spit
faces the port from the opposite shore. The open route from the home
launch stays clear of the quay. The large moving ships use deeper water
north of the terminal. The active cycle paths remain separate from the
old marsh-trail bookmark.

The renderer batches the storage yard, containers, freight cars, two
warehouses and six rows of moorings. The 38 additional boats and 127
parked cars are scenery. They do not add vehicle spawns, extra berths
or collision bodies. The skyline, Coronado frontage and eastern ridges
give bearings across the bay. View distance and fog limit their visibility.
Two dry garden pads between I-5 and the rail line carry bands of stone,
seashells, stars and birds. The inlay follows the sloping ground and
adds no road surface. The rail approaches and painted areas follow the
photo references at the compressed game scale.

### A waterfront garage and boat launch

[Scaled site plan](waterfront-launch.svg)

The first lot uses the existing National City shore, north of the yacht
club. Take the private 8 m drive from the south edge of the Barrio Logan
approach. It descends beneath the bridge to a level 28 × 28 m turning
court. The smallest sampled pavement-to-pavement gap on the drive is
6.42 m. The garage has four covered car spaces with wheel stops and an
open-ended 17 m trailer bay. A 17 × 14 m building pad immediately south
reserves space for the home. The private drive adds no AI through route.

Back west along z = 419 from the trailer bay across the court and apron.
The 7 m slipway starts at x = 251, crosses water level at x = 244.06 and
ends 1.60 m below water at x = 229. The plan shows a proposed small boat
and tow vehicle for scale. Surface tests probe three tracks along the
backing line, the garage openings and the approach to deeper water.
A full articulated trailer still needs a driving test.

The waterway test traces a 667 m course from the flooded slipway at
(234, 419) to the Sweetwater fairway at (266, 947). After backing west,
turn south, pass east of the glass tunnel, keep west of commercial traffic
and turn east below the fishing loop. The route is a clearance test for a
6.4 × 2.2 m craft drawing 0.35 m. It samples 15 points on the hull every
half metre or less. The smallest sampled clearance is 0.38 m under the
keel and 3.33 m to the moving fleet, checked at 720 positions per ship.
The test assumes calm water. It does not simulate steering, tides, waves
or the moment the hull floats off the trailer.

#### Planned launch and retrieval

1. Fit the house and let the owner opt into the lot. Keep existing home,
   car and vessel saves intact. Reserve the long bay for a compatible
   pickup, trailer and stored boat. Validate combined length and height.
2. Couple at low speed on the flat court. Test the turn under load, then
   reverse on the straight line with the truck on the dry apron. Check
   trailer axle contact, hitch angle, boat draft and clearance underneath
   the hull before enabling **Launch**.
3. Check ownership, water depth and nearby players or boats on the server.
   In one retry-safe operation move the same vessel from trailer to water.
   Keep the boat attached if the lane is occupied or the request fails.
4. For retrieval, align the floating boat with the submerged trailer, secure
   it and pull forward into the long bay. Test interrupted transfers,
   reconnects and two players competing for the ramp before enabling saves.

### Priority freeway work for this draft

| Interchange | Installed revision |
| --- | --- |
| I-5 and SR-54 | Paired lanes, graded ramps, shoulder tapers, physical decks, embankment and lane connections |
| I-805 and SR-54 | All eight ramps reconnected to the new banks, with crossing and column clearance checks |
| I-805 and SR-905 | Two lanes to eastbound SR-905, one westbound branch and two through lanes toward I-5 south |
| I-5 and SR-905 | Five existing pavement sections share a fitted landing. The [former 0.646 m step](https://github.com/Avensky/Avensky/blob/c3d22305e5613f57208495914580a8ce4db21899/docs/world-builder/i5-sr905-entry-ownership.md) is below 0.001 mm at the measured join. This retains the compressed shared crossing. |

Seven route pairs and two recovery drives ran on bounded copies of the
previous collision map with SHA-256
`530d0b6f643b06b8f1d824f0b3f33f93ef09eba479cf7033fc6a3d7367fee80b`.
The local public fixture server checked two BRZs, wheel contact, route
and deck ownership at the checkpoints and return after leaving.
For the eastbound merge, each observer must see the two drivers in
their respective lane pairs within 1.5 m of the designated lane centres.
The Otay and SR-905 rows record earlier runs on
`27b6d4ac7cb15127775d13c05eee1a3cd4998b8637580a63be4a3addcb5d1a49`.

| Native case | Driver routes |
| --- | --- |
| exit-9-east | Northbound I-5 to SR-54 east through both joints |
| e-street-fork | E Street to I-5 north and SR-54 east |
| sweetwater-east-merge | Northbound and southbound ramps onto separate pairs of the four-lane road |
| sweetwater-flyovers | SR-54 west to I-5 south and I-5 south to SR-54 east |
| sweetwater-through-hill | I-5 south past both decks and SR-54 west to I-5 north |
| sweetwater-e-street | I-5 south to E Street above the westbound return to I-5 south |
| sweetwater-west-fork | Right branch to E Street and right return lane through both I-5 tapers |
| otay-905-fork | Southbound I-805 split to SR-905 east and west |
| i5-sr905-landing | I-5 ramp and the crossing SR-905 lane |

The eight I-805 / SR-54 ramps and the eastern ramps have separate mesh
and editor steering checks. The maximum sampled shared-surface difference
at the I-805 connectors was 4.8 cm. Authenticated staging and manual
driver-view review remain open. The original regional study below records
the earlier integration checkpoints.

Regenerate with `node scripts/build-binational-practice.mjs`, then
`node scripts/build-driving-map.mjs binational_practice` and
`node scripts/draw-installed-sweetwater.mjs`. Use the same commands with
`--check` to verify the saved outputs. Refresh the larger shoreline image with
`node scripts/draw-south-bay-waterways.mjs` after installing frontend
dependencies. The public fixture uses
`node --test deploy/staging-access/south-bay-corridors.test.mjs deploy/staging-access/sweetwater-recovery.test.mjs` with
`AVENSKY_TEST_GAME_BIN` pointing to the release fixture server and
`AVENSKY_MALL_COLLISION_PATH` pointing to the public mall fixture.

## Continuity and destination ownership

The generator replaces only the old `bi-i5-2-*` pavement owners, between the
retained Palm Avenue and downtown sockets. Four directional transition roads
connect the reviewed divided carriageways to those sockets. Their three-lane
groups align to the retained I-5 lanes; the added fourth lane is reachable on
the wider district carriageway. Other existing I-5 sections remain in place.

Coronado's 25 `bay-*` and repaired landing objects are preserved. The original
start IDs also remain. The optional `spawn-i5-2` start moves onto the replacement
road; all other start records retain their original values. This keeps the
existing garage, admission, world and career identities.

Two inherited approach owners, `bin-downtown-feeder-1` and `bin-ib-palm-0`,
retain their IDs but receive new pavement. Their original sloped box surfaces
and the retained freeway occupied the same footprint at different heights.
The native adapter replaces those boxes with street ribbons, keeps their far
street sockets, and blends the junction faces onto the exact retained I-5
plane. The adjoining directional freeway links use that same plane. This is
an explicit repair of those two old junctions, not a tolerance exemption.

The full-size registered shopping mall is placed at the reviewed Plaza Bonita
site, `[1138, 6.815955175018616, 828]`. Its footprint stays 280.004 by 360 game
metres, with the existing asymmetric local Z bounds. The map contains a
revision-bound reference to the private model and its measured collision. No
commercial geometry or textures are added to this public source. The college
has a reserved arrival site; this change does not reconstruct its buildings.

The native GPS exposes **Plaza Bonita Mall** and **Southwestern College**. The
direct trip uses Plaza Bonita Road, Bonita Road, the I-805 southbound entry and
East H exit, East H Street, Otay Lakes Road and Gotham. The return uses the
northbound entry and Bonita exit. Highway intersections are explicit directed
movements; overlapping decks do not create a turn.

Native driving exposed a sharp reversing hook in the southbound I-5-to-Palm
guide. The offset freeway lane had passed its real intersection with Palm
before the generic short connector began. A supported navigation fillet now
begins the turn across neighboring guide spans and rejoins the westbound
street. The installed fit has a 6 m radius and retains the original pavement,
collision, lane graph and legal movement. It changes the shared route used by
GPS, the dashboard console and driving previews; it does not change ambient
traffic behavior. Fits belong to the immutable graph cache, and live GPS can
clip the curve using the actual vehicle position. Static route endpoints
remain fixed; a partial correction is declined if its connecting segment
cannot be proved forward and supported.

## Geometry and native budgets

The accepted source rows and movement graph remain immutable inputs. Explicit
native corrections flatten five local junction landings, shift a short I-5
shoulder away from the preserved Coronado approach, and reconcile the two
inherited street contacts described above. The build records each correction
and fits a smaller pavement mesh against the adapted reference surfaces. The
independent join and clearance checks still apply inside every correction.
Both the renderer and authoritative
physics consume the same resulting terrain-grid triangles. A separate small
lane catalog records each chunk's local guide, lane counts, dash station and
declared movement identities. Editing a placement transforms those local
guides with its pavement.

The shared regional draft allows 3,584 authored objects, 30,720 shapes
and 8 MiB of layout JSON. The public mall descriptor does
not include its private geometry, so the build reserves three additional
structural mesh owners for the server's hydrated catalog. This draft uses 3,572
authored objects and 30,383 shapes including the reserved allowance. Further district growth needs a
measured geometry/sector packaging change before another large expansion.

The full regional world remains editable through an installed-base patch.
For a large regional draft the client sends changed or added objects and
removed owner IDs, together with the SHA-256 of the exact installed map bytes.
The server reconstructs the complete document from its compiled copy before
the normal schema, collision and permission checks. A stale base is rejected;
no client-provided path or remote source can select a baseline. Untouched
objects retain their installed values and order.

This keeps the existing 1 MiB incoming message limit, 2 MiB resolved editor
document limit and 2,048 submitted-object limit. Only a validated patch against
the installed regional map can resolve to more than 2,048 objects; the native
object and shape caps still apply. Saved worlds store a complete resolved
document, not a dependency on a future installed base. The existing editor
slot, world-edit permission and empty-target requirements still govern saves.
Updating the installed template does not overwrite a saved custom world.

The native BRZ smoke test extracts a bounded copy of actual installed corridor
objects so each replay can isolate a particular contact and route. It does
not establish a full-region drive or private mall interior acceptance.
The current regional streaming implementation still retains full source and
server collision. The offline sector exporter does not remove that cost.

The geographic base uses the existing compressed San Diego–Baja frame. The
reviewed local mall reservation expands nearby distances to preserve the
building's original size. These are authored game distances, not a survey or
an engineering representation of the real highways.

## Greenery and visual standard

The tree and shrub manifests contain authored placement and catalog metadata.
They bind to actual resident native ground owners and disappear when their
owner is missing or its geometry is stale. Background plants are grounded on
the native terrain; retained canopy banks preserve the paired East H trees.
The constrained native terrain recipe keeps the pavement clear and joins
the bank toes to their surrounding terrain. Its coarse hills are an adaptation
of the reviewed landscape, not an exact copy of every original slope.
Native pavement, structures, water, destination reservations and junction
sight areas constrain planting. Tree clearance also accounts for the bounded
native wind deformation.

The corridor resolver reuses the registered tree models with their reviewed
root pivots, scale and LOD bounds. It uses their rest geometry with bounded
wind; unrelated geographic trees retain their existing animation behavior.
Fallback foliage availability is separate from verification that a particular
private model was fetched and drawn.

The vegetation instances provide visual foliage and bounded wind. They do not
add authoritative tree-trunk collision or destruction objects. Those behaviors
need their own implementation and budget before being described as playable.

The approved East H green corridor image is the visual quality floor for this
work. Native review must show supported roads and banks, dense varied planting,
clear tree tunnels, convincing materials and readable natural light. A
geometry debug view is useful evidence, but it is not final visual approval.
Record the native map digest, camera, asset availability and renderer result
with each review. Do not substitute an illustrative image for a native capture.

## Rebuild and verification

Run the source-derived steps in order:

```sh
node scripts/build-binational-practice.mjs
node scripts/build-south-bay-vegetation.mjs
node scripts/build-driving-map.mjs binational_practice
node scripts/sync-world-builder-map.mjs
```

The first command also rebuilds the compact South Bay lane catalog. Keep the
generated collider map, navigation map and vegetation bindings together.
Use `--check` on the generators to verify reproducibility.

The focused static checks cover source fingerprints, retained Coronado content,
start migration, actual pavement support, face fitting, route reachability,
the two mall–college ramp orders and forbidden cross-road turns:

```sh
node --test --test-concurrency=1 frontend/tests/south-bay-corridors.test.mjs
node --test --test-concurrency=1 frontend/tests/south-bay-green.test.mjs
node --test --test-concurrency=1 frontend/tests/coronado-landing.test.mjs frontend/tests/binational-gps.test.mjs
```

The existing World Builder placement workflow runs the focused native BRZ
fixture with the freshly compiled public integration server. Its public mall
fixture is synthetic and has its own source digest. Only the Rust test harness
and the separately named public fixture executable adapt the exact stock mall
reference to that fixture. Production still requires the verified private
catalog. These tests cannot establish private mall collision or interior
acceptance. Native private-model review and a shared-world drive
remain distinct checks. Whole-route controller handling, cold/warm streaming,
reconnect and physical-phone performance require their own recorded results.
