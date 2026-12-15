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

[Installed interchange, river banks and deck profiles](sweetwater-installed.svg) ·
[Earlier alignment study](sweetwater-freeway-plan.svg)

The source photos establish direction, which deck passes above another,
the roadside marsh and the rise toward I-5 north. The values below are
fitted game metres. They are not measured elevations from a road survey.

| Carriageway | Through | Auxiliary | Emergency shoulders |
| --- | ---: | ---: | --- |
| SR-54 west along the north bank | 4 | 0 | Both edges |
| SR-54 east along the south bank | 4 | 0 | Both edges |
| I-5 south approaching the exit | 4 | 2 | Both edges |
| I-5 north receiving the hill connector | 4 | 2 | Both edges |

The divided sections use 3.65 m lanes and 3 m shoulders. The one-way
southbound exit leaves on the marsh side, the right-hand pair seen in the
approach pictures, then takes the inside two lanes on eastbound SR-54.
The lower deck passes under the high return. Its first eastbound span
crosses the river to reach the south bank. The entrance from I-5 north
stays on that bank.

Westbound drivers can choose the outer pair up the grassy hill to I-5
north or continue to the high southbound return. That return levels out
at 22.6 m, has an 86 m minimum sampled radius, and descends at up to
7.38% before a level merge. The two bridge surfaces are at least 10.55 m
apart at 820 overlapping sample positions. The return lands downstream
of the eastbound exit. The former direct loop through the exit is gone.

### Southbound Exit 8B to E Street

Stay on I-5 south past Exit 9. Take the next two lanes on the right.
The new exit runs under SR-54 east, climbs over the descending SR-54 west
return and reaches the west E Street signal. Use the left lane for the
E Street bridge or the right for the local approach. The crossing has
no turn to the return. I-5 retains four through lanes.

[Caltrans District 11 bridge log, page 11](https://dot.ca.gov/-/media/dot-media/programs/maintenance/documents/f0009158-logd11-a11y.pdf#page=11)
identifies structure 57 0792K and lists 5.18 m below it. The [I-5 exit
list, page 21](https://dot.ca.gov/-/media/dot-media/programs/safety-programs/documents/exit/f0017888-5.pdf#page=21)
distinguishes E Street from the earlier SR-54 east exit.

| Upper road | Lower road | Minimum game clearance below concrete |
| --- | --- | ---: |
| SR-54 west to I-5 south | I-5 south to SR-54 east | 9.59 m |
| SR-54 east | Exit 8B | 5.46 m |
| Exit 8B | SR-54 west to I-5 south | 5.50 m |

The installed triangle test clips the underside of each rendered rib
and plate against the pavement below. At the driven lane intersection
(x 321.01, z 1054.29), pavement elevations are 14.75 and 8.12 m. In the
two-client fixture, the open-bay replay put both BRZs within 0.07 m of
that point on one tick with 6.63 m between their chassis. The timing can vary.
Each driver must pass the correct road and height checkpoints independently.

### Bayside and river bike paths

The I-5 path follows the west side of the interchange from the National
City shore. It joins the SR-54 path at Marshlight Yacht Club. The second
path heads inland along the north bank of the Sweetwater. Together the
two fitted paths are 577 m long and 3.7 m wide. They have physical decks
and no car navigation edges. The route is an interpretation of the photo.

Open **Sweetwater · Old marsh trail** in the regional place directory and
choose **View former trail**. This camera bookmark points to open bay
water at the former south-bank approach. The abandoned truss is a separate
landmark. Open bay water now reaches the west side of I-5. The inland
tidal arms, freeway banks and Marshlight quay stay in place. The
[installed map](sweetwater-installed.svg) marks the two paths in green
and the former trail with a dotted leader.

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

The original 27 itineraries remain reachable. The Sweetwater checks
ran again on the open-bay revision with installed map SHA-256
`73327834ac3a83d498172af8bfeccd982a735f67b0f2f75e92a23e61c62c8625`.
All three Sweetwater pairs below passed. The car lane graph stayed
identical to the bike-path revision. The earlier five-pair two-client
BRZ replay used bounded copies from installed map SHA-256
`27b6d4ac7cb15127775d13c05eee1a3cd4998b8637580a63be4a3addcb5d1a49`.
Each pair checked the deck, wheel contact, signed path and return after leaving.
The flyover pair stayed within 0.19 m of the lateral guide. The five pairs
below reached their destinations in the local public fixture server.

| Native case | Driver routes |
| --- | --- |
| sweetwater-flyovers | SR-54 west to I-5 south and I-5 south to SR-54 east |
| sweetwater-through-hill | I-5 south past both decks and SR-54 west to I-5 north |
| sweetwater-e-street | I-5 south to E Street above the westbound return to I-5 south |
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
`--check` to verify the saved outputs. The public fixture uses
`node --test deploy/staging-access/south-bay-corridors.test.mjs` with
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
structural mesh owners for the server's hydrated catalog. The first district
candidate nearly fills the shape budget. Further district growth needs a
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
