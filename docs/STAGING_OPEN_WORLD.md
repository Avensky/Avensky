# Staging Open World

Start on the staging site, select your character, then choose **Enter World** and **Continue** in the garage. Your selected character boards the parked car in a private garage. The camera settles into the driver’s seat as the car passes the shutter. With reduced motion enabled, the garage shot stays fixed. The crane and amber start gantry outside the door mark the same avenue you enter in the shared Harbor Gate world. Choose Vehicle in the Garage first if you want a different road car. Stop on clear, level ground before getting out. The same car stays in the room under its parking brake. Walk, run, or jump nearby, select the parked BRZ, and approach either side to get back in. Other players can see you on foot.

| Input | Move | Run | Jump | Enter or exit your BRZ |
| --- | --- | --- | --- | --- |
| Phone | Left move stick | Push the stick farther | Jump button | Get out / Get in BRZ |
| Keyboard | WASD or arrow keys | Hold Shift | Space | F |
| Controller | Left stick | Press the left stick | A | Y |

Drag the scene or use the controller's right stick to look around. Aim near a car or tap it on a phone to select it. Touch can also select scenery. Other cars and scenery can be selected without opening them. Check that the Get in BRZ button enables near a door and stays disabled while in the air or out of reach.

## Scope and release

On staging the server provisions one listed Harbor Gate room and identifies it to the garage. The quayside has ten spaced arrival pads. Admission and spawn confirmation are required before the garage releases the player. A full room or occupied lane leaves the departure available to retry. The first visit on each character and device shows a brief direction to the grid.

Harbor Gate is the free-drive edition of Harbor Canal Blue. The team arena keeps its carrier spawns. The roads, crane, bay shell, grid and signals are editable world placements. To rebuild the installed edition and the lightweight view outside the shutter, run `node scripts/build-harbor-gate.mjs` then `node scripts/sync-world-builder-map.mjs`. The garage can use the admitted snapshot for the approach during departure. `AVENLAB_HUB_WORLD_ID` can restrict on-foot support in other listed free-drive rooms.

## First race and rides from the phone

The **Quayside Circuit** starts at the amber gantry. Cross the stone causeway, turn onto the east quay, cross back over the breakable bridge and use the west pit lane to rejoin the grid. Select **Circuit** on the Harbor Gate GPS to see the lap. A closed span disconnects the course.

In **World Builder → Inspector → Lanes**, choose **Run test lap** to watch a simulated driver steer the circuit. The map and the exported lane JSON follow the current draft. Road direction, socket geometry, altitude and trolley track determine which turns connect. **Apply & Test Drive** installs the authored collision shapes in the test world. To rebuild the installed lane file after editing the district, run `node scripts/build-driving-map.mjs`. Regenerate curved highway samples with `node scripts/build-highway-lanes.mjs` when the kit meshes or sockets change.

Open **Harbor Exchange** for a stacked crossing. The east-bank trolley track passes under the viaduct before entering a bore through the bluff. Use the Lanes panel’s transport and elevation filters to inspect the decks. Excavation can author graded road or trolley passages, including curved cuts through editable mountains. The track bed, rails and tunnel lining remain selectable in the editor. **Neighborhood frontage** previews homes beside supported ground streets and can reserve one home plot before placing the batch. Undo restores the previous layout.

The test driver uses a bicycle model. The server checks the installed circuit with a car-sized Rapier clearance sweep and two tire-support probes. Timed races, multiplayer traffic, passenger trolley service and home ownership are future work. The phone ride can use the same directed lanes to choose a reachable pickup, route a car and recover a blocked trip on a clear road segment.

## First shared job — Inez's delivery

**First Delivery** introduces the working neighborhood on the west avenue. Choose the **BRZ** in the Garage's Vehicle station before entering; the current on-foot pilot supports that car. Follow the objective to Inez's parts shop, park and approach her on foot. Use F, controller Y or the touch action to talk and accept. Collect the marked parts crate from the quay, return to Inez and hand it over for **$500 Cash once per character career**, separate from match Credits. The existing BRZ entry/exit controls remain available.

Inez has a bounded shared conversation turn. A second player sees that she is occupied; cancellation, departure and expiry release the turn. The crate is also shared: one driver claims the current generation, it disappears for everyone and returns after a persisted **60-second** wait. Waiting does not reserve it. Reconnecting to the same compatible Harbor revision restores the career's accepted job, cargo or completed reward. A changed map/world returns unfinished cargo to a clearly marked collection checkpoint; completed receipts and Cash remain intact.

The repair-shop forecourt, counter, loading approach, walking pads and return lanes are editable world placements. The runtime NPC and crate use the installed `quest-inez` and `quest-inez-shipment` markers, so moving a stop uses the same World Builder source and installation pipeline as the roads. The route avoids the circuit's bridge closures. See [First Delivery](FIRST_DELIVERY.md) for the playtest, authoring contract and verification limits.

This pilot is available before the campaign's opening prerequisites are connected. It does not issue a first car, implement the rookie race, unlock a repeatable work board or complete the larger Q04 roadside-help beat. Inez currently remains at the counter; schedules, romance, housing and historical quest scenes remain planned.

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

## How the shared room scales

Vehicles and walkers use the same 60 Hz room simulation and static world colliders. The Rust server limits movement speed, checks ground support and clearance at exit, and verifies that the player is grounded beside their own selected BRZ for entry. It stops stale movement and keeps the walker with the vehicle during a reconnect lease. Cars keep their existing packed snapshots. While a room has walkers, a separate coalesced message carries their positions at 15 Hz so the browser can animate between updates. An empty actor update clears walkers when everyone is back in a car.

The browser uses existing driver appearance data and lightweight geometry for on-foot avatars. This avoids a fresh character-model download every time a driver steps out. Staging keeps its existing admission limits across all active worlds. Start with two phones in the same room and measure frame time, WebSocket bytes per second, and server tick duration as each player exits their BRZ.

