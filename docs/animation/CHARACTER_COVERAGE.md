# Character animation coverage

Run `node frontend/scripts/audit-animation-catalog.mjs --format markdown` for the current inventory.
Run `node frontend/scripts/build-animation-thumbnails.mjs --check` for the standing, held and makeup drawings.
Counts describe resolver IDs. The same motion can have more than one use.

## Wardrobe change

Select a garment in Apparel or Accessories. When a compatible replacement is
ready, the fitting actor reaches in the previous look, changes at hand or
foot contact and settles in the new one. Upper garments and waist pieces
use separate internal takes. Cuffs, hats and footwear use 109, 188 and 110.
The dressing takes stay out of the selectable emote inventory. Discard
restores the previous look. Equip saves the current draft without repeating
an identical change. Dyes, hairstyle changes, occupied hands, reduced motion,
cockpit work and active emotes bypass the dressing transition.

Run the dressing-and-dates, wardrobe-preview and animation-catalog frontend
tests. The December 11 skeleton checkpoint samples both internal takes through
91 frames on the public Vesper and Rook rigs. It checks planted feet and toes,
the upper or waist reach at the mesh-switch frame, contact finger closure,
the palm plane, bounded per-frame hand travel and release to the neutral hand
position. This is structurally checked playback on the two public skeletons.

Inspect both body types with actual shirt hems, long skirts and shoes before
signing off on fit. The mesh switches as a unit at the contact pose. Dorian,
private garments, rendered cloth clearance and physical-device playback remain
unverified. This is a dressing gesture without simulated fabric threading or
a stat bonus.

## Two-person scene review

In Social → Profile, the registered Game Master can open **Review adult cast**.
The server checks the connection's account before returning the scene catalog.
The scripts are readable in source control. Keep personal information, private
assets and credentials out of them. No scene appears in nearby speech or changes
a live character, a relationship, a reward or an equipped outfit.

For a gesture, simulate Vesper’s invitation and Rook’s Accept or Decline.
Accept starts the motion. Banter is optional. Decline closes it quietly.
For a conversation, choose one of Rook’s replies. Reset to try the other path. The close dance, cheek touch, cheek kiss, kiss and embrace are full-frame
drawn timing studies with adult stand-ins. Keep the camera on through the hold.
The optional fitting uses Vesper Side tie 10 and illustrates swim shorts on Rook.
Verify the actual rigs, garment meshes and contact separately before promotion.
These studies add no playable clip IDs to the inventory. Review marks stay in
memory until leaving Profile. Export them before leaving. Keep is a review
decision only and never releases content.

Run `node --test frontend/tests/pair-scenes.test.mjs` and the server's
`game_master_controls_roster_main_world_and_matchmaking` test.

See [Scenic dates and romance](SCENIC_DATES.md) for the proposed multiplayer flow and future performance pack.

## December 10 review set

| Surface | IDs | What to try |
| --- | ---: | --- |
| Hub | 43 | Run alongside a wall and jump. Tap jump again to push off. From a hang, keep jump held and use run plus lateral input to cross a gap. Also test descending, releasing, missing the next ledge and landing. See [locomotion review](LOCOMOTION_REVIEW.md) and the paired greetings below. |
| Standing motions | 223 | Open Wardrobe → Emotes → Roadside. Try the twelve gestures below with and without the bag. The pose sequencer retains the original free-hand motions. |
| Cockpit | 29 | Choose a car with a fitted driving set. Try both shoulder checks, the passenger greeting, pedestrian wave, hill start and intersection stop. These six takes are parked previews. |
| Held poses | 124 | Check a pose before and after a moving gesture. |
| Makeup | 6 | Review in the existing mirror context. |

## Playback and contact review

- **Fingertip taps** in Shy (031, Fingertip fidget) and Expressions (051, Fingertip plea) turn both palms toward the torso, keep the thumb side up and bring only the index fingers together twice. The skeleton check estimates each fingertip beyond its last joint and allows 8 mm for each pad. Review the actual finger meshes at both contacts.

- **Taxi pickup** uses Hail a cab while waiting and Thank the driver when ready. Both reuse the standing keys with separate hub IDs. The first stationary frame starts the gesture. Walking interrupts it. The same stage cannot repeatedly start it while the controller remains active. Riding has no standing cue. Taxi authority stays with the server.
- **Solo interactions** include Double knock, Press elevator button, Offer a handshake and High five. They play in Wardrobe. The hub has separate contact-aware clips for handshakes and high fives.
- **Social gestures** include After you, Wait for me, Keep it quiet, No idea, Double fist pump and Stretch break. Search by name or action. Check the palms, lips, hair, sleeves and waistband on dressed characters before signing off.
- **Carrying variants** for all twelve new Roadside motions leave the left hand on the bag. Both pumps use the free hand. The wave, shrug and stretch retain their original timing and IDs. The catalog has 128 bag-enabled standing choices. The public skeleton check uses the fallback bag dimensions and a thigh proxy. The fitted mesh, sleeves and skirts still need visual review.
- **Driving** uses the existing seat, steering grip and pedal solver. Observe the mirror glance before a shoulder check, the hand returning to the rim after yielding and the right foot clearing the brake before throttle. Preview controls never change the live vehicle.
- **Landings** use the articulated leg solver for hard impacts on rigs without custom running cycles. Confirm both feet stay near the ground and the pelvis recovers. Server damage and recovery timing remain independent.

## Home greeting preview

[Home greetings](../../frontend/previews/README.md#face-to-face-home-greetings)
is a local motion review with two independently posed rigs. Dorian and
Vesper face each other for rock, paper, scissors and a single right-hand high
five. Dorian and Vesper open their hands, clasp, shake and pull in for
a one-arm hug. Vesper rests her free hand on Dorian's upper arm. The
partner selector also offers the original Dorian and Rook dap. The shared right-hand contact persists through the hug.

**Provisional pass, December 15.** The lightweight hero review covers
best-of-three rock, paper, scissors, the single right-hand high five and
the dap into a one-arm hug. At `af33b472` both win paths, tied throws,
seeking and planted recovery passed the joint suite. Replay keeps the
throws. New match draws again. Preserve these three takes during chair work.

The public Rook and Vesper fixtures cover joint reach, forearm clearance
against a trunk proxy, planting, contact, seeking and recovery at 60 Hz.
Inspect Dorian, the actual clothing and finger surfaces with the licensed
models before full visual approval. These takes do not change the live greeting
selector, saved IDs or acceptance flow.

## Unload dishwasher on #710 (preview)

Separate 8.8 s cleanup take: fitted Vesper High collar/Ribbon flares,
registered Dorian Original 06 variant. Clean, completed-cycle-only
fixture, one cup from inverted upper rack to hand to upright counter
support; opposed grip, distinct release and planted arm return. The
previous load path is used in reverse with separate expression cues.
Local reservations prevent concurrent load, wash and rinse. No owned
dishwasher asset, actual cycle, inventory transfer or main-world test.
529/529 Vesper post-IK and skinned contact frames clear at 60 Hz (217
fully gripped); strict 71 scenes / 243 cases, 66 clear, 177 unavailable.
Exact Dorian unavailable; exploratory Rook base on male targets flagged
60° right wrist bend at 7.467 s (29 frames), not registered or substituted
for Dorian. Owner visual approval, live authority/multiplayer, exact
owned collider and physical-device validation remain open.

## Load dishwasher on #710 (preview)

One original 8.8 s solo clip: fitted Vesper High collar/Ribbon flares,
registered Dorian Original 06 variant. One used tumbler in a supported
upper wire rack; opposed grip, downward mouth, axial insertion, open grip
and planted arm return. Generated open drawer at the owned Loft 13 island
height. No native dishwasher asset or main-world acceptance.
529/529 Vesper joint and contact frames clear at 60 Hz; 217 full-grip frames. Strict 70 scenes / 241 cases, 65 clear, 176 unavailable; no page errors.
Rook exact base loaded independently; experimental male-target solo
joint scan flagged 60° right wrist bend at 1.333 s; Rook is not a
registered dishwasher variant and cannot substitute for Dorian.
Dorian exact outfit unavailable. Fixture reservations, interruption
and one prop identity are tested; no gameplay authority, multiplayer
persistence, device performance or final user approval established.

## Rinse a cup on #710 (preview)

One original 9.8 s solo clip with Vesper in fitted High collar/Ribbon
flares and a registered Dorian Original 06 variant. Vesper uses
opposed fingers and thumb contact below the rim; the hand returns
to its original rest. The cup, tap and drainboard are generated
review fixtures at the owned Loft 13 island height. Both hero cases
are in the strict suite. 589/589 Vesper joint and contact frames clear at 60 Hz (367 full-grip); strict 69 scenes, 239 attempted, 64 clear, 175 unavailable. No flagged joints or contact on the available fitted rig.
Dorian exact outfit unavailable; Rook exact base restored and loads
independently, but paired dap remains blocked on Dorian. Local
reservations, interruption, one prop identity and recovery are
fixture-tested. No live authority, owned mesh, device performance
or user visual approval established.

## Wash dishes on #710 (preview)

A 10.4 s original solo take: steady one supported used plate, lift
one plain sponge, scrub, park it, rinse with the sensor stream,
then release and recover both hands. The Vesper High collar/Ribbon
flares fit uses opposing thumb/middle contact and another supporting
finger; Dorian Original 06 is registered but the exact asset is
unavailable (catalog byte count mismatch). Rook remains unavailable.
625 Vesper fitted joint frames clear at 60 Hz; full strict check
fails closed (68 scenes, 237 attempted, 63 clear, 174 unavailable).
The plate/sponge/fixture and clothing scan uses the existing
0.5 mm penetration and 2.5 mm contact-gap tolerances.
The sink and supported wash rack are generated at the catalogued
Loft 13 kitchen island height, not an owned-sink collision fit.
Shared local dining/kitchen reservations and deterministic fixture
rollback are tested; no server ownership, persistent hygiene state,
device performance or final visual approval claimed.

## Carry dishes to sink on #710 (preview)

One supported ceramic plate, two alternating lateral steps, dry
drainboard placement and a separate hand release. Both left/right
routes are registered for Dorian Original 06 and fitted Vesper
corset/pants. Vesper's grip is revised for actual opposing thumb
and finger contact; the joint audit compares translated root-local
hand recovery without changing thresholds. The fitted contact scan
includes garments, station, plate and planted feet. Dorian's
required outfit bytes currently differ from the catalog; neither
Dorian nor Rook has current fitted coverage. Generated sink fixture,
local claims and deterministic interruption rollback only. No
world inventory, NavMesh, server or persistence changes, no final
visual approval and no live release.

## Scrape scraps on #541 (tested preview)

The 9.4-second solo take for Dorian Original 06 and Vesper
corset/pants steadies one supported plate with the left hand,
performs two right-hand scrapes, returns the utensil to its
rest, and then recovers both arms. The full fitted strict browser audit clears 230/230 cases at
60 Hz (66 scenes, 232,056 actor frames), including both heroes
and the new grip/dock/release corrections. Full-texture frames
were reviewed, with residual millimetre-scale rim and handle
contact noted in LIFE_ANIMATIONS.md. Generated props only;
owned station, Rook and actual multiplayer remain unverified.
This preview is not user-approved or live.

## Stack plates on #541

Dorian Original 06 and Vesper corset/pants can each add one
used plate to two supported plates, either collection side.
The 3.40–3.93 s alignment pause precedes a controlled lowering
onto the stack at 4.59 s, then both fingers release and the
arms recover by 7.8 s. The plate identity and sauce marks
persist; lower plates stay fixed. Review both sides and overhead,
4.20 s Dorian/right and 1.50 s Dorian/left for residual rim
contact, 3.40 s Vesper for a smaller overlap. This is a local
preview using generated table/dishes, not server inventory or
owned-collider evidence. Rook, face/full-texture visual review,
routing, multiplayer and carry-to-sink remain open.

## Clear the table on #541

Both fitted heroes stand at an accessible table with a selected
left or right collection tray. The actor shifts weight without
moving the planted feet; both wrists stay on the one used plate
while it crosses to the tray. Inspect 1.50, 2.36, 3.68, 4.59,
5.24 and 7.8 s from both sides and overhead. Table, tray and plate
are generated fixtures; the local reservation and rollback are
not a server transaction. Stacking, food scraping, walking to
the sink, owned inventory/colliders, Rook and multiplayer remain
open. User approval is still pending.

## Pack leftovers on #541

Fitted Dorian Original 06 and Vesper corset/pants each sit facing
the same round table. Roll and fruit variants reuse one fitted
finger-food grasp with a box destination, elevated transfer,
controlled release and outside lap return. Both feet plant clear
of the pedestal. Inspect 1.55 s, 3.40 s, 4.24 s, 4.55 s and
6.8 s from hand, overhead and reverse views. The box stays open;
lid closure, actual furniture/food inventory/colliders, Rook,
world routing and authoritative storage remain unverified.

## Thank the cook on #541

Both fitted heroes alternate as diner and cook. The diner turns
an open palm outward with an appreciative nod; the cook either
responds with a modest open palm and smile or politely declines
further conversation. The exchanged gestures never touch another
actor or food. Seek 1.08 s, 2.65 s and 5.4 s for hand, face and
seated return checks. Both roles and replies use the same two
personal empty plates. The preview claims seats and free hands
locally, rejects competing table use and releases on interruption.
Owned geometry and colliders, other headings, Rook, gameplay
relationship effects and two real clients remain unverified.

## Offer last piece on #541

Dorian Original 06 and Vesper in corset and pants alternate the
sender and recipient. Consent precedes the recipient's fitted
roll grasp. One piece moves from the shared platter to the right
hand and personal plate; the sender never takes possession.
Decline leaves the roll unchanged. Review the palm at .88 s,
nod at 1.77 s, grip at 4.15 s, lift at 4.87 s, plate placement at
6.84 s, release at 7.44 s, and seated rest at 10 s (4.6 s decline).
Both roles and replies are checked at 60 Hz. The generated plate
has a shallow lip fit for this preview only. Actual owned assets,
physics colliders, Rook, other layouts and server acceptance,
interruptions and rejoin remain unverified.

## Raise a glass on #541

Dorian Original 06 and Vesper in corset and pants use individually
owned water-glass fixtures. Both leads and accept/decline are in the
60 Hz suite; no clink, drinking, or glass transfer. The paired
acknowledgment moves each right hand independently while planted
feet stay behind the pedestal. Vesper's fitted grasp clears the
coaster with a raised palm. Review the close-up grips at 1.25/1.60 s,
the acknowledgment at 3.4 s, release at 6.0/6.35 s and seated arms at
8.2 s; in decline the recipient never picks up a glass. Existing
coffee pass and Cheers paths/IDs are unchanged. Private generated
table, glass and coaster do not establish owned prop or physics
collision integration. Actual asset inventory, additional headings
and rigs (Rook), server consent, disconnect and rejoin remain open.

## Talk while eating on #541

Dorian Original 06 and Vesper in corset and pants face one another,
with separately owned food and plates. Each can lead or decline.
An accepted conversation alternates fitted bite paths with palm
turns, acknowledgment, smile/brow/blink cues and a seated return.
No actor speaks while eating their own serving; the decline keeps
both pieces whole. Inspect gestures, bite contact (~5.9/14.26 s),
plate release and both arms at 19 s. The 60 Hz suite covers the
four paired variants. The fitted skin/face and rim samples are
separate from physics collision; the shallow plate lip, food and
round table are generated private review fixtures. Jaw/chew/lip-sync,
actual owned furniture, additional headings/rigs (including Rook),
live consent/inventory and multiplayer interruption/rejoin remain open.

## Use a napkin on #541

Dorian Original 06 and Vesper in corset and pants use one folded
table linen after eating. Each has a fitted grip and lip-contact
frame; the cloth rotates with the palm and dabs at 3.35 and 3.94 s.
Inspect pickup (1.56 s), the space between the dabs (3.69 s),
release (6.45 s), both hands and sleeves at seated rest (8.40 s).
The 60 Hz joint scan checks both rigs; skin/linen/table samples
are separate estimates, not gameplay collision results.
Local claims prevent simultaneous meal and napkin access and
recover on disappearance or interruption. The linen is a generated
folded fixture, not simulation cloth or owned inventory. Rook,
larger settings and authoritative multiplayer recovery remain open.

## Take a bite on #541

Both fitted heroes hold one bread roll or fruit in the right hand,
rotate the grasp as the elbow folds, touch the food to the calibrated
lip anchor at 3.38 s, take a bite at 3.66 s and lower the remaining
item to the same plate. Inspect the free left arm and both outfits
at pickup (1.56 s), mouth contact (3.50 s), return (5.65 s), release
(6.16 s) and rest (8.00 s). The fitted skin samples are separate
from the joint thresholds and generated prop dimensions; assess
bread compression, thumb/finger contact and the exposed food surface
visually. The preview has blink/brow/smile reactions, not a new jaw
or chewing animation. Owned table, utensil and food colliders,
Rook, other headings and world consumption authority remain open.

## Pass a dish on #541

Dorian Original 06 and Vesper in the fitted corset and pants face
each other across a round preview table. Either hero can offer;
accept uses opposing fitted right-hand rim grips while the dish
remains supported; decline moves no dish. Review offer at 1.20 s,
shared contact at 4.45 s and ownership switch at 4.66 s, sender
release at 4.96 s, recipient release at 6.82 s, and lap rest at 8.80 s.
Check the free left hand and sleeve/corset clearance during recovery.
The table, seats and dish are generated fixtures; fitted contact is
not approval of owned-item colliders, Rook or live multiplayer.

## Take a portion on #541

Dorian Original 06 and Vesper in the fitted corset and pants transfer
one bread roll or fruit with the right hand. Inspect the thumb and
finger pads at 1.55 s, cuff/torso clearance during the lift at
2.65 s and release at 4.84 s, then both hands at the lap at
6.80 s. The same portion is supported by the serving dish, the
hand and then the personal plate; the second portion does not move.
The round table and dishes are local fixtures. Review Vesper's
pinky contact and Dorian's current outfit material, and repeat with
owned props, 4/6 places, Rook and authoritative shared ownership
before live integration.

## Notice burnt food on #541

Both fitted heroes lean toward the stationary charred meal, recoil and
waft without touching the pan or face. Inspect 2.45–3.59 s for an open
right palm, wrist rotation, corset/shirt clearance and planted feet; both
arms settle by 4.95 s before the final look. The single-handle skillet,
meal, hob and smoke are local preview fixtures, not an active fire or
authoritative cooking system. User visual approval, owned props,
production colliders and Rook remain open.

## Reheat a meal on #541

Dorian Original 06 and Vesper in corset and pants press two distinct
microwave controls with the right index finger at 1.48 and 2.76 s,
lower the arm, watch the meal and react to the timer. Check wrist roll,
button contact, free left hand, knees and the return by 8 s. The
interlocked door stays closed and the one plate remains supported.
The microwave and meal are preview fixtures; validate owned props,
Rook and actual colliders before approval.

## Take out a hot dish on #541

Dorian Original 06 and Vesper in corset and pants wear fitted preview
oven mitts and lift a rimmed baking tray at its front corners. The mitts
follow the actor through release and recovery. Inspect wrists and sleeves during the lift
at 1.82–2.32 s and the gap between the tray and shelf at 3.78 s.
Both hands stay closed until the trivet takes the load at 4.89 s.
Check the release from the side and the return past the waist at 7 s.
The open oven, baking tray, mitts and trivet are preview fixtures. Repeat with
Rook, owned props and in-world colliders before approval.

## Load and inspect a drawer oven on #541

Dorian Original 06 and Vesper in corset and pants guide a loaded rack
with two insulated handles. Check the finger wrap, wrists and sleeves
during the push at 2.03–3.85 s and the staggered release by 4.52 s.
The separate inspection lowers the hips and scans the closed window
without grabbing either handle. Check knee clearance at 2.82 s and
the return at 5 s. Repeat with owned props and production colliders.

## Transfer to a plate on #541

Dorian Original 06 and Vesper in corset and pants tip a rimless griddle.
The pancake rests on both surfaces from 3.48 to 3.82 s. Check finger
wrap on the two grips, the level return at 5.06 s, release by 5.61 s
and both arms at rest by 6.80 s. The plate and hob are preview fixtures.
Repeat against owned cookware and the in-world counter before approval.

## Drain a pot on #541

Dorian Original 06 and Vesper in corset and pants lift a straining
pot by two pivoting grips. Check both wrists at 4.13–4.63 s and
the staggered release at 6.36–6.85 s from the side and above.
The preview rack supports the level pot before release. Recheck
the real sink, sleeves and foot clearance when placing the station.

## Boil water on #541

Dorian Original 06 and Vesper in corset and pants turn a right-side
control, release it while watching the pot and reach again to switch
off. Inspect wrist alignment at 1.10–2.56 s and 6.24–7.70 s. The left
hand stays at the side. The preheated water, burner and steam are
local preview effects. Interruption clears heat and station claims.

## Flip a pancake on #541

Dorian Original 06 and Vesper in corset and pants use two grips on one
skillet. Check both wrists during the dip at 2.90 s and the pan tilt at
3.14 s. The pancake turns in flight, lands on the other side and stays
with the pan. Inspect the right then left release at 5.12–5.61 s and
the return at 6.80 s. The fitted scan checks both actors. The cooktop,
handles and food are preview fixtures with local occupancy.

## Seal a container on #541

Dorian Original 06 and Vesper in corset and pants use the left handle
and press with the heel of the right hand. Inspect the first return
at 2.95 s, the latch at 3.50 s and both hands clear at 6 s. A missing
lid, busy hand or competing island claim prevents playback. The pump
and handle are preview fixtures. Check owned geometry before acceptance.

## Taste and adjust on #541

Dorian Original 06 and Vesper in corset and pants can lift a prepared
spoonful with the right hand, taste, nod, replace the empty spoon and
season the same dish. Check the pinch at 1.54 s, lip contact around
3.57 s and the open fingers above the rest at 7.22 s. Both hands settle
before the mill take starts at 8.40 s. The preview uses one station claim
and no persistent meal changes. Verify the fitted props and clothing in
the loft before acceptance.

## Season a dish on #541

Review Dorian Original 06 and Vesper in the fitted corset and pants.
Inspect the left grip at 1.59 s and torso clearance at 2.98 and 3.45 s.
Check the cap turning against the barrel at 3.86, 4.67 and 5.45 s,
the right fingers releasing at 6.42 s and the left hand clearing the
mill after set-down at 7.96 s. Both arms should settle by 10 s. Repeat
on the owned island with real props, Rook and two clients.

## Mix batter on #541

Review Dorian Original 06 and Vesper in the fitted corset and pants.
Check the stabilising grip at 1.40 s and the right fingers at 1.85 s.
Inspect the free space between the whisk and rim at 3.53 s, clothing
at 4.45 s, landing at 6.98 s, releases at 7.47 and 7.96 s and both
arms at 9 s. The grips are 66 mm across. Repeat with the owned
kitchen, Rook and two clients before integration.

## Measure ingredients on #541

Check Dorian Original 06 and Vesper in the fitted corset and pants at
1.45 and 6.95 s for right and left wrist alignment. Inspect the free
hand and clothing on each lift, the placements at 3.65 and 9.15 s,
the fingers and readout at 4.10 and 9.60 s and both arms at 11 s.
The scale, board and peppers are preview fixtures. Repeat with Rook,
owned geometry, actual colliders and a second client before integration.

## Make a sandwich on #541

Inspect Dorian Original 06 and Vesper in the fitted corset and pants
at 1.83 s for contact on both ends of the roll. Check the sleeves at
2.71 s, alignment at 3.34 s, landing at 4.41 s, the press at 4.96 s
and both palms clearing the filling after 5.59 s. Check knees and the
return at 7.60 s. The board, rack and food are fixtures. Repeat on
the owned island and Rook before integration.

## Wash produce on #541

On Dorian Original 06 and Vesper in the fitted corset and pants, inspect
the planted bend at 1.23 s, right thumb at 1.68 s, free hand and sleeves
during the rinse (3.05–5.07 s), shirt and knees at the counter, then
set-down at 6.67 s and finger release at 7.12 s. Check both hands at
8.40 s. Repeat with Rook and the owned kitchen before integration.
Only the island dimensions come from Home-item-audit.csv row 236.

## Unpack and store groceries on #541

Review Dorian Original 06 and Vesper in her corset and pants. Watch
the left thumb and cuff at pickup (4.25 s), carton clearance (4.96 s),
planted turn from above (5.68 s) and release (7.24–7.87 s). Check
that the right hand stays on the pull until the door closes and both
arms clear the torso at 11.40 s. Repeat on owned geometry and Rook.
The carton, food and Loft 13 dimensioned kitchen are review fixtures.

## Take leftovers on #541

For Dorian Original 06 and Vesper in the fitted corset and pants, check
the right hand on the moving pull while the left fingers wrap the jar
at 4.08 s. Check the sleeve against the shelf at 4.45 s, both shoulders
from above at 5.68 s and the bend at 7.10 s. Inspect the thumb clearing
the lid at 7.78 s and both returns at 11.40 s. Verify the owned island
and fridge (Home-item-audit.csv rows 236 and 238) against the preview
fixtures before world use. Rook and visual sign-off remain open.

## Refrigerator search on #541

Check Dorian Original 06 and Vesper in the fitted corset and pants with
stocked and empty shelves. Watch the thumb at 1.25 s, shoulder and cuff
at 2.68 s, the head tracking down at 4.42 s and release at 7.42 s.
Compare the nod with the empty search and inspect both hands at 8.40 s.
The appliance matches the outer dimensions from Home-item-audit.csv
(row 238). Its moving door, pull, shelves and food are preview fixtures.
Repeat contact and swing checks with the owned asset and its colliders.

## Wipe a spill on #541

On Dorian Original 06 and Vesper in the fitted corset and pants, check
the right thumb and index at 1.40 s, the elbow at 2.52 s, the free hand
and sleeve at 3.53 s, the lift after 5.20 s and both laps at 6.60 s.
The cloth stays flat on the preview table and the cup stays on its
coaster. Check both heroes again if the cloth thickness or rigs change.

## Guest refill on #541

Dorian Original 06 offers tea across the round table. Check Vesper’s
corset and pants as she nods or lifts her palm at 2.80 s. On acceptance
check his cuff and thumb at 5.53 s, the stream over the same cup at
8.28 s, release at 10.69 s and both laps at 12.22 s. On decline check
both hands at 4.30 s. The paired chairs, table, jug and cup are fixtures.

## Stir sugar on #541

Review Dorian Original 06 and Vesper in corset and pants separately.
Check the thumb and index at 1.36 s, the sleeve and free hand through
three circles, the spoon at the rim at 5.34 s and both hands at 6.80 s.
The spoon, cup and table are preview fixtures. The sugar starts in the
drink. Interrupting clears the setting locally.

## Seated tea and milk on #541

Check both solo takes on Dorian Original 06 and Vesper in the fitted
corset and pants. Inspect the right index below the spout at 1.23 s,
the wrist as the jug tips at 3.08 s, and the little finger above the
table after set-down. Check the free hand, sleeves and seated return.
The cup stays on its coaster. The milk take starts from the tea fill
level. Reservation and cancellation are local to these preview props.

## Brew and serve on #541

In the home review, start **Brew & serve** with one to four servings.
Compare the short coffee press with the sustained water press. Inspect
Dorian’s right index on the brass control, sleeve clearance and the
stream stopping before the rack slides back. Check glass visibility in
WebGL. The dispenser and both vessel designs are preview fixtures.
The dispenser fills the selected number, retracts and pauses. Dorian
can carry the tray, sit and offer Vesper one cup, or they can toast if
there are at least two. After **Set tray on table**, the same batch is
still available for either eligible social action. After the offer, wait
for **Accept** or **No thanks**. Check that only an acceptance moves
one cup to Vesper's place and a refusal leaves all cups on the tray.

Check the button press, both grips, lateral steps, tray contact and arm
release before sitting. Check the shared grip again with a full tray.
The order and partner response are local to the preview. Inventory,
a live player's acceptance, table occupancy and spill recovery still
need server integration. The private wardrobe and facial review stay open.

## Seated coffee review on #541

December 15 · **Take a seat**, **Join me** and **Table talk** have a
provisional body-motion pass. Facial expressions remain open for review
on the full characters. Check the eyes, brows and smile in each face camera,
including the listener's response. A missing face control is reported in
the asset line.

The next three takes are for review. **Morning coffee** follows Vesper's
cup to her lip. **Your coffee** holds the cup still while both players grip
it from 3.36 to 3.68 s, then Vesper takes the weight. **Cheers** offsets
their lifts and brings the two rims together at 3.42 s. Check thumb contact,
forearm clearance and the full return to the lap at quarter speed. These
are preview props and local pose cues. Live inventory transfers, occupied
chairs, interruption recovery and multiplayer replication remain open.

## Furniture handoff for the animation team

Keep the chair work on #541. **Take a seat** covers Vesper stepping in,
planting, sitting, rising and leaving. **Join me** starts with Dorian
seated and ends at the opening pose of **Table talk**. The two-person
takes use stationary props. Review the hands at rest and on the way back
to the thighs before accepting this batch.

For the existing 1.5 s `interact-chair` clip, the original heel travel was
323 mm. Maximum downward motion reached 57 mm on Rook and 54 mm on
Vesper at `a19c46b3`. With the imported foot offsets removed and the leg
tracks solved against the eased root at `82167120`, all four probes on
both feet rounded to 0 mm at 60 Hz. The test allows less than 2 mm.
Run
`node --test --test-name-pattern="dining chair" tests/hub-detailed-joints.test.mjs`
from `frontend`. The 60 Hz check reports the two starter rigs separately.
Heel and sole are floor probes, not measurements of the private shoes.

The lightweight hero review uses separate seated hip heights over the same
455 mm cushion. At 60 Hz the deepest clothing contact with the cushion was
about 13 mm on Dorian and 8 mm on Vesper. The seated joint check uses
840 mm centers for 2, 4 and 6 places. It covers seated width only.

Next, check side access, chair pull and blocked paths with adjacent occupants
in four- and six-place layouts. Keep the existing dressing review open for shirt hems, sleeves and skirts.
The remaining queue is seated and bed phone use,
book and page handling, bed entry and exit, then bedding. Keep world ownership,
interruptions, occupied furniture and network checks separate from the preview.

## Paired greetings

Face another player on foot, 0.70–0.90 m apart on the same level. Stop moving.
The interaction button defaults to Handshake. Tap Shift, press the left stick
or tap Next greeting to cycle through Handshake, High five and Fist bump.
This leaves your existing run setting intact. The solo Crew fist bump retains its saved ID.
Press F, controller Y or the action button. The other player must accept the named
gesture with their own interaction button within four seconds. An incoming offer
overrides the recipient's selection. Use the same button to cancel or walk away.
Leave a vehicle door or quest interaction first if that action is still selected.

The server checks ground, reach, obstruction, facing, freshness and both requests.
It supplies a shared phase for a 2.10 s handshake, 1.50 s high five or 1.60 s fist bump. The client
derives the wrist targets from both confirmed feet positions and measured hand
lengths. The bump also measures the curled middle finger before allowing 9 mm
of skin on either side. If cancelled during contact the arm relaxes over 160 ms.
An empty or one-sided offer cannot drive a hand. No actor translation,
relationship change, reward or saved emote is attached to the gesture.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml hub::greetings`.
From frontend run `node --test tests/hub-detailed-joints.test.mjs tests/hub-movement-controls.test.mjs`.
The skeleton test uses 20 Hz pose snapshots at 30, 60 and 120 Hz display rates.
The open-hand target has 21 mm of palm thickness on each side. All three greetings
made contact and released in 126 local server replay cases with Vesper and Rook,
including 10 Hz snapshots and simulated loss of every fourth 20 Hz update.
Inspect dressed hands and
finger intersections separately before approving the fit.

## Library upgrade pass

Run `node --test frontend/tests/animation-catalog.test.mjs` with the frontend dependencies installed.
The test resolves every ID, samples both public skeletons and reports wrist bend,
elbow speed and coverage. The limits are regression checks for these fixtures.
They do not establish the fit of an outfit or a real vehicle.

| Family | First pass | Further review |
| --- | --- | --- |
| 223 standing | Ease reversals and release. Soften excessive free wrist bend. Keep contact fingers, prop grips and eye events on their authored keys. | Review each prop with its mesh, fast dances and gestures with a carried bag. |
| 124 held | Fit extreme free wrist angles. Static holds stay fixed. | Check seated poses against furniture and review skirts. |
| 29 cockpit | Test every take at the BRZ station. Adjust the horn and parking brake reaches, including drift. | Verify left and right steering, actual handles and elbow clearance for each fitted vehicle. |
| 6 makeup | Sample the mirror poses and carry the prop and hand on one timing curve. | Verify each brush and facial contact on dressed rigs. |
| 43 hub | Keep the simulation clock for locomotion and shared contacts. Test paired gestures separately. | Continue the live interaction, boarding and traversal work below. |

The Wardrobe drawings show the authored key pose. Playback adds per-rig wrist
fitting and eases sparse direction changes. Inspect the moving pose as well as
its drawing. The two public rigs are Vesper and Rook. Dorian, full clothing,
physical controls and live multiplayer still require separate validation.

## Remaining integration and review

| Area | Next acceptance check |
| --- | --- |
| World contacts | Review paired greetings on two live clients with clothing, then bind knocks and button presses to measured surfaces. |
| Vehicle interactions | Review reach in each fitted cockpit, check rear passenger seating and boarding, then evaluate which previews have corresponding live signals. |
| Wardrobe | Check both starter body types and Dorian with fitted clothing, bag, long skirts and hair. Only enable a bag variant after checking its grip. |
| Network and devices | Review mirrored transfers at low snapshot rates and run the sequence on phone and controller. Record the tested build and outfit with the result. |

The audit covers the five resolver families above. Dialogue, NPC-only behavior,
individual vehicle fits and gameplay interactions outside those resolvers require separate review.
