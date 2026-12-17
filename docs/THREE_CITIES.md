# Driving Three Cities

From **Explore → Sandbox**, select **Three Cities · Downtown, West Ridge & Eastbank**, choose **Continue**, and select a vehicle. Solo Sandbox starts in the eastbound lane beside West Ridge’s Library Square. The connecting road from West Ridge reaches the outer viaduct, Downtown and Eastbank. In a shared world, the red team starts at Library Square and the blue team starts beside Eastbank’s Works Plaza.

![Three Cities regional driving map showing the outer viaduct, bridges and tunnel, the driver spawns, and enlarged plans for both Downtown shopping courts and the Eastbank garage entrance](images/three-cities-playtest-map.webp)

## Take a service run

![Eastbank streets and building footprints, with four service routes, three bus stops, the Freight Street signals, the refinery and the entrance to underground parking](images/eastbank-service-map.png)

Open **Actions (Shift+C) → Map → Routes**, or **Cockpit → Navigation → Routes**. The route list shows the intended vehicle. Choose a run to see its stops and get directions to the first one. The expanded map displays the whole run. At each marked stop, slow to less than 1 m/s within 3.5 m horizontally and 3 m vertically of the lane marker. The GPS advances to the next stop. At the final stop, the map and cockpit show **Route Complete** and turn guidance ends.

| Route | Intended vehicle | Stops in driving order |
|---|---|---|
| Local deliveries | Delivery truck | Freight Street warehouse → Works Plaza deliveries |
| Refinery fuel run | Oil tanker | Foundry refinery → Railway Avenue fuel depot |
| Port container haul | Volvo tractor with container trailer | Container quay north gate on Eastbank Boulevard → Freight Street warehouse |
| Eastbank Crosstown | Bus | Dock Street → Works Plaza → Harbor Street |

The tanker and container routes use wide turns through the industrial grid. At the container quay, the marked stop sits in the eastbound lane. A dropped curb and paved apron lead from the boulevard into the forklift yard. The bus timetable gives player drivers quarter-hour departures and planned stop times of 0, 2 and 4 minutes after departure. Passenger AI and resource transfers are separate gameplay systems.

## Drive the shopping and service districts

Open **Map → Places** or the cockpit navigation screen to route to a public entrance. Start at **West Ridge Precinct**, follow GPS to **North Market Galleria** in Downtown, then drive to **Eastbank Bus Depot**. This crosses all three districts. Both malls have marked parking, a separate apparel storefront and a return to the street. Across the eight civic and commercial plazas there are 112 marked spaces, in addition to the underground P1 garage.

| District | Destinations in Places |
|---|---|
| West Ridge | West Ridge Precinct |
| Downtown | North Market Galleria, North Market Outfitters, West Arcade Hall, Arcade Apparel |
| Eastbank | Eastbank Port Police, Eastbank Cab Dispatch, Eastbank Bus Depot, Freight Street Distribution, Foundry Refinery, Quality Fuels, Foundry Auto Repair, Eastbank Performance |

The Eastbank and West Ridge viaduct approaches have lane markings and fitted shoulder rails. At the curved district entries, the sidewalk follows the road ribbon. At signalized intersections, look for opposing phases and an all-red clearance interval. In rain, exposed streets show patchy wet asphalt, with water collecting along the edges of the road.

![Street-height view of North Market after rain, showing patchy wet asphalt, centre lines, storefronts and a curbside tree](images/north-market-rain-playtest.webp)

This fixed-camera, street-level WebGL capture uses test lighting on wet pavement. The bookstore, brick Market Row exterior and neighborhood shade tree come from the installed American Cities artwork.

## Landmarks on the drive

- **Freight Street × Eastbank Boulevard.** Four signal heads control the visual indications for the two approaches. Opposing directions share 22 seconds of green, four seconds of amber and two seconds of all-red before cross traffic moves to green.
- **West Ridge and Eastbank.** The fountain garden is in West Ridge. A second fountain marks Works Plaza in Eastbank. Three Cities uses the foggy-day sky preset. Look for the outdoor streetlamps to brighten as a dense weather front passes. Nearby fixtures cast light onto the scene, with a two-light budget across the map. Maple, birch, beech, sycamore, oak and pine now line the districts. Nearby trees use the available animated rigs, with a separate middle distance for wind-responsive canopy meshes.
- **Works Plaza underground garage.** Follow Eastbank Boulevard east from Works Plaza, turn north onto Assembly Street, then turn east into P1. The 42 m ramp descends to a floor at −5.94 m with 48 marked spaces. In the editor, find the garage under **C3-D2 → Works Plaza · underground parking P1**.
- **Regional connections.** The ridge tunnel, Bay Bridge and North Gate underpass connect to the outer viaduct. The regional driving map shows both district connections. Its insets locate the Downtown shopping courts and the Eastbank garage ramp.

## Building directory, food and parking

Open **Explore → World Editor**, select **Three Cities**, then open **Building Directory** in the World panel. Search by name, address, use, district or parking requirement. Select an entry to frame it. **Housing** shows West Ridge homes. **Player properties** also includes Library Square Studios and Eastbank Workshop. A property with a built assignment offers **Frame assigned bay**. **Street food** lists the five outdoor carts separately from the buildings.

The [complete directory](three-cities-building-directory.csv) lists all 779 buildings, 16 facilities and five outdoor food pitches, with each site's stable placement ID, location, assigned use and parking needs. Sites served by an existing public parking court list its name and marked capacity. Rows with a built underground bay also identify the garage entrance and individual bay. The use source distinguishes the imported design's catalog use from a use assigned for this world. A parking requirement describes the intended use of a site. The assigned-garage and bay columns record physical spaces on the map.

| Location | Installed facilities |
| --- | --- |
| West Ridge | All 54 residences have their own marked underground bay. The catalog explicitly identifies 23 houses and 15 apartment buildings. Eight Willow Court and eight Garden Row placements are designated as housing. Library Square Studios also has an underground bay. Ash Street P1 and Magnolia Street P1 use existing alley entrances. Nine surface visitor lots have four marked spaces each, including a wider bay with an access aisle. |
| Eastbank | The player-business site Eastbank Workshop uses a marked bay inside the existing Works Plaza P1. |
| Downtown and the neighborhoods | Harbor Exchange Bank and the municipal courthouse use office buildings. West Ridge Savings, Eastbank Credit Union and Eastbank Court Services provide neighborhood branches. The directory lists 39 restaurants, 102 cafés and five outdoor food carts. |

Examples to search include **Avensky Municipal Courthouse** (B4-4-08), **Harbor Exchange Bank** (B4-5-03), and **Works Plaza Hot Dogs** (C3-C2). Player-property designations allocate space on the map. Account ownership, leases and access permissions are separate gameplay systems.

## Buildings, scene kits and detail

The American Cities catalog supplies 768 individual building placements across 33 designs. North Market Galleria and West Arcade Hall are separately authored, closed buildings with their own damage IDs. Each placement has its own damage ID and a collision envelope for its floor, exterior walls and roof. The Three Cities catalog contains 37 building designs and nine equipment and fixture designs. To move a building, open **Explore → World Editor**, select Three Cities, enter its district and block, and select the placement. The detailed models for all 37 designs matched the catalog’s SHA-256 hashes. Four exterior views of each model revealed no entire side lost to backface culling. The pack’s separate wall survey hit geometry along 45,050 of 45,076 sampled directions. The Arcade, Comedy Club and Flatiron had localized misses, including a few at street level on Flatiron’s negative-X side. Inspect that frontage when opening a new alley beside it.

All 16 detached Suburbs and Industrial designs also have a measured four-side survey. Seven of them include repairs to original openings, such as the 179 m² party wall at Industrial Freight Court. The survey reported zero residual openings above its 0.04 m² reporting threshold across the 64 elevations. Fracture behavior and exposed interiors need a separate destruction test.

To use the original textured Three Cities models on this device, choose **Load detailed city models** at map selection. Pick the prepared American Cities ZIP or its extracted, registered GLBs using the regular file picker. You can load subsets in multiple passes. If the ZIP was installed before tree support arrived, select it again or select its four tree GLBs. When a staged species is unavailable, local birch slots can use the pack’s wind-animated birch, and other broadleaf slots can use the Suburbs neighborhood shade tree with weather-driven sway. The bundled exterior models support driving and editing before that import. Detailed refinery, ship and exterior prop models use the staging scenery catalog. Distant placements and builds without those staged models use simplified geometry and preserve the detailed asset IDs.

With **View distance → Auto**, skyline buildings extend to 4 km on desktop and 1.6 km on coarse-pointer devices. A lighter exterior represents each design at long range. The middle level can load independently, and nearby buildings can request the original geometry. Imported originals supply cached facade images for later drives on the same device. Without those files, the renderer uses the bundled exteriors. Street equipment and foliage keep separate distance budgets.

In the editor, open **Build → Scene Kits**. Choose one of the 19 presets, set the anchor with **Pick on plan** or enter X/Y/Z and rotation, then select **Preview on plan → Place scene**. The preview shows the footprint and piece count. For a rooftop, enter the roof deck’s elevation as Y. Inside a building group, **Add to building** places the members in that group. Each member remains individually editable.

Use **Copy from this map** in the Scene selector to reuse an eligible group from the current map. Preview the new site, then choose **Place copy**. The copy retains the relative arrangement, dimensions and per-prop edits. Its objects have independent IDs. One Undo removes the entire placement. Presets include a fountain garden, beach camp, skate park, apartment alley, commercial rooftop, container dock and ship berth, refinery, fuel depot, vehicle yards, subway forecourt and bus stop.

The authored district streets include curved sidewalk strips that follow the road edge. In plan view, align a shelter’s long side with the curb and leave clearance through the bend and across driveway entrances. The preset rotates the arrangement as a unit. Changing the placement angle and previewing it lets you fit each frontage.

## Municipal Racing Viaduct

![Driving map with the inner municipal racing circuit, Downtown express crossing, three surface approaches and Eastbank industrial stops](images/three-cities-municipal-viaduct.webp)

The 4.21 km municipal circuit follows the inside of the existing regional viaduct. Two lanes run in each direction. The 1.34 km Downtown Cross-City Express connects its east and west junctions above Main Street. Including the three approach roads, the network adds about 6.90 km of roadway. The banked bends have concrete edge barriers and road markings. Rain changes the asphalt grip on the driving surface.

For a timed lap, tap the flag on the HUD minimap or choose **Circuit** on the expanded map. Drive forward across the checkered start line on the eastern arc and follow the seven remaining sector lines back to the finish. Timing continues with the map folded. The display shows the next gate, last lap and session best. Taking the Downtown express crossing skips gates and invalidates that attempt.

| Approach | Street entrance |
| --- | --- |
| West Ridge | Willow Promenade at Ridge Street. This is the steepest climb, reaching a 21.8% grade. |
| Downtown Gardens | Gardens Approach at the southern end of Downtown. |
| Eastbank | Shipyard Promenade at Dock Street. Eastbank Boulevard, Railway Avenue, Freight Street, Harbor Street and Foundry Crescent lead to industrial frontages. |

Choose **Cross-city industry deliveries** in the driving map for the 17-stop run. It starts at Downtown Freight Yard and takes the viaduct to Eastbank Container Quay. Each industry can also be selected independently in the HUD or cockpit.

For the underground drive, leave the viaduct at West Ridge and select **Ridge Tunnel · Downtown portal**. From Downtown Gardens, select **Ridge Tunnel · West Ridge portal** for the reverse trip. The existing 137 m bore has continuous pavement, a vault, rock cover and two open portals. The new Downtown express crossing is elevated.

In the World Builder prop palette, search **viaduct**, **tunnel opening**, or **curved bridge 12m**. The version picker distinguishes pieces that share source art from alternatives with different geometry. The same searchable records are available as JSON through `node scripts/world-prop-catalog.mjs "tunnel opening"`. Rankings use the available asset, collider, driving-surface and level-of-detail evidence. Measured module dimensions help determine which pieces fit a particular road.

## Verification

With Node 24 and the frontend dependencies installed, run these commands from the repository root.

```sh
node scripts/sync-world-builder-map.mjs --check --preserve-extras
node --test frontend/tests/three-cities-drive.test.mjs frontend/tests/three-cities-streaming.test.mjs frontend/tests/three-cities-shells.test.mjs frontend/tests/three-cities-detail-import.test.mjs frontend/tests/three-city-*.test.mjs
node --test frontend/tests/city-service-routes.test.mjs frontend/tests/city-street-signals.test.mjs frontend/tests/world-scene-kits.test.mjs frontend/tests/world-fixture-lighting.test.mjs
```

The driving test constructs Rapier colliders from the installed map and registered building envelopes. It samples both wheel tracks along 25 regional and district routes and all four service runs, the two district spawns, 16 destinations, the garage ramp and the lower parking deck. The route tests check stop progression and lane binding. The lighting and scene-kit tests cover phase transitions, clearances, weather response, original asset references and independent group copies. Test steering, braking, trailer handling and frame rate in a driven session.

With the Rust toolchain installed, run `cargo test --release --locked --manifest-path avenlab-server/Cargo.toml three_cities` to check selected road contacts and per-building damage IDs against the authoritative server loader. The World Builder placement workflow also exercises solo map selection and drives two BRZs at least 16 m from opposite district spawns in a shared world. For a local run, pass the staging-profile binary to the fixture.

```sh
cargo build --release --locked --manifest-path avenlab-server/Cargo.toml
AVENSKY_TEST_GAME_BIN="$PWD/avenlab-server/target/release/avenlab-server" node --test deploy/staging-access/three-cities-drive.test.mjs
```

Verify the directory with `node scripts/build-three-city-properties.mjs --check`. The residential ramp test runs two BRZs through the installed Ash Street and Magnolia Street geometry in opposite directions. Run `node --test deploy/staging-access/three-cities-basement-drive.test.mjs` with the same server binary.
