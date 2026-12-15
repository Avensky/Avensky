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

[Open the corrected map and approach profiles](sweetwater-freeway-plan.svg)

The design follows the Sweetwater River between the I-5 interchange and the
inland end of the river study. The National City Boulevard view places the
riverside path between the bank and the road. Keep that strip clear of pavement.

| Carriageway | Through lanes | Auxiliary lanes | Emergency shoulders |
| --- | ---: | ---: | --- |
| SR-54 west on the north bank | 4 | 0 | Inside and outside |
| SR-54 east on the south bank | 4 | 0 | Inside and outside |
| I-5 south approach | 4 | 2 | Inside and outside |
| I-5 north approach | 4 | 2 | Inside and outside |

Follow the two left lanes of SR-54 west up onto the highest bridge, level 3,
then down to southbound I-5. The remaining two lanes climb a hillside and descend
to northbound I-5. These pair assignments are design assumptions. The two-lane
I-5 south departure for SR-54 east uses its own one-way level 2 bridge, with the
southbound departure upstream of the return merge. Keep the two bridges separate
in the physical supports and lane graph. The inside and outside shoulders never
serve as merge lanes.

The [review generator](../../frontend/src/worldBuilder/generation/sweetwaterFreewayPlan.mjs)
uses the existing river survey, 3.65 m lanes and two 3 m shoulders per direction
in game units. The map overlays proposed roads on the installed terrain. The
heights, widths and I-5 tie-ins are provisional. The installed collider and lane
graph still use the previous alignments. The existing driving tests exercise
those installed roads. Before integration, fit the hillside, paths, junctions,
barriers and supports, then verify the lane graph and drive each movement.

Regenerate the drawing with `node scripts/draw-sweetwater-freeway.mjs`.
Check it with `node scripts/draw-sweetwater-freeway.mjs --check` and run
`node --test frontend/tests/i5-sr54-crossings.test.mjs`.

### Priority freeway work for this draft

| Interchange | Remaining work |
| --- | --- |
| I-5 and SR-54 | Install the divided riverbank design, split and merge tapers, ramps, decks, supports and GPS links. The proposed high return has a 76.94 m minimum sampled centerline radius and a 7.18% maximum grade. |
| I-805 and SR-905 | Connect the southbound terminus, including the two-lane eastbound fork and the westbound branch. The current southbound lane ends lack successors. |
| I-5 and SR-905 | Resolve the overlapping road ownership and elevation mismatch from the [entry study](https://github.com/Avensky/Avensky/blob/c3d22305e5613f57208495914580a8ce4db21899/docs/world-builder/i5-sr905-entry-ownership.md), then drive the transition. |

Recheck the eight existing I-805 and SR-54 ramp groups when the riverbank
alignment changes. Keep the E Street and J Street access work, F Street
crossing and future I-8 expansion separate from this South Bay interchange count.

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
