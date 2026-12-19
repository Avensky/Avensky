# Mobility Stop v1 — reusable passenger transport system contract

**Scope:** vehicle pickup/drop-off infrastructure for Ride Share and future taxi, shuttle, bus, event, hotel, airport, marina and delivery services. This work **does not generate, move, import or rebuild a geographic map**.

## Separation of responsibilities

- **World author / map-builder agent:** chooses the physical site, geometry, street integration, curb height, walkway, parking bay, safe road approach and district names. It can rebuild or reposition these without modifying the transport service code.
- **Mobility-stop contract:** identifies which authored components form one valid passenger collection area and gives it a stable, versioned ID. It refuses detached decorative props and incomplete groups.
- **Server:** reads only the admitted revision of the world. It discovers stops, prevents physically overlapping duplicates, chooses NPC parties and destinations, and enforces capacity, stopped-car boarding, traveled distance and payment. Players do **not** submit stop coordinates, their own trip fare, or a replacement target.
- **Client:** mirrors the same structural checks to show the Ride Share app only when supported. It never decides whether to settle a fare.

## v1 naming and structure

In any authored **district** (kind `district`), add a child **block** (kind `block`) with a persistent ID such as `mobility-stop-v1-hotel-entrance`. The block's `parentId` is the district's ID, and its `objectIds` are the five **exclusively owned** scene objects below. The stop ID should not change if the venue is renamed or moved.

| Required object ID suffix | Piece | Requirement |
| --- | --- | --- |
| `-curb` | `sidewalk` | Solid, width 1.1–3.2 m, height 0.05–0.6 m, length 4–12 m |
| `-walk` | `terrain-grid` | Solid, authored pedestrian geometry; center within 16 m horizontal / 1.5 m vertical of curb |
| `-layby` | `garage-apron` | Solid, 3–28 m wide, 0.1–1 m tall, 5–30 m deep; center within 22 m / 1.5 m |
| `-bay-0` | `parking-bay` | Non-solid marker for a legal passenger-car staging position; within 24 m / 1.5 m |
| `-approach-road-0` | `excavated-road` | Solid, a real ground-level approach surface; center within 35 m / 2 m of curb |

All object IDs are exactly `<block ID><suffix>`; additional road segments may be `-approach-road-1`, etc. No objects may already belong to another group. The map builder is responsible for ensuring that the approach physically joins the street network and is driveable, with good terrain grading, road traffic priority, colliders and access clearances. The structural registry does not claim to solve pathfinding or prove every car can reach the curb.

A valid stop resolves to a `{ id, label, position }` record; `label` is derived from the parent district's name, and `position` is the curb top in world metres. Valid stops are sorted by stable ID, bounded to 12 per world for the current Ride Share board, and co-located markers less than 8 m apart on the same level collapse into one stop.

## World Builder authoring adapter

`previewMobilityStop(base, districtId, stableKey, parts)` in `frontend/src/worldBuilder/generation/mobilityStopRegistration.ts` packages **newly generated**, already fitted components into one v1 stop block. It is a pure preview: it does not change the input document or publish a map. It validates the ID and district, normalizes part IDs, requires the v1 contract, rejects overlapping registered curb markers and checks that the new approach joins existing driving lanes **in both directions** using the shared lane graph. It also checks live map shape/object/payload limits.

The input `parts` has `curb`, `walk`, `layby`, `bay-0` and `approachRoads` (one to eight). Construct these with the map builder's existing sidewalk, terrain, parking and road tools; the adapter does **not** create geographically placed roads or cut land. Its returned `doc` may be committed via the normal World Builder confirmation and Undo flow only after the creator reviews the preview. This is a reusable integration point for the other map-building conversation.

## Adoption by the rebuilt map

The other world-map build can keep all its current terrain, roads and district names. It only needs to author v1 service-stop groups **where safe pickup infrastructure actually exists**; nothing in this PR assumes a particular club, country, street, longitude/latitude or model pack.

Initially the regional Ride Share admission policy still permits only the installed `binational_practice` and `mini_san_diego` maps, subject to an eligible free-drive room, a server-admitted authored layout and two valid pickup stops at least **45 game metres apart**. Adding a different map ID requires an explicit, reviewed server policy change; authored objects alone cannot grant paid service on an arbitrary map.

Existing `geo-yacht-...-access` blocks remain recognized as legacy yacht-club stops, so the current stacked waterfront PRs do not need geometry changes during migration.

## Gameplay already shared with Harbor Ride Share

The server continues to enforce the existing seat manifest (rear seats first), active driver vehicle, six-metre pickup reach, stopped and grounded wheels, NPC party size not exceeding capacity, metered physical travel, safe destination handoff and career-linked AvenBits settlement. Harbor Taxi, freight, towing and player-to-player booking are **not** granted to regional worlds.

## Authoritative NPC passenger lifecycle

NPC Ride Share parties are server-side state machines rather than instant seat assignments. When a driver accepts a group, the group **waits at the registered curb**. The driver must arrive in a compatible passenger car, stop within 6 m, remain on four grounded wheels and select **Pick up**. The server then advances the party through **approaching → boarding → onboard** in bounded time. Boarding seats are assigned in the existing manifest order only once the entire group has finished boarding; walking animation cannot grant seats or start the meter.

Leaving the curb, moving, losing wheel contact or crossing elevation levels while guests are boarding **resets the unboarded group** to the waiting curb. The player may stop and retry, or cancel the ticket; this cannot earn a fare. Once boarded, the normal server-metered route, rear-seat preference, payment checks and dispatch interactions remain unchanged.

At a valid stop, a confirmed drop-off settles the same server-owned fare as before and begins a brief **exiting** transition; the player cannot claim another fare until the passengers finish leaving. Canceling after boarding likewise requires a safely stopped car and lets the group exit **without payment**. At a canceled stop, the exit location is captured when the driver stops, not recalculated from a moving vehicle.

For the 3D world, the server's dispatch board now supplies a bounded, read-only list of transient NPC groups (no career IDs, personal records or fare authority). A lightweight model reuses the existing passenger silhouettes; models are loaded only for an active pickup, with distance and low-detail culling. Waiting, walking, entering and exiting are **presentation-only**; they do not create persistent world objects, teleport player vehicles or grant client-side payments.

**Current limits:** the NPC walk from curb to the stopped vehicle is a short procedural presentation, not full navmesh/pathfinding. Safe real-world pedestrian routing and adaptive avoidance around moving objects require a future navigation milestone. The player's movement and trusted stop/vehicle checks remain server-authoritative. Harbor Loop's existing live-player taxi/ride bookings continue using their separate boarding path.

## Future system work (without map editing)

1. Add service roles (`taxi`, `shuttle`, `bus`, `rideshare`) as server-validated capabilities rather than encoding provider names into geographic IDs.
2. Simulate NPCs approaching, waiting, boarding and exiting through an authoritative trip state machine, with transient 3D actor rendering and density-aware LOD.
3. Provide World Builder diagnostics: invalid stop reason, duplicate/overlapping curb, street-lane reachability, wheelchair-compatible grade, staging capacity and obstruction.
4. Add cancellation, timeout, disconnect and fallback behavior in each supported world, without carrying tickets between rooms.

**Implementation:** `avenlab-server/src/server/rideshare/service_stops.rs`, `frontend/src/store/missions/mobilityStopContract.ts`, `frontend/src/store/missions/regionalRideShareWorld.ts` and the matching CI tests.
