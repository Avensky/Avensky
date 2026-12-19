# Garage taxi and roadside vehicle delivery · single-world migration

## Player intent

After **Enter World**, a player may choose a destination from confirmed, driveable districts (home, garage, shop, lakeside course, another player-accessible pickup, or their current car). They can request:
1. **Call a cab:** travel as a passenger to the selected stop; the owned vehicle stays where it was parked. Cab can be an on-shift player or NPC fallback.
2. **Deliver my car:** a tow/vehicle transport operator collects the player's parked, owned car, drives it on a flatbed and unloads it at a legal destination near the player. The player remains at their current location unless they independently choose to ride.
3. **Ride in tow truck / roadside rescue:** when broken down, an available flatbed can take the player **and** their car to a repair yard or another permitted safe unloading point. Tow-rider needs an actual passenger seat.

This is more than the current Harbor-only taxi (home/yard) and rescue winch. Never silently teleport car/player or change worlds. Use the canonical server **world_id**, player identity, owned vehicle id, stop ID, and actual pathing graph. The front-end module `worldTransportRequests.ts` provides validation/state transition rules; server command handlers and UI are not implemented by this PR.

## Implement in order

- Expand destination catalog from Harbor-only home/yard to unlocked single-world safe curbside stops. Normalize chosen destination to a server-validated district and road graph position; block invalid offshore/inside-building dropoffs.
- Expose a two-choice Enter World arrival prompt: **Drive out** or **Ride to destination** (cab). The normal Garage Enter World flow must remain intact if taxi service is offline. Never dispatch before the player has an authenticated world session.
- Add a **Transport** app to the phone (or extend Taxi/Dispatch) for cab, deliver-my-vehicle, or combined roadside tow. Use existing `useTaxiTab` and `useDispatchTab` interactions and controller navigation patterns, not a second incompatible menu.
- Allow player or NPC providers; server owns reservation, car custody and vehicle world position. Idempotent job IDs; no duplication if the caller disconnects or requests again.
- Require a legal parking/unload zone, collision/clearance checks, player/NPC seat assignment, explicit completion acknowledgement, and leave the car at the last verified server position on failure.
- If vehicle has been **city impounded**, do not let deliver-my-car bypass reclamation. Reclaim legally at yard first, then request delivery.
- Ensure the player can cancel before pickup or loading; never cancel mid-flight and teleport an attached car. Return/park safely or offer a controlled recovery.
- Route markers, ETA and persistent status survive phone closing and district streaming. Test after logout, rejoin, fast disconnection, destination unload failure and cross-district drive.

## Current code confirmed in repo

- `frontend/src/game/hub/HarborPhone.tsx` disables Taxi except Harbor Loop walkers.
- `frontend/src/game/hub/useTaxiTab.ts` currently offers Harbor Tow Yard and Harbor Workshop garage, plus player taxi and NPC fallback.
- `frontend/src/store/missions/dispatchStore.ts` rejects dispatch outside `harbor_loop`; simply enabling the phone outside Harbor would be a broken button.
- `frontend/src/game/hub/useDispatchTab.tsx` already supports roadside rescue, yard towing, player flatbed offers/acceptance/unloading.
- `frontend/src/store/missions/dispatchModel.ts` is strict about known taxi destinations and phases; server and decoder must be extended together.
- `frontend/src/game/hub/TaxiHome.tsx` handles visiting the home garage on the current Harbor session.

## Acceptance gates

- From garage, player enters the one world and requests a cab to a different connected district, boards, arrives, remains in same world/session, and exits on a safe curb.
- Car remains at home when taxi ride occurs. It is not duplicated, claimed by another player or replaced by a loaner.
- From destination, player can ask a flatbed to fetch their parked vehicle; ownership/custody transfer and delivery are server-confirmed.
- Roadside breakdown can transport both player and vehicle to a repair shop via drivable road network.
- No dispatch outside available area, no invalid map/world and no false success when NPC fallback or multiplayer provider is missing.
- Existing Harbor taxi, tow-yard reclaim, parking impound, 4WD winch rescue and paid player towing continue functioning.

## Release safety

This is a scoped contract/protocol foundation only. **Not live, not connected to Rust social dispatch, not a completed garage UI flow.** Keep the PR draft and do not ship false controls until end-to-end test proves dispatch and owned vehicle persistence.
