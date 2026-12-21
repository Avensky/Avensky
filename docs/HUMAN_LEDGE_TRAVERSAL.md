# Human Ledge Hanging, Shimmy and Controlled Descent

This milestone extends the human climbing and fall-damage controller from PR #528. **It is a traversal-system change only.** Nothing is moved or built on the San Diego–Baja map; the parallel map-building work owns the shape and placement of walls, balconies, canal banks, and roofs.

## New controls

The existing held Jump grip is retained. While on a genuinely collidable wall:

| Input | Action |
| --- | --- |
| Hold Space (keyboard), A (controller), or the touch Jump button | Maintain a grip or hang in place, even with no stick movement |
| Hold Jump + W / forward stick | Climb upward; at a ledge, hold through a brief visible hang to pull up |
| Hold Jump + S / back stick | Climb down, with the character collision swept against the wall and any floor |
| Hold Jump + A or D / left or right stick | Shimmy sideways along the wall without turning the character away from it |
| Release Jump | Let go; gravity and the existing fall-damage system determine the landing |
| Shift / Run while climbing | Climb or descend faster but spend grip stamina faster |

The server now accepts bounded `climb_vertical` and `climb_lateral` input axes, in addition to the existing world-space movement and held `climb` flag. These are **intent**, never a client instruction to change height or physics. The server supplies real wall normals and every world-space step.

## Ledge detection and hanging

A supported ledge is found only from an authored, static wall with a consistent chest/hand contact. The character can arrive at the top of that wall, then enter `hanging` while the capsule remains outside the wall. A **short visible hold** precedes mantle. An upward pull needs a real walkable platform behind the wall, full-capsule clearance and an unobstructed upper-body path; painted trim, fake ledges, empty space and thick or blocked parapets do not create a teleport.

Hanging consumes grip stamina, even with no movement input. Sideways shimming is performed along the measured wall tangent by a Rapier capsule sweep and accepted only if the destination still has the same static wall contact. The player may reach a better landing and pull up there, or deliberately move back down.

Descending is a similar server-validated capsule movement. Contact with a supported floor ends climbing and resumes walking. Entering real water reactivates the existing swimming mode instead. At a dead-end wall or when the button is released, the character falls with the same impact health and death rules as PR #528.

## Performance and safety

- No map-specific coordinates, climbable material decals, new mesh colliders, persistent world objects or gameplay assets.
- Small per-tick collision probes only for players actually gripping a wall, using the existing Rapier geometry and a bounded 17-second grip reserve.
- World snapshots add optional `climb_mode: "ascending" | "hanging"` and `climb_shift` fields. The client validates those values, then uses the existing hero rig for `hub-hang` and `hub-shimmy` loops; those animation clips never translate the character.
- Release and fatigue remain server-authoritative. The client cannot fabricate a successful ledge exit, invent a safe landing, refill stamina midair or suppress fall damage.
- Previous ground walking, swimming, canal wall climbing, car damage and NPC transportation retain their separate authority.

## Verification and playtests

Server regression tests cover idle hanging without motion drift, a timed top pull-up, sideways movement along a continuous wall, stopping at an unsupported wall end, collision-aware downclimbing to a floor, high-wall mantle refusal and deliberate release into a fall. Frontend tests cover the two new pose loops and keyboard/controller-compatible input routing.

When the upstream PRs and this PR pass CI and reach staging, verify on real devices: jump into a canal, grip a real retaining wall, climb into a hanging position, move sideways, mantle to a dry walkway, climb back down, then deliberately let go above shallow solid ground to verify fall damage. A deep-water landing should return to swimming rather than injure the character.

**Scope boundary:** true corner-to-corner transfers, hanging from moving elevators/vehicles, ladder-specific rigging, and automatically catching a ledge during a high-speed fall remain separate milestones. No map rebuild takes place here.
