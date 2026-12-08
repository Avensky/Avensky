# Human Surface-Follow Traversal — Inside Corners and Curved Walls

This system milestone continues the existing swimming, vertical wall grip, ledge hanging, shimmy, and convex-corner work in PRs #527, #528, #531 and #534. **There are no map, shore, city, building, road or asset changes in this PR.** The separate world rebuild remains responsible for actual canal and building geometry.

## New supported surfaces

**Inside corners (concave 90°):** When a human holds Jump and shimmies toward an inner wall junction, the server requires hand contact with *both* genuine fixed faces. Only a supported, near-perpendicular connected pair can initiate a short, in-place, approximately 0.37-second pivot. The avatar's server yaw follows the measured wall normal in incremental steps, then transfers its grip to the adjacent surface. The player continues to climb, shimmy, hang, or descend from there. Moving away, releasing Jump, an exhausted grip or loss of either face stops the transfer and restores gravity/fall damage.

**Curved or gently faceted walls:** While shimming, a dedicated geometry sampler advances the existing Rapier human capsule a very short distance and checks the next real hand-height and head-height collision normals. It accepts a small bounded normal change (at most 22° per physics step), keeps a plausible hand stand-off and never trusts a drawn spline, user-reported normal or camera yaw. Smooth canals, rounded building sides and angled masonry panels can therefore guide a handhold over distance. An abrupt, unsupported angle is *not* a curved path and must still use a separately verified corner handoff.

## Physics and safety

- The server's rigid-body query pipeline is the only authority. Two different elevation probes must hit a solid, near-vertical static face. Actors cannot climb moving vessels or pass through decorative/non-colliding masonry.
- At a true inner corner, existing old/new wall hits must both be reachable at once and still exist near the actual intersection. Detached panels with a gap, out-of-reach walls and missing corner colliders are refused.
- Inside-corner turns rotate in place while the human stays within its last verified safe capsule position. Curved shimmy uses collision-swept translations and rejects excessive collision redirection.
- The existing grip timer continues to decline while pivoting. It cannot be refilled by releasing in midair. Letting go or losing support resumes human fall physics, injury and death checks.
- Straight walls take a fast early-exit path through the geometry sampler; a more expensive surface search runs only when a curve changes the contact normal. No new rendering meshes, persistent NPCs or authored-map data are introduced.
- The player keeps the same controls: **hold Jump + A/D**, or controller A + sideways stick. Up/down, mantling, treading water and recovering on a real dry ledge behave as before.

## Validation

Server unit tests cover two verified inside-wall contacts, no transfer when a second wall is detached or missing, bounded incremental yaw and traversing the surface of a real curved cylindrical collider without unearned jumps. Server human integration tests cover continuing into a new wall face, safe release from mid-pivot, and refusing disconnected walls. Frontend tests verify existing hanging/shimmy/cornering poses and the authority of server yaw and world feet. The project's World Builder CI runs the Rust human movement tests, while Driving Controls runs frontend movement tests.

**Release dependency:** PR #527 → PR #528 → PR #531 → PR #534 → this PR. Each needs current-head CI and a true staging deployment before claiming users can swim, climb and traverse inner or curved corners live.

**Deliberate limits:** very acute concave corners, irregular overhangs, moving platforms, free-air jumps between disconnected walls, and curved non-colliding meshes are not automatically climbable. Surface-following requires actual matching collider fidelity in the world being built in the other chat.
