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
| Change driving camera | C; F6 also works | View | Inner Camera tab in the upper-right header |
| Get out | F | Y | Actions → Get out |
| Get back in / interact | F | Y | Get in / contextual action |
| Open Actions | Shift+C | LB + RB + View | Actions |
| Open Comms | Actions → Comms, or select the Comms button | Actions → Comms | Direct Comms button near bottom center |
| Pause | Esc | Start | Outer settings cog in the upper-right header (Pause menu) |

Driving-key hints follow the saved bindings. C is reserved for camera and F for
contextual interaction; F still serves its established combat action in an
eligible combat room outside the supported walking context. The camera order
is **Chase → Driver → Overhead**. Changing view preserves held driving input.
Camera shortcuts do not change the walking camera or operate through a menu,
text field or focused inspector.

LT's brake-to-reverse behavior applies to automatic Drive with RT released.
Explicit gear selections and manual shifting keep their existing behavior.
Holding both triggers keeps separate accelerator and service-brake inputs.

Stop on clear, level ground before getting out. The hint changes to **Stop to
get out** while the vehicle is moving faster than 0.25 m/s. The server still checks
speed, upright orientation, supported ground and doorway clearance. On foot,
approach either side of your own parked car to get back in. A tank, watercraft,
room without walking support or unconfirmed connection cannot acquire walking
support through the button.

The official shared Harbor is unarmed. Its server-owned room capability denies
weapon fire, combat ram and combat abilities; a remembered loadout or combat
binding cannot enable them. Ordinary steering, braking and vehicle collision
remain available. Competitive rooms retain their separate combat policy.

### Actions and Comms

The mirrored angled **upper-right header** contains Camera and the Pause/settings
cog. Camera cycles the view directly and shows the current angle; on foot, the
header keeps the cog while the existing behind-character camera owns the view.
There is no top-center Camera/Actions/Comms toolbar. **Actions** has its own row
above the physical driving controls, clear of the handbrake's transparent press
area, shifter and pedals. On foot, Actions stays beside the interaction controls.
F/Y still performs the direct contextual action without opening a menu.

One rounded **Comms** button stays near **bottom center**, with measured clearance
above instrumentation or physical control hit areas. It remains present when
optional HUD widgets are hidden and when switching between driving and walking.
Opening or collapsing the map does not reposition it; the utility column yields
to the header and Comms reservation. General Actions and dismissible hardware
brake hints retain a separate lower-right fallback when the optional HUD is hidden.

Actions opens six choices: the current **Get out / Get in / interaction**,
**Camera**, **Comms**, **Map**, **Mission Log** and **Controls**. The contextual
choice shows why it is unavailable, including movement, unsupported vehicles,
pending confirmation and being out of reach. It uses the same world/quest
requests as direct interaction; choosing a tile never creates a walker, grants
keys or completes a job locally. Camera is unavailable while walking or scoped.

The direct Comms button opens only the existing tactical categories in one press;
Back closes to the world and restores focus to Comms. A category or its Map
returns to Comms first. Comms opened from Actions still returns to Actions.
The existing keyboard/controller Actions shortcuts remain unchanged. Categories
and their command choices use the reusable rounded `ChoiceWheel` presentation.
The component owns no quests, vehicle interactions or equipment logic. The
current adapters retain session validation, command availability and navigation;
future outfit/weapon wheels are presentation reuse opportunities, not implemented
gameplay actions or entitlement bypasses.
Social lines can reach nearby drivers in the Harbor through the existing
server-validated speech request. The wheel identifies that nearby audience and
checks the session and listener group before sending. Other commands remain
**local previews**, with that limitation shown inside Comms. The Map keeps the
existing personal ping behavior. Mission Log and
Controls use their established pages, with Back returning to Actions and its
originating tile. Controls opens the page for the active input device.

The Actions header also has **Clear popups**, reachable with menu navigation and
Enter/A. It clears general hints, hit/status notices and the current mission
update, and hides the persistent driving-key help strip. The quest's history,
stage, payment and active GPS route are preserved.
Individual hints and hit notices have a visible Clear control; the compact
mission area also lets the player clear its update. New confirmed events can
still appear afterward. A dismissed old event does not restart its popup.

The brake/e-brake help strip also has its own **Clear** button. Its visibility
is saved on this device, so menus, reconnects and reloads do not bring it back.
Restore it with **Actions → Controls → Driving hints → Show**; the same option
appears in Settings' Keyboard, Controller and HUD tabs. The preference also
applies to the private garage's Steer/Gas/Brake hint strip. It does not hide
Camera, Actions, Comms, functional pedal labels or admission errors, and does
not change bindings, braking or the separate on-foot help.

Open **Mission Log** with L, its compact Missions entry or Actions. It keeps
quest details and completion receipts in the existing reader, with short
dismissible updates in the compact mission area. An update does not force the
reader open. Keep the compact option and the single foreground input owner
described in [Quest presentation](QUEST_PRESENTATION.md).

Navigate with arrows/D-pad, confirm with Enter/A and return one level with
Esc/B. Closing Actions restores play; opening it does not pause the shared
world. It uses the existing single-overlay input policy and release/rearm
guards. A new press is required to choose an action after opening the menu.

### Walking

| Action | Keyboard | Standard controller | Touch |
| --- | --- | --- | --- |
| Move forward / backward | W / S or up / down arrows | Left stick up / down | Move stick up / down |
| Turn character | A / D or left / right arrows | Left stick left / right | Move stick left / right |
| Run | Hold Shift, or activate the Run toggle | Press left stick (L3) to toggle | Tap Run to toggle |
| Jump | Space | A | Jump |
| Talk, collect or enter own car | F | Y | Contextual action |
| Look around | Drag the scene | Right stick horizontally | Drag the scene |

Forward follows the character's facing. Turning while moving changes that
heading; releasing the turn input keeps the new direction. Backward movement
retains the facing instead of turning the character around each input frame.
Analog stick strength controls pace within the existing walk/run speed limits.
The Run button shows the selected mode; holding Shift temporarily runs without
changing the toggle. The mode resets when the walking controls reset for a new
world or vehicle transition.

The camera follows behind the confirmed character facing. Dragging or the
right stick temporarily looks around without steering movement; releasing the
look input brings the view back behind the character. Nearby solid scene
geometry can shorten the camera distance. Camera obstruction probes are bounded
and exclude hidden geometry, authoring helpers and transparent markers; this is
not a physical-phone performance measurement.

Y has priority for the shared-world interaction. Outside that context, its
existing lights / eligible armed-vehicle action remains. Esc or controller B
cancels an active NPC conversation on foot. The normal driving e-brake input
is not sent to a parked car while walking. During character/vehicle preparation,
Escape, controller B
or the visible Cancel action cancels preparation. Once an authoritative entry
or exit is underway, it owns movement until the server completes it. After
pause, focus loss or that transition, release and re-engage a held controller
stick before moving again.

### Parking lever and controller shortcuts

The physical cockpit parking lever is separate from holding B. A quick lever
tap makes a brief e-brake pulse; a longer hold builds latched parking pressure.
Release leaves that pressure set. Tap the latched lever to release it. Do not
describe this as a momentary hold-and-release touch e-brake.

Bare **View** changes the driving camera. Keep **LB + View** for the cockpit,
**RB + View** for chat and **LB + RB + View** for Actions. Performance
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

Keep Camera and Actions outside hideable instrument groups. Use the active
input device for glyphs, including a controller connected to a phone, and read
remappable keys from preferences. Keep touch targets at least 44 px and the
Pause cog inside the safe area, clear of the map and interactions. Walking,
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
- Open Actions from driving and walking with the optional HUD hidden. Confirm
  disabled reasons, one server request per press, Comms/map Back paths and
  Mission Log/Controls return focus. Swipes and pointer cancellation must not
  activate a tile; stale sessions must not perform actions in a new room.
- Drive in the private garage: B brakes, Y parks, View changes view, admission
  locks input, and failed admission can retry.
- Inspect the compact mission entry and expanded Mission Log in desktop, phone
  portrait and short landscape, including a controller active on a phone and
  hidden instruments. Clear must dismiss presentation while preserving quest
  history, confirmed progress and reward receipts across menu returns.

Automated handler tests and browser viewport checks are distinct from a
physical phone/controller playtest. Report the executed checks and their
limits with each change.
