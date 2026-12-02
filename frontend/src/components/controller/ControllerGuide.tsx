import { ControllerButton, type ControllerKey } from "./ControllerButton";
const controls: [ControllerKey, string][] = [
  ["RT", "Accelerate"],
  ["LT", "Service brake · automatic Drive: stop, then reverse with RT released"],
  ["LS", "Steer · press to reset"],
  ["RS", "Aim while armed · press angle lock; otherwise downshift / dyno"],
  ["A", "Shift up · record when recorder is visible"],
  ["B", "Hold for the momentary e-brake; release to let it go"],
  ["X", "Engine"],
  ["Y", "Get out / get in / interact in supported open worlds · otherwise weapon cycle / lights"],
  ["LB", "Tank Ram · Mechanic revive · BRZ shield boost · NOS boost on other cars"],
  ["RB", "Tank cannon · Mechanic health pack · armed car fire · otherwise horn"],
  ["D-PAD", "Tank: left team barrier, right secondary fire, up reset turret, down scope · cars: up hazards, down radio"],
  ["START", "Pause / resume"],
  ["VIEW", "Change camera: Chase / Driver / Overhead · LB + View cockpit · RB + View chat · LB + RB + View Actions"],
];
export function ControllerGuide() {
  return (
    <>
    <div className="controller-guide" aria-label="Driving controller shortcuts">
      {controls.map(([button, label]) => (
        <span key={button}>
          <ControllerButton button={button} />
          {label}
        </span>
      ))}
    </div>
    <p className="controller-guide-note">On foot: left stick up/down moves forward/back; left/right turns. Press it to toggle Run. Right stick looks around, then returns behind you; A jumps; Y interacts or gets into your car; B leaves a conversation or cancels preparation. Stop your car before getting out.</p>
    <p className="controller-guide-note">The parking lever is separate from held B: a quick tap from released pulses the e-brake; holding increases latched parking pressure. Tap the latched lever or its metal tip to release.</p>
    </>
  );
}
