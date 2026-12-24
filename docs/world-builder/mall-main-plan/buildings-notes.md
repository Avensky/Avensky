# Main mall: entertainment, Garden Row and Park Row

**Status: complete dimensioned authored game plans; implementation and native acceptance remain open.** This freezes the required added-building program for the coordinated main-mall plan. It does not change the original whole-mall asset, the saved world, source commercial meshes, road work, streaming guards or native acceptance records.

The machine-readable source is [buildings.json](buildings.json). It contains every required room, door/opening, reserved route, fixture group and activity/service target. All records use the stable `sd-plaza-bonita/` namespace. The six added leases are fixed tenants. GW07 in the retained main mall remains the sole rotating operating makers shop.

## Coordinate and evidence contract

Dimensions are metres. X and Z are the unchanged mall source axes, and Y is up. **Source +Z points south in the current regional world**; Garden Row is the source +Z building and Park Row the source −Z building. These labels do not rotate the world. World Y is `6.81596 + local Y`.

All geometry in this file is newly authored game-floor geometry, not a measurement of an existing entertainment interior. The retained mall, commercial exterior candidates and their measured hashes remain separate sources. The foundation of this plan is current main `f786ff72879b2acc134aae3755ae703cfd0e4f34`, the retained 8 m bay planning intent, and the original 64 × 56 m entertainment concept. The parent site plan owns the shared external paths, landscaping, exact source-prop adjustments and connections to the existing core and garage.

| Required building | Local footprint X / Z | Footprint | Public floors | Authored height target |
|---|---|---:|---|---:|
| West entertainment hall | X −116…−52; Z −28…28 | 64 × 56 m | Ground Y 0; upper Y 5.5 | Roof top Y 12.2; ground clear 4.6 m; upper clear 6 m |
| Garden Row | X −16…16; Z 108…128 | 32 × 20 m | Ground Y 0 | Roof top Y 4.8; clear 3.6 m |
| Park Row | X −16…16; Z −128…−108 | 32 × 20 m | Ground Y 0 | Roof top Y 4.8; clear 3.6 m |

The roof values are authored envelopes requiring asset selection and native collision implementation. They are not claims about the heights or structural capacity of a selected imported model. No required upper floor is hidden or reclassified as private. The tower remains optional: a separate asset-bound footprint, core and measured floor levels must be chosen before revising required scope.

## Frozen required program

| Component | Required content |
|---|---|
| Bowling | 8 operating lanes; 4 paired ball returns; 8 four-seat spectator benches; check-in and shoe rental; service access behind the machines |
| Arcade | 20 operating stations: 12 original upright games, 4 racing stations and 4 cooperative stations |
| Karaoke | 6 enclosed operating rooms, each with 8 seats, a lyric display, performance pad and 2 microphone positions |
| Cinema | 4 operating screens; each has 136 fixed seats and 2 mobility places; total 544 fixed seats and 8 mobility places |
| Upper amenities | Cinema foyer, ticket selection, waiting lounge, 16-seat cafe and public WC |
| Vertical access | 2 independent continuous stairs and 2 lifts, each connecting the same two public levels |
| Lower amenities and service | Public WC, staff rest/stock, plant/comms/cleaning/receiving and rear service corridor |
| Garden Row | NC01 Mesa Verde Kitchen; NC02 Everyday Market; NC03 Paper & Play |
| Park Row | SC01 Patio Taqueria; SC02 Coastal Outfitters; SC03 Parcel & Print |

There are **52 required retail leases after integration**: the retained 46-unit program plus these 6 additions. The cinema cafe, check-in and entertainment support are facility spaces, not further retail leases. Fixture seats are authored capacity targets; they do not authorize spawning that many NPCs or increasing any runtime budget.

## Exterior ports for the coordinated site plan

The following values are exact local `[X, Y, Z]` thresholds. Public routes must connect to the same current world, not a private entertainment instance.

| Port | Point | Clear width | Use |
|---|---|---:|---|
| Entertainment main arrival | `[-84, 0, 28]` | 4 m | Source +Z paired sliding entrance |
| Entertainment west core | `[-116, 0, 18]` | 2 m | Independent ground exit from west stair/lift core |
| Entertainment east core | `[-52, 0, 18]` | 2 m | Independent ground exit from east stair/lift core |
| Entertainment receiving | `[-116, 0, -25.9]` | 2.4 m | Staff/service access; no delivery vehicle in the pedestrian corridor |
| NC01 / NC02 / NC03 veranda arrivals | `[-8, 0, 108]`, `[4, 0, 108]`, `[12, 0, 108]` | 2.4 m each | Open, level covered-walk thresholds |
| SC01 / SC02 / SC03 veranda arrivals | `[-8, 0, -108]`, `[4, 0, -108]`, `[12, 0, -108]` | 2.4 m each | Open, level covered-walk thresholds |
| Garden Row west/east service | `[-16, 0, 125.8]`, `[16, 0, 125.8]` | 2.4 m | Rear stock and kitchen access |
| Park Row west/east service | `[-16, 0, -125.8]`, `[16, 0, -125.8]` | 2.4 m | Rear stock and kitchen access |

The 2 m entertainment core exits face the two side walls. The final 8 × 11.6 m core fit places the stairs and lifts toward source +Z and preserves a clear entrance landing at local Z 18. The site path must turn around each outer corner to join the main arrival area. There are no assumed upper exterior exits into empty air.

## Entertainment ground floor

The arrival lobby is 46.8 × 11.6 m between two 8 × 11.6 m cores. An unobstructed cross route connects the cores, main entrance, bowling, karaoke and both longitudinal spines. Counters and waiting benches sit outside the reserved route ribbons. The west public spine is 4 m wide, the east spine 3 m, the karaoke corridor 2.8 m and the arcade/karaoke cross aisle 3 m.

### Bowling fit

The hall is **20 × 39.8 m**. The [QubicaAMF Facility Planning Guide](https://www.qubicaamfbowling.com/brochures/facility-planning-guide-qubicaamf.pdf) gives an eight-lane installation width of **13.621 m** and an overall installation length of **25.530 m**. Those two bounding dimensions are the external equipment reference used here. The game layout reserves a 4.5 m approach within that installation length; final detailed machine and playing-surface geometry remains an implementation task.

The eight-lane envelope is centred within the hall. Two **2.4 m reserved side routes** fit outside it, with approximately 3.1895 m from each edge of the full lane envelope to the hall wall. The rear equipment end has 4 m between the hall boundary and installation envelope, and an independent 3.4 m service corridor lies beyond the room. Ball returns and 32 spectator seats occupy the 10.27 m forward zone. A 1.4 m approach cross route and a 2.4 m spectator cross route stay clear of those fixtures.

The equipment rectangle is a reservation envelope, **not a solid 25.53 m collider**. The approach and lane require walkable floor surfaces; gutters, pin machinery and ball returns require separate appropriate shapes. No support column may intrude into the playing/approach envelope. The earlier catalog building labelled Bowling Alley measures only 24.04112 × 15.979545 m in plan; its name does not prove that this eight-lane installation fits or operates inside it.

### Arcade and karaoke fit

The arcade occupies 27.2 × 16.6 m. The 12 upright cabinets form two six-machine rows, while the racing and cooperative units use four separately dimensioned positions each. A 2.4 m central cross, a 2.4 m entrance spine and the secondary machine aisles keep the interactive faces reachable. Repeated cabinets share source geometry and textures while retaining distinct station and session IDs.

Karaoke uses two columns of three rooms around the 2.8 m central corridor. Four rooms measure 12 × 6.4 m and two measure 12 × 6.6 m. Every room has a 1.4 m paired door, eight sofa places, a clear approach to the two-microphone performance area and a wall display. These are six fixed operating rooms, not generic shells reserved for future programming.

The ground WC has four cubicles, including one mobility-size cubicle, two wash positions and a care bench. Its internal partitions and doors must leave the planned clear interior; the cubicle envelopes are not solid collision boxes. Staff and service rooms contain explicit stock racks, a four-person staff table, comms/electrical cabinets, receiving shelves, cleaning equipment and refuse sorting.

## Cinema floor, vertical routes and doors

Each cinema uses the **26.2 m room dimension for screen-to-rear depth**. Two rooms are 17.8 m wide and two 17.6 m wide. The screens face the long dimension, avoiding the shallow, excessively wide bowl that would result from using the room the other way around.

Each auditorium has a centred 8 × 4.5 m screen and ten seat rows at **1.6 m pitch**. A seat uses a 0.70 × 0.85 m planning envelope, leaving 0.75 m between row envelopes. Each ordinary row has two seven-seat banks around a 1.8 m central aisle. The first row replaces two seats at each outside end with two 1.4 × 1.5 m mobility places. Thus `10 × 14 − 4 = 136` fixed seats plus two mobility places per screen. Adjacent companion seats are included in the fixed-seat total.

Seating tiers rise 0.15 m per row, ending at local Y 6.85. Flat **1.6 m perimeter circulation remains at Y 5.5**, connecting both acoustic exit doors, the front mobility places and the rear cross passage. The stepped central and side seat aisles start from the flat front passage. This avoids assigning a door to a raised rear tier without a valid approach. Both cinema doors have a 1.6 m clear opening; one connects to the 4 m central spine, the other to a 3 m outer corridor. The middle and rear cross corridors connect both sides to the two cores.

Each 2 m stair has two flights, each with 16 risers of 0.171875 m, 15 treads of 0.30 m and a 2.2 m intermediate landing. The total rise is 5.5 m. Each lift reserves a 2.4 × 4 m shaft envelope and a 2 × 2.4 m clear car, with a 1.2 m door. The two floor plans display the **same two stair and two lift assemblies**; `sharedPhysicalInstanceId` prevents counting the floor overlays as extra physical stairs or shafts. The lift car, shaft walls and interlocked doors remain separate runtime collision bodies.

Every door has a stable ID, exact threshold, clear width, connected-space IDs and intended opening behavior. Automatic entrances need obstacle reversal and a safe manual release. Occupied-side exits must remain usable during playback, a kiosk session or a reconnect. Static door metadata does not constitute a tested native door leaf, animation or collider.

## Garden Row and Park Row floor plans

Both rows use a **16 + 8 + 8 m frontage rhythm**. A 3.8 m deep covered public veranda faces the mall, the occupied unit zone is 12 m deep and the rear service corridor has 3.6 m clear depth. The front and rear continuous reserved walking routes are 2.8 m and 2.4 m wide respectively. Shop-front paired sliding doors provide 2 m clear access. All units have a rear service connection and their own fixed transaction/service target.

| Unit | Fixed tenant | Complete authored fit-out |
|---|---|---|
| NC01 | Mesa Verde Kitchen | 32-seat dining room; two service counters; cooking/extraction; prep/wash line; cold and dry stock; customer WC; rear kitchen and stock doors |
| NC02 | Everyday Market | Stocked produce/pantry wall displays; checkout; workbench and stock room |
| NC03 | Paper & Play | Stocked stationery, books and tabletop goods; checkout; preparation bench and stock room |
| SC01 | Patio Taqueria | 32-seat dining room; two service counters; cooking/extraction; prep/wash line; cold and dry stock; customer WC; rear kitchen and stock doors |
| SC02 | Coastal Outfitters | Stocked outdoor apparel and picnic goods; checkout; preparation bench and stock room |
| SC03 | Parcel & Print | Customer parcel/print counter; stocked packing displays; printers/packing workbench and supplies room |

The two 16 m units have separate dining, kitchen, customer WC and stock rooms. The four 8 m units each have an occupied customer floor and a separate work/stock room. No public unit is an empty box behind signage, and none of these tenants rotates. GW10 remains the retained ground-floor bicycle service and UW04 the retained upper alterations unit; these additions do not reassign them.

## Offline validation and its limits

The generated plan passes the following targeted checks:

- Unique IDs for all 576 records across the planning collections.
- All 55 floor zones are contained within their assigned floors and have no overlapping peer-room rectangles.
- All 257 fixture groups fit their assigned spaces; floor fixtures do not overlap. Elevated projectors/displays and stair/lift overlays are explicitly distinguished.
- All 125 reserved route segments avoid the floor fixture envelopes.
- Exact planar subdivision verifies that each route ribbon lies within a declared clear floor zone or an appropriately wide door/opening aperture. It checks wall crossings as well as fixture clearance.
- All 84 doors/openings lie on the relevant room boundary and their stated widths fit both connected rooms.
- Every required public space is connected to a public exterior port through the door graph and the two public levels are joined by both stairs and both lifts.
- The fixed program counts, manufacturer bowling bounding fit and separation of the three proposed footprints from the retained core and reserved garage pass.

The geometry comparison uses the frozen design envelopes, not every item or collider in the original landscaped source asset. Exact source-prop relocation and site access remain the parent coordinated plan's responsibility. The offline receipt is bound to the JSON hash in the milestone handoff.

The source PR includes a read-only validator. From the repository root, run:

```sh
python3 scripts/planning/check_mall_buildings.py --self-test --output docs/world-builder/mall-main-plan/buildings-validation.json
python3 scripts/planning/check_mall_retail.py --self-test --output docs/world-builder/mall-main-plan/retail-validation.json
```

These commands read the current JSON and registered catalog metadata; they do not regenerate or repair the design. The building validator adds current catalog binding, individual cinema seat-instance/tier checks, shared core identity and stair/lift dimensions. Its five negative controls deliberately block an arrival, narrow a door, disconnect the upper floor, overlap rooms and remove a seat. The retail validator independently preserves the 20 equipped units and checks all 26 infills, measured resource rotations, connected customer circulation, the GE02 source pilot, the nine seated-table groups and four hollow fitting rooms. Its six negative controls verify that those failures are rejected. Receipts bind the plan and validator hashes and keep native/staging acceptance false.

The plans do **not** claim building-code approval, structural certification, a native navigation/capsule pass, accessible-building certification, functioning gameplay, approved performance or verified staging delivery. The four cinema loops, eight bowling sessions, twenty arcade sessions, six karaoke sessions and six new retail services each have an explicit implementation/acceptance contract. A building name or static render does not satisfy these contracts.

Future acceptance must bind the installed world revision, asset and collision hashes, native build, content manifest and exact staging deployment. It must include usable doors; continuous public routes; functioning activities; two-player state, save/reconnect and contention; measured phone performance; actual engine captures; and verified delivery into the same shared San Diego–Baja world. Shared fixture or collision changes invalidate affected passes until they are rechecked. These new plans do not alter the original mall's previously registered status or close the separate native gate on the 8 m derivative.
