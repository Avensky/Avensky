# Main mall parking — coordinated authored plan v1

**The required plan contains 234 numbered parking bays across three public levels: 78 on ground, 78 on the upper mall deck and 78 in B1.** Each level includes 74 standard bays and four accessible bays with separate side aisles. B2 remains outside the required program. This freezes the authored game geometry and connection contract; native driving, public routes, multiplayer, performance and staging acceptance remain open.

The dimensioned primitives and stable IDs are in [parking.json](parking.json). All coordinates are metres in the original licensed mall source frame: +X is regional east, +Z is regional south, and Y is up; source ground is Y=0. **NORTH/N and SOUTH/S in established parking IDs are legacy aliases for source +Z and −Z, respectively. They are not geographic compass directions.** The coordinated source audit establishes the direct-origin transform `world=[1138+x*1.000000007142755, 6.81596+y, 828+z]`, with no bounds-centering or base offset. The following apron/ramp north/south shorthand preserves those legacy source aliases.

## Fixed envelope and public program

The garage retains the reserved footprint **X64…128, Z−48…48**, a 64 × 96 m envelope. The three levels are:

| Stable floor ID | Public level | Surface elevation | Bays | Accessible bays | Required connections |
| --- | --- | ---: | ---: | ---: | --- |
| PK-B1 | First basement | −3.2 m | 78 | 4 | Two stairs, two lifts, ramp to ground |
| PK-G | Ground arrival parking | 0 m | 78 | 4 | North vehicle threshold, grade mall route, two stairs, two lifts, both ramps |
| PK-U1 | Upper mall parking | +5.5 m | 78 | 4 | Upper mall bridge, two stairs, two lifts, ramp to ground |
| PK-B2 | Optional future basement | −6.4 m | Excluded | Excluded | Not designed or required in this freeze |

The capacity is counted from individual stall records. It is not an estimate from the garage footprint. No unfinished level is designated private to remove it from acceptance.

### Bays, aisles and pedestrian space

The parking field has two double-loaded modules. Module A occupies X70…88; module B occupies X91.6…109.6. Each vehicle aisle is **7.2 m** wide. Standard stalls are **2.7 × 5.4 m**. Four accessible stalls per level are **3.6 × 5.4 m**, each with a separate **1.8 m** side aisle; these are authored accessibility targets, not a building-code approval.

A 3.6 m strip separates the modules. It contains a **2.0 m protected pedestrian path**, X89.2…91.2, and a separate column strip. Widening this strip prevented the column envelopes from narrowing the public walk. The west main core removes six ordinary bays from the initial regular grid. Accessible side aisles replace four additional ordinary bays per level, producing the final 78.

The central public crossing is Z−2.7…2.7. Additional accessible crossings at Z±3.6 connect the side aisles to the protected spine. These remain explicit, low-speed pedestrian/vehicle crossings: stop/yield markings and sightlines are required in implementation. A claim that all pedestrian and vehicle routes are fully segregated would be incorrect. Bays open into low-speed parking aisles; the protected route begins at the marked crossings and spines.

The main core is X64…74.8, Z−10.8…10.8. A second stair core is X64…70, Z34…44.4, connected by the west protected walk. The main core contains two lift shafts, each with a target 1.8 × 2.2 m clear cabin and 1.1 m door, and a two-flight stair. Both stairs have 1.6 m clear flights and 1.8 m landings. B1-to-ground uses 20 risers at 0.16 m; ground-to-upper uses 32 risers at 0.171875 m. The 0.29 m tread and 7.95 m long upper stair envelope are dimensioned, including landings. Actual avatar traversal and lift/door authority remain runtime checks.

## Ramps and section

Both ramps occupy **X112…124, Z−32…32**. They are stacked inside one continuous east-side opening. Each has a **64 m horizontal run**, 12 m eased transitions at each end and a 40 m constant-grade middle. Each ramp provides 11 m clear pavement: two 4.5 m lanes, a 0.5 m centre separation and 0.75 m edge margins. Right-hand lane centre lines are X115.5 and X120.5.

| Ramp | South end | North end | Rise | Maximum grade | Average grade |
| --- | ---: | ---: | ---: | ---: | ---: |
| PK-RAMP-B1-G | −3.2 m | 0 m | 3.2 m | 6.153846% | 5.000000% |
| PK-RAMP-G-U1 | 0 m | +5.5 m | 5.5 m | 10.576923% | 8.593750% |

Grade increases linearly from zero during the first 12 m, stays constant for 40 m and decreases linearly to zero during the last 12 m. Height is therefore continuous and piecewise quadratic; the landings meet each end at zero grade. The effective grade integration length is 52 m, so the upper maximum grade is 5.5/52. This is a complete section, not a 5.5 m rise drawn onto the old 4 m generator's ramp.

The section at X118 is:

| Source Z | Lower surface Y | Upper surface Y | Clear gap after 0.35 m ramp depth and 0.25 m service reserve |
| ---: | ---: | ---: | ---: |
| −32 | −3.200000 | 0.000000 | 2.600000 m |
| −20 | −2.830769 | 0.634615 | 2.865385 m |
| 0 | −1.600000 | 2.750000 | 3.750000 m |
| +20 | −0.369231 | 4.865385 | 4.634615 m |
| +32 | 0.000000 | 5.500000 | 4.900000 m |

**No horizontal intermediate slab may cross X112…124, Z−32…32.** The floor records have explicit openings there. The parking decks sit west of this corridor, and the north/south turn pads meet only the correct-height ramp ends. Upper-deck south and B1 north openings have barriers because the ramp endpoints there belong to another level. Ramp-side guards follow the ramp profile, and each floor also guards its opening edges. Lift and upper stair openings are explicit.

B1 parking has 3.2 m floor-to-floor height. Subtracting the 0.35 m ground slab and 0.25 m reserved services gives **2.6 m minimum target headroom**. No later beam, sign, light, duct, collision box or original terrain plane may intrude into that clearance envelope. Excavation must extend through the first-basement slab and preserve authored support before the native world is loaded. Structural reinforcement, service installation and real construction compliance are not established by this game plan.

## Vehicle basis and the admission gate

The plan uses the current repository's [vehicle configurations](../../../avenlab-server/src/vehicle_setup.rs) and decoded installed low-detail geometry from [fleetSeeds.json](../../../frontend/src/vehicles/fleetSeeds.json). Only measurements and source hashes are recorded; no mesh bytes are copied into the planning files.

| Vehicle reference | Installed seed width × length | Server collider length | Server wheelbase | Planning treatment |
| --- | --- | ---: | ---: | --- |
| BRZ | 2.024 × 4.334 m | 4.240 m | 2.6000 m | Stock candidate for native ramp pilot |
| Supra | 2.025 × 4.477 m | 4.400 m | 2.4660 m | Stock candidate |
| Camaro | 2.013 × 4.635 m | 4.700 m | 2.8100 m | Stock candidate |
| CX-30 | 2.092 × 4.277 m | 4.330 m | 2.6189 m | Stock candidate |
| Fortuner | 1.845 × 4.752 m | 4.796 m | 2.7500 m | Stock candidate |
| Land Cruiser | 2.024 × 4.866 m | 4.928 m | 2.8530 m | SUV envelope reference |
| Sierra | 2.411 × 5.817 m | 5.868 m | 3.7088 m | Surface oversize parking/drop-off |

The authored admission envelope is **2.2 m width, 5.1 m length and 2.2 m height**, with a 2.853 m maximum reference wheelbase, a 1.2 m rear overhang and 3.9 m distance from the rear axle to the front envelope. The standard stall leaves 0.50 m total lateral and 0.30 m total longitudinal space around that envelope. The minimum rear-axle radius used by the authored turn routes is 5.0 m; the measured stock candidates' nominal bicycle radii are below 4.5 m. This is an offline kinematic comparison, not proof of tyre/steering response in Rapier.

The [tuning validator](../../../avenlab-server/src/vehicle_tuning.rs) rejects configurations below 0.05 m nominal chassis clearance. The parking check uses that conservative lower bound for static profile contact. It does not claim to have measured the BRZ's current ride height: that calculation delegates to the pinned public physics dependency. The seed mesh is the installed fallback geometry; high-detail variants, actual chassis registration, mirrors, luggage, vehicle modifications, trailers, suspension movement and dynamic loads require their own admission checks.

Sierra's measured width and length exceed the gate. It must receive a usable surface route; forcing it through the garage is not part of this program. Gate signage/decision occurs before committing to the ramp so oversize traffic can continue forward to the surface loop and drop-off.

## Exact site interfaces

| Interface ID | Source-local point | Contract |
| --- | --- | --- |
| PK-PORT-NORTH-VEHICLE | [120, 0, 48] | 12 m opening, X114…126; incoming lane X117.75, outgoing lane X122.25 |
| PK-PORT-OVERSIZE-DECISION | [120, 0, 60] | Surface loop/drop-off decision before garage gate; external site owner supplies the bypass |
| PK-PORT-GRADE-LOBBY | [64, 0, 0] | 2.4 m public lobby entrance; ground walking connection to real source entrances |
| PK-PORT-UPPER-BRIDGE | [64, 5.5, 0] | 3.0 m bridge interface approaching a 2.4 m lobby entrance |

The north arrival apron, X110…128 and Z48…60, belongs to the coordinated site plan. It is outside the garage building footprint. Opposing transverse circulation uses separate Z42 and Z38 routes. The final entry curve was moved north inside the apron after the swept-envelope check detected its original 34 mm stall-corner intrusion; the fix preserved the stalls, aisle width and footprint.

The upper bridge and grade route must **turn around the source mall's east-centre toilet block**. The garage's Z0 lobby port is not permission to pass straight through the source toilet wall. The coordinated plan owns the dogleg to the measured end-gallery arrival and the ground connections to existing public entries. B1 has an internal lobby only; it has no fictional exterior doorway through its retaining wall.

## Static receipt and remaining acceptance

Run:

```bash
python3 scripts/planning/check_mall_parking.py --self-test --output parking-static-receipt.json
```

The validator hashes the exact plan and verifies the recorded source-file hashes. It checks required elevations and capacity, globally unique IDs, stall/column/core/opening separation, accessible side aisles, pedestrian clear widths, stair rise/landing geometry, ramp profile/grade integration, wrong-level end guards and slab openings.

It also samples the full **5.1 × 2.2 m body envelope** on 16 approach, turn-pad and ramp-landing routes: 1,769 poses, with at most 0.15 m between polygon-edge samples. Both directions of both ramp profiles are checked at 0.1 m stations with 52 longitudinal body samples: 3,204 axle poses. At this plan revision the static check passes, with:

- 2.600000 m minimum clear space between the stacked ramps after structure and services;
- 0.396063 m minimum quasi-static roof reserve for the 2.2 m height envelope;
- 0.028560 m minimum quasi-static belly reserve when starting from the conservative 0.05 m nominal-clearance bound;
- four detected negative controls: a column moved into a public crossing, overlapping stalls, a legacy 4 m upper endpoint and a missing basement ramp opening.

These checks establish a feasible authored plan and expose obvious clashes. They do not prove a reverse-parking manoeuvre in every occupied bay, dynamic suspension clearance, simultaneous two-way traffic, lift code, source mall collision, the basement excavation, platform transitions or native avatar step climbing. Those are still required staging routes. Do not present the static illustrations as engine captures.

The plan is bound to repository base `f786ff72879b2acc134aae3755ae703cfd0e4f34`, the existing `binational_practice` map, source object `south-bay-plaza-bonita-mall`, asset `shopping-mall-galleria`, and source SHA-256 `257e486746d10a72880b3a0d4a4609a52279161eb7c18b2bb3f0f25f9c8f7a4b`. Collision, native and deployed acceptance revisions are deliberately null. A shared-kit, vehicle or relevant source change invalidates this receipt until rechecked.

The existing [parking structure generator](../../../frontend/src/worldBuilder/generation/parkingStructure.ts) and [parking helper](../../../frontend/src/worldBuilder/generation/passParking.ts) remain intact. Their 4 m floor parameter is a helper assumption, not an engine height limit. Likewise, these plan primitives and the 234 stall records do not establish an active collider count or resident memory budget. The implementation must generate reusable shared geometry, admit only needed sectors into the same world, and measure the resulting native payload and performance. No budget or placement cap was increased for this plan.

## External arrival, oversize parking and drop-off

The coordinated [site-drive.json](site-drive.json) completes the external connection with explicit line/arc primitives, sampled paths and pavement polygons. Its [separate validator](../../../scripts/planning/check_mall_site_drive.py) checks the body sweep and the garage entry/exit tangents. Use those surface polygons in the viewer and implementation; a constant-width stroke would lose the corner flares and clipped garage-side curb.

There are **eight additional surface bays**, each 4 × 8 m, at X70…102 and Z80…88. Their 8 m-radius circulation loop returns forward to the perimeter, so a long vehicle does not reach a reversing-only dead end. The protected X58 mall walking spine remains outside that turning envelope. The garage entry decision has a separate 7.25 m-radius forward bypass before the 2.2 m height gate. An oversize car can continue to the surface bays.

Two 6 × 10 m drop-off bays occupy X112…118, at Z110…120 and Z128…138. They connect independently to the X124 through pocket; each entry and exit is checked with a 6.5 × 2.6 m vehicle stationary in the other bay. The protected footway is X109. The short boarding spurs intentionally meet the moving car's final approach envelope, so boarding/alighting is released after that bay's vehicle stops and holds. These spurs are not described as continuously protected sidewalks.

The shared perimeter retains centre lines at X±132 and Z−158/+178, with 12 m-radius corners. The sampled oversize vehicle required 8.5 m corner paving, tapering to the 8 m straights over 6 m; its original front-corner envelope extended 0.127 m beyond a uniform 8 m curve. The east incoming left turn uses a 25 m radius to retain approximately 0.210 m of static body clearance from the garage wall. The larger radius was chosen after testing the actual turn rather than adding an unproven radius label to a sharp corner.

Both regional road tie-ins reach level source Y0 before their fillets. The revised west/east maximum grades are 5.338226% and 6.075479%. The west pedestrian approach uses its independently measured support at world [963, 5.987787621922937, 835], source [−175, −0.8281723780770625, 7], and reaches the flat crossing after 29 m. Its grade is 5.35456%. This preserves the road's measured crossfall rather than reusing the road-centre height for the footway.

The exterior static receipt covers 24 driven routes, 5,050 sampled poses and 52 explicit pavement patches. It checks all five building envelopes, landscape areas, occupied surface stalls, the two independently occupied drop-off positions, marked pedestrian/boarding conflicts and broadened intersection envelopes against the exact current world object register. Source tie-in art/collision splices, traffic priority, parking manoeuvres, boarding state and native movement remain required staging checks. The separate exterior receipt binds its exact JSON hash and source inputs; it does not upgrade the garage or world to native acceptance.
