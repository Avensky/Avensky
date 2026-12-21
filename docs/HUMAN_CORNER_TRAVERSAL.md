# Human Wall Corner Transfers — System Contract

This milestone extends PR #531 (ledge hanging and wall shimmy) with measured turns around adjoining convex wall corners. This is a reusable, server-authoritative traversal system and makes no changes to the San Diego–Baja map, canal geometry, building placements, vegetation, materials or saved-layout schema.

## Gameplay

While holding Jump to maintain a wall grip, move sideways with A/D or the controller's left stick. If a real 90-degree adjoining wall face lies at the end of the wall, the character can continue a short swing around the building corner, then resume hanging, shimmying or climbing on the neighboring face. The character's yaw rotates through the corner, with a brief matching hand-crossing animation.

The usual grip stamina remains in force. The transfer costs additional effort but does not refill stamina. Letting go of Jump, reversing the lateral input, exhausting grip or encountering a newly blocked path ends the turn and resumes real gravity, with the existing fall damage and death risk. This works near roofs and canal-wall bends provided the actual static colliders genuinely meet.

If a wall ends in empty air, is separated from the next surface by a gap, or has an obstruction, the character remains on the prior wall rather than magically snapping to the other one. The player may shimmy back, climb down, rest on dry ground, or deliberately release their grip.

## What makes a corner safe

- Only fixed, near-vertical collider faces: the original wall is hand-supported; the candidate adjoining wall must be static, face the character and have valid chest/head contact.
- Real join: the physical ray-contact points on the old and new faces must be within 28 cm of one another. The target normal is exactly the lateral wall's 90-degree turn; client packets cannot choose normals or destination coordinates.
- Proximity: the person must be within 45 cm of the old face's end, with a measured normal-to-wall stand-off of 38–84 cm.
- Full-path preflight: before granting a transfer, the server checks a short 30-simulation-tick quarter-arc through the standard Rapier swept human capsule and confirms the next static handhold. Each step is below 12 cm, and collision redirection exceeding 2.8 cm rejects the transfer. There is no instantaneous corner teleport.
- Continued authority: the server advances one small swept step per tick. A newly moved obstruction or missing destination face interrupts the action and causes an ordinary fall. Wall yaw, world feet, grip/stamina and fall risk are not driven by the animation.
- Visible result: the character uses a cornering motion state and a short arms-crossing animation, returning to hanging or ascending only after actual verified contact with the new wall.

## Input and interoperability

Controls are unchanged from the ledge system: hold Jump + A/D, or hold controller A + sideways stick. The client sends the bounded local lateral axis and held-grip intent. The server owns the collider normals, side selection, timing and all positions. Optional actor state climb_mode: "cornering" is sent to the existing hub snapshot, with the existing climb_shift indicating the confirmed motion direction. Older ascending and hanging modes remain compatible.

This deliberately supports solid convex outside corners first. Tight concave inside corners, curves, thin railings, free leaps between disconnected roofs, moving platforms and ceiling climbing are not treated as safe joins until tested as distinct physics mechanics. During an unsafe transfer, the player is never allowed to pass through a wall to create a shortcut.

## Validation and release

The new Rust tests exercise 90-degree turns on both sides, exact wall-normal transitions, missing/physically detached adjacent walls, obstructions in the arc, no teleport-sized server tick, successful hang continuation, and releasing grip mid-corner. The frontend tests confirm the separate corner pose, no animation root motion, server-authoritative yaw, and actual held-key behavior. The Driving Controls workflow runs the new tests alongside swimming, wall climbing and ledge tests. Existing World Builder server hub coverage includes the new Rust tests.

Release dependency: PR #527 swimming → PR #528 wall climbing/fall damage → PR #531 ledge hanging → corner transfer PR. No merge or staging claim until required checks pass and the merged source is actually deployed. Live testing should include a cornered canal retaining wall, a 90-degree building edge, a disconnected wall, a blocked transfer, and a fatal drop to solid ground.
