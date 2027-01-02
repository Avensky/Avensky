# Feature previews

Open these pages through the local Vite server with the usual game assets installed. The World Builder fixtures use the same panel, canvas and local preview storage. They do not start a game session or run the Rust simulation.

| Preview | Local path |
| --- | --- |
| City with the example layout | `/previews/world-builder.html` |
| Road precision with authored layout | `/previews/world-builder.html?map=road_precision` |
| Workshop Yard with authored layout | `/previews/world-builder.html?map=workshop_yard` |
| Universal editor | `/previews/universal-editor.html` |

The World Builder pages resolve models from the normal catalogs. The retired standalone exports embedded a partial asset list and stubbed the vehicle and map selectors.

`garage-editor.html` uses the actual Edit Garage menus and the shared live garage. Run the app Vite server and open `/previews/garage-editor.html`. It starts at Overview with no selected furnishing. The fixture owns an in-memory account layout; Save and Reload stay local and do not contact the account API. Appearance controls still use the normal device preferences. The room model and public furnishing assets must be available locally for scene and portrait inspection.

The preview loads the public entry stylesheet at runtime, matching the live backdrop. Check the header with that stylesheet before and after the editor styles; the left Back/section group must remain joined at the top in either order.

Check the single header row in landscape and portrait: branded Back, Overview / Objects / Layout / Utilities, then the mirrored Undo / Redo / Save actions. Check Edit Object → placement → Confirm / Cancel, the upper-right floor plan, Utilities detail rows, touch scrolling, and keyboard/controller focus. Q/E or LB/RB cycle the header; directional input moves the selected furnishing while the stage is focused; 1/3 or LT/RT rotate it. Native Tab can reach the placement buttons, and Move · Rotate returns focus to direct placement. This fixture is for UI verification, not account persistence or device performance measurements.

## How to edit

`animation-library.html` runs the actual Wardrobe Emotes/Poses controls in the
shared LiveGarage with one equipped hero. Start Vite with
`AVENSKY_LOCAL_HUB_PREVIEW=1` and locally installed stock assets, then open
`/previews/animation-library.html?hero=vesper&tab=emotes&device=touch`.
Use `hero=rook`, `tab=poses`, and `device=keyboard|controller` for the other
fixture choices. The tab installs memory-only storage before the app imports;
no account bootstrap, socket or remote save is mounted. Readiness is available
through `window.animationLibraryPreview.ready`, and
`window.animationLibraryQA.snapshot()` reports scene and hero counts.

The reproducible runner is `scripts/audit-animation-library-ui.mjs`. It accepts
`--viewport 390x844` (also check 844x390 and 1366x768), `--hero vesper|rook`, `--output <json>` and
`--screenshots <directory-outside-the-repository>`. Supply Playwright/Chromium
through `PLAYWRIGHT_MODULE_PATH`, `CHROMIUM_EXECUTABLE_PATH` and optional
`CHROMIUM_ARGS_JSON`. Run one viewport per process in memory-limited software
renderers. These are layout/input fixtures, not account persistence or
physical-phone performance evidence. See the [animation audit](../../docs/animation/audits/2026-12-02-library/README.md).

`harbor-world-editor.html` runs the real World Projects, layered editor and WebGL scene against the generated Harbor Loop document. Its project namespace is isolated from player device drafts. Run the Vite app and open `/previews/harbor-world-editor.html`. Create two Harbor Loop projects, navigate district → block → building, place an object, Undo/Redo, return to projects and reopen each draft. Check the common top header with the public entry stylesheet in both load orders. Inspect 844×390 and 667×375 landscape phones, 390×844 and 320×568 portrait, and desktop with enlarged menu text. This fixture does not admit a multiplayer session or prove physical-device performance.

Run the app Vite server and open the relevant preview path. The road kit virtual bundle needs its dedicated build script. For full gameplay, start Rust. Preview source must use the same store/document/render modules as the app.

## Compare imported motion against the current hub

From `frontend/` with dependencies and local hero assets installed, run
`AVENSKY_LOCAL_HUB_PREVIEW=1 npx vite --host 127.0.0.1 --mode staging`.
Open `/previews/motion-import.html?hero=Dorian` or use `?hero=Vesper`.
Dorian requires the private [playable export](../../docs/assets/ROOK_DORIAN_CHARACTER.md).
Vesper uses the Git LFS portrait GLB. Both use the locomotion audit's prepared,
dressed model. Switching hero reloads the page, so reselect the source file.
This page is separate from the game and requires no socket or save.

On Vesper, the outfit selector lists installed trousers. Select a pair
to compare the same fitted import in the Shop Crew skirt (left) and pants
(right). Outfit changes keep the source file, playback time and camera.
Use Back to inspect the waistband and cuffs. Export writes the pants fit
with the garment ID in the filename. Default comparison restores the
original view. To start with Ribbon flares, use `?hero=Vesper&pants=pants-04`.
Install the private trousers and a compatible wardrobe body
(`vesper-body.glb` or the Git LFS `gothic-02.mobile.glb`) before starting Vite.

Select a self-contained humanoid GLB or animation FBX. Start with a neutral
A or T pose, both shoes level, Y up and the actor facing +Z after loading.
The importer recognizes the Quaternius mannequin and common Mixamo names.
Keep one skeleton and one unambiguous name per joint. A Unity controller or
a standalone Unity animation asset must first be exported by its owner.
For FBX, keep the skeleton at rest and the action in a separate take.
An FBX with the first stride baked into its default transforms can bias
both feet even when the animation channels are correct.

The forward gaits use the [free Standard library](https://quaternius.itch.io/universal-animation-library)
by Quaternius (CC0), [no-root-motion GLB](https://github.com/Seyamalam/blood-league-kickoff/blob/aa02a4e6d8337a0604d2da131bcbbeb1f01badf0/public/assets/vendor/quaternius/universal-animation-library.glb)
with SHA-256 `4c748767741a3e495d89667b9a218b690ba9810b9517a12e960780e3ca72c4e9`.

The hub samples `Walk_Loop`, `Jog_Fwd_Loop` and `Sprint_Loop`. From
`frontend/`, regenerate all three with
`node scripts/bake-hub-walk.mjs /path/to/universal-animation-library.glb`.
The script checks the source digest before writing `src/game/hub/walkSource.ts`
and `src/game/hub/runningSource.ts`.
Keep source models, private garments and fitted hero exports out of git.

At rig creation, Dorian and Vesper fit the walk at 1.05 m/s using the same
solver as the importer. Vesper's Ribbon flares add clearance only to the
raised foot. The hub adds its wrist roll and advances the two-step cycle
using displayed travel and fitted stride length. Rook and incomplete rigs
keep their procedural gaits. Brisk and run use compact mirrored samples for
arm drive, trunk motion and recovery with the hub's existing contact timing.
Backpedal and traversal retain their own clips. The comparison's current
side follows this selection. See the [fit decisions and review notes](../../docs/animation/LOCOMOTION_REVIEW.md).

| Source | Current | Speed |
| --- | --- | --- |
| Idle_Loop | Idle | stationary |
| Walk_Loop or Walk_Formal_Loop | Walk | 1.05 m/s |
| Jog_Fwd_Loop | Brisk | 2.45 m/s |
| Sprint_Loop | Run | 5.15 m/s |

The grid moves at the selected speed. Each side plays at its own cadence.
Use the camera, half-speed, pause and scrub controls to inspect toe contact,
elbow clearance and the loop seam. Turning Loop off preserves the final
sample and source timing. Choose Idle for a stationary clip.

Looped Walk imports correct excessive forward lean while keeping the
source nod and arm swing. Vesper uses a narrower stance, softer arm swing,
a slight hip drop and a shorter stride limit. Her cadence adjusts to keep
the same ground speed. **Compare walk to idle** shows the original import
on the left and the fitted walk on the right. Both ease into Avensky's
existing idle. Replay or scrub to inspect the last step. This stop is
preview-only and the exported walk still loops.

**Export fitted JSON** writes an Emote for the selected rig. Bind it with
`buildEmoteClips` on that rig. Keep licensed inputs and outputs outside git.
The importer samples body rotations, arm directions, finger bend, vertical
bob and foot roll, then fits the gait to the measured leg lengths. Horizontal
travel is removed and the existing game solver handles the fitted limbs.
Wrist twist, facial curves, props, root turns, contact-dependent traversal
and lane changes are outside this forward gait preview. Check the result on
each outfit before adding any motion to the game. No catalog or server state
changes when previewing or exporting.

Run `node --test tests/humanoid-motion.test.mjs` for source restoration, loop
closure, travel removal, ground sweep and malformed input tests. These tests
use a public rig fixture and do not require the source pack.

## Automated hand and joint review

Open `/previews/home-greetings.html` with the fitted actors installed.
**Auto** checks the current take after loading or changing the action,
cast or configuration. Results are cached for the session. **Check scene**
repeats the scan. **Check all** covers 51 scenes and 146 Dorian and Vesper
cases including both bed sides, six table arrangements, 27 coffee paths, 27 water paths,
three guest refill paths and
two matches covering all nine sign pairs. The development preview also
requests the Rook dap, which requires his local model.

Expand the result and select a flagged peak to pause at the sampled frame.
Drag to orbit the affected joint and step with the arrow keys. Amber marks
a review threshold. Red marks a higher threshold or a check that could
not run. **Stop** keeps a partial report. **Save JSON** exports the last
report with the limits, maxima and flagged times by actor and side.

The probe reads the posed skeleton at 60 Hz including the final pose.
It separates wrist bend from roll, tracks forearm roll and checks for sudden
joint or finger rotations. It also measures hand reach error and estimates
palm and forearm penetration along a spine-to-neck capsule. Only clips
designed to return to their starting pose compare hand positions and
rotations at the endpoints. Distances use millimetres and angles use
degrees. Review tolerances live in [joint-check.mjs](./home-greetings/joint-check.mjs).
Inspect finger contact, clothing and prop intersections visually.

From `frontend` run the following commands with Playwright and Chromium
installed and the local Vite preview running.

```sh
node --test tests/home-joints.test.mjs tests/evening-activities.test.mjs tests/sofa-activities.test.mjs
node scripts/check-home-joints.mjs --url http://localhost:5174/previews/home-greetings.html --json home-joints.json
```

Use `--file path/to/preview.html` for an offline build. Incomplete runs,
page errors, unavailable assets needed by a case and red findings exit
nonzero. Add `--strict` to fail on amber findings too. For a browser test,
await `window.homeMotionQA.scanAll({fast:true})` or
`window.homeMotionQA.scanCurrent()`. Keep private models, offline builds
and generated reports outside the repository.

## Mirror practice and grooming

Open `/previews/home-greetings.html?take=mirror` and choose Dorian or
Vesper. The preview mirror reflects the posed actor from the current
camera. Reverse changes shoulders. Rotate behind the glass for an
unobstructed look at the face. Check the wave at 2.17 s, the hand near
the chest at 3.55 s and both palms at 4.82 s. Watch the sleeves and
wrists on the way down and the nod at 6.32 s. The basin and mirror
share one local reservation. Both are preview fixtures.

Open `/previews/home-greetings.html?take=makeup` for Check makeup.
Select either hero. Watch the eyelid check at 1.67 s, then use Hands
to inspect the right fingertips at 2.62 and 3.46 s. The hand lifts
between taps and clears before the head turns to the opposite cheek.
Reverse shows the other shoulder. Check the smile and return by 7.20 s.
This inspection uses the same mirror and does not edit appearance.

Open `/previews/home-greetings.html?take=collar` and switch between Dorian's
Original 06 shirt and Vesper's fitted high collar using the actor selector.
Watch the mirror, then use Hands at 2.38 s and 3.54 s. Check the fingers
against both edges, the outward release at 3.80 s and the sleeves as
the hands drop. The take leaves the outfit unchanged.

Run `node --test tests/practice-mirror.test.mjs tests/basin-activities.test.mjs`
from `frontend` with Three.js installed. The reflection tests check camera
math and render state. Review the rendered glass separately in WebGL.

## Basin routines

Open `/previews/home-greetings.html?take=wash` or `?take=dry`.
Choose Vesper or Dorian below the scene list. Inspect Wet hands, Rub palms,
Rinse, Blot and Rest using Hands and the side view. Both takes return to
standing. The sensor tap, folded towel and toothbrush are local preview fixtures.

Open `/previews/home-greetings.html?take=facewash` for Wash face.
Check both actors in Hands and from the side. Follow the scoop below
the tap at 1.76 s, closed eyes just before the splash at 3.31 s and
the cheek strokes at 4.16 s. Check that fingers move away from the
face before the arms lower, drip over the bowl and rest at 7.60 s.

Open `/previews/home-greetings.html?take=rinse` and select either hero.
Watch the hands catch the water at 1.62 s, clear the tap at 2.43 s and
tip toward the lips at 3.46 s. Check the pinkies in Hands, then use the
side view to inspect the release over the basin and the return to rest.
The water follows the pose clock and resets on a seek or take change.

Open `/previews/home-greetings.html?take=brush` for Brush teeth. Choose
Hands to follow the brush from the stand to the mouth and back. Check
the grip on pickup, the strokes from the side and the release at the stand.
Run `node --test tests/basin-activities.test.mjs` from `frontend` for
reservation, water, clearance and recovery checks.

## Dinner and bedtime

Open `/previews/home-greetings.html?take=supper` with the same characters
used in the loft scenes. Set Places to 2, 4 or 6 and switch Aisle to
"Near end blocked" to test the opposite entry and hand. The near and far
options on a two-place table address the same chair from opposite sides.
Additional diners reuse the two hero rigs with palette changes. The dining
set is preview geometry. Only end access is exercised. Seat selection is
local and is released on switching scenes.

Use `?take=bedside` followed by `?take=sleep` on the same side of the bed.
Vesper sits down, checks a message, puts the phone back and rests her
hands. The second clip starts at the matching seated position, brings her
legs onto the mattress, draws up the covers, then wakes her and returns
her to standing. Dorian stays on the other half. The hand targets and
bedding are evaluated at the current playhead time. The display simulates
a reply locally. The blanket is shaped for this bed and these two rigs.

The bedroom uses the private Gray House asset at
`frontend/public/models/interiors/gray-house/Bed-LOD1.glb`. Install it
locally before reviewing either bed scene. Other clips can run without it.
Use Hands to inspect the grip, Overhead for the aisle and legs and Full
body for the exit. From `frontend`, run
`node --test tests/evening-activities.test.mjs tests/sofa-activities.test.mjs`.

## Loft sofa and home activities

The [everyday animation roadmap](./LIFE_ANIMATIONS.md) tracks actions,
their review status and the checks for each milestone.

Open `/previews/home-greetings.html?take=photo` with the private hero and
Loft 13 sofa models installed as described below. The sofa surface is
0.376 m high. Try `reply` for a solo message, `selfie` for a timed shutter,
`novel` for turning a page and `story` for reading together. The phone and
book are procedural preview props. Their contents are local drawings.
The shutter does not take a picture or write to the account.

Scrub back and forth at the point, page turn, shutter and return to rest.
Check Hands, the side angle and each face. Review body clearance again
for any change to the sofa or wardrobe. The two seated roles use the
same world heading. Solo scenes load only Vesper.

Run `node --test tests/sofa-activities.test.mjs` from `frontend` for the
motion and event checks. The tests do not require private assets.

## Home greetings and dining chairs

Run `npm run dev` from `frontend` and open
[Home greetings](http://localhost:5174/previews/home-greetings.html).
**Scrape scraps** (`?take=scrapeScraps`) is a new 9.4-second
tested preview for both heroes. The left hand steadies the supported
plate while the right hand moves two separate scraps into a caddy and
returns the same scraper. Inspect grip at 1.5 s, the two passes near
2.65 and 4.8 s, overhead at 3.39 s, release at 6.95 s and rest
at 9.4 s. This uses generated fixtures, not owned inventory/colliders.
Seven focused tests and cumulative 430 Node tests pass. The fresh fitted
strict browser audit passed all 230 cases (66 scenes). Minor rim/handle
contact refinements and user visual approval remain open. See
[LIFE_ANIMATIONS.md](LIFE_ANIMATIONS.md) for exact times and coverage.

**Stack plates** (`?take=stackPlates`) adds one used plate to
two stable ceramic plates already on the collection tray. Choose
the hero and left/right tray. Inspect both grips at 1.50 s,
alignment at 3.40–3.93 s, settling at 4.59 s, release at 5.24 s
and planted rest at 7.8 s. The supporting plates never move.
The tray is reserved against other dining actions; missing,
unstable, dirty-with-loose-food or wrong-count stacks deny use.
Changing takes rolls back the local preview. The generated dishes
and table are not owned inventory or world collision proof.
Run `node --test tests/stack-plates-activities.test.mjs`.

**Clear the table** (`?take=clearTable`) is a 7.8-second standing
solo action for the fitted Dorian and Vesper. Select a left or right
collection tray; the same used plate moves from its place into the
tray by two-handed grip and settles before release. Seek 1.50 s
(grip), 2.36 s (lift), 3.68 s (carry), 4.59 s (supported on tray),
5.24 s (release), and 7.8 s (rest). Fixture geometry is generated;
actual owned dish/table colliders and walking to the sink are
not part of this take. Missing or displaced props, loose food,
blocked approach, occupied tray/seat/hands, interruption and
competing local claims deny or cancel the preview. Run
`node --test tests/clear-table-activities.test.mjs` from frontend.

**Pack leftovers** (`?take=packLeftovers`) is a 6.8-second seated
solo food transfer on either fitted hero. Select Bread roll or
Fruit; seek 1.55 s (grip), 2.60 s (carry), 4.24 s (supported in
the box), 4.55 s (opening fingers) and 6.8 s (rest). The open
box and remaining-food dish are generated fixtures, not owned
inventory proof. The same portion has exactly one owner;
missing/occupied/closed container, occupied seat and hands,
displacement, obstruction or interrupted claims deny use.
Sealing and storing the box are separate future handoffs.
Run `node --test tests/pack-leftovers-activities.test.mjs`.

**Thank the cook** (`?take=thankCook`) is a short seated thank-you
after a meal, with Dorian Original 06 and Vesper in corset and
pants facing each other. Select Diner and Reply to swap the roles
and play a warm acknowledgment or a gentle decline. The diner's
open palm and nod peak around 1.08 s; the cook replies around
2.65 s. Both hands rest by 5.4 s. Hands follows the active person,
with Reverse, Overhead, Full body and face close-ups available.
There is no shared contact or prop transfer; both empty personal
plates stay put. Local claims check meal completion, both seats,
hand availability, plate presence, clear approach and contention;
interruption releases only the ticket's claims. Run
`node --test tests/thank-cook-activities.test.mjs`. These are
private preview fixtures, not live relationship or inventory updates.

**Offer last piece** (`?take=lastPiece`) seats the two fitted heroes
across the round table with a single roll on the shared platter.
Select sender and reply. The sender invites with an open palm
without touching the roll. The accepting recipient nods and moves
the roll to their own plate, with pickup at 4.15 s, lift at 4.87 s,
placement at 6.84 s, release by 7.44 s and rest at 10 s. Decline
keeps the roll on the platter and finishes at 4.6 s. Hands follows
the roll; Reverse, Overhead and Full body show grip and returns.
Local claims check both seats, hands, paths, the one available
portion and an empty recipient plate. Interrupted play releases
only its own claims and resets an intact fixture, never an externally
displaced item. Run `node --test tests/last-piece-activities.test.mjs`.
The table, plates and roll are generated review fixtures; no
live inventory transfer, consumption or server consent is implied.

**Raise a glass** (`?take=raiseGlass`) seats Dorian Original 06 and
Vesper in corset and pants facing each other at the two-place black
round table. Select Lead and Reply. On Accept the leader lifts their
own upright water glass, the partner follows 0.35 s later. Decline
leaves the partner's glass on its coaster while the leader acknowledges
and raises their own. This is not the existing Cheers/clink action:
no collision, sharing, sip or refill. Seek pickup at 1.25/1.60 s,
raised glasses at 3.4 s, lowering and release at 6.0/6.35 s, and
rest at 8.2 s. Hands follows the leader; Reverse and Overhead
inspect both grips and separated glasses. Local seat, item, hand,
obstruction and response checks prevent competing meal actions;
interruption releases only the fixture's claims. The glass, coaster
and round table are preview fixtures, not owned inventory or live
multiplayer. Run `node --test tests/raise-glass-activities.test.mjs`.

**Talk while eating** (`?take=mealTalk`) seats Dorian Original 06
and Vesper in corset and pants across the two-place round table.
Select Lead and Reply. On Accept they gesture, listen, alternate
their personal roll and fruit bites, and rest by 19 s. Seek the first
bite around 5.9 s and the second at 14.26 s; the remaining portion
returns to its own plate before that actor speaks. Decline has no
consumption and ends at 4.6 s. Hands follows the speaker/eater;
Reverse, Overhead and Full body show palms, props and returns.
The local reservation validates both places, food/plate presence,
busy hands, paths, competing claims and the recipient's reply; it
releases only its own claims on interruption. The shallow plate lip
is a preview fixture. No dialogue audio, jaw morph, owned prop
physics, real consumption, Rook or server synchronization is implied.
Run `node --test tests/meal-talk-activities.test.mjs` from frontend.

**Pass a dish** (`?take=dishPass`) uses a two-seat round table. Select
sender (Dorian or Vesper) and reply (Accept or Decline). The accepted
dish remains supported: grip at 3.15 s, shared center at 4.45 s,
ownership at 4.66 s, sender clear at 4.96 s, recipient settles
at 6.35 s, releases at 6.82 s and returns to rest at 8.80 s.
Decline leaves the dish untouched. Use Hands, reverse and Overhead to
inspect both grips, then Full body to review the returns. The local
preview claims the actors and, on acceptance, the table, dish and
seats; a missing, displaced, blocked or occupied object cancels
without duplicating it. Owned props, Rook, larger layouts and
authoritative multiplayer transfer remain unverified.

**Use a napkin** (`?take=napkin`) lets either fitted hero lift one
personal folded linen from beside their plate, softly dab the lips
twice, set it back on the table and release. Use Solo actor, Hands,
Reverse and Full body. Seek grip at 1.56 s, both contact poses at 3.35
and 3.94 s (withdrawal at 3.69 s), set down at 5.98 s, release at
6.45 s and rest at 8.40 s. One linen owns the right hand until it
lands; the free hand stays at the actor's side. The preview denies
missing or moved linen/plate, busy hands, an occupied seat, blocked
reach and local table contention. The generated folded linen and
round table are review fixtures; owned cloth/colliders, cloth
simulation, Rook, larger layouts and server ownership remain open.
Run `node --test tests/napkin-activities.test.mjs` from frontend.

**Take a bite** (`?take=bite`) lets Dorian Original 06 or Vesper
in corset and pants eat one bread roll or fruit from a personal plate.
Use the Solo actor and Serving controls. Seek grip at 1.56 s, lift
at 2.56 s, mouth contact at 3.38 s, bite at 3.66 s, return to the same
plate at 5.65 s, release at 6.16 s and seated rest at 8.00 s. Hands
follows the food upward; Reverse and Full body show the palm rotation,
free arm, planted feet and recovery. Only the selected item changes its
visible geometry; reverse seek restores the same preview state. The
fixture rejects busy hands, blocked reach, missing food, displaced
props, occupied seats and conflicting local claims. Preview reset is
not restored inventory. The two-seat black table, food and plates are
generated fixtures, not confirmed owned colliders. Chewing/jaw morph,
utensil bites, other layouts, Rook and authoritative consumption/drop
remain open. Run `node --test tests/bite-activities.test.mjs` from frontend.

**Take a portion** (`?take=portion`) lets either fitted hero take
one bread roll or fruit from a shared dish at the round black preview
table. Switch actor and serving, then seek grip at 1.55 s, lift at
2.27 s, landing at 4.24 s, release at 4.84 s and seated rest at
6.80 s. The selected mesh moves exactly once while the second serving
and the other place stay fixed. Hands, Side and Overhead reveal
the thumb, finger pads and outside recovery arc. The local fixture
claims the table, serving dish, portion, personal plate and seat;
busy hands, an unavailable or occupied item, a blocked reach and
a lost claim prevent or cancel the take. Replay resets the preview,
not an authoritative inventory. The two-seat table and food are
generated fixtures; owned props, larger tables, Rook and live
multiplayer remain unverified.

**Call everyone to eat** (`?take=dinnerCall`) starts with one ready
serving platter and a fully set table. Choose 2, 4 or 6 places, the host
(Dorian or Vesper) and the guest's reply. The host raises the table-side
hand at 1.36 s, opens it toward the setting at 2.50 s, and lowers it.
The other hero nods or gently declines at 3.80 s; both return to rest
at 6.90 s. Hands, Side, Overhead and Full body reveal the gestures and
the aisle. The guest response is for one visible representative; no
other diners are spawned or moved. The local reservation checks the
meal, table, free chair, both actors and approach, and declines without
claiming a seat. It does not implement voice, walking, persistent
invitations, item/need changes or authoritative multiplayer. Fixtures
are generated, not verified owned dining assets.
From `frontend` run `node --test tests/dinner-call-activities.test.mjs`.

**Set places** (`?take=setPlaces`) uses one rigid bamboo breakfast tray
with plate, knife, fork and napkin. Choose Dorian or Vesper, 2, 4 or 6
diners and the current place. Earlier settings are already arranged;
later ones are not visible. The host begins beside the pulled-back
chair. Both palms grip the side lips at 1.50 s, carry across the table
at 2.35–3.65 s, lower at 4.57 s, release at 5.21 s and return to rest
at 7.80 s. Use Hands, Side, Overhead and Full body. Each place is a
separate take; moving between seats and persistent table state are
not implemented. Missing/displaced settings, occupied seats,
obstacles or busy hands deny or roll back local preview claims. The
furniture and props are generated fixtures, not verified owned assets.
From `frontend` run `node --test tests/set-places-activities.test.mjs`.

**Cook alongside a partner** (`?take=cookTogether`) gives Dorian and Vesper
separate boards 1.30 m apart at one Loft 13-sized island. Switch Tasks
to swap batter and soup seasoning. Choose Vesper’s reply: Accept
starts staggered independent tool cycles (look at 0.52 s, both grip
at 5.65 s, release at 8–10.9 s, rest at 12 s); Decline shows a
brief head shake and acknowledgment without claiming utensils.
Use Hands, Side, Overhead and Full body for clearance. An accepted
offer claims the island and both tool sets atomically; missing items,
a blocked lane, busy hands or either actor leaving cancel and free the
local preview claims. Food state is deterministic on seek. This is
a fitted preview with generated kitchen fixtures, not authoritative
multiplayer, production collision or owned-inventory validation.

**Notice burnt food** (`?take=burnt`) starts with one charred meal in a
conventional single-handle skillet on an already unpowered hob. Both
solo heroes notice residual smoke at 0.96 s, recoil on planted feet, waft
with an open right hand at 2.45–3.59 s, then lower the arm by 4.95 s and
look back at the meal before rest at 7.4 s. The left hand remains free.
The food and pan never move. Missing or displaced props, a powered hob,
unspoiled food, a blocked/occupied station or busy hands deny or cancel
the local preview. Rewind is deterministic and release frees the claims.
No fire, cleanup, food/need mutation or two-client authority is simulated.

**Reheat a meal** (`?take=reheat`) starts with one plated meal already
inside a closed microwave. Select either solo actor (or add `&solo=Dorian`). Inspect the right
index finger at 1.48 s and 2.76 s as the timer and Start controls depress.
Watch the rotating plate and interior light through the window. The
30-second display is compressed into the preview. At 6.64 s it reads
zero and the meal is warm. The door remains closed; retrieval is a
separate action. Rewind or interruption resets the preview meal and
local claims. Missing power, a displaced meal or an open door blocks
the cycle.

**Take out a hot dish** (`?take=hotDish`) starts at an already open oven.
Select either solo actor. Both wear oven mitts and grip the front
flange of a normal baking tray. Inspect their padded grip at 1.72 s, then
watch from overhead as the tray clears the shelf by 3.78 s. At 4.89 s
the tray rests on the trivet. Check the staggered release at 5.59 s and
both arms at rest at 7 s. Replay restores the single loaded dish to
the shelf. This independent preview uses an open insert, baking tray and trivet
on the Loft 13 island footprint.

**Slide a dish into oven** (`?take=oven`) starts with a casserole on
the extended rack of a countertop drawer oven. Check both grips at
1.65 s, rail clearance from overhead at 3.05 s, the latch at 3.85 s
and release by 4.52 s. Interruption clears the local reservation.

**Check oven** (`?take=ovenCheck`) starts later with browned rolls
behind the closed window. Use Full body at 2.91 s to inspect knees
and feet. Both takes use preview fixtures on the Loft 13 footprint.
The two food states are independent and do not advance game time.

**Transfer to a plate** (`?take=plate`) uses one pancake and a flat
griddle. Select either solo actor. Watch from the side as the leading
edge touches the plate at 3.48 s. Switch to Hands at 3.79 s to check
withdrawal and Overhead at 4.04 s to check centring. Return both grips
to the hob before the hands open. Replay resets the serving. The plate
and cookware use local preview claims only.

**Drain a pot** (`?take=drain`) starts on a rack over a preview sink.
Choose Dorian or Vesper. Inspect both grips at 1.66 s, the stream
between the rails at 3.56 s and the pivoting handles at 4.63 s.
Check that the pot settles before the fingers open and both hands
return by 8 s. The sink insert and straining pot use local claims.
Rewind resets the flow. There is no inventory or network change.

**Boil water** (`?take=boil`) starts with preheated water on a preview
induction hob. Use Hands to inspect the right grip and dial at 1.50 s
and 6.69 s. Overhead shows bubbles building to a rolling boil.
Power reaches zero at 7.24 s while the steam lingers. Watch both hands
return clear of the pot. From `frontend` run
`node --test tests/boil-activities.test.mjs`.

**Flip a pancake** (`?take=flip`) uses a two-hand skillet on the
Loft 13 island footprint. Check the dip at 2.90 s in Hands, then orbit
to see the pancake leave the pan at 3.10 s. Overhead shows the browned
side after the catch at 3.44 s. The pan returns before either hand
releases. This is a local preview with a prepared pancake and a simulated
cooktop. From `frontend` run `node --test tests/flip-activities.test.mjs`.

**Seal a container** (`?take=seal`) starts with the lid in place.
Use Hands to see the left hand brace the canister and the right palm
press the pump twice. The first stroke springs back. At 3.50 s the
second latches and the indicator turns green. Rewind or restart to reset.
The shared prep island and the seal are local preview state. From
`frontend` run `node --test tests/seal-activities.test.mjs`.

**Taste and adjust** (`?take=taste`) starts with a portion of soup on
the spoon. Use **Hands** to follow the pinch, taste at 3.56–4.14 s and
release at 7.22 s. The same cook then turns the mill over the dish.
The station stays reserved across both steps. Run
`node --test tests/taste-activities.test.mjs` from `frontend`.

**Season a dish** (`?take=season`) lets either hero lift a pepper mill
with the left hand and turn its cap with the right. Use Hands at 3.45 s,
then Overhead to inspect the three strokes. The pepper stays on the
soup as the mill returns to the board. Seeking reconstructs the same
grains. The dish and mill are fixtures on the shared prep island.
From `frontend` run `node --test tests/season-activities.test.mjs`.

**Mix batter** (`?take=batter`) lets either hero steady the bowl with
the left hand, lift a whisk with the right and make four turns. Watch
the cocoa blend in Overhead. Use Hands for the whisk landing at 6.98 s
and the staggered releases. The whisk starts and ends in thick batter.
The bowl and whisk are preview fixtures on the same local island as
Measure ingredients. From `frontend` run
`node --test tests/batter-activities.test.mjs`.

**Measure ingredients** (`?take=measure`) lets either hero weigh a red
pepper with the right hand and add the gold pepper with the left.
Use Hands to inspect the lifts and Overhead for the scale. Its reading
changes from zero to 120 g and then 255 g after release. The preview
uses Loft 13 island dimensions and local reservations shared with other
kitchen actions. The weights are illustrative. From `frontend` run
`node --test tests/measure-activities.test.mjs`.

**Make a sandwich** (`?take=sandwich`) starts with a prepared bottom
roll. The hero lifts the top with both hands, aligns it, presses and
releases. Check Hands at 1.91 s and Overhead at 3.34 s. The island
reservation is shared with Wash produce and fridge transfers. Resetting
the scene restores the rack and filling. No inventory writes. From
`frontend` run `node --test tests/sandwich-activities.test.mjs`.

**Wash produce** (`?take=produce`) lets either hero pick up a pepper,
turn it under a sensor tap, let the water drain and return it to the
board. The Hands camera follows the pepper. The island uses Loft 13
inventory dimensions with a preview sink insert. The action reserves
the island, basin, tap, pepper and board locally. From `frontend` run
`node --test tests/produce-activities.test.mjs`.

**Unpack and store groceries** (`?take=groceries`) moves one sealed jar
from a shallow carton to the refrigerator. The two cans stay in the
carton. The right hand keeps the door open while the left lifts and
places the jar. Blocking the shelf or losing a reservation cancels the
local transfer and resets the preview. No inventory or server writes.
Run `node --test tests/groceries-activities.test.mjs` from `frontend`.

**Take leftovers** (`?take=leftovers`) holds the door with the right hand
and moves one closed jar from the shelf to the island with the left.
The hands camera tracks each grip. Scrub back to reset the transfer.
The preview reserves the fridge, jar and island locally. Leaving the
scene releases all three and restores the shelf. The fixtures use Loft 13
exterior dimensions. From `frontend` run
`node --test tests/leftovers-activities.test.mjs`.

**Scan fridge shelves** (`?take=fridge`) and **Check empty fridge**
(`?take=emptyFridge`) use a preview cabinet sized from the Loft 13
refrigerator inventory. Pick either hero. Inspect Hands at 1.25 s,
Overhead through the swing and the reaction at 5.36 s. Switch scenes
while open to check local release. These searches leave the inventory
untouched. From `frontend` run `node --test tests/fridge-activities.test.mjs`.

**Wipe a spill** (`?take=wipe`) starts seated. Select Dorian or Vesper.
Use Hands for the thumb at 1.40 s, Overhead for the two wet areas and
Scene for release at 5.20 s. Switch to Pour tea mid-stroke to check the
local reservation and coaster reset. The linen, tea and table are preview
fixtures. Run `node --test tests/wipe-activities.test.mjs` from `frontend`.

**Refill Vesper’s cup** (`?take=refill`) pauses at 1.90 s. Choose **Accept**
to watch Dorian top up the tea in place or **No thanks** to leave it alone.
Select the scene again to try the other answer. Use Hands at 5.53 s and
Overhead during the pour. The preview reserves one setting locally.
From `frontend` run `node --test tests/refill-activities.test.mjs`.

**Stir sugar** (`?take=stir`) starts with the spoon in a cup of milk tea.
Choose either hero. Check the pinch in Hands, the three circles in Overhead
and the lap return in Scene. The spoon settles against the rim before
release. Switch scenes during stirring to check the local reservation.
Run `node --test tests/pour-activities.test.mjs` from `frontend`.

**Pour tea** (`?take=tea`) and **Add milk** (`?take=milk`) are separate
seated takes. Choose Dorian or Vesper. The milk take begins with tea
already in the cup at the first take's final level. Use Hands to check the
grip and Overhead to check the stream. Switch takes during a pour to test
local release. These use a preview table, cup and jug. From `frontend` run
`node --test tests/pour-activities.test.mjs`.

**Brew & serve** (`?take=service`) opens with two coffees. Choose one to
four servings. Select **Water** under Drink to switch to tumblers. Watch
the right index hold the dispenser through the fill (0.98–2.42 s) and
withdraw before the dispenser retracts. Changing drink or quantity resets
the order. The same tray and response choices work with either drink. When the batch finishes, select **Set tray on table**
or **Offer Vesper a cup**. For two or more, **Cheers together** is
also available. A social choice made at the counter includes the full
carry and set-down. A choice made at the table starts from seated rest.
All cups start on Dorian's half of the round black tray. **Offer Vesper a cup**
pauses at 14.20 s with all cups still on the tray. Choose **Accept** to see
Vesper nod and take one drink (shared grip at 20.12 s), or **No thanks**
to see her decline and both hands settle without a transfer. Check both
responses with `node --test tests/hosting-activities.test.mjs` from `frontend`.
**Cheers together** ends with one cup
on each side. Extra cups stay with Dorian on the tray.
Hands tracks the tray. Replay repeats the chosen route. Brew again or
Fill again opens a new order. This preview uses the same full hero assets as the
other takes. Test from `frontend` with
`node --test --test-name-pattern="coffee service" tests/hub-detailed-joints.test.mjs`.

**Morning coffee** (`?take=sip`) is Vesper's solo sip.
**Your coffee** (`?take=pass`) pauses on the shared grip at 3.52 s
using the Both hands marker. **Cheers** (`?take=toast`) has the two
cups touch at 3.42 s. Use Hands for the grip and Full body for recovery.
Choose a face camera to follow the selected actor on the installed
hero mesh. The other actor is hidden in this view. Check the asset line for
missing blink, brow or smile controls. Run
`node --test --test-name-pattern="seated coffee" tests/hub-detailed-joints.test.mjs`
from `frontend` for the 60 Hz fixture checks.

**Take a seat** (`?take=chair`) opens on Vesper alone. **Join me**
(`?take=join`) follows Dorian's invitation through Vesper sitting down.
**Table talk** (`?take=talk`) continues from that seated pose. Watch the
feet in Full body and the return to the lap in Hands. The chairs use the
garage seat dimensions. The table and cups are preview props.

Use `?take=showdown`, `?take=five` or `?take=dap` for a specific motion.
Rock, paper, scissors runs until one player wins two rounds. Ties repeat
the round. Each match draws from nine distinct pairs of signs without
replacement. Use **New match** to draw again or **Replay** to review the
same sequence. Score changes on the reveal and follows the timeline when
seeking. The numbered throw buttons pause on the hands.

Enable sound for the dap. Pick a contact marker, then use the left and
right arrows to move one frame at a time. Drag the view to check the
wrists, elbows and shoulder clearance from the opposite side.

Install the matching private models under `frontend/public/models` before
starting Vite. The actors use the hub audit URLs, Dorian original 06,
Vesper's Gothic 05 corset, body donor and pants-04. The dap opens with Dorian and Vesper. Select Dorian + Rook
or append `&partner=rook` to the dap URL for the original pair. The high
five has a single right-hand contact at 1.70 seconds. The sofa uses the Loft 13 export at
`interiors/loft13/loft13-sofa.glb`. Missing hero assets stop the affected
take. A missing sofa is flagged and leaves the room empty behind the actors.
No private meshes, account data or networked gestures are included.

Run `node --test --test-name-pattern="face-to-face home greetings|dining chair" tests/hub-detailed-joints.test.mjs`
from `frontend` for the public skeleton and sound checks.
