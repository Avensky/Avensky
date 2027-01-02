# Staging Open World

## Current shared-world review

The shared world uses Barrio Logan as its departure area. The private
regional installation loads its own geometry and leaves the compressed
editor scene out. An uploaded package, an active listener and a completed
local lap cannot establish that the selected world contains the reviewed
road sections. Keep [#730](https://github.com/Avensky/Avensky/issues/730)
open until both directions are checked through the normal garage.

The Point Loma client can add estimated relief and water to the confirmed
one-to-one frame. The visible horizon is cosmetic. Ground samples constrain
the blend and lower surfaces cap its height. This does not add driving
collision, buildings, road width, piers or the public underwater connection.

### Palm Avenue bus and truck practice

In **Garage → Vehicle → Utility**, choose the City Bus, Garbage Truck, Dry Van Semi,
Auto Transporter, Bucket Truck, Box Truck or Van. **Work pickups** adds three
stock trials on private staging. The Single Cab carries parcels, Baja Sprint
carries parts and Strand Rescue 08 restocks rescue kits. The Red Wrecker
and TRX Recovery remain inspection models. Select **Drive Out** to depart
from home in the shared San Diego–Baja world. Vehicles too large for the
garage start on the street in Logan.

Drive to Palm Avenue or, while stopped and alone on private staging, open
**Map → Test travel → Palm Avenue · Fleet start → Travel here**. This
moves the current vehicle. A second player disables test travel.

The run begins near 18th Street. Follow Palm west through 18th, 16th,
13th, 11th and 9th. Stop by the **green BUS** signs in the City Bus or
the **amber LOAD** signs in a work vehicle. Stay in the outside traffic
lane beside the bike lane. Hold still for three seconds with all four
tires grounded. The next street and count appear in the driving display.
Select **End** to resume free driving. **Phone → Travel & Recovery** lets
you start another run in either direction. Drive to its first stop.

The five stops in each direction are game placements on the full-scale
Palm West deck. Each completed bus stop changes the driver's visible practice
passengers to 4, 7, 5, 6 and finally 0. They occupy separate seats from
players. They have no independent street behavior and disappear when the
run ends. Truck work also stays local. No cargo, AVB or career progress changes.

In the City Bus customization view, check the driver, three seated passengers
and one standing passenger through the tinted windows. These are dressed
Vesper and Dorian variants. Seats stay empty until their assets are ready.
Use **Sit down** and **Stand up** to watch the front passenger take the
window seat or step out and catch the strap. The preview uses the same
movement as Free Drive and leaves player occupancy and practice runs alone.

### Riding another player's City Bus

In shared San Diego–Baja Free Drive, pull up alongside the bus within 7.5 m
of its center. Both vehicles need to be stationary, upright and supported
on the road with a clear path between them. Select **Board City Bus**.
The server parks your vehicle, and the camera follows your seat inside
the bus. Use **Stand up** to hold an aisle strap or **Sit down** to return
to your seat, even in motion. Once the server confirms your choice, the
first-person camera follows the 1.8-second movement. Choosing the opposite
pose partway through reverses the movement. Reduced motion switches poses
immediately. Drag to look around. When the driver stops,
**Return to vehicle** takes you back to your parked vehicle.

| Action | Keyboard | Controller |
| --- | --- | --- |
| Board, stand or sit | F | A / Cross |
| Return while stopped | G | B / Circle |
| Change camera | C or F6 | View |

The current two-vehicle limit permits one driver and one player passenger.
Drivers stay at the wheel. The rider moves between an assigned seat and
handhold. Boarding on foot, free walking along the aisle and stepping onto
a platform remain outside this trial.

For staging acceptance, record the room and surface revision, then repeat
both directions with an occupied departure lane, missed stop, interrupted
countdown and reconnect. The geometry, simulated telemetry and UI tests
do not verify live staging, multiplayer driving or phone performance.

### Logan trolley

Stop in the normal 3D Free Drive room and open **Phone → Travel & Recovery**.
Select **Send to Harbor North** or **Send to Barrio Logan** to dispatch the
shared trolley. In chase view, **Ride camera** follows the same trip from
outside or at the leading cab. **Return to car** releases the camera. Your
vehicle and character stay in place. Moving, closing Travel or leaving the
room ends the camera view.

The 500 m elevated section follows the straight part of the existing Blue
Line trace over surveyed terrain. The short-turn stops and rail deck are
game additions. A departure takes 50 seconds, then the server holds the
car for eight seconds before another player can send it back. Check late
join and competing requests with two drivers. The viaduct is visual only.

At close range the fitted 39T front car seats dressed Vesper and Dorian
variants beside the windows near the hinge. These local passengers appear
within 45 m and leave the scene beyond 60 m. Seats stay empty while assets
load or if a complete outfit is unavailable. The distant shell stays empty.
The two sampled panes each had alpha 140/255. The front car scales their
opacity by 0.48, retaining roughly 54% combined transmission before lighting.

Check both cushions at `[0.948, 0.980, 0.80]` and `[0.948, 0.977, 1.53]`
in section-local metres. The current fit assumes both face positive Z.
Confirm seat direction, foot clearance above the 0.455 m floor and visibility
through the glass on the installed car. The aisle pole at x 0.388, z 3.105
is reserved for a later grip check. Player boarding, standing, walkable
platforms, rail collision and destination transfers remain open.

### Road section review

Use the named freeway sections in the atlas to check the directional road
pieces before export. The atlas is a study on a compressed horizontal survey.
For the full-scale authoring path, supply one ordered metre guide per
carriageway to `generateBayRoad` along with its reviewed profile. Supply the
two shoulder series for the Palm link. The same cuts produce the solid lanes,
non-driving shoulders, navigation guides and grade-following paint. Preserve
manual custom sections as studies until their lane inventory is confirmed.

Use `buildBaySector` in `frontend/src/worldBuilder/roads/baySector.ts`
to export registered pieces. Give each section its source, profile, structure
and guide. Check the available width at every station for retained pavement.
The output pairs the AVSURF01 visual road mesh with AVMARK01 paint, the
matching triangle list for collision authoring and directed lane paths.
The preflight samples the ground every two metres along each lane and shoulder,
allowing 35 cm below the road and 2 mm above for numerical tolerance. A deck
with earth within 1 m fails the initial fill check. These are provisional
game tolerances. Clearances for vehicles underneath still need a separate
check with the lower road and the full bridge structure.

The private installed package predates this generator. It contains sparse
pavement and optional marking layers. Its width-based display estimates cannot
prove lane count. Compare the native pavement and collision with the generated
cuts at each change in lane count and at each landing before replacing it.
The 3+3 I-5 link and the 4+4 South Bay mainline have sections with identical
outside width. The 2+2 Strand and the 3+2 bridge also differ on a common
width. Keep the Sweetwater 4+2 auxiliary approach per direction separate
from the two-lane feeds and the lower eastbound connector.

Palm R4c was a local review. At Saturn, follow the gradual rise along Palm.
Confirm that the eastbound northbound entrance diverges from the middle-right
lane, rises on a bank, crosses above Palm, then curves and descends beside I-5.
Inspect the other level from below and verify that the bank ends at the
abutment. Keep the westbound bike crossing, yield line, shoulder and merge
clear. Verify all eight directional ramp movements, both I-5 South to Palm West
lanes, all four through approaches and northbound terminal clearance. Require
matching wheel data at the crest. Record the room revision and driver view,
including the Logan garage exit, surface streets, bridge and freeway markings.

To inspect an item, open staging **Garage → World Editor → World updates →
Inspect items** and select it. **Inspect shopping mall** is the direct mall
shortcut. This needs no new draft or placement. For final walking, driving and
interaction checks, return to the staging Garage and choose **Enter World**
(then **Continue** when using station selection). **Test & Save** is an
authoring-session check, not final acceptance of the shared deployed world.

The current departure prefers the server's valid shared regional room on
`binational_practice`. Record the actual room ID and effective saved document
before acceptance; neither is established merely by publishing a source map.
The geographic reference is Barrio Logan / Logan Avenue beside Chicano Park.
Confirm the Logan home and departure in the selected package. Earlier Harbor
Gate and standalone generator instructions below document their own pilots.

Your selected character boards the parked car in the same personal menu garage. The camera settles into the driver’s seat as the car passes the shutter. With reduced motion enabled, the garage shot stays fixed; gameplay still starts in first person. Manual garage departure also enters first person. Choose Vehicle in the Garage first if you want a different road car. Stop on clear, level ground before getting out. The same car stays in the room under its parking brake. Walk, run, or jump nearby, select your parked road car, and approach either side to get back in. Other players can see you on foot. Earlier Harbor Gate pilots arrive outside the three shared bays at **AVENSKY TECH Yard**, with a crane and amber start gantry beyond the business lot; do not infer that the current regional room has those same arrival coordinates.

A fresh-tab recovery of an open-world drive also starts in first person and
holds its loading cover until the detailed local vehicle, seated eye and active
camera have produced a ready frame. Covered first-person entry also prepares
the equipped driver's head materials for the main view, so their first exterior
appearance need not initialize those programs at defeat. The same preparation
gate protects garage departure and retains its existing retry/deadline behavior.
Ordinary same-tab reconnects preserve your
chosen view. A retained walking session uses its walking presentation. See the
[world-entry audit](WORLD_ENTRY_AUDIT.md) for the canal-camera and seat-height
fixes, their tests, and the remaining limits of crash reproduction.

Use **Controls → Camera**, or **Dashboard → Adjust camera**, to trial eye
position, angles, field of view and screen framing with the world visible.
For the BRZ/FR-S, **Touch layout · landscape** moves the physical wheel toward
the lower-left phone area without moving the eye. **Save view** keeps the
setting for that vehicle in this browser; **Cancel** restores the previous
view. **Orbit view** inspects the vehicle and eye marker. The same adjustment
component is available in World Builder's Vehicle Camera tab. See the
[camera placement and impact audit](CAMERA_PLACEMENT_AUDIT.md), including the
remaining portrait and crash-reproduction limits.

If a collision disables your vehicle, the world stays in place while a temporary
exterior camera lets you inspect the wreck. Drag to orbit and pinch/scroll to
zoom; controller RS rotates and LB/RB zoom. Camera, C/F6 or View recenters it.
The compact recovery message remains available with optional HUD widgets hidden.
Zero on the countdown means waiting for a safe return, not permission to drive.
The same vehicle's confirmed alive packet restores the prior view, including a
saved first-person placement. Menus own camera input while open. A real lost
connection still follows the separate reconnect flow. See the
[world recovery audit](WORLD_RECOVERY_AUDIT.md) for measured impact rendering
work and the [first exterior-frame audit](WORLD_RECOVERY_FIRST_FRAME_AUDIT.md)
for the shader initialization finding, covered-entry change and remaining
physical-device freeze investigation.

## Marina Fill Run at Harbor Flight & Marina

Open **Phone → Jobs → Hauling**, accept **Marina Fill Run**, and choose **Start
at the excavator**. You can also select the ZBL Excavator from Fleet to practice
or reopen Jobs from the equipment controls. In Chase or Overhead view, hold **]** to open the bucket, tap
**K** to lower the cutting edge into the pile, then hold **[** to scoop. Use
**I** to raise the boom, **,** and **.** to swing, and **U** and **J** to
retract and extend the stick. When the display confirms the bucket is lined up
over the parked Tatra, hold **]** to unload. The pile shrinks, the bed fills,
and missed loads spill onto the apron.

When the dirt lands, choose **Drive loaded Tatra**. Follow the yellow arrows
through the east apron exit and along South Avenue to the **Aggregate Yard**.
Stop with the tailgate over the bay named in the contract and hold **I** to raise the dump
bed. The tailgate opens, the dirt falls, and the run records the liters
delivered inside the bay. Use **K** to lower the bed before driving. The same
actions are available as touch buttons. Choose **Back to the excavator** to
return the truck to the loading pad and replenish the stockpile after a
delivery.

The active character earns AvenBits for each load of dirt picked up after
accepting the order and unloaded in its assigned bay. The Jobs board shows the
latest payment and progress toward the next rank. A contract can take multiple
trips. Freight and Ride Share have their own ranks and completed-job counts.

| Contract | Unlock | Target | AvenBits per 1,000 L | Destination |
| --- | --- | --- | --- | --- |
| Marina Fill Run | Yard Trainee | 500 L | 200 | Bay A |
| Bulk Fill Order | 2 completed hauling contracts | 1,000 L | 275 | Bay B |
| Priority Aggregate | 5 completed hauling contracts | 1,500 L | 375 | Bay B |

## Harbor Driving Club and Daily Rewards

Use **Phone → Jobs → Careers** in Harbor Flight & Marina. Finish **It Works on My Machine** to unlock **One More Lap**. Confirm Racing as a side gig to earn rank bonuses from repeatable Club Time Trials. Choose Coder to earn the repeat diagnostic bonus. Both sidequests are available before choosing a side gig. **Phone → Jobs → Daily** shows the consecutive sign-in streak, the Daily Club Lap for all characters, and eligible casual and competitive match rewards. The pilot uses an editable temporary test apron and returns drivers to South Avenue. [Career and rewards guide](CAREER_AND_JOBS_PIPELINE.md#harbor-driving-club-pilot).

**Phone → Jobs → Daily → Casual Team Race** runs on the same temporary apron. Gather six players for **3v3** or ten for **5v5**. The grid counts down when both teams fill. Finish the marked lap to qualify for the 50 AVB daily casual reward shared with Quickplay. The board shows team scores, finishing places, and the reward. [Race scoring and per-map settings](CAREER_AND_JOBS_PIPELINE.md#casual-team-race).

## Tatra truck credit

The Tatra 815 dump truck model is by **Randonavt** under **CC BY 4.0**. Avensky
rescaled it, reduced the geometry and textures, and added wheel, bed, and
tailgate pivots. [Original model](https://sketchfab.com/3d-models/tatra-815-dump-truck-726508572966462d9a065120ef5ec129) ·
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Driving and getting out

**Space is the normal brake; hold B for the e-brake.** On a standard controller,
LT brakes/reverses in automatic Drive and B is the held e-brake. Use **C or F6**
on keyboard, **View** on controller, or **Camera** on screen to cycle Chase,
Driver and Overhead. Use **F / Y / Actions → Get out** after stopping; the same
contextual action gets back in beside your own car. The **Camera + Actions** row
stays available when instrument groups are hidden. A direct **Comms** button
now sits above the right-side driving equipment, with its own 44px row so it
does not cover the parking brake or pedals. On foot it sits above the nearby
action buttons. It stays reachable with hidden widgets and does not move when
the map expands. Actions also opens Comms, Map, Mission Log and Controls.
Use Shift+C or controller LB+RB+View to open it; Esc/B returns one level. Comms
commands remain explicitly local previews. See the
[full driving controls](DRIVING_CONTROLS.md) for remapping, garage controls and
the separate latched parking lever.

Use **Clear** beside the driving-key hints, or **Actions → Clear popups**, to
remove that help strip. The choice survives menus and reloads. Restore it via
**Actions → Controls → Driving hints → Show**. Private garage driving uses the
same preference; Camera, Park, Retry and the actual driving controls remain.

Metal guardrails and crowd-barrier panels give way slightly sooner under a
solid car impact. The server now uses 4,000 rather than 5,000 joules per impact
damage point for these metal panels. Parking bumps and shallow grazes still
leave them intact; authored non-destructible scenery and structural concrete
keep their existing rules. This uses the same shared damage and collider state.
Impacts exactly along the length of a rail retain the existing broadside-normal
rule. Native tests cover a starter BRZ hitting installed Harbor geometry
directly, at 45 degrees and against a rotated panel, plus parking, grazing and
protected barriers. These tests are separate from a physical phone playtest.

### Read quests without covering the road

The existing upper-right radio/mission area shows a short objective and update.
Open **Mission Log** with `L`, the compact mission entry or Actions to read Uri's
introduction, the recorded loan, Inez's job, shared availability and the AVB
receipt. The same reader uses the existing menu design and opens deliberately;
receiving an update does not expand it. Permanent Uri/Inez job cards no longer
cover the driving view, and a completed delivery is removed from the active
navigation mission while its completion remains in Mission Log.

Use **Clear** on a popup or **Clear popups** in Actions to dismiss presentation.
The compact mission entry has its own Clear update control. These actions keep
quest progress, rewards and history. In-person acceptance and handover still
use F/Y or the nearby touch controls. Use Escape, controller B or the visible
Leave action to close a conversation. Reading a job remotely cannot accept it,
reserve a shipment or pay a reward. Uri's lingering keys subtitle yields to an
active Inez conversation.

The compact Missions entry remains available. The
[quest presentation contract](QUEST_PRESENTATION.md) defines the expanded
reader's 50–80% viewport target and one foreground input owner. Durable text
threads, close-friend calling and nested map return paths remain planned. Open **Phone** for the existing family voicemail, Mission Log, Harbor Dispatch, [Taxi](HARBOR_DISPATCH.md#call-a-taxi) and [Ride Share driver shifts](HARBOR_DISPATCH.md#take-a-ride-share-shift).

### Unarmed starter world

Open-world and Free Drive rooms (`mode: null`), including official Harbor,
public map entry and player-created worlds, admit unarmed road cars by default.
Their server-owned combat policy denies weapon fire, combat ram and combat
abilities. The accepted room setup controls weapon models and battle HUD
visibility, including saved layouts. Changing a local mount or map file cannot
authorize combat there, and entering Free Drive does not erase saved match kits.
Ordinary steering, braking, nitrous, mechanical health and collision remain
available. Explicit competitive, skirmish, practice and editor admissions retain
their existing combat policy.

**Get out** stays beside **Comms**, independently of optional gauges, battle
widgets and the HUD master switch. It uses the room's advertised walking-vehicle
list and requires the car to stop before the existing guarded exit request.

A later story mission can introduce compatible vehicle installations. The
mission grant, installation transaction and supported-chassis catalog are not
implemented yet. See [story weapon progression](STORY_PROGRESSION.md#unarmed-beginnings-and-later-vehicle-equipment).

### On foot

| Input | Move | Run | Jump | Enter or exit your road car |
| --- | --- | --- | --- | --- |
| Phone | Stick up/down moves along facing; left/right turns | Tap Run; tap again to walk | Jump button | Get out beside Comms; nearby Get in |
| Keyboard | W/S or up/down moves along facing; A/D or left/right turns | Hold Shift, or use Run | Space | F |
| Controller | Left stick up/down moves along facing; left/right turns | Press L3 to toggle Run | A | Y |

The camera follows behind the character and retracts at nearby solid scenery. Drag the scene or use the controller's right stick to look around; releasing the look returns the view behind the character. Forward keeps following the character's facing, including after a turn. Backward retains that facing. Analog strength varies pace within the selected walk/run mode.

Aim near a car or tap it on a phone to select it. Touch can also select scenery. Other cars and scenery can be selected without opening them. Check that Get in enables beside your own car's door and stays disabled while in the air or out of reach. The server advertises the supported four-wheel road vehicles; tanks and watercraft do not acquire walking support through a UI label.

### Continuing Free Drive

The installed walkable regional main world advertises physical garage support. It saves the last supported location per career, including a separate parked pose while walking. The server checks the world, active vehicle copy, current home assignment, ground and occupied space before using a checkpoint. An unavailable spot falls back to a supported stance or normal home arrival. A cancelled join cannot replace the previous location.

An on-foot player must reach the stationary car. Interrupt an entry with movement, Escape, controller B or the touch cancel action. Nearby players may explicitly contest it at the door. The server checks reach through completion, counts each player once and weighs health and remaining grip. Equal opponents have a 50% chance each. Extra opponents add their effort, with up to three road vehicles in the installed room. The third arrival still needs an open bay or street, full tire support and an available collision window. Leaving range or cancelling clears the attempt.

### Animated vehicle handoff

BRZ and Camaro use the actual equipped hero and articulated doors for getting
out and back in. The exit opens the door, turns from the seat, plants the feet,
stands outside, and closes the door before returning ordinary movement control.
Entry approaches the accepted side and reverses the seated handoff. Other
supported road cars retain their existing safe interaction until their own
seat, sill and door contacts have been fitted.

The server approves the stationary car, supported ground, body clearance,
door swing and entry corridor. It owns the transition clock and completion;
the car is never shifted to make an animation fit. Driving, walking and quest
reach are locked during the handoff. A moved or obstructed car cancels safely,
and reconnect/world departure clears the transition. Nearby clients receive
the same phase and can join an animation already in progress.

On a cold load, a bounded **Preparing** state waits for the dressed hero and
real car rig before sending the request. **Cancel**, Escape or controller B
can dismiss this preparation. Once the server request is sent, completion or
rejection releases the lock. An unavailable asset times out with a retryable
message rather than leaving a permanent input lock.

The local `/previews/hub-vehicle-transitions.html` fixture exercises the real
hero, vehicle and door components with both sides and a timeline. It supplies
local authority examples, not a connected multiplayer session.

## Hero characters on foot

Walking players use the existing full character rigs and the equipped body,
outfit, hair and face appearance from the shared character/wardrobe pipeline.
Uri uses an authored Rook appearance and Inez an authored Vesper appearance;
their own names, colors, positions and quest identities stay independent of the
player's selected career. The visible capsule figures are replaced. The
server's hidden movement capsule, reach checks and collision rules are unchanged.

The world renderer owns its slow walk, brisk walk, run, backward run, airborne,
idle and conversation poses. Its authored gait uses stance/swing phases,
foot roll, knee bend, pelvis/torso counterrotation and opposite arm timing.
Cadence follows resolved speed and a measured cycle distance. Hands are checked
against the actual stock clothing as well as the leg envelope. These are native
authored motions; a new captured animation library has not been imported.
It does not mount the garage's turntable, fitting controls or automatic emote
cycle. Vehicle transitions reuse the existing pure cockpit/door choreography.
See [Character Movement](CHARACTER_MOVEMENT.md) for the movement contract, donor
resources, licensing boundary and animation intake plan. Confirmed Uri handoff events still drive the toss/catch gestures. Reduced
motion suppresses those optional gestures while retaining visible locomotion.

Use the portrait/mobile asset tier and existing GLTF cache. Each actor owns its
prepared skeleton and materials; changing an outfit or leaving the room must
not dispose another actor's cached source model. An uncached body or garment
can still require a download. Loading and failed actors retain a small ground
marker and their authoritative interaction position while the rest of the world
continues. Keep a complete dressed rig visible while a replacement loads.
The optional held shop-bag remains outside the on-foot renderer; its saved
selection is retained, and it still belongs to the existing garage presentation.

For an isolated render check, open `/previews/hub-characters.html` on the local
Vite development server using the [local fixture command](CHARACTER_MOVEMENT.md#local-visual-fixtures). It mounts the actual player and NPC components with
body/outfit, walk/run/air, turn, gesture, reduced-motion and unmount controls.
The preview supplies fixture state; it does not connect to a shared room.
Use `/previews/hub-movement.html` for the real camera, input controls and HUD
with a labeled local movement simulator.
Inspect both stock hero rigs and NPC colors in landscape and portrait. Verify
that motion updates keep the same prepared rig and that repeated unmounts do
not increase the renderer's retained geometry/texture counts. This is a
resource-lifecycle check, not a phone frame-rate benchmark. Fitted outfit
combinations still need their own walking and interaction fit review.

## Scope and release

Current regional departure is described in [Current shared-world review](#current-shared-world-review). The earlier Harbor Gate implementation provisions one listed room with three primary arrivals outside the Tech Yard bays and seven overflow positions farther along the apron. Its red/blue allocation pools refer to the same physical spaces; the server checks actual chassis clearance and wheel support across occupants before choosing one. Admission and spawn confirmation are required before the garage releases the player. A full room or occupied arrival area leaves the departure available to retry. Preserve this compatibility path and its saved identities without treating it as the new Logan home or an additional final regional world.

The optional `dock-facades.glb` bake is not required for entry. Both the arrival
preloader and building renderer respect the staging asset manifest and retain
authored scenery fallbacks when that file is absent. The real room/map/spawn
acknowledgements remain mandatory. Garage openings are 3.50 m wide and angled
car clearance uses the finite walls and doorposts, keeping full-size vehicle
footprints and solid shutters.

Harbor Gate is the free-drive edition of Harbor Canal Blue. The team arena keeps its carrier spawns. The roads, crane, bay shell, grid and signals are editable world placements. To rebuild the installed edition and the lightweight view outside the shutter, run `node scripts/build-harbor-gate.mjs` then `node scripts/sync-world-builder-map.mjs`. The garage can use the admitted snapshot for the approach during departure. `AVENLAB_HUB_WORLD_ID` can restrict on-foot support in other listed free-drive rooms.

## First race and rides from the phone

The **Quayside Circuit** starts at the amber gantry. Cross the stone causeway, turn onto the east quay, cross back over the breakable bridge and use the west pit lane to rejoin the grid. Select **Circuit** on the Harbor Gate GPS to see the lap. A closed span disconnects the course.

In **World Builder → Inspector → Lanes**, choose **Run test lap** to watch a simulated driver steer the circuit. The map and the exported lane JSON follow the current draft. Road direction, socket geometry, altitude and trolley track determine which turns connect. **Apply & Test Drive** installs the authored collision shapes in the test world. To rebuild the installed lane file after editing the district, run `node scripts/build-driving-map.mjs`. Regenerate curved highway samples with `node scripts/build-highway-lanes.mjs` when the kit meshes or sockets change.

For **Generate → Regional Drive**, choose Airfield and drive toward Downtown via Exchange Avenue. Confirm you can turn onto Ridge Parkway at Hotel row, complete the Alpine circuit and return to Airfield via Sound Viaduct. Check that closing Ridge Parkway suspends the tour while GPS can still reach Alpine from Airfield. Try an upper-deck return in each new garage and drive the shoreline loop from Exchange Avenue. Reopen the source project and verify its original layout. Try the same trip with an optional prepared local block, then set detail to Low. GPS and wheel support should stay the same through both transitions. A second browser should see the base buildings without requiring a file.

For **Generate → Downtown Circuit**, compare two neighborhood mixes, then restore the first and check the preview. Choose **Basement** and **B1 + B2**. Create a separate project, drive up twice, leave the Civic Center and turn right across the checkered line. Follow the perimeter through the Exchange tunnel and Market bends. Check both surface crossings from above and below in rain, then route back to a reserved B2 bay. Close one tunnel segment and verify that GPS can take the surface streets while the lap is unavailable. Reopen it and check the lap returns. Try the grid start with B1 and reopen the original project to confirm it is unchanged.

For **Generate → Airfield Circuit**, start with **Rooftop** and **5 levels**. Create a separate project, descend four turns to street level and turn right at the driveway exit. Follow the checkered line past the terminal, marina and channel, then return past the hangars. **Starting grid** skips the garage descent. Compare both starts and verify the roof bay route on the same map. See [Airfield checks](WORLD_DESIGN.md#airfield-checks) for automated coverage and remaining playtests.

For the mountain pass, choose **Generate → Alpine Circuit → Forested peaks → Switchback pass** with seed 41 and two decks. Add **Outer ridges · +180 m** and choose **Create separate project**. The preview should read 2.82 km, 44 m crest and 9.6% maximum grade. From the garage head across the bridge and through the tunnel. Follow the ridge to the two hairpins and back to the pit junction. Check the road edges at the turns, then try the downhill approach in the opposite lane. The timed test still runs in the original direction. Use **Test → Detailed Tools → Lanes → Test pace → Fast lap** to review its braking zones.

For the original continuous mountain lap, choose **Generate → Alpine Circuit** with seed 41 and two decks. Turn on **Outer ridges · +180 m** and **Open forest** for the larger valley with room for more roads, then choose **Create separate project**. Leave both off to compare against the original layout. In **Test → Detailed Tools → Lanes**, choose **Test pace → Fast lap** and **Run test lap**. Review the red braking zones before driving. The preview leaves your controls unchanged. Drive across the viaduct and through the tunnel, check the crest and return through the pit junction. Turn into the garage on the next pass and test a return to an upper bay. Then try **Connect → Scenic Roads → Hillside S**, preview a hillside cut clear of the circuit and verify that undo restores the slope and trees.

Open **Harbor Exchange** for a stacked crossing. The east-bank trolley track passes under the viaduct before entering a bore through the bluff. Use the Lanes panel’s transport and elevation filters to inspect the decks. Excavation can author graded road or trolley passages, including curved cuts through editable mountains. The track bed, rails and tunnel lining remain selectable in the editor. **Neighborhood frontage** previews homes beside supported ground streets and can reserve one home plot before placing the batch. Undo restores the previous layout.

The test driver uses a bicycle model. The server checks the installed circuit with a car-sized Rapier clearance sweep and two tire-support probes. Timed races, multiplayer traffic, passenger trolley service and home ownership are future work. The phone ride can use the same directed lanes to choose a reachable pickup, route a car and recover a blocked trip on a clear road segment.

## First steps — Uri at AVENSKY TECH

New careers start **A Place to Start**: park, get out and talk to Uri beside the
three bays. Accept the job and keys. The server records the selected road car
as Uri's shop demonstrator for this delivery, then the shared handoff animates
and plays original synthetic male dialogue with subtitles. Skip, muted audio
and reduced motion do not alter the loan. A second driver sees the same Uri and
waits for the bounded conversation/handoff to finish.

The loan leads to Inez's existing job. Careers that already accepted or completed
that job bypass the new prerequisite. Uri does not issue a vehicle title or an
extra AvenBits reward; Nico's rookie race and first-car ownership are later campaign
work. [Tech Yard](TECH_YARD.md) records the anchors, authority and next business-lot goals.

## First shared job — Inez's delivery

**First Delivery** introduces the working neighborhood on the west avenue. Follow the objective to Inez's parts shop in the recorded loaner, park and approach her on foot. Use F, controller Y or the touch action to talk and accept. Collect the marked parts crate from the quay, return to Inez and hand it over for **500 AVB once per character career**, separate from match Credits. Existing legacy deliveries can continue with their supported road car.

**AvenBits (AVB)** is the game currency's current name and Bitcoin-inspired identity. Existing saved `cash` balances and receipts keep the same numeric values; a previously earned 500 remains 500 AVB. Match Credits remain unchanged. [The economy plan](STORY_PROGRESSION.md#everyday-avenbits-and-existing-credits) owns future progression prices, while [AVB store bundles](STORY_PROGRESSION.md#future-avenbits-store-bundles) remain planned.

Inez has a bounded shared conversation turn. A second player sees that she is occupied; cancellation, departure and expiry release the turn. The crate is also shared: one driver claims the current generation, it disappears for everyone and returns after a persisted **60-second** wait. Waiting does not reserve it. Reconnecting to the same compatible Harbor revision restores the career's accepted job, cargo or completed reward. A changed map/world returns unfinished cargo to a clearly marked collection checkpoint; completed receipts and AvenBits remain intact.

The repair-shop forecourt, counter, loading approach, walking pads and return lanes are editable world placements. The runtime NPC and crate use the installed `quest-inez` and `quest-inez-shipment` markers, so moving a stop uses the same World Builder source and installation pipeline as the roads. The route avoids the circuit's bridge closures. See [First Delivery](FIRST_DELIVERY.md) for the playtest, authoring contract and verification limits.

Uri's job introduction is connected, while the campaign's rookie race and first-car title remain planned. This pilot does not unlock a repeatable work board or complete the larger Q04 roadside-help beat. Uri and Inez currently remain at their work areas; schedules, romance, housing and historical quest scenes remain planned. Mechanics/bodyshop signage establishes the lot without claiming a staffed service or a new repair transaction.

## Planned next update — queue from the hub

Players enter through **Character selection → Garage → Enter World**. From the hub, a player could open **Play**, choose a match, then close the menu and keep driving, walking, or spending time with other players while waiting. A compact queue indicator would reopen the queue or cancel it. A match-ready prompt would offer **Join match** and **Stay here**.

1. Give the matchmaking ticket a lifecycle independent of hub membership. Joining or cancelling a queue should preserve the current character, vehicle, position, and connection to nearby players.
2. Reserve a place in the destination match before transferring the player. Accepting transfers once. Declining, an expired offer, or a full destination leaves the player in the hub. Count a transferring player once toward server capacity.
3. Offer **Return to Open World** after the match. If the previous hub is full or unavailable, offer a destination choice. Reuse the existing menu components and controller actions for the in-world panel.

Verify with two players in the hub. One queues, moves, cancels, and queues again while the other can still see them. Then test accepting, declining, a match that fills during the offer, and reconnecting during transfer. Confirm both players keep their own characters and progression.

## Planned living world and quest flow

The [world roadmap](WORLD_ROADMAP.md), [world design](WORLD_DESIGN.md), and [quest pipeline](QUEST_PIPELINE.md) define the next shared-world increments. Ordinary work, questing, NPC conversations and romance stay in the shared room. Authored opportunities may be contested: another player can arrive first, consume an objective or interrupt an attempt, and waiting for its real respawn can be normal. Specify claims, credit, occupancy and recovery on the server.

Use a limited instance only when a quest step requires incompatible story state or scene behavior, including an earlier narrative version of the same place. Keep the active career intact and return to a compatible shared room afterward. Beyond the focused delivery pilot above, the campaign, NPC schedules and historical scenes remain planned. Normal objective contention also does not change the proposed duel-consent rules below.

## Proposed social and duel rules

- City hubs and repair shops are sanctuaries. Players can meet friends, equip, repair, and form groups there. Incoming duel invitations stay quiet inside sanctuaries, and combat damage stays disabled across the boundary.
- Duel challenges default to off. Turning them on lets nearby players invite you to a duel in eligible outdoor areas. Both players accept and see the rules before a countdown. Spectators and passengers stay outside the duel.
- Start with one-on-one, nonlethal sparring in a marked area. The first player to reach the practice limit loses the round. Surrender, disconnection, or leaving the area ends the duel safely. Restore players and keep their normal outfits, inventory, and Open World progress.
- Keep races, time trials, rescue jobs, and repair meetups available regardless of duel preference. Friends can meet and take on shared challenges without turning on duels.

These are proposed rules. Before staging duels, enforce consent, sanctuary bounds, and duel damage on the server, including both players changing preferences or disconnecting. Test boundary crossings, simultaneous challenges, and nearby nonparticipants.

Publish with the game-enabled staging workflow. It builds the Rust image on Vultr, backs up the staging data volume before replacement, and checks the staging WebSocket before activating the frontend. See [frontend releases](FRONTEND_RELEASES.md#include-the-staging-game-server) and [the scaling architecture](SCALING_ARCHITECTURE.md).

## Continuous-world streaming status

The owner-confirmed [Infinite City program](world-builder/infinite-world-streaming.md)
starts from main `6030fe8220b9686df8615bfc735b6e45bc43b54f`. Its source audit
finds fixed initial physics tiles, whole authored-layout admission, and regional
terrain delivery that retains full server collision. The U4 pilots provide
versioned payloads, shared resource ownership and readiness holds to extend.
The legacy 20,480 shape budget counts authored complexity, including terrain
triangles; it is not an observed count of live physics colliders.

IW0 adds source-accounting evidence. Native collision activation/eviction,
partitioned authoritative storage, broader shared asset/interior loading and
the integrated two-player/device/staging gates remain open. Report each on
its exact tested and deployed revision. Independent streaming development
continues without marking the existing Coronado or full Bay Loop route gates
complete.

## How the shared room scales

Vehicles and walkers use the same 60 Hz room simulation and static world colliders. The Rust server limits movement speed, checks ground support and clearance at exit, and verifies that the player is grounded beside their own supported road car for entry. It stops stale movement and keeps the walker with the vehicle during a reconnect lease. Cars keep their existing packed snapshots. While a room has walkers, a separate coalesced message carries their positions at 15 Hz so the browser can animate between updates. An empty actor update clears walkers when everyone is back in a car.

The browser uses the same prepared hero assets as the character pipeline rather
than reconstructing a body from the vehicle driver's color-only description.
A separate server-owned `hub_characters` message publishes public cosmetic
choices when the walking membership or equipped appearance changes. It is
cached independently of motion updates and sent to a new/reconnected client;
full outfits are not repeated in every position packet. Account details,
progression, relationships and personality are not part of that public lane.
An older peer without the full descriptor can still use a supported hero body
and its coarse colors, without claiming to reproduce an unknown outfit.

Staging keeps its existing admission limits across all active worlds. Start
with two phones in the same room and measure frame time, WebSocket bytes per
second, and server tick duration as each player exits their car. Code tests and
an isolated browser render do not establish physical-phone performance or a
completed live two-player walkthrough.

