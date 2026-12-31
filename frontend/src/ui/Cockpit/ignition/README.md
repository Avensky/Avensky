# Ignition artwork and ring geometry

`../IgnitionSwitch.tsx` owns requests and press duration. The native version uses an invisible button projected over the center stack. It shares the same ignition commands as the large key in the controls panel. Motion of less than eight CSS pixels leaves the hold timer running.

The fitted BRZ uses a rotary key on the right of the hazard lamp. `vehicles/cockpit/brzIgnition.ts` exports the vehicle-space contact points and the local hand pose. `brzIgnitionHardware.ts` mounts the trim, printed face and key. The cap and button support a push starter when a vehicle specifies one. The BRZ remains keyed. The visible hand and key read the same local gesture. The engine light and audio use confirmed vehicle telemetry.

| Export | Editing responsibility |
| --- | --- |
| IgnitionArtwork | Non-interactive SVG: cylinder, labels, progress arc and key |
| IGNITION_ANGLES / IGNITION_POSITIONS | OFF/ACC/ON/START detents and labels; not vehicle heading |
| IGNITION_LABEL_RADIUS / IGNITION_RING_RADIUS | Label radius 54 and outer light radius 61 |
| ignitionViewBox | Canvas bounds follow the outer ring with padding |
| ignitionTravelPath | The held sweep follows the outer ring, outside all labels |

To move the light farther outside the labels, change `IGNITION_RING_RADIUS`; the view box and travel path follow it. Appearance/flicker lives in `styles/ignition.css`. `heldPhase` is transient input; only confirmed Rust resource STARTING controls crank flicker and relay clicks. Released START springs to ON. Reduced motion uses steady light. Do not paint engine-running state from a click or add a second starter timer/network sender.
