# Regional Drive and older worlds

## Drive the coast

Choose **Generate → Regional Drive** and create a separate project. Select **Apply & Test Drive**, open the full map and press **Trails**. Each press selects the next destination. On a controller, move down from the lower edge of the map to focus the control. The same destination appears on the dashboard. Gold lines trace the unpaved loop. Each name appears near its midpoint when navigation is idle.

Turn east from Exchange Avenue onto **Bluff Dirt Trail**. Follow the ridge to **Shoreline Drive**, round the bay and return through **Sand Dunes**. Both mouths meet the pavement. The main 7.14 km timed tour stays on the road. The coastal detour is optional. Its three eight-metre strips provide their own ground contact. The water reaches the runway and downtown banks at the harbor water level. It has no solid driving surface.

In the editor, a trail is a solid dirt or sand grid with three columns and the trail flag. Generic terrain stays off GPS. When the middle segment closes, its stop drops from the list. A selected stop can show **NO ROUTE** until a path is available. Check that rerouting respects the closed segment and that clearing GPS restores the map.

## Upgrade a saved world

Open an older draft and choose **Connect → Road Rails → Rebuild Rails**. Check the panel count and any piece-limit warning. One undo restores the previous layout. The operation recognizes generated bridge edges on Coastal District, Harbor Overlook parapets and grades, and parking deck edges. It also removes duplicate Regional Drive rails when the measured viaduct already supplies matching panels. It skips locked objects, unknown walls and custom models. Inspect any hand-edited edge before saving. Repeat the command to confirm there are no further changes.

New stock layouts already use fitted runs. Test a panel at deck level and on a slope. After impact, the missing section should be passable, the next panel should remain solid and the road should still support the car. Repeat with a second client and after reconnecting. Open the parking return on each floor and drive the exit.

Existing projects retain their alignments. Shared rendering adds details to compatible buildings, garages, bridge girders, piers and tunnel linings, with wind animation and distance-based trees. It leaves the personal garage and custom structures intact. Generating a new Regional Drive adds Sound Viaduct, the two extra garages and the coastal loop. Grouped paint and continuous rail runs keep the project below 2,048 objects. Joined runs stop at gaps and limit lateral and vertical deviation to 32 cm and 6.5 cm. Panel collision and damage still use the fitted run.

## Survey a new link

Place Auto Road pins 48–384 m apart. Review the sections and peak grade before applying. The survey compares direct lines, contour bends and eligible switchbacks. It can fit a tunnel under a ridge, cross a dry hollow by viaduct or bridge open water where it has landings. Grades above 12% and unsupported water spans over 96 m need another alignment or a manually authored crossing. Test both directions after moving either junction.

## Reproduce the checks

From the frontend directory run the serial test list in the World Builder placement workflow. From the repository root run the following with Node 24 and frontend dependencies installed.

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml terrain_grid_matches
cargo test --locked --manifest-path avenlab-server/Cargo.toml parking_spiral_regional -- --ignored
```

The server fixture applies the exported project, sweeps a car envelope both ways, checks wheel support every half metre and checks 192 return bays. Separate probes check the material beneath the wheels on the coastal loop. These checks leave high-speed suspension, live multiplayer impacts, weather transitions and phone performance for a driving session.

## Alpine forest rendering check

At seed 41 in `/previews/alpine-forest.html`, 844 × 390 Chromium with SwiftShader, the adaptive view had 789 pines and 91 rocks. Across 48 enabled samples the old scenery used 45,682 triangles and three draw calls. The new scenery used 46,406 triangles and three draw calls. Median frame time changed from 24.6 to 22.2 ms and p95 worsened from 60.9 to 96.2 ms on the shared software renderer. Repeat on a phone before increasing density. The optional installed tree models were outside this preview. In driving mode, each family in a grove has up to eight close models, entering within 46 m and retained to 55 m. Purchased model and texture files stay private.
