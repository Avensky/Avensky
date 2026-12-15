# Central San Diego in the shared regional draft

[District map](central-san-diego.svg) · [Logan Court plan](logan-court.svg) · [Storm progression](../STORM_SURVIVAL.md) · [World review](single-world-staging.md)

This is the central district pass for the existing `binational_practice` world.
The map compresses distance for driving. East Village is the downtown village.
The animal park is a fictional entrance and landscaped grounds beside Balboa.
The draft adds exterior buildings and outdoor furnishings. Wildlife, building
interiors, apartment leases and resident simulation remain future work.

![Central San Diego district guide and eight-gate circuit](central-san-diego.svg)

## Drive the draft

In a build containing this revision, use **World Editor → San Diego places → Central San Diego**
to frame each new site. The **Logan Heights · race start** GPS destination
approaches Imperial Avenue from the west. In the eastbound lane just before
the checkered line, select **Start lap**. Time starts on the first crossing.
Follow the outside rectangle clockwise, making four right turns. Pass the eight
direction checks on the right and cross the start again. Leaving the course,
switching vehicles or losing the session ends the run. Timing stays local.
The course uses public roads and grants no currency.

| District | First drive | Street life to check |
| --- | --- | --- |
| Downtown and East Village | Follow the existing Horton grid east past the two tower groups and under I-5. | The trolley feeder connects to the arcade and bookstore by pedestrian ramps. Keep both levels distinct. |
| Logan Heights | Circle the library, bungalows, duplexes and neighborhood shops. Turn into Logan Court along the south side. | The apartments face a pool terrace and fitness court. Inspect the bike racks, grill and service strip. |
| Little Italy | Head up Columbia Street, cross the piazza and circle the market by the Lindbergh overlook. | A break in the old sidewalk opens the street. Keep the western edge low for views toward the airport and existing marina. |
| Balboa Park and the animal park | Use the south promenade to reach El Prado and follow the palms to the gallery and fountain court. Continue to the gate. | Walk the shaded bend around the western gallery and the paths through the botanical grove. |
| Hillcrest | Climb from the animal park to the existing University Avenue. | Look back downhill from the apartment and café terraces. |

### Storm and street damage

Seventeen marked cones, plastic barriers and barrels sit near the outer edges.
Vehicle contact uses the existing server damage rules. The contact test uses
a BRZ and verifies that disabling damage preserves collision. The twelve
municipal mounts at Logan Court are a separate wind trial. Compare their
mounted, airborne, landed and restored states through both hurricane walls.
The apartment structures, homes and runway remain fixed. The University
tornado rehearsal uses an in-memory installation and leaves the shared
route selector alone.

Closing the eastern underpass in the routing test sends traffic around
Balboa in both directions. The closure is a test input. Automatic work-zone
dispatch and race cancellation during closures still need integration.

## Next milestone · residents and city jobs

The following households are writing and routing candidates. They create
no accounts, roster entries, private home assignments or payroll. Begin
with the first two households after the road and property review. Use the
same world clock and keep employment, friendships and recovery work across
sessions. Work times below are suggested local shifts.

| Resident and home | Shift and commute | Life outside work | Storm response |
| --- | --- | --- | --- |
| Marisol Vega · Las Palmas | Tue–Sat, 06:00–14:00. Cycles to the Little Italy café before opening. | Keeps the courtyard herb garden with her brother Nico. Sunday breakfast at the overlook. | Closes the patio on warning. After clearance, takes pantry stock to an approved relief point. |
| Nico Vega · Las Palmas | Mon–Fri, 07:00–15:00. Drives to the city maintenance office downtown and signs out a shared truck. | Repairs bikes after work. Takes a Saturday mechanics class at the library. | Accepts one blocked street at a time with a second worker. Collects debris and records missing rails. |
| Luz Ortiz · Jacaranda | Wed–Sun, 08:00–16:00. Meets the parks crew at the west gallery via the promenade. | Runs on the garden loop, then meets Marisol at the pool on Monday. Saves for a cargo bike. | Inspects the park paths after clearance. Confirms a safe route before opening the gate. |
| Andrés Ortiz · Jacaranda | Tue–Sat, 12:00–20:00. Takes the trolley connection to the East Village bookstore. | Shares groceries with Luz and hosts a Thursday reading at the shop. | Cancels the reading and calls his household. Checks a returned book crate against its single delivery record. |
| Jo Chen · Nopal duplex | Mon–Fri, 09:00–17:00. Walks to the Logan Heights library. | Organizes a weekend photo walk at the marina with Andrés. | Posts verified changes to opening hours and directs neighbors to the assigned shelter. |
| Tessa Ríos · Hillcrest apartments | Thu–Mon, 14:00–22:00. Drives to the existing marina office via Little Italy. | Plays at the arcade after a shift and visits her friend Jo on Tuesday. | Cancels late departures. Requests a pier inspection before reopening bookings. |

The library and office roles use proposed functions of the shells. No new
transit stop, depot, shelter, postal handoff or dock access is implied.
Before spawning anyone, verify a door, safe standing point, legal parking or
pedestrian link, hours and fallback for every home and work site. Reserve
player-owned properties and garages first.

1. Give each resident one saved household, job, transport choice, budget,
   relationships, weekly calendar and current task. Advance missed time once
   when a sector reloads. Never duplicate an actor, vehicle or paycheck.
2. Rehearse a week with a shared truck, a missed shift, a day off and an
   unavailable parking space. A late worker can call in or take another
   verified route. Sleep and meals still consume time.
3. An event interrupts the calendar. Let families check in and shelter.
   Start crews only when the site is clear. Offer players one named haul,
   mail return or repair delivery per incident. Keep the job available to a
   crew when no player accepts. Persist progress across reconnects.
4. Complete inspection before restoring collision and navigation together.
   Test two drivers and one late joiner, then confirm that residents return
   to their own home and next shift without repeated payments.

## Reproduce and review

Run from the repository root with Node 24 and the normal project dependencies.

```sh
node scripts/build-binational-practice.mjs --check
node scripts/build-driving-map.mjs binational_practice --check
node scripts/draw-central-san-diego.mjs
node --test frontend/tests/binational-gps.test.mjs frontend/tests/binational-logan.test.mjs frontend/tests/unified-grid-corners.test.mjs frontend/tests/unified-road-sections.test.mjs frontend/tests/south-bay-corridors.test.mjs
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- court_ east_village_passes logan_breakaways tornado_drive
```

The installed document holds 3,391 objects and 30,585 shapes including
the three private mall shapes. The limit stays at 30,720. Each of 168
girder plates supplies the exact slope for three visual ribs at draw time.
An independent digest checks the expanded geometry against the previous
504 ribs. The Columbia Street cut retains both sidewalk returns under the
original object ID. The baseline test measures the opening before checking
the other fields against the old digest.

The focused geometry checks cover 37,050 pavement samples, including 1,200
under elevated I-5. The smallest separation was 5.76 m. The lane map holds
11,606 directed lanes including 68 new ones. GPS reaches each of 21 stops
and returns with either international crossing unavailable. A scripted
5 × 2.1 m vehicle footprint rounds the four 8 m bends on the street circuit.
This is a geometry replay. The shared-world drive, art and lighting review,
touch controls and phone frame times still need an installed build.
