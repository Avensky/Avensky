# Human swimming and water recovery

This is a **reusable on-foot movement system**, not a map-content change. It operates on the server's existing authored coastal and inland water tiles and does not edit, create or position shoreline objects.

## Bug fixed

Previously, a falling on-foot character was moved back to their last grounded location after dropping 18 metres. Jumping from the same pier over open water could repeat the same fall/reset indefinitely. The controller now recognizes the real Coast water volume, switches to swimming once the feet reach the water, and does **not** apply the dry-world fall reset while water is below a bridge jumper. Cars retain their separate water defeat and recovery rules.

## Gameplay

- Step or jump off land into water. The character falls normally until reaching the **authored** water surface.
- The server then activates `swimming`, supplies buoyancy and caps vertical speed. Feet are held about 0.79 m below mean sea level so the character's shoulders/face stay above water.
- Normal character movement turns and swims in the requested direction, at **1.7 game m/s**. Hold Shift/Run to swim harder at **2.3 m/s**. With no movement input, the character treads water in place. There is no instant teleport back to the car and no underwater engine behavior.
- A climb-out checks a real nearby solid platform or shore within about 1.05 m above the surface, a walkable floor normal, capsule clearance and an unobstructed upper-body approach. It refuses high retaining walls, submerged floors, blocked docks, and empty space beyond a water tile. The player must actually swim toward a shallow, accessible bank.
- Walking/car interactions and jump commands remain unavailable until the character is standing on real support.
- After exiting, normal on-foot movement, quests, interactions and character animations resume.

## Technical contracts

- **Authority:** `avenlab-server/src/hub.rs` and `hub/swimming.rs` use `PhysicsWorld.coast` (the same measured water regions used by boats). The movement is resolved against Rapier capsule collision. No world geometry or scene-specific latitude/longitude is hardcoded.
- **Presentation:** hub actor motion frames add an optional `swimming` boolean. Old frames without it remain valid. Client-side `tread` and `swim` pose clips only change visible limbs; no client buoyancy or position authority.
- **Input:** the existing keyboard/controller/touch move and Run controls continue to work. Jump and getting into a parked car remain disabled while swimming. The HUD explains how to reach shore.
- **Edge cases:** a bridge over a water region may have a dry, roofed tunnel below it; the server checks the Coast tunnel exclusion before starting swimming. A true dry-world fall still uses legacy recovery. A swimmer does not leave the finite water boundary unless a walkable supported exit is available.
- **Performance:** no extra world colliders or NPC instances are introduced. The server samples the current water tile and a small number of shore probes only for active swimmers.

## Verification

Rust regression tests cover falling from height without reset loops, stable open-water flotation, shore landing with solid collision, high-wall refusal and ordinary dry falls. Frontend tests verify swim/tread clips, motion presentation and normal on-foot controls. A new World Builder CI step runs the Rust `swimming` suite.

**Known scope limit:** this milestone implements surface swimming and near-shore step/climb, not underwater diving, oxygen limits, stamina, lifeguards, boats rescuing stranded swimmers or a new shore map. A future deeper-water/navmesh milestone can add shoreline avoidance and jump-into-water splash effects.
