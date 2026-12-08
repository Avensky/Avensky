# Human Wall Climbing and Fall Injury System

This milestone extends **Human Swimming** with vertical hand-climbing and fall injury. It uses the existing server Rapier collision catalog and the same human controller; it **does not edit a map, canal, building or prop**. The parallel map rebuild can supply ordinary collidable walls and solid landings.

## Controls and rules

On keyboard **hold Space (Jump) while moving toward a wall**. On controller **hold A + forward**. On touch, press and hold the Jump / Climb button while moving into a wall. A tap on flat ground still performs a normal jump; the server ignores client claims of vertical velocity. Run/Shift accelerates climbing but consumes grip faster.

The character can grab a **solid static near-vertical wall** when both chest and head probes strike the same face, the wall faces the character and the actor is pushing toward it. This includes typical canal retaining walls and building walls. Decorative/no-collider faces, ceilings, dynamic vehicles and disconnected objects cannot be climbed. The controller performs incremental swept-capsule movement, with actual collision checks each tick. A platform/top ledge becomes an exit only if a short, **genuine walkable surface** is reachable, the landing capsule is free, and the upper-body approach is clear. No tall-wall teleporting is allowed.

Each sustained climb has a roughly **17-second grip budget**. Climbing faster spends that budget more quickly. Releasing the button, moving away from the face or exhausting grip causes a **real fall** with gravity. The future map may introduce ladders, climb-specific handholds or rest ledges, but nothing in this PR requires modifying its geometry.

Swimming continues normally while away from the wall, and a swimmer can grab a tall canal wall on demand. Short, walkable banks retain the separate swimming shore-exit mechanic; cars keep their existing water damage and recovery rules.

## Fall damage and death

Fall damage is computed **on an actual grounded impact**, using server vertical impact speed. Ordinary jumps and small drops are safe. At speed greater than 9 m/s the impact causes increasing health loss. About 19 m/s or more is lethal (a high-building fall can easily exceed this); an impact into actual water **does not count as solid-ground fall damage**.

- Each human has **100 health**. Moderate falls can injure without killing. Injuries accumulate until death/recovery; no automatic healing or wallet penalty is introduced here.
- On a fatal impact, human input, vehicle entry and interaction are unavailable for roughly **2.3 seconds**. The player then returns to their last stable, dry, fully supported checkpoint with full health. The death count increments once.
- A safe checkpoint is stored only after standing on real dry ground for a short interval, with multiple support samples to avoid unstable cliff edges. A supported car-door stance is a fallback if a previous checkpoint disappears during a map rebuild.
- The old out-of-bounds fall reset is preserved for genuine voids, but falling toward **real lower ground** is allowed to finish and apply damage. The fall from a high roof is not silently erased at 18 metres.
- Death state and remaining grip are server-owned motion metadata. Visual animation cannot modify movement, death counts or health.

## Display and animation

The human controller publishes `climbing`, `grip_seconds`, `health`, `dead` and `deaths`. Older frames without these fields remain readable. The UI shows a short climbing/stamina hint, injury health if below 100 and a fatal-fall recovery notice. New fitted **climb** and **fallen** poses use the existing character skeleton and affect only the model. The regular on-foot Jump button becomes Jump / Hold: Climb, with all keyboard, controller and touch inputs released on blur, world transitions and control cancellation.

## Validation

Tests cover canal-wall access from the water, tall static-wall collision checks, ledge rejection for an unreachable roof, high-building grip loss, lethal impact, checkpoint recovery and safe water landings. Frontend checks cover sustained Space, input release on blur, UI injury/death state, animation precedence and server-owned motion. The World Builder CI suite runs the human climbing/damage tests plus existing swimming, NPC and map integrity checks.

**Known limits:** no arbitrarily long wall-running, ceiling climbs, grappling, ledge shimmy, stamina potions, ragdoll or permanent character deletion yet. The death/respawn is a gameplay consequence, not an irreversible save or account penalty. Only geometry that is genuinely collidable and walkable can support climbing.
