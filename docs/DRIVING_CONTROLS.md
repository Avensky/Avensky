# Driving controls

The default **Space** binding is the ordinary service brake. **B**, held down,
is the momentary e-brake. Releasing B releases that input; the cockpit parking
lever has its own latch.

## Shared world

| Action | Default keyboard | Standard controller | On-screen action |
| --- | --- | --- | --- |
| Accelerate | W | RT | Accelerator pedal |
| Steer | A/D | Left stick | Steering control |
| Service brake | Space | LT | Brake pedal |
| Brake, then reverse | S | LT, with RT released, in automatic Drive | Reverse/pedal controls |
| Momentary e-brake | Hold B | Hold B | See the separate parking-lever behavior below |
| Change driving camera | C; F6 also works | View | Camera |
| Get out | F | Y | Get out |
| Get back in / interact | F | Y | Get in / contextual action |
| Pause | Esc | Start | Pause on touch |

Driving-key hints follow the saved bindings. C is reserved for camera and F for
contextual interaction; F still serves its established combat action outside
the supported walking context. The camera order is **Chase → Driver → Overhead**.
Changing view preserves held driving input. Camera shortcuts do not change the
walking camera or operate through a menu, text field or focused inspector.

LT's brake-to-reverse behavior applies to automatic Drive with RT released.
Explicit gear selections and manual shifting keep their existing behavior.
Holding both triggers keeps separate accelerator and service-brake inputs.

Stop on clear, level ground before getting out. The hint changes to **Stop to
get out** while the vehicle is moving faster than 1 m/s. The server still checks
speed, upright orientation, supported ground and doorway clearance. On foot,
approach either side of your own parked car to get back in. A tank, watercraft,
room without walking support or unconfirmed connection cannot acquire walking
support through the button.

### Walking

| Action | Keyboard | Standard controller | Touch |
| --- | --- | --- | --- |
| Move | WASD / arrows | Left stick | Move stick |
| Run | Hold Shift | Press left stick | Push move stick farther |
| Jump | Space | A | Jump |
| Talk, collect or enter own car | F | Y | Contextual action |
| Look around | Drag the scene | Right stick horizontally | Drag the scene |

Y has priority for the shared-world interaction. Outside that context, its
existing lights / armed-vehicle action remains. B cancels an active NPC
conversation on foot. The normal driving e-brake input is not sent to a parked
car while walking.

### Parking lever and controller shortcuts

The physical cockpit parking lever is separate from holding B. A quick lever
tap makes a brief e-brake pulse; a longer hold builds latched parking pressure.
Release leaves that pressure set. Tap the latched lever to release it. Do not
describe this as a momentary hold-and-release touch e-brake.

Bare **View** changes the driving camera. Keep **LB + View** for the cockpit,
**RB + View** for chat and **LB + RB + View** for tactical controls. Performance
controls remain available through the Debugger: F3 toggles the overlay and
Shift + F3 opens its details. Focused performance controls retain their own
input handling. Controller button names refer to the
browser's standard gamepad mapping, using Xbox-style labels.

## Private garage Drive

The manual Drive option keeps the same meaning for the essentials: **F / Y**
parks and returns to the garage stations; **Esc** also parks. **C / F6 / View**
switch between its existing **Chase** and **Driver** views. Camera and Park are
also visible buttons. B applies the preview's low-speed brake instead of
immediately parking the car. Space remains a brake too. The preview has one
brake axis and does not simulate a separate drifting handbrake.

The cinematic Enter World departure retains its authored boarding and shutter
camera. Manual controls lock while world admission is pending. An unsuccessful
admission offers Retry without inventing a successful spawn or changing the
selected character or vehicle.

## Maintenance and verification

Keep the visible controls outside hideable instrument groups. Use the active
input device for glyphs, including a controller connected to a phone, and read
remappable keys from preferences. Keep touch targets at least 44 px. Walking,
driving, garage preview, menus and text entry each own their inputs explicitly.

When changing this contract, exercise the production keyboard/gamepad handlers:

- Hold throttle or steering while changing the camera; input must remain held.
- Release B and movement keys over a focused HUD control; no axis may stick.
- Open a menu, type, blur the window, unplug a controller and reconnect with
  held buttons; existing release and neutral-rearm protections must remain.
- Switch from keyboard to controller during play with automatic hints enabled;
  prompts must follow the device without depending on opening a menu.
- Try Get out stopped and moving, return beside the same car, and verify an
  unsupported vehicle does not send an invented exit request.
- Verify View modifier chords and focused performance controls independently.
- Drive in the private garage: B brakes, Y parks, View changes view, admission
  locks input, and failed admission can retry.
- Inspect the full HUD with quest readouts in desktop, phone portrait and short
  landscape, including a controller active on a phone and hidden instruments.

Automated handler tests and browser viewport checks are distinct from a
physical phone/controller playtest. Report the executed checks and their
limits with each change.
