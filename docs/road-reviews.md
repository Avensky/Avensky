# Cloud road reviews

Open [staging reviews](https://staging.avensky.com/reviews.html) in a signed-in browser. The page runs separately from the garage. It checks for a new client every 30 seconds while visible and on return to the tab. Save notes before loading an update. Opening a review does not claim the game socket.

## What each view proves

- **Road builder** renders sample sections with the shared lane profiles, sector compiler and road decoder. Palm shows the two-lane ramp and an illustrative crossing. I-5 has four through lanes each way, Silver Strand has two each way and the Coronado deck has three plus two. The grades, alignment and surroundings are synthetic. The default position saves locally so the same camera can be compared between client builds. Scrub to other positions and save notes there. Approval records a local decision about that image only.
- **Free Drive** opens the normal staging garage with frame capture enabled. Enter the world, drive and choose Save frame. Both driving cameras sample the game canvas before the interface. Return to reviews to inspect the image, vehicle position, speed, available tire contact and map revision. A verified surface can also supply native manifest and collision IDs. Check these IDs when comparing builds because a client commit alone cannot identify an installed room.
- **BRZ runs** stores each latest checkpoint from the existing guided drive. Use a matching private guide. The Point Loma and earlier IB/Palm guides require different installations. Closing the lap tab ends the test. A saved checkpoint is evidence of partial progress only. Review the full report for wheel contact, braking, underpasses and any errors.
- **Saved views** keeps local builder images and decisions. Use Save JPG and Details JSON to keep a copy. Browser history uses IndexedDB scoped to the signed-in email. Separate browser profiles protect shared devices. Clearing site storage, changing email or switching browsers can make previous results unavailable. No screenshots or notes from the game are uploaded.

## Cloud runs

[Road reviews](https://github.com/Avensky/Avensky/actions/workflows/road-reviews.yml) runs on relevant pull requests and main changes, and supports manual dispatch. It runs on hosted Linux with read-only source access. Download the artifact for the desired commit within 21 days, extract it and open index.html. Compare matching files between commits. It includes generated views, short camera sweeps and desktop and phone viewport checks. This job has no private inputs or staging session. Keep it independent of staging publication.

For an installed-world review record the client SHA, map revision, room manifest when available, observed location and camera. Compare the actual render and drive against the intended lanes, terrain supports and underpass space. Record observed failures separately from compiler and browser smoke tests. Integration, physical device testing and release approval require their own evidence.

## Orange Avenue, the island shore and Hotel del Coronado

Open the [Coronado island review](https://staging.avensky.com/?ib-loop-check#coronado-island)
or choose **Continue on Orange** at the final Silver Strand stop. The
review leaves the active Free Drive connection available to its player.
Use **Next** to inspect each crossing on the selected carriageway. The
outbound route runs from Avenida del Sol past the hotel to a right turn
at 4th Street and on to the island bridge landing. Returning from the
bridge uses Pomona, westbound 3rd and a left onto Orange. Each direction
has its own mapped centerline, junction sequence and distance. Confirm
the one-way couplet in the [City circulation plan, p. 108](https://www.coronado.ca.us/DocumentCenter/View/1580/General-Plan-PDF#page=108).

Green signal markers identify documented controls. A plain marker locates
a crossing whose detailed layout still needs verification. The route
can be inspected in both directions with **World Editor → Silver Strand
and Coronado routes**. Its pavement preview uses estimated widths and grades.
The previous private-room measurement found about 1.7 km of missing Orange
pavement. The native Silver Strand drive ends at the first Orange approach.
See the [state signal inventory, p. 65](https://catc.ca.gov/-/media/ctc-media/documents/programs/local-streets-and-roads/2023/cities-draft-list-dor.pdf#page=65).

The existing post-merge Palm native job audits each island approach in the
pinned normal room. It samples five stations within 24 m of each stop, and
checks for road or deck across a narrow band around the mapped carriageway.
Each result row counts stations classified as road, ground, or unmatched. Partial and ground-only rows
locate future pavement work. These probes do not establish a drivable lane
or turn. Reproduce the public guide with `node frontend/build-coronado-island-audit.mjs`.

**Coastline** follows the mapped water's edge from the Del around North Island
to Ferry Landing and Glorietta Bay Park. Its nine stops select places on the
waterline, including parts of the naval shoreline. Driving directions are
available in **Intersections**. **Hotel del** lets you inspect the Ballroom
tower, Crown Room wing, entrance veranda and garden court. The exterior uses
the same geometry as the coastal Free Drive scenery. Its proportions are
fitted to public historic plans and imagery. See the [Library of Congress
architectural survey](https://www.loc.gov/item/ca0567/).

Regenerate the street and shore data from the pinned 2025 county
TIGER/Line edges and area-water archives. The shoreline command appears
under **Palm at 9th to Orange Avenue** below.

```sh
python3 scripts/gis/coronado-island.py tl_2025_06073_edges.zip > coronadoIsland.json
cmp coronadoIsland.json frontend/src/worldBuilder/roads/coronadoIsland.json
node --test frontend/tests/regional-strand-island-route.test.mjs frontend/tests/regional-strand-shore.test.mjs
```

## Palm at 9th to Orange Avenue

Open the [northbound route plan](https://staging.avensky.com/?ib-loop-check#strand-north).
The map and elevation slider work without claiming a player connection. Use **Next**
to advance from Palm at 9th past Rainbow and Coronado Cays to the Orange Avenue
approach. Zoom in to compare the fitted guide with nearby survey lines. The
World Editor offers the same **9th → Orange** preset in corridor review.

Select **Inspect lanes** for the driver's view of each approach. West of
9th the curb lane merges and serves the bus berth. Two more lanes open
on the left. A separate right slip serves Delaware Street. Keep this
one-in, one-out access off the signal and the protected left schedule.
At Rainbow the northbound turn bay sits outside the bike lane.

Use `strandStops` in `worldBuilder/roads/strandJunctions.ts` to adjust a
stop line. Specify travel direction, local surface and motor-lane edges
from the driver's left to right. Leave a gap for bike space. Paint and
signal heads use these same points and the approach bearing. The grid
exports the positions, auxiliary lane type, turn restrictions and estimate flag.

At **SR 75 and 7th**, use route directions. Each approach carries three
through lanes. The fourth lane exits toward Old Palm southbound and turns
right northbound. Northbound has no left turn or U-turn. Two overhead
circular heads and one curb repeater serve that approach. Keep the turn
restriction local so Rainbow retains its northbound left. Check the bike
shoulder outside the turn lane and the transition to two through lanes
on the way to Rainbow.

At **Old Palm and 7th**, look for low signals on four shared corner
posts. Each Palm approach has a streetlight on the right. The short
link on 7th carries two lanes each way. The turn assignments marked
as estimates, exact post positions, taper lengths and the opposite
driveway at Rainbow still need field confirmation. The fit uses the
existing one-way Old Palm branch east of 7th. The [city review, pp. J-28–29](https://files.ceqanet.lci.ca.gov/334184-2/attachment/is7yNAdagQ-7Kl0I8iR2uOiwxzKtDk4Mexqs2NNzen5-SWACEl5-Sx7t0UQvs9efWOb59JFIC3t_5rjs0#page=29)
describes the two Rainbow lefts, eastbound right at 7th and separate
Delaware access. Proposed reconstruction is excluded.

Both through lanes at Delaware follow SR 75. The two lefts feed
Old Palm. The 12.62 km test takes the inside through lane and uses the eastern
carriageway at Coronado Cays. It ends where the northbound Strand survey meets
Orange. Outside the surveyed windows, lane positions and grades remain estimates.
The separate I-5 to IB study
below runs in the other direction and retains its open issues.

Rebuild the northbound reference with the county archive linked below.
Two TIGER chains overlap south of the Cays. The driver follows the measured
median-side lane there and blends onto the adjoining guides over 36 m.
The [Strand crossings review](https://staging.avensky.com/?ib-loop-check&checkpoint=cays-crossings#coronado-streets)
shows the separate west deck, the pedestrian underpass approaches and the
Bay Road join. The slider moves a cross-section over each aerial photo.
Check the same views offline with `node frontend/build-coronado-review.mjs review.html`.

```sh
python3 scripts/gis/logan-census.py tl_2025_06073_edges.zip --strand-north > strandNorth.json
cmp strandNorth.json frontend/src/worldBuilder/roads/strandNorth.json
node --test frontend/tests/regional-strand*.test.mjs
node --input-type=module -e "import {buildStrandCorridor} from './frontend/src/worldBuilder/roads/strandCorridor.ts'; console.log(JSON.stringify(buildStrandCorridor()))" > strand-north.json
```

The Palm native drive workflow exports this route for the pinned normal room.
At intervals of at most half a metre, it checks the loaded pages, deck height,
normal and four wheel positions. All five sections must join exactly before
one stock BRZ attempts the trip and a two-second stop. At Orange, the driver
brakes below 0.15 m/s and selects Park using the same input as the Palm
turns. With both brakes released, the vehicle must stay within 5 cm of
the initial hold position. A map preview or a pavement pass alone cannot
verify a continuous drive.

The live markings follow measured asphalt. Check the cycle buffer taper at
7th and bus stop bypass at Rainbow. The bay-side path needs a clear strip
of dry ground. Keep uncertain widths and unreviewed terrain out of the installed strip.
The native Cays tests require tire support and a 55 mph braking window at
every sample, including both joins. They drive both lanes at the pilot's
normal test speed and park on the original pavement.

Northbound, select **Highway after Rainbow** to inspect the taper exit. Two
lanes per direction continue along the measured asphalt. Each set of dashes
follows its carriageway through the bends. The fitted taper ends 74 m past
the signal. Lane widths and taper lengths are gameplay estimates.

Use the coastline on the route plan to compare the Pacific beach, Cays inlets
and bay with Free Drive. The shore is clipped from the
[2025 Census county area-water polygons](https://www2.census.gov/geo/tiger/TIGER2025/AREAWATER/tl_2025_06073_areawater.zip).
Refresh the checked-in footprint with GDAL and the pinned archive.

```sh
python3 scripts/gis/strand-shore.py tl_2025_06073_areawater.zip > strandShore.json
cmp strandShore.json frontend/src/worldBuilder/roads/strandShore.json
```

From the open Strand, look toward the north end of the bay for the curved
bridge, and inland for the hills. The bridge uses the same crest as the
drivable deck. Distance, weather and intervening ridges affect the view.
The visible beach slope, seabed and distant piers are approximate.

## Palm intersections and divided streets

Run `node frontend/build-palm-blocks.mjs --check` from the repository root with the same Node 24 dependencies as the street generator. This works offline. To regenerate the shared geometry files after changing the junctions, run `node frontend/build-palm-blocks.mjs avenlab-server/src/world`. Review the resulting diff, then run `node --test frontend/tests/regional-palm-*.test.mjs`. The real streets workflow repeats the check on road edits.

Use `intersectionMedians` in `worldBuilder/roads/intersectionMedian.ts` for a divided approach with enough room for a raised bed. Supply longitudinal bounds, junction openings with crosswalk clearance, a pair of lateral limits and a pavement height sampler in metres. Use `pocketFactor` for the approaching paint and the bed edge together. The tool merges overlapping openings and rounds the remaining ends. `plantingSites` reserves sight lines and keeps trunks in wide sections. Palm is the first adapter. A painted centre line on a narrow street needs no bed.

Compare [the left-turn divider at 11th](https://staging.avensky.com/?ib-loop-check#palm-pocket) with [the wider planted median](https://staging.avensky.com/?ib-loop-check#palm-median). On the regular 3+3 section the 6.08 m bed curves down to a bare 0.75 m concrete divider, taken from Saturn. The ordinary 3.55 m auxiliary lane opens 47 m from the center with a 13 m taper. Westbound at 11th this leaves 21.5 m of queue before the stop line. The entire taper stays free of planting. A panel flag drives both the visible concrete and native firm surface. At 16th only westbound has a left pocket. Preserve Saturn’s separately fitted double left and the beach fork.

### Early left turns between 13th and 9th

[Inspect the three early lefts](https://staging.avensky.com/?ib-loop-check#palm-early-lefts)
from above or select **Approach** to look along the turn lane. Portrait puts
the direction of travel up. Landscape keeps north up in the overhead view.
The preview uses the game road after sign-in without connecting a player.

| Palm approach | Turn onto | Start before junction center | Taper |
| --- | --- | ---: | ---: |
| Westbound | 12th St south | 76 m | 32 m |
| Eastbound | 11th St north | 58.5 m | 26 m |
| Westbound | 10th St south | 58.5 m | 26 m |

The aerials identify the approaches. Lengths are gameplay estimates.
Set the approach direction, reach and taper with `earlyLeft` in the
intersection builder. Use `palmAccess.ts` for Palm's street list. The
builder checks the receiving arm and limits opposing pockets to their
share of a block. Between 10th and 11th the two tapers meet at the
full-width center of one raised island. Dashed white entries become
solid beside each queue. Keep the ordinary westbound bay at 11th.

The three BRZ guides begin 10 m ahead of the entry in the inside through
lane. Regenerate the median and turn guides together. Check both tire
tracks on the open pavement and the rounded nose alongside them.

### Palm from 16th to Saturn

[Inspect the whole median](https://staging.avensky.com/?ib-loop-check#palm-16th-saturn)
or select a street and drag along the curb. This road preview opens
after sign-in without requesting a player connection.

Keep one raised island between the 16th Street and Saturn Boulevard
turn openings. The current fit leaves 539.6 m of continuous divider.
The left-turn pockets narrow the island near the ends. Concrete joins
the planted bed without a driveway opening. Both Thermal entrances and
18th Street allow right turns in and out only. Thermal's crosswalk stripes
stop on each side of the island. The geometry build checks for one
continuous bed, and the native walking test checks
vehicle contact across its concrete, soil and 10 m loading boundaries.

### Palm westbound at 16th and 13th

The 2011 westward view and June 2026 frontage views guide the shape.
Widths, longitudinal stations and the car wash driveway are estimates.
At [16th](https://staging.avensky.com/?ib-loop-check#palm-divider), hold
the north edge straight, fit a twin-arm light to the bare island and open
the south edge into the planted bed. The westbound dividers here and
at 13th narrow to 0.55 m. At [13th](https://staging.avensky.com/?ib-loop-check#palm-queue)
allow 99 m to the junction center. A 36 m taper and 12.5 m stop offset
leave 50.5 m of full-width queue. The opposite approach uses 76 m.
Use optional forwardReach or backwardReach on the street schedule.
The next opening limits the reach and opposing pockets share a short block.

At [1350 Palm](https://staging.avensky.com/?ib-loop-check#palm-wash)
use a 6.5 m throat, 2.5 m curb radii and 8 m of pavement behind the walk.
Add lot access in palmExits with station, curb side, width, radius, depth
and blend. Reserve each opening before adding parking or street furniture.
The pavement and the lowered pedestrian strip also supply native wheel contact.
The apron marks a connection point for a future parcel.

Check **Palm planted median** for spacing from both carriageways, then **Rainbow bus pull-in**, **Bayshore bike connection** and **Beach sidewalk**. The shared collision receipt is `palm_rainbow = 1`. Westbound follows the north curb from I-5 past 9th to the Rainbow pull-in. Eastbound follows the beach branch and southern curb to Saturn. At Rainbow, riders leave the roadway before the bus bay and use a dirt link to the two-way paved trail. The alignment around the marsh, curb dimensions and grades west of 7th are gameplay estimates. Keep the surface connection open if a future bay tunnel is added.

## Real streets and repeatable builds

In **World Editor → My world → Real streets · Palm & Barrio Logan**, choose the lane counts, street controls, bridge crest and starting point. Build editable streets creates a local update draft. Export road files saves the recipe, editable geometry, QA, lane inventory, ground, road triangles, surface and paint, plus a separate Silver Strand profile. In Free Drive open **M → Streets** to compare the dashed source lines to installed pavement. Select Silver Strand to inspect that corridor. A source line alone cannot carry traffic or routing.

For offline generation install the frontend dependencies once with Node 24 and `npm --prefix frontend ci`. From the repo root, give each run a new folder.

```sh
node frontend/build-real-streets.mjs streets
node frontend/build-real-streets.mjs repeat streets/recipe.json
diff -rq streets repeat
```

The [hosted check](https://github.com/Avensky/Avensky/actions/workflows/real-streets.yml) also builds twice and produces the same public files. The compiler needs no account, hosted GIS, private map, or agent.

### What is known

Eight street traces share 16 intersections. Local lanes and the district plane are editable estimates. The deck uses the paired bridge traces and a five-lane profile. Its supports are illustrative, with clearance beside the surveyed grid. Both ends still need ramp connections. The 2+2 Strand estimate follows one carriageway with a smoothed elevation profile. A dry survey can hide an underpass. Mark protected spans before grading. The estimate and river backdrop do not alter the installed collision.

Reproduce the public data from the [2025 Census TIGER/Line county archive](https://www2.census.gov/geo/tiger/TIGER2025/EDGES/tl_2025_06073_edges.zip). Pass the local ZIP to `python3 scripts/gis/logan-census.py` and redirect stdout. The default writes the Logan and bridge guides. Use `--strand` for the Strand, `--rivers` for named local reaches, or `--index` for county street edges in geographical coordinates. The index leaves unknown lane counts, levels and turn permissions blank. It excludes addresses, paths and roads outside the selected road classes. These county records do not include Mexican streets.

## Palm to Coronado Avenue, I-5 exits 5A and 4

Open **World Editor → My world → Real streets · Palm & Barrio Logan → Palm & Coronado Avenue grid**.
Select a segment of Saturn Boulevard. The first count points toward the named destination.
Set the reverse count separately. A shared left turn, parking and bike space are separate from through lanes.
Apply lanes to suggest counts within the same street profile. A verified segment keeps its own count
until you uncheck verification and apply or reset. Conflicting edits leave untouched blocks at baseline.
The browser keeps choices locally. **Export lane choices** saves the inputs for the offline street builder.

Run `node frontend/build-palm-blocks.mjs --grid Palm-Coronado-Lanes.json` for the edited plan,
or omit the filename for defaults. The output contains ordered traces, lengths, nominal lane offsets,
sources and the distinction between fitted roads and planned connections. These choices do not
republish collision geometry. Fit and check any changed profile before replacing installed roads.

The [Palm Avenue technical report](https://www.sandiego.gov/sites/default/files/final_palm_avenue_technical_report.pdf)
describes a shared turn lane and one through lane each way on Saturn south of Palm. North toward
Southland Plaza, use two each way. Check these older counts on site. [9th Street](https://imperialbeachca.gov/1717/9th-Street-Enhancement-Project)
has a separate improvement project. Treat local profiles, merge lengths and grades as provisional.
The [2026 Palm environmental filing](https://ceqanet.lci.ca.gov/2026050668) includes an existing
aerial at Delaware. Follow [three westbound lanes at 9th](https://staging.avensky.com/?ib-loop-check#palm-ninth)
to [the split](https://staging.avensky.com/?ib-loop-check#palm-fork) 231 m farther west.
An additional pocket opens in the median. Two lefts feed Old Palm and two right lanes continue
along SR 75 toward the Strand. The second left has about 38 m at full width before the stop line.
Its length still needs a field check.

Use `python3 scripts/gis/palm-grid.py tl_2025_06073_edges.zip` with the
[2025 Census TIGER/Line edges](https://www2.census.gov/geo/tiger/TIGER2025/EDGES/tl_2025_06073_edges.zip)
to reproduce the road traces. The planning map uses one line per arterial. Fitting matches
existing Palm intersection positions, adjusts survey offsets and preserves the installed elevation
at each join. Six more streets cross Donax, including Emory, 10th, Florida, 12th, Georgia and 18th.
Florence and 16th stop at Donax in the fitted grid. Do not infer through connections from partial traces.

### IB Boulevard and Coronado Avenue grade check

Drive east from 9th along Imperial Beach Boulevard and Coronado Avenue to
the Saturn stop. Return west on the existing route. Check the descent
east of 13th, the Thermal crossing, braking on the Saturn approach and
both directions on Saturn between Donax and Coronado. The eastbound BRZ
fixture starts on the 9th apron and stops before the Saturn crosswalk.
It does not exercise the shore side of 9th.

The road uses the relative rise of the LiDAR ground profile, anchored at
the installed 3.09 m crown at 9th. The Saturn landing is 8.591 m higher.
Intersection pads are level and the transitions are smoothed. The block
interiors are estimates constrained by pavement, sidewalks and the shared
coast and channel edges. Palm's bridge approach remains fixed. This pass
does not establish absolute curb heights, bridge grades or lane counts.

Check the reviewed input with `python3 scripts/gis/ib-road-profile.py /path/to/Street-controls.csv --check`.
Run `node frontend/build-palm-blocks.mjs --check` for street geometry and
`node scripts/gis/street-ground.mjs /path/to/collision.bin --check` for terrain.
Run `node --test tests/regional-palm-ib-profile.test.mjs` from the frontend directory
to check crossings, drive guides and shared edge controls.

### Saturn to the shore and back to Palm

In the same grid choose **Review shore route**. Use **Next block** to go west from
Saturn along Coronado Avenue and Imperial Beach Boulevard. Turn north at Seacoast
Drive, then east at Palm Avenue. The last editable block ends at 7th. The return
guide follows the existing movement north on 7th to eastbound SR 75 and ends at
Palm and 9th. Confirm that movement and lane assignments on site. The inbound
beach fork from Delaware ends at 7th and stays westbound only.

Rebuild the centerlines and junction arms with
`python3 scripts/gis/palm-shore.py tl_2025_06073_edges.zip > frontend/src/worldBuilder/roads/palmShoreTrace.json`.
The same `--grid` export includes `shore.blocks` in travel order, junction distances
from Saturn, approach names and sides, and a list of segments where a lane choice
would block the route. The 69 source nodes count offset arms separately. Their
shapes describe mapped branches, not signals, stop signs or turn permissions.
Keep the paired mouths at Delaware, 7th and 4th separate. Keep Donax discontinuous
and follow the two different Elm connections on 7th.

Use the [completed boulevard project](https://www.savecaliforniastreets.org/wp-content/uploads/2021/01/2021-01-29_601482c28546b_IBBlvdAwardSubmittal_SupportDocs_2021SaveCAStreets.pdf)
and [bikeway scope](https://catc.ca.gov/-/media/ctc-media/documents/ctc-meetings/2021/2021-10/79-4-16.pdf)
as starting points. Check where the center lane ends, where the bike path separates,
and how angled parking, crosswalks and curb extensions affect each approach.
The [city circulation map](https://www.imperialbeachca.gov/DocumentCenter/View/2388/General-Plan-LCP-Updated-2024#page=24)
provides historical context only. Lane suggestions stay within each profile.

The route is a planning layer. Before driving, fit west from the existing boulevard
lip at X 4515.635, extend the terrain and native surface, and resolve the 11.33 m
offset from the mapped Seacoast junction to the installed Palm edge at X 2925.
The first Palm block remains marked planned pending that join. Check curb returns,
road contacts, grading and traffic movements in the installed room separately.

### Exit 4 southbound to Imperial Beach

Open the [freeway sign](https://staging.avensky.com/?ib-loop-check#palm-exit4sign),
[stop line](https://staging.avensky.com/?ib-loop-check#palm-exit4) or
[west-facing overview](https://staging.avensky.com/?ib-loop-check#palm-exit4west).
In the grid, select **I-5 exits → I-5 SB → Coronado**. The entry count is one.
The owner's overhead reference shows two intervening lanes and two groups of
three arrows at the terminal. From the driver's left, the movements are left across I-5,
straight to Hollister and right onto westbound Coronado Avenue. The bridge carries the eastbound movement to Outer Road. Signals are static.
At the [north crossing](https://staging.avensky.com/?ib-loop-check#palm-hollisterwalk)
check the separate ramp crossings and refuge. The west zebra meets both sidewalk ramps.
At [Hollister](https://staging.avensky.com/?ib-loop-check#palm-coronadoterminal)
check that both south corners follow the pavement, end before the signal bases
and leave the south arm open. The northwest walk turns beside the ramp.
The northeast refuge keeps the two marked crossings connected.

For a branch that ends in open ground, set `roundWalkAt` to its first or
last station in metres. The builder rounds only the exposed tips, preserving
the original boundary. An adjoining sidewalk takes precedence at a shared
corner. Check the four branch ends at [Green Bay](https://staging.avensky.com/?ib-loop-check#palm-greenbay)
and [Nestor](https://staging.avensky.com/?ib-loop-check#palm-nestor).
Keep driveway cuts and crosswalk landings clear of end caps.

Review the [bridge](https://staging.avensky.com/?ib-loop-check#palm-coronadoover),
[westbound entrance](https://staging.avensky.com/?ib-loop-check#palm-coronadowest)
and [Outer Road](https://staging.avensky.com/?ib-loop-check#palm-outerroad).
Heading west toward Hollister, look for one left, two through and one
right into the I-5 South return. The right splits off before the other three
reach the light. The reverse approach adds turn storage toward Outer Road.
The crest carries two motor lanes and one bike lane each way. Each bike
lane crosses the turning path in green. Only the eastbound (south) side
has a sidewalk across I-5. On the westbound edge, check the narrow curb
and rail outside the bike lane. The full sidewalks resume at the Hollister
ramp crossing and Outer Road corner. The owner confirmed the sides.
The 0.4 m curb, 2.1 m sidewalk and landing tapers are game estimates.
Entry radii, widths, tapers and elevations
are fitted estimates. Check the seven overpass and freeway guides with
`regional_palm_exit4_bridge_loop_and_both_mainlines`.

#### Outer Road and the I-5 North ramps

Face [south from Outer Road](https://staging.avensky.com/?ib-loop-check#palm-outerapproach).
The two lanes on the right enter I-5 North. The island separates them from the
two exit queues on the left. One entrance lane takes the right turn from Coronado,
the other takes the offset through movement from Outer Road. Check the
[exit taper](https://staging.avensky.com/?ib-loop-check#palm-exit4north)
and [frontage bend](https://staging.avensky.com/?ib-loop-check#palm-outerbend).
The frontage street continues to Palm Station. Follow the two
curb returns at the Coronado signal. Each sidewalk must remain concentric
with its pavement through the flared opening. Keep the opposing ramp offset.

Check the [northbound connection](https://staging.avensky.com/?ib-loop-check#palm-northlink)
from the end of the acceleration lane to the Palm split. The four mainline
lanes join the existing Palm rows. Their bend and vertical transition are
fitted to the two installed ends. Run `regional_palm_exit4_north_to_palm`
for a continuous BRZ drive from Coronado Avenue through the loop, under
the bridge, along the outside lane, up the next exit and left onto Palm.
Check both exit banks against the same ground samples on client and server.
Check the [I-5 divider](https://staging.avensky.com/?ib-loop-check#palm-i5divider)
from Palm to Coronado at both road detail levels. Follow each inside yellow
line along the bend. The two paved shoulders meet a continuous concrete
barrier that widens around the seven bridge columns. The fitted section
keeps at least 2 m clear on each side. Check both faces of the barrier and
the drivable shoulders at streaming boundaries with
`regional_palm_exit4_owns_both_shoulders_and_the_center_barrier`.

Use only the approved private planting catalog in review captures.

Use `splitRampIntersection` with an exit center, entrance and exit lane counts,
approaching and receiving counts, lane and shoulder widths, island width and
a signed offset from the island to the opposing double yellow. Looking across
the avenue toward the ramps, positive offsets move left. The builder derives
lane centers, both mouths and crossing stripe centers in metres. Inspect the
result in the grid on **Hollister / Outer Rd**. The entry and queue counts
follow the July 2026 photos. The island width, flare, upstream tapers, grade
and turn assignments still need an on-site check.

Run `regional_palm_exit4_northbound_turns_and_outer_road` to drive both exit
turns and the frontage connection. Run `regional_palm_exit4_outer_hill_both_directions`
to check tire contact across the [dirt crest](https://staging.avensky.com/?ib-loop-check#palm-outerhill).
Keep a four-metre gap between mature plants. The terrain pass eases the cut
back into existing ground over 20 m beyond the surface edges.

In the [north-up terminal view](https://staging.avensky.com/?ib-loop-check#palm-coronadoterminal),
each Coronado approach has two through lanes and one left. Two lanes receive traffic
on the opposite side. The south surface extends 42 m from the center. Hollister has two lanes approaching from the south, including a left, and
one southbound lane. Keep curb parking separate. See the existing improvements on
[sheet 1, PDF page 28](https://www.sandiego.gov/sites/default/files/dsd_ho-21-043_hollister_gas_nup_cup.pdf).
The narrow separator uses paint here. The street grid keeps stop-line counts separate
from through traffic in the junction.

Check [Hollister at night](https://staging.avensky.com/?ib-loop-check#palm-hollisterlights).
The four lighted arms carry 11 heads. Both Coronado approaches have three,
the off-ramp has three and northbound Hollister has two. The game treats
the second northbound lane as a right turn because the opposite ramp only
feeds traffic into the intersection. The pole setbacks and timing are estimates.

Follow Coronado west to the [Saturn T](https://staging.avensky.com/?ib-loop-check#palm-coronadosaturn).
The two southbound turns at Saturn are inferred from the center lane and the T.
This signal alternates the avenue and the north leg. Green Bay and Hollister
have separate protected turn phases. Nestor has paired highway lamps.

For another junction, pass the motor lane count and its inner and outer
markings in driver order to `laneCenters`. Add each marked turn at its
own center and supply the far curb to `approachPlan` through `california`.
Check the arm against the incoming stop line, including any stagger.
Run `node --test frontend/tests/regional-palm-coronado-lighting.test.mjs`.

Face west at [Nestor Way](https://staging.avensky.com/?ib-loop-check#palm-nestor)
and [Green Bay Street](https://staging.avensky.com/?ib-loop-check#palm-greenbay).
Each block has two through lanes each way plus a shared center lane. The fifth lane
feeds westbound lefts on the near side and eastbound lefts on the far side. The two
outside bicycle lanes are additional. Green Bay has a staggered signal and two yellow
crosswalks. At Nestor only the side approaches stop. The builder uses separate openings
for the two curbs and tapers the center lane back into the existing Saturn approach.
The aerials guide the counts. Lane widths, pocket lengths, access curves and grades
are estimates. Check both short southbound turns with the native BRZ guides.

The [Hollister to Saturn aerial](https://staging.avensky.com/?ib-loop-check#palm-hollistersaturn)
frames both ends of Coronado Avenue in landscape. The ramp signal is at Hollister.
The street builder uses the shared Saturn and Coronado node at the other end,
about 810 m west. Through this section it samples the mapped centerline directly.
Only the estimated elevation blends into the regional terrain over 470 m.
The transition back to the installed Thermal alignment runs west of Saturn through
18th. The test compares both sets of centerline breakpoints and both junction lips.

The builder continues the four southbound lanes from the Palm deck through the split.
The reference establishes the lane sequence. Widening 170–132 m and 78–43 m before the
stop bar, the 12 m right turn and vertical profile are estimates. The working centerline
moves up to roughly 26 m from the county ramp trace near the freeway to clear the
existing paired decks, then aligns with the junction. Keep the through freeway below
the avenue. Do not join the outgoing loop to the off-ramp.

Run `node frontend/build-palm-blocks.mjs --check` to check the deck, soil, paint and guides.
The surface and lamp placement use the same generated stations. Older room manifests omit
the exit until the server advertises `palm_exit4`. The native `regional_palm_exit4_turn_to_ninth`
test starts on the Palm side of the seam. The signed `regional_palm_connector_drive_coronado_west`
test retains both shorter starts and adds the continuous `exit4West` drive through Saturn to 9th.
The two Delaware fork tests remain separate from this route and from the island route below.

### Moving through the fitted grid

Run `node frontend/build-palm-blocks.mjs --stream-grid` to replay the Coronado Avenue approach,
both Saturn guides and eastbound Donax. This reads the installed street plan. The separate
`--grid` command previews lane edits. Neither command installs a room.

The game batches four 160 m cells into each 320 m street block. Each road panel belongs to
the block containing its midpoint, including where its wheel contact lies over a boundary.
The client queries at most 49 block keys when the focus moves. Within 480 m it adds markings
and intersection detail. Out to 768 m it retains pavement, walks and plant sites. Each tier
keeps 64 m of overlap on departure. Fixtures use the existing shared models and sight ranges.
The CPU view can still draw plant geometry. The server independently pages 10 m collision
tiles. Leaving the camera window never removes another driver's contact surface.

Before adding the north side of Palm, 774 samples visit a maximum of 24 of 32 blocks at once, with
up to 14 detailed. The whole grid uses 13,112,928 bytes of position and normal arrays.
The largest settled sample uses 3,044,880 bytes. While swapping owners, old and new arrays
can overlap, reaching 3,820,680 bytes here. A stationary focus makes no new builds. Leaving
the area releases all grid layers. These numbers exclude the plan, temporary construction
data, shared models, native collision and GPU memory.

Smaller batches increase the number of visible meshes. The forward 52° camera's bounding
sphere test peaks at 55 visible street layers against 12 in the original instanced view.
Check device frame times before expanding the window. The test measures geometry and
visibility only. Palm's dedicated mainline, station, trails and freeway use their existing
streaming rules. The fitted source rows are still resident for this region.

## I-5 to Imperial Beach via Coronado Island

In **World Editor → My world → Real streets · Palm & Barrio Logan**, expand **I-5 → Coronado → Imperial Beach**.
Select either exit and generate the corridor. Inspect a transition to see the generated pavement,
paint and retained test lane. The status records the last native review below. The browser does
not run the server test, install collision or change a save.

Run the same build from the repository root with Node 24. Each invocation takes a new folder.
The guide is in east, up, south metres in travel order. Add `--pieces` for the 54 bounded pavement,
marking and traffic exports. These are alternative tests of the same route. Never install both sets.

```sh
node frontend/build-street-corridor.mjs "I-5 northbound to Imperial Beach via Coronado" north --pieces
node frontend/build-street-corridor.mjs "I-5 southbound to Imperial Beach via Coronado" south
node --test frontend/tests/regional-street-corridor.test.mjs frontend/tests/unified-corridor-review.test.mjs
```

Reproduce the linked ramp, bridge and village traces with `python3 scripts/gis/coronado-route.py`
and the county ZIP above. Both chains share exact source nodes through the start of the existing
Strand trace. The compiler rounds bends across joins, including the left from Third onto Orange.
It checks the continuity of one selected travel lane. Other lane changes, side roads, signals,
turn permissions and where additional lanes begin still need individual checks.

The [city street inventory](https://www.coronado.ca.us/DocumentCenter/View/904/Appendix-A---Existing-Conditions-Report-PDF?bidId=#page=59)
informs the three-lane one-way section on Pomona and Third and the two through lanes each way on
Orange and Silver Strand. The [bridge](https://dot.ca.gov/-/media/dot-media/district-11/documents/coronado-bridge/20220119-sdcbbsigneddraft.pdf#page=97)
uses the existing reversible five-lane template with two lanes toward the island for this test.
Both single-lane exits, the three-lane landing, lane offsets, grade controls and divider position are
planning estimates. Inspect local changes in medians and lanes before accepting any of these sections.

### Native review on December 30, 2026

Use the verified normal installation and the same manifest pin as the
[Palm native workflow](../.github/workflows/palm-5a-native.yml). Set AVENLAB_PALM_TEST_DIR
and AVENLAB_STAGING_RACE_SHA256 as in that workflow. Keep all private inputs outside the checkout.
Run each test separately. A failure with unsupported samples is expected on this revision.

```sh
for side in north south; do
  AVENLAB_CORRIDOR_PATH="$side/route.json" cargo test --release --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server regional_corridor_drive -- --ignored --nocapture
done
```

The signed normal room (manifest prefix `d9d4cc503932`) failed both approaches.
The probe checks a ±0.5 m height window and all four BRZ wheel contacts at intervals
of at most 0.5 m. Each section includes its own endpoints. Counts measure samples,
not the percentage of road built. Both routes had zero broken guide joins.

| Section | Supported samples | Main review |
| --- | ---: | --- |
| I-5 northbound exit | 761 / 1,161 | Ramp alignment and lanes |
| I-5 southbound exit | 0 / 841 | Missing surface and grade |
| Bridge | 3,934 / 5,265 | Cross-section, joins and divider |
| Fourth landing | 837 / 1,393 | Fit to exit geometry |
| Pomona | 407 / 609 | Travel lane offset |
| Third | 505 / 546 | Left-turn path |
| Orange | 73 / 4,138 | Missing road and ground |
| Strand | 19,587 / 25,055 | Lateral fit and protected Cays crossing |

A separate plan-view scan of the source collision at 0.5 m spacing found about 1.70 km
without pavement even within 30 m either side of Orange. Do not move the road onto a nearby street
or fill across the Cays crossing. Restore the missing surface with verified ownership, crossing and
terrain coverage, then rerun both guides. A clear preflight starts one continuous native drive
without resets. Neither drive started on this revision. Signed-in Free Drive and physical phone
acceptance remain open. The Coronado and Imperial Beach connections to Palm remain on hold.

## I-5 South to Imperial Beach

[Open the Exit 5A cameras](https://staging.avensky.com/reviews.html?exit5a)
to compare both turns without entering the game. Select Split, Climb,
Signal, Turn or Palm West to jump to that section of the default draft.

In **Garage → World Editor → My world → I-5 South · Exit 5A to Palm**, select
Outside right or Inside right. Build the draft and use the editor test drive.
Both starts face south in the exit lanes of the same five-lane approach.
Drive through the split, climb to the three-lane terminal and turn right
toward Imperial Beach. The left pocket stops at the bar. Signal colors
are static. The eastbound leg, upper crossing and return ramps remain
outside this draft. Keep the complete Free Drive package installed.

The editor and Node 24 share `buildPalmExit`. Its output contains a
binational_practice layout, two directed paths, the road surface,
collision triangles for authoring, and separate markings. Run
`node --test frontend/tests/regional-bay-palm-exit.test.mjs` to check
the navigation graph, transport size, mesh decoding and geometric wheel
support. A 60 Hz kinematic steering test also drives a 2.57 m wheelbase
through both turns. Verify actual suspension in the matching native room separately.

Avensky modeled the road for gameplay. [County of San Diego ROADS_ALL](https://gis-public.sandiegocounty.gov/arcgis/rest/services/sdep_warehouse/ROADS_ALL/FeatureServer/0)
supplies regional reference (131524 south to 28987 west, 116686 through).
The 1:1 controls are rounded design fits. The local R4c review informed
the movement count. The exact R4c mesh, operating signals and installed
shoulder measurements are unavailable here. The exit assumes 3.65 m
lanes, a 30 m turn radius and a 10.5 m rise. The receiving pair runs
beside a reserved bicycle strip. All dimensions are estimates for editing.
See the [source terms](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf).

### Exit 5A in Free Drive

[Open the stock BRZ drives on staging](https://staging.avensky.com/?ib-loop-check).
Leave any other game tab first. Choose **Drive inside right**, wait for
the car to stop, and repeat with **Drive outside right**. The staging
grid requires the current signed-in regional main world, the Point Loma
installation with the Exit 5A fit active, and an empty start. Ordinary
Garage departures keep their own starting positions.

Free Drive fits the two approved right turns to the installed grade.
The centre turn radius is 9.9 m to stay within the available junction.
The original editor's 30 m study and its left pocket remain separate.
The profile in `avenlab-server/src/world/palm.json` supplies the game
fit to both the server and the surface worker. It adjusts the original
road and adjacent soil together. The raw archive stays unchanged.

Check all four wheels, lane error, turn samples, westbound progress and
the final stop. A partial drive or missing telemetry still needs review.
The main-branch native drive uses the same guides against the pinned
room files and reports aggregates only. Live staging admission and a
rendered Free Drive inspection remain separate checks.

### Stacked crossing at Palm

A separate native `palm_crossing` receipt activates the fitted crossing.
The eastbound view from the west signal rises above both I-5 through
carriageways. The existing entrance to I-5 North passes above Palm and
the freeway. The approach shoulders, bank, pier locations, deck grades
and static green turn indications are estimates for this staging pass.
The new through sections are local to this crossing. Their outer ends
still need continuous connections to the rest of I-5 and east Palm.
The signal fixtures and bridge soffits are visual, with collision on
the road surfaces and terrain. Inspect those joins and the upper ramp
separately before treating the rest of the interchange as complete.

### Palm and I-5 North in Free Drive

The northbound overlay requires the same signed regional room plus
`palm_crossing=1`, `palm_avenue=2`, `palm_north=1` and `palm_streets=1`.
The western streets also need `palm_west=1`. The road worker,
native paging and BRZ guides share the game coordinates in
`avenlab-server/src/world/palmNorth.json`. Both flyover lanes clear the
crest before the right lane receives the return from the signal. The
inside lane then joins I-5 while the outside lane continues to Exit 5B.
The northbound exit opens into a left-only lane and a shared lane for
a second left, the straight return and a right to Palm East. Westbound
Palm also has a right turn to the return. These movements, the two
bridge types and the gravel and planting layout follow the owner's
reference views. The curvature, crossfalls, lane transition distances,
pier spacing, hill and shoulder grades are game estimates. The ramp signals cycle with Palm Avenue. The Main Street ramp ends at a temporary
marker before the street intersection. The four through lanes continue.

On staging, use the development map in a stopped solo BRZ. Points 5
and 6 face the signal in separate lanes. Point 7 looks north beneath
Palm and point 8 faces west. The guided drives start about 49 m before
the intersection. Use `?ib-loop-check#palm-north` for the two spans,
then select the side, reverse and merge views. Recheck the rendered
approach, both left turns and the straight merge separately. The native
workflow also samples wheel support on both rights and the diverge.
It does not certify a continuous route beyond this local freeway fit.

### Palm East at the freeway

From Saturn, check the [eastbound lanes](https://staging.avensky.com/?ib-loop-check#palm-split)
and the [ramp split](https://staging.avensky.com/?ib-loop-check#palm-ramp).
The left pair stay on Palm. Two lanes continue to I-5 North and the outer
one branches right to I-5 South. The buffered bike lane stays outside the
entire fork and stays right until the northbound deck clears the hill.
Check the [view from I-5 South](https://staging.avensky.com/?ib-loop-check#palm-bank)
and the [opposite slope](https://staging.avensky.com/?ib-loop-check#palm-crown).
At the [southbound exit stop line](https://staging.avensky.com/?ib-loop-check#palm-approach),
check that the bank fills the view from the right to just beyond the signal.
The soil meets the entire 10.4 m underside of the climbing ramp up to the curved
span at 6935.635. The slope drops to the first exposed pier. The trail stays
outside the single southbound lane until the [yield markings](https://staging.avensky.com/?ib-loop-check#palm-yield)
at 6950–6961. It then turns [under I-5 North](https://staging.avensky.com/?ib-loop-check#palm-trail)
between the piers at 6954 and 6984 and rejoins Palm on the left of that view
at 6989–6995.635. Keep the crossing at grade on the [southbound descent](https://staging.avensky.com/?ib-loop-check#palm-south).
The 10.85 m crest, pier stations and widths are game estimates from the reference views.
The old southern bank grading lives in bankProfile, separate from the rider path.
The descending pair and the signal return carry three full lanes for 55 m
before the outer two merge, followed by the mainline merge toward Main Street.

At [Saturn after dark](https://staging.avensky.com/?ib-loop-check#palm-night),
check illuminated fixtures and light on the road. The review forces darkness.
Normal driving uses the game sky and weather. Cycle the view distance around
the interchange and compare each plant with its own distant image.
Check the green panels and stencils from shallow angles.

Use the sampled half widths in palmCycle.widths for planting and paving. Regenerate with
`gradePalmSouth` before `buildPalmCycle`, reset the fill under the changed
ramp sections 0.42 m below the road, and refit the adjoining hill. Use
the powered `southRamp` BRZ check from west of Saturn through the I-5 merge.

### Palm Avenue Station

Drive east from the I-5 North signal. The next 320 m stay on Palm through
[Hollister](https://staging.avensky.com/?ib-loop-check#palm-hollister),
[the tracks](https://staging.avensky.com/?ib-loop-check#palm-station)
and [Harris and station access](https://staging.avensky.com/?ib-loop-check#palm-harris).
The cameras require the normal Point Loma installation with the server's
`palm_station=1` receipt. Check the two lanes each way, the cycle strip,
the seven marked pedestrian crossings and the ramp off the north sidewalk.
The west leg at Harris has no pedestrian crossing.

Follow the owner's westbound sequence from [the parking turn](https://staging.avensky.com/?ib-loop-check#palm-parking)
past [the gates](https://staging.avensky.com/?ib-loop-check#palm-gates)
to [the shared center lane](https://staging.avensky.com/?ib-loop-check#palm-centerlane).
The June views show a two-way station entrance, curbside bus shelter,
curved islands at the tracks and paint between Hollister and I-5 North.
Keep the raised freeway divider west of that signal. The opening radii,
island offsets and parking capacity are playable estimates.

Compare the [south-facing park and ride](https://staging.avensky.com/?ib-loop-check#palm-parkride)
with the owner's aerial. The tracks sit on the right. Follow the curved
entrance past the diagonal rank, around the planted row ends and back
along the platform. The central path connects to the promenade at two
flush crossings. Check [the arrival court](https://staging.avensky.com/?ib-loop-check#palm-palmcourt)
between the bus stop and cycle racks. Three solar shelters provide timber
seating and double-sided pay stations. Fare screens remain decorative.
On foot, approach a free seat from the front and stop. Press F, controller
Y or the on-screen Sit action. Use the same control to stand. The server
checks support and reserves one slot per walker. Palm has 48 platform
seats, 36 pavilion seats and four on the two Park Bench props by the racks.
The installed props share the catalog's batched geometry. To reuse one,
pass its layout object to `catalogBenchSeats`, include those stable IDs in
the installed seat registry on both sides, and verify clearance on the
destination floor. Only Park Bench (stage-prop-166) has a calibrated fit.

The generated layout fits 230 bays, including 201 fixed cars and 29 open
spaces. Cars use shared civilian exteriors with 16 finishes and compact
collision boxes. The private drive checks the westbound right turn and
first aisle in a stock BRZ. Use the native bay test for parked car clearance
and the frontend parking test for the perimeter and cross aisles.
Parking is static and has no reservations.

In World Builder, open **Real streets → Trolley stops & parking**. Adjust
the lot, fill and placement, then generate the plan. **Export stop** saves
geometry and poses. **Save recipe** saves only the parameters for the CLI.

Run `node frontend/build-palm-blocks.mjs --trolley > stop.json` for the
Palm Avenue v1 kit. Add a recipe path after `--trolley` to override defaults,
for example `{"preset":"palm-avenue-v1","name":"Cypress","origin":[20,4,7],"yaw":0,"parking":"compact","occupancy":0.9,"seed":42}`.
The origin marks the track centre at the street crossing in world metres.
Yaw rotates around +Y in radians from a track heading of −Z. Choose
`full` (230 bays), `compact` (113) or `none` (platforms only). Omit
`occupancy` for Palm’s fill pattern or set a fraction from 0 to 1.
Use the exported tracks, surfaces, parking poses, catalog props and seat
anchors to author a stop. Pass the saved `recipe` to `buildTrolleyStop` to
rebuild it. Export leaves the live world untouched. Fit local roads and
signals separately. Run `node frontend/build-palm-blocks.mjs --check` to
verify the installed Palm geometry and bench anchors.

Use [Palm Station · seat check](https://staging.avensky.com/?ib-loop-check#palm-benches)
to cycle Dorian and Vesper through sit and stand on the three forecourt designs.
After staging sign-in the preview builds the same station geometry locally,
measures both animated rigs and leaves any active player session alone.
For the signed road camera, select **Load surroundings from Free Drive**.
This optional check needs the player connection. If another tab is using it,
the preview stays available. Select **Retry camera** after leaving that game.
For a player test, use Map → Test travel → Palm Station · Garden court in the
solo world, walk to the front of a bench and use Sit on bench, then Stand up.
The room checks ground support, approach and occupancy for each seat.

Use `catalogBenchSeats` on fitted catalog placements before installing seats.
It takes the editor’s degree yaw and returns standing points and radian headings.
Park Bench and Bench 02 have two seats each, Bench 01 has three. The station
includes two of each for 14 forecourt seats. Full, compact and platforms-only
layouts have 98, 86 and 48 seats respectively. Verify support and clearance at
the destination before enabling interaction on other placements.

Check [both platforms](https://staging.avensky.com/?ib-loop-check#palm-platforms)
and [canopy lighting](https://staging.avensky.com/?ib-loop-check#palm-palmlights).
The paired ramps and boarding edges follow the existing track centers.
The curved solar roofs, numbered signs and fare kiosks are a design proposal
in the installed street generator. The fare screens are decorative.

Compare [east from Hollister](https://staging.avensky.com/?ib-loop-check#palm-island)
and [east across the rails](https://staging.avensky.com/?ib-loop-check#palm-eastgate)
with the [westbound turn lane](https://staging.avensky.com/?ib-loop-check#palm-turnwest).
The owner's east-facing views show the main bend on the station side
and a short return at Hollister. The westbound turn opens before the
first gate. The fitted taper runs from 26.75 to 9.75 m east of the
track center. Allow 3.15 m from the white line to either gate island
and at least 3.10 m along the short western curb. These are estimates.
Keep the center markings clear of all four running rails and leave
the opposing turn into the station open at Harris.

Check all four rail heads across both walks and pan along the platform.
The rail bed supplies a height limit for scenery even before survey cells
arrive. Run the regional-palm-relief, regional-palm-rail-bed and
regional-palm-station-parking tests alongside the station tests below.

The [FRA crossing inventory for 662042N](https://safetydata.fra.dot.gov/OfficeofSafety/PublicSite/Crossing/Crossing.aspx?phasetype=C&rpttype=I&txtcrossingnum=662042N)
places the track crossing at 32.583822, −117.083800. The [city's mobility
study](https://www.sandiego.gov/sites/default/files/2024-08/dsd_appendix-d-local-mobility-analysis.pdf#page=25)
and [pedestrian plan](https://www.sandiego.gov/sites/default/files/2024-03/dsd_appendix-s-evacuation-plan.pdf#page=10)
inform the street order and openings. The local 12.4 m level, signal positions,
approach lengths, turn pockets, platform and track spacing are gameplay fits.
Side streets are short approaches. Both platforms have walking support. Gate
arms are raised, street signals cycle and structures are visual.
Palm has no active train service, signal preemption or player boarding yet.
The existing shared trolley short turn is in Barrio Logan.

Edit `palmStationSite` in `frontend/src/worldBuilder/roads/palmStation.ts`.
The builder starts at the final freeway cross section and path, fits two
signal plans and generates pavement, earth cuts, raised islands, walks and
three BRZ guides together. The level crossing detector follows consecutive
near-collinear street samples through a gate's footprint and rejects short
or sharply turning approaches. The road owns the running surface across
both tracks. Rail geometry never becomes a vehicle turn. Regenerate with
the Palm command above. West side streets, walks and medians now consume
the newly calculated sections within the same build.

Run `node --test frontend/tests/regional-palm-station.test.mjs` and
`cargo test --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server regional_palm_station`.
The private main-branch Palm drive also checks the extended routes against
the pinned room. A generated mesh or a camera capture alone cannot verify
powered driving.

### Fitting an overpass to its hills

Use the Palm installation as a worked example for another crossing. Fit
each site in its own metre frame. Do not copy Palm's heights to H Street,
E Street, Palomar or Main.

1. Trace the through pavement, including both shoulders, and fix the lower
   opening first. Place the median bent outside wheel tracks. Start each
   abutment behind the outermost acceleration lane or path. Flare the
   sloped panels back from that opening to the bearing.
2. Fit approach sections at the toes, abutment, intermediate piers and
   summit. Each row records station, near toe and height, ridge and height,
   far toe and height. Match the underside at the start of the bridge.
   Support both shoulders continuously up to the abutment. Slope the
   front down to the lower road or trail before the first free pier.
   Keep the free span open over traffic.
3. Run bridgeApproach with the path alignment and a clear width on each
   side of its centerline. Add stations around the crossing to prevent a
   long triangle cutting across the trail. Palm uses 5 m each side for a
   3 m paved trail, shoulders and a transition to the banks. Use the same
   sampled grid and diagonal in collision and rendering. Plant on the
   triangles after the clearance cut.
4. Fit the loop to both road edges and grade by distance along the curve.
   buildPalmLoop eases both ends of the descent, shares the freeway edge
   and tapers after the crossing. Check the inside wheel tracks, throat,
   underside and final merge. Verify both the approach and reverse views.

The reusable builders live in frontend/src/worldBuilder/roads. The shared
Palm data lives in avenlab-server/src/world. Regenerate palmNorth.grid
with `bridgeApproach(palmNorth.hill, palmCycle.route.filter(r => r[0] >= palmCycle.crossing[0]), 5, .28, .57, 3.6)` and palmLoop
with buildPalmLoop(palmCrossing). The regional-palm-loop test compares
both outputs. Palm's fitted heights are gameplay estimates from the
reference views and installed road elevations.

### Checking both flyover lanes

Use **Drive left flyover lane** and **Drive right flyover lane** separately
in the installed staging road check. Both guides start on eastbound Palm
and continue 50 m beyond the second merge. Require powered samples at the
return, the mainline merge and the runout. The outside run stops on the
auxiliary lane toward Main Street. Once parked, leave BRZ chase selected,
switch tabs and return. The scene should repaint without a lens change.

### Saturn Boulevard to 9th Street

Westbound Palm retains three through lanes and the buffered bike lane.
The estimated 3.1 m parking strip sits outside the bike lane. It narrows
to 1.55 m past the 16th Street stops, drops out for just over half the
block, then returns at 13th and continues through the 9th Street stops.
Keep the marked bus zones clear when placing parked vehicles.

Drive Palm from the I-5 crossing to the fork for the beach and Silver
Strand. Turn north on Saturn for the Southland Plaza entrance, or south
for Donax and Coronado. Donax runs west to 9th with connections to Palm
at Thermal, 16th, 13th and 11th. Thermal, 13th and 11th continue south
to the Imperial Beach Boulevard and Coronado Avenue corridor. North of Palm, Saturn reaches the Boundary Avenue alignment and 13th reaches
the northern end of its survey. The plaza driveway ends in a level 20 m turnaround.
The terminal street names locate the ends of this build. Cross traffic on Boundary
and Canal is outside this update.

Use the [city corridor map](https://www.sandiego.gov/sites/default/files/legacy/planning/community/profiles/otaymesanestor/palmavesd/pdf/palm_ave_corridor_map_11x17.pdf)
and [technical report](https://www.sandiego.gov/sites/default/files/final_palm_avenue_technical_report.pdf)
for the Saturn street layout. Elevations are gameplay estimates tied to
the fitted Palm profile, 9th Street pavement and broad South Bay relief.
Street widths, grades and lengths between anchors remain adjustable.
Signals cycle in Free Drive. Poles, chevrons and guardrails are visual.

Stop the BRZ in the normal solo staging room. Open **M → Test travel**.
Point 9 faces Donax from Saturn. Point 10 faces the two-lane flyover next
to the I-5 South split. Point 11 faces the northbound merge. For static
comparisons use the [Saturn](https://staging.avensky.com/?ib-loop-check#palm-donax),
[flyover](https://staging.avensky.com/?ib-loop-check#palm-ramp),
[bike trail](https://staging.avensky.com/?ib-loop-check#palm-trail),
[first merge](https://staging.avensky.com/?ib-loop-check#palm-merge),
[second merge](https://staging.avensky.com/?ib-loop-check#palm-auxiliary) and
[Exit 5B](https://staging.avensky.com/?ib-loop-check#palm-main) cameras.

After changing a junction, regenerate the affected shared data from the
road builders. Start with `buildPalmWest(palmCrossing.stations[0])`, then
`buildPalmStreets(palmWest)`. Keep the same crown, shoulder and full-width
intersection lips in the visual and native triangles. For the interchange
use `buildPalmCycle(palmCrossing)` before grading the hill. Rebuild the span
and both lanes with `buildPalmFlyover(palmCrossing, palmNorth)` and the
continuation with `buildPalmMain(palmNorth.crown)`. Use the matching tests
to check the generated rows against the checked-in profiles.

For the approach terrain, tie the entire shoulder to the bottom of the
slab. Use `bridgeApproach` with the measured half-width on a climbing hill,
`abutmentFill` for a straight span or `fitBridgeSeat` when the lower shoulder
curves. Rebuild the Palm underpass using `buildPalmSeats(palmCrossing)`.
Keep the slope protection on the same triangles as the native earth.
Check [the east abutment](https://staging.avensky.com/?ib-loop-check#palm-seat)
and the bike path from below before accepting a new profile.

Run `node --test frontend/tests/regional-palm-*.test.mjs frontend/tests/regional-exit5a-live.test.mjs frontend/tests/regional-city-chart.test.mjs`
on Node 24. The main-branch Palm workflow runs the powered stock BRZ tests
against the pinned private room. Check the individual stop, off-road and
airborne counts and the eleven holds before accepting a release.

## Baja suspension run from Palm

In Vehicle, pick **Toyota Tacoma · Baja** (No. 27) and **Drive Out**. For a shorter approach on private staging, stop in solo Free Drive. Open the map with **M** or the in-game phone, choose **Test travel → Palm Avenue · Fleet start → Travel here**, then press the gas to release the brake. The shortcut keeps the current vehicle and original reset point. It disappears when another driver joins. Regular map navigation stays available in shared rooms.

From the fleet start, head west, watch for the **BAJA 16TH** sign, turn left at 16th and continue across Donax between the orange flags. Start with 35–37 MPH at the jump crests. Brake for the banked left turn at about 23 MPH, then try the four diagonal dunes at 30–33 MPH. Stop before pulling back onto Donax. The course is a fictional 1.03 km training route on the existing 1:1 map. Its grades and obstacles are authored for the game.

Both driveways take their width, grade and crossfall from the generated Donax south edge. After street edits run `node frontend/scripts/build-baja-trail.mjs` from the repository root. The server and viewer use the same triangles. Only a matching installed Palm room with `baja_trail` version 1 opens the path. Longer safety rays require four real streamed track hits during jumps. They cannot add traction or register the course as a street.

- Run `node frontend/scripts/build-baja-trail.mjs --check` and `node --test frontend/tests/regional-baja-*.test.mjs` for generation, material, mesh, driveway and streaming checks.
- Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml baja_trail_powers -- --nocapture` for the input-only drive starting on dirt. It measures flight, landing, remaining suspension travel, recovery, turn tracking and the finish stop.
- With the pinned private installation available in `AVENLAB_PALM_TEST_DIR` and the matching race digest in `AVENLAB_STAGING_RACE_SHA256`, use the same Cargo command with `baja_palm_to_trail -- --ignored --nocapture` for the continuous drive from the Palm fleet start through the turn at 16th, Donax crossing and complete course. Keep private packs out of the repository. Record the client revision, room receipt, camera and device separately for live reviews.

### Palm street controls and sign checks

The live Palm renderer fits World Builder T and cross profiles to each
opening in the existing road schedule. Keep the curb edges, lane widths,
grades and absent approaches from the installed road. The six large
openings retain their signals. Fourteen smaller side approaches stop at
Palm. Donax and 11th uses the two-lane all-way plan as a gameplay estimate.
The six additional north approaches have separate stop controls.
Signs and signals are visual. The game does not issue penalties for red lights.

### Palm Station to 9th

[Review the 22 westbound camera positions](https://staging.avensky.com/?ib-loop-check#palm-signals)
without opening a player socket. The preview uses the road geometry and a grid
under the cut, with a separate playback clock. Step between locations, switch to
Overhead or select 8× speed. Enter the signed world to review installed terrain
and vehicle contact. Free Drive uses simulation time shared by the room.

The fit preserves 15 surface junctions between station access and 9th,
plus the I-5 North and South ramp signals. New north arms at 15th, 16th,
Thermal, Alice, Betty and Claire take right turns only. The two 16th arms
share one camera. Thermal north is about 221 m east of its southern arm.
Keep the existing left-turn restrictions. The game estimates these movements,
widths, tapers and grades. The county traces in `scripts/gis/palm-grid.py` supply
street order and connectivity. The four links are Carol, Doris, Calla and Cypress.

The 10 signals follow an 80-second game cycle offset for a westbound 35 mph
progression. At nine sites Palm gets 46 seconds of green, then 4 amber and 2 all red.
Cross traffic gets 22 green, 4 amber and 2 all red. Signals display red if
the room clock is unavailable. Still renders retain a reference phase.

At Palm and Saturn, open the [west](https://staging.avensky.com/?ib-loop-check#palm-saturn-west),
[east](https://staging.avensky.com/?ib-loop-check#palm-saturn-east),
[north](https://staging.avensky.com/?ib-loop-check#palm-saturn-north) or
[south](https://staging.avensky.com/?ib-loop-check#palm-saturn-south) view. These
links use a local road preview after sign-in. Select Overhead on Palm to follow
the median into the turn lanes. The preview fits regional ground to the cut.
Verify live terrain and room time in Free Drive.

The four reference views support different mast layouts. Supply the road
builder with `california` approaches using the far curb, optional median or
repeater, and projected lane centres ordered from left to right. A protected
island supports a split pair. Other arms extend from the right sidewalk.
Both Saturn queues use two lefts, one through and one right with two
receiving lanes. The extra pockets taper back to four total lanes. These
assignments, tapers, socket elevations and game timings are estimates.
Palm through and right run for 26 seconds, Palm lefts for 9, northbound
Saturn for 10 and southbound for 11. Each release has 4 seconds of amber
and 2 seconds of all red before the next movement.

At 13th and Saturn the median generator reuses the sidewalk curb return
to round the ends of long concrete dividers. A 36 m taper opens a left
lane in the width of the planted centre. Through lanes stay in place.
Leave the raised island unstriped and mark the auxiliary lane in white.
Keep the yellow separation on open, undivided pavement.

After regenerating the blocks, run `node frontend/build-palm-blocks.mjs --turns`
to write steering guides for native tests. Then run the normal `--check` and
`node --test frontend/tests/regional-palm-turns.test.mjs`. The inventory checks
111 movements with a second left-turn path westbound on Palm and in both
directions on Saturn for 114 paths in all. Tire checks sample the rendered pavement every half metre
or less, independently of the compressed native guides.

Run `cargo test --release --locked --manifest-path avenlab-server/Cargo.toml regional_palm_turns_drive`
for a fresh stock BRZ on each approach. The test rejects unsupported wheels,
off-road travel, aborted runs, resets and missed stops. The driver brakes below
0.15 m/s, selects Park and releases both pedals. The car must stay within 5 cm
of the parked position for two seconds. The private westbound drive repeats the turns on the verified regional installation. These tests
exercise the turn geometry independently of the signal clock.

The walk generator fits a 14 ft radius at 45 corners and reduces the
radius at the west Delaware and northeast Saturn tapers. Its sampled
turns feed the sidewalk renderer, road surface and native collision.
Use the regeneration command above after changing those profiles.

Compare **Florence side-street stop**, **18th Street · T intersection**,
**Donax and 11th · four-way stop**, **Freeway lanes**, **Exit 5A north**
and **Exit 5B to Main Street** in the installed crossing. Check the
readable green plates, the inbound side of each stop, the right-lane
split and the yellow EXIT ONLY band. The review canvas reports hardware
in `data-signs` and streetlights in `data-streetlights`. Downtown
provides blades and poles. Exterior Props supplies Highway Board panels
and octagons. The camera and Free Drive use the same sector data. If the
private meshes are unavailable, sign faces remain legible on plain hardware.
A fallback does not verify a pack.

### California street lighting

For Palm, the ramps and connecting streets use plain tapered metal standards
with curved arms. Keep ornamental lanterns out of the highway profile.
The lens is 9.6008 m up and 3.265 m inward, from the highway kit's
`kit-highway_25_wide_straight_level` anchors. These fixtures use the
California signal builder's swept tube geometry. No whole highway segment
or Exterior Props lamp download is needed.

At signals, call `mastLight` with the post top, a unit direction into
the street and the local road height. An upper arm places the lens 3.35 m
above that post and 4.57 m over the approach. These are game dimensions.
Keep the existing mast, named sign, lane alignment and signal state.
Signal lenses and arrows glow independently of painted surfaces. Check the [11th Street
approach](https://staging.avensky.com/?ib-loop-check#palm-pocket) and
[Saturn at night](https://staging.avensky.com/?ib-loop-check#palm-night)
for the same fixtures, up to 96 visible lamps and at most four live pools.
Run `node --test frontend/tests/regional-palm-streetlights.test.mjs`.

### Streets & blocks

Open **Build → Streets & blocks → Describe a street**, enter a short
description and select **Apply description**. Review the resulting settings
and use **Preview on plan** before placing. Try any of these.

- `3 lanes each way, 2 blocks, 115 m, signals, bike lanes, parallel parking left, no parking right, driveway right 6.5 m block 2 offset -8 m`
- `2 eastbound and 3 westbound, T left, side street stop, no parking, lot exit right`
- `4 lanes, four-way stop, diagonal parking right`
- `2 lanes one-way, 1 block, driveway both`

Use commas to separate settings. Each description starts with Neighborhood
defaults, including two 90 m blocks, a four-way stop and parallel parking
on both sides. A bare even count is the total. Use `3+2` for forward and
backward counts. The first compass direction sets forward and the placement
angle. Relative counts retain the current angle. Use `T right`, `T left`,
`four-way` or `continuous` for joins and `signals`, `side street stop`
or `all-way stop` for control. Unknown or conflicting instructions show
an error and keep the last design. Roundabouts remain separate presets.

In **Build → Streets & blocks**, pick a preset or set 2, 4, 6 or 8 total
through lanes. Alternatively set 0–4 lanes independently in each direction.
Forward follows local +Z and rotates with the street. A 90° rotation makes
forward eastbound. For example, `{"lanes":{"forward":2,"backward":3}}`
creates two lanes going forward and three coming back using neighborhood
defaults. Zero on one side makes a one-way street. Cross streets share the
same count pair. The headings beside the controls show the selected rotation.
Choose the parking on each curb and optional bike lanes. Under **Midblock
gap**, choose **Driveway / lot exit** even on a street without parking,
or reserve an 18 m bus stop in the parking rows. The driveway uses the
same fitted curves as the car wash at 1350 Palm. Select a side and a
block or repeat the opening. Width is the 3–12 m clear throat, default
6.5 m. Offset is measured in metres from each block center, positive
forward. The 2.5 m corner radii, 3.5 m sidewalk transitions and 8 m lot
depth are game estimates. Parking clears the entire curve and transition.
Move or narrow the driveway if it would overlap a corner ramp.
Left is local negative X before rotation. Set 1–6 blocks and 40–180 m of
straight pavement per block. T and four-way junctions add their own length.
Choose the position and angle, preview the full group and place it as one
edit. If an obstacle, socket mismatch or layout limit prevents placement,
adjust the plan before applying. The tool keeps the last valid settings
on this device. Street junctions in the same selector also contains the
seven landscaped roundabouts.

Inspect one description offline with
`node frontend/build-palm-blocks.mjs --describe "3+2, T right, signals, driveway left"`.
The batch generator accepts the JSON shown under **Recipe for offline use**,
a quoted description, or a JSON array mixing both. Run
`node frontend/build-palm-blocks.mjs --streets recipes.json street-output`
with a new output directory. Each file contains the recipe, local editable
pieces, parking count and directed lane connections. A compass description
also exports the placement yaw in degrees. The output has no world
identity. Use the normal site preview to check location, grade and capacity.

The installed Palm section uses the same six-lane, bicycle and parking
dimensions. Its curbs follow the existing surveyed or estimated grades.
The eastbound right-turn bay at 16th is a gameplay addition. The cycle
strip continues straight across the turn and the south sidewalk follows
the widened deck. Use the [16th Street camera](https://staging.avensky.com/?ib-loop-check#palm-turn16)
to check the transition. The connecting streets preserve their asymmetric
widths and use shared-lane markings where a 1.8 m bicycle lane would
narrow a traffic lane below 3.25 m. Both Donax trail mouths stay open.
Regenerate with `node frontend/build-palm-blocks.mjs avenlab-server/src/world`
and verify with `node frontend/build-palm-blocks.mjs --check`.

### Fitting a surveyed corridor

Run `node frontend/build-palm-blocks.mjs --palm-lanes` to check the installed
files and print the lane schedule from Hollister to 9th. The normal
`--check` also checks the schedule and both continuous graded paths.
[San Diego's 2016 Palm Avenue report, Table 4-10](https://www.sandiego.gov/sites/default/files/final_palm_avenue_technical_report.pdf#page=86)
records four lanes from Hollister through the I-5 southbound ramps and
six from there to 9th. The builder fits two and three lanes each way,
respectively. Treat this as a historical baseline. The ramp tapers,
turn lengths, bike strips and driveway locations are gameplay fits.

Read the ramp table by direction. The westbound third lane opens at
the southbound ramps. The six stripes approaching Saturn include one
right and two lefts. Eastbound at the split, two lanes remain on Palm,
two go to I-5 North and one goes to I-5 South. Both sides of that split
use the same station. The eastbound guide follows lane two through the
Saturn opening and stays in the outer lane past the north ramp signal.

The Palm build measures all 72 through-lane segments between Saturn and
9th on the current crown. Each section runs between the existing junctions.
The freeway and beach split keep their own guides. The median, sidewalk
returns and lane paths all read the newly built deck in the same pass.
Keep reviewed and estimated elevations in the corridor source. A new
elevation does not require re-entering the lane counts or moving props.

For another corridor, pass its ordered longitudinal stations, center
offsets, heights and crossfalls to `gradedStreet` with the street section.
Its `paths` method returns each directed lane on the grade with its 3D
length. The standard editor pieces still use local coordinates. Check each
site against the existing ground, structures and adjoining directions.

## Imperial Beach ground between roads

The existing mixed installation uses the original ground and street geometry.
The additional `native.ib_ground = 1` capability is issued on the same verified
room only after installing the extra ground. Older servers keep their original
rendering. Dirt is never proof of pavement for admission, route planning or
a jump. Water, wetland margins and the I-5 grade separations stay outside the
dry infill areas. These bounds cover gaps within the Palm / Coronado
Avenue / Seacoast study area. They do not represent all land west of I-5.

Rebuild from the [USGS San Diego County D24 DEM](https://www.fisheries.noaa.gov/inport/item/80431)
using the 12 unmodified 0.5 m GeoTIFFs under
[CA_SanDiegoCo_2_D24](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/OPR/Projects/CA_SanDiegoCo_D24/CA_SanDiegoCo_2_D24/TIFF/).
Use the filenames matching the Bash expansion below in a dedicated tile
directory. Use GDAL 3.10, Python 3.12, NumPy and SciPy. Keep the signed
installation and the survey mosaic outside the repository.

```bash
gdalbuildvrt -q "$TILES/ib.vrt" "$TILES"/USGS_OPR_CA_SanDiegoCo_D24_11SMS{487..492}{604,605}.tif
gdal_translate -q -of ENVI "$TILES/ib.vrt" "$TILES/ground.bin"
python3 scripts/gis/ib-ground.py "$TILES/ground.bin" "$ROOM/normal/collision.bin" --check
node --test frontend/tests/regional-street-ground.test.mjs
cargo test --release --locked --manifest-path avenlab-server/Cargo.toml regional_ib_ground
```

The generator verifies both input hashes. Omit `--check` to regenerate.
The ground reference is NAVD88 minus 0.765 m for local mean sea level at
[NOAA station 9410120](https://tidesandcurrents.noaa.gov/datums.html?id=9410120).
The game fits this estimate to installed pavement and old terrain at seams.

The fill stops on the Cerrissa side of the channel near Green Street.
A 5 m lattice retains four quads in each 10 m native page, with a common
southwest–northeast diagonal. More detail is retained along road traces
than in block interiors. A 20 m Gaussian filter suppresses lot-scale bumps
away from those traces. Grade changes are bounded to 10.5% per grid axis.
Stored half-centimetre increments preserve the midpoints of old 10 m edges
exactly. That encoding precision does not imply survey accuracy.

For a staging drive check the receipt and use the existing Free Drive room.
Cross the old western boundary at X 4485.635, Z 15020, the former southern
edge at X 4370, Z 14735.387 and the coast blocks at X 2940–2990, Z 15020. Also drive east along Elm
at Z 15014 from X 6740 to 6800 through the Raedel extension.
Verify the four wheel contacts and the braking sweep in both directions.
Do not report a live drive from generated terrain, render tests or a CI
fixture alone.
