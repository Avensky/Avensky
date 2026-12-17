# Animation library, Wardrobe preview and production workflow

## Direction and current scope

The December 2, 2026 direction, with the December 3 Settings follow-up, is
**Wardrobe → Apparel / Body / Emotes / Poses / Accessories / Settings**.
Emotes and poses belong beside Body so a player can check the
outfit or hairstyle they are trying on without leaving its preview. This
supersedes the older Character-only Emotes placement. Character growth and
personality remain character features; the motion library uses that saved
personality as a filter.

Use the [approved menu guide](MENU_DESIGN.md),
[character resource ownership](CHARACTER_RENDERING.md) and
[movement/vehicle contract](CHARACTER_MOVEMENT.md) with this guide. The
[December 2 source audit](animation/audits/2026-12-02-library/README.md) records
the baseline, inventory, limitations and execution evidence.

The approved visual direction uses **drawn body tiles**, a large live hero and
the existing warm garage. The concept boards establish that layout direction;
their illustrative character, clothing and garage details are not new game
assets. Their playback-rate controls, scrubber and full-motion sequence queue
remain proposed. Keep the actual two player bases, equipped/trial appearance,
shared garage and shared camera controls.

This first reorganization introduces a reproducible source catalog audit and
an illustrated Wardrobe browser. It does not replace the animation compiler,
introduce a second character database, or certify the artistic quality of every
motion. Source organization, runtime behavior, visual fit and device cost have
different evidence requirements.

## Player-facing organization

| Place | Player's task | Presentation |
| --- | --- | --- |
| Wardrobe → Emotes | Find and play a motion on the current look | Drawn body tiles, search, favorites, saved personality and optional filters; selected motion remains easy to replay |
| Wardrobe → Poses | Hold a pose to inspect fit | Drawn pose tiles with a clear selected state; retain the existing start pose → one motion → end pose composition as an optional tool |
| Wardrobe → Settings | Adjust shared wardrobe controls | Outfit fit starts with Hands: Auto / Close / Wide; preserve the current preview and return to the originating inspector |
| Create emote | Make a personal motion from pose steps | Existing bounded pose-step editor, explicit Preview and Save, and device-local save wording |
| Review | Report a fit or animation issue | Deliberate disclosure for the existing fit-review tools, not the default screen after every selection |
| Gameplay | Walk, run, drive and interact | Existing gameplay controllers and authoritative interaction timing, separate from freely selected garage performances |

Keep action, mood, setting and source as different filters. A useful greeting
should not require the player to guess whether its author put it in Shy,
Garage or Starter. Reuse the existing action/object search vocabulary and
personality mappings. Collections remain useful source/group filters, but are
not all permanent primary tabs. A filter named All must describe its actual
scope; it must not imply that a standing-motion list contains every cockpit,
interaction, held pose and saved creation.

Selecting a motion operates on the existing prepared hero. It must not equip
an outfit, clear a clothing trial, replace the selected career, change the
voice, or allocate another live avatar for the card. Keep any staged hair or
handheld item separate from the equipped choice. A fit-setting change may
change that setting only; saving it must not accidentally equip the pending
item. Return to the originating garment/hair controls with explicit Equip and
Discard still available.

Expose the shared **Hands: Auto / Close / Wide** control in **Wardrobe →
Settings → Outfit fit**, leaving both motion inspectors free for tiles.
Keep the originating inspector mounted but hidden while Settings is open;
retain its search, scroll, focus and preview session. Back returns there before
unwinding its own detail or outfit preview. A Settings visit must not restart
the motion, change the scene context or implicitly equip a staged item.
Auto follows the outfit; Close relaxes lowered arms toward
the body for pants and narrow dresses; Wide leaves more room for full skirts.
Keep the existing `animation_fit` values (`auto`, `fitted`, `full`) and the
measured garment-clearance floor. Do not pull deliberately raised or
contact-bound hands off their authored targets. A fit change while paused
must rebuild the selected motion against the new fit at its current playhead,
then stay paused so the player can inspect the adjustment before replaying.
Finish or leave a contact interaction before changing fit; its seated,
leaning, vehicle-panel or mirror sampler keeps ownership of the current rig.

### Drawn preview cards

Generate representative body drawings offline from the authored pose/motion
and a code-authored mannequin. Keep the generator, its revision and source
coverage reproducible. Cards load static images; only the selected hero has
live animation. Do not create a WebGL canvas, mixer or full model per card,
and do not regenerate all cards when the player changes hair or clothing.

The drawing identifies posture and motion. The dressed hero shows actual
clothing fit. A schematic hand is not evidence of finger contact, and a
schematic body does not certify a garment, heel or hairstyle. Keep labels
visible for motions distinguished by facial expression, finger detail or
context. A context-only entry without an authored standalone pose uses an
honest generic illustration, not fabricated vehicle or scenery coordinates.

Use immutable, versioned image URLs and lazy decoding. A source change must
invalidate the corresponding drawing. The generator's check mode must fail
for missing or stale output. The card's visible name and button semantics
provide its accessible name; the illustration is decorative.

Fill each Emotes/Poses tile with its drawing, without a padded image box or a
separate caption row. Use the drawing's portrait proportions, scale it to cover
the card and keep the pose recognizable. Put the short name inside the image
at the bottom over a readable dark gradient. Preserve the visible selected/focus
edge and the separate 44 px favorite target in the upper-right corner; neither
the image nor caption intercepts the card's activation. Keep the existing
illustrations, IDs, saved favorites and playback owner.

Animated motion favorites use a large outlined heart, filled solid red when
favorited. Hover, keyboard/controller focus and touch press highlight the
heart's outline with the theme accent; the invisible 44 px target must not
gain a square border or focus shadow. Keep the saved red fill independent of
interaction feedback and retain the motion card's separate preview selection.

### Responsive layout and input

| View | Target |
| --- | --- |
| Phone portrait | One lower inspector beneath the hero; no second permanent filters/results column; keep the full body readable above it |
| Phone landscape | Scene left and one compact inspector right; camera and playback controls remain inside their existing safe stage edges |
| Desktop | Same interaction model, with a bounded inspector and more space for the character and garage; do not stretch the editor across half the screen |
| Enlarged text | Let choices scroll inside the inspector; keep the active action, Back and the shared controls reachable |

Use the shared angled header, game buttons, camera/zoom rails and centered
rotation/playback row. Touch actions need at least 44 CSS pixels of usable
target area. A static card does not need a permanent large playback overlay.
One short selected-name/action area is enough; preserve the shared pause
control rather than creating competing playback controls.

LB/RB and Q/E cycle the reachable primary tabs. LT/RT and 1/3 cycle the existing
camera angles → rotation/play → zoom/hide → inspector groups. Directional
input follows the visible grid, and A/Enter activates once. Search fields own
typing. B/Esc and visible Back close one foreground layer and restore its
opener; they must not unexpectedly leave Wardrobe from a motion detail.

Returning to Apparel or Body restores the preview and its controls. Hiding the
interface retains the live scene; the first deliberate input restores the UI
and is consumed. A tap that opens detail cannot also activate a newly revealed
control. Saved creations and favorites retain their current owner-keyed,
device-local storage; do not imply account synchronization.

The fixed fitting actor and its safe camera share the heading declared in
`fittingStage.ts`. Imported bodies face +Z; both sides of the fitting stage
must use the same yaw after the vehicle parent's placement is cancelled.
Keep the existing floor offset and user turns relative to that stage. Car
interactions still use their measured vehicle frame. A camera-only adjustment
can conceal a body-heading error while breaking face and hand close-ups.

## Catalog contract

Introduce metadata around the existing sources before moving implementation
files. The audit adapter lives under
[animations/catalog](../frontend/src/game/characters/animations/catalog/animationCatalog.ts).
It is a source/intake tool, not a new eager dependency of the garage entry.
Existing resolvers continue to own standing emotes, held poses, cockpit takes,
makeup interactions and world gait.

| Field or dimension | Rule |
| --- | --- |
| Stable identity | Retain the existing motion/pose ID and current resolver; display names may improve without renaming saves |
| Kind | Distinguish motion, held pose, contextual interaction, locomotion and composed/user work |
| Discoverability | Keep action, object, personality, setting and source collection separate; derive views from existing metadata before consolidating it |
| Playback | Record known once/loop/hold behavior and controller ownership; an arbitrary user loop toggle does not prove a seamless authored loop |
| Root behavior | Distinguish local garage travel, fixed/anchored interaction and authoritative gameplay travel; unknown stays unknown |
| Body channels | Full-body by default unless a masked/additive variant was explicitly authored and reviewed; an Expressions collection name is not a layer contract |
| Props and contacts | Separate required prop, carried-prop keep/stow policy, environment anchor and preview availability |
| Rig/appearance | Record tested base, fit mode, outfit, hair, footwear and contact combinations; do not mark all combinations approved from one fixture |
| Provenance | Source module/revision, original author and source/license reference when known; missing information remains explicit |
| Evidence | Structural checks, rig tests, visual review, device measurement and published revision are independent fields |

The existing MakeHuman input is a **static pose** import sampled at frame zero.
It is not a motion-capture library. The existing Expressions entries include
body movement and cannot automatically become facial overlays on walking.
Garage walking performances and authoritative world gait are separate systems.

The bag-aware catalog and the full preview catalog currently have different
availability rules. Retain both variants and report them explicitly. A future
unified availability API must distinguish “can play while carrying,” “can
preview after stowing,” and “requires a prop.” Do not silently hide or remove
saved favorites while reconciling these views.

### Eyes and facial gestures

Wardrobe → Emotes → Filters → Collections → Expressions includes six short facial performances. In All, search for **face** or **eyes** to find the six together. Each can be favorited and played with the bag equipped.

| ID | Gesture | What to inspect |
| --- | --- | --- |
| 201 | Double blink | Two separate closures with a visible reopening between them |
| 202 / 203 | Left wink / Right wink | Only the named eye closes. Left and right belong to the character facing the player. |
| 204 | Thoughtful squint | A partial closure with a lowered brow and a small head turn |
| 205 | Eyebrow flash | A quick brow raise and release with eyes open |
| 206 | Closed-eye smile | The mouth lifts as both eyes close, then relaxes as they reopen |

Author bilateral closure with `blink`, independent closure with `lids: [left, right]`, and smile and brow with `face: [smile, brow]`. A closure of 0 is open and 1 is fully closed. Frame a face-led card with `thumbnail: "face"` and regenerate the static drawings. Test both actors through the mixer, return to neutral, then replay in a pose sequence. Check each wink head-on. Rook uses his authored eyelids and lashes. Vesper uses fitted side-specific deformation.

The shared eye picker offers **Vesper’s eyes** and **Rook’s eyes** on either hero, alongside the authored iris collection. **Character original** follows the wearer. Eye type and tint are saved independently. When fitting a new frame or fringe, inspect the same eye type on both heads at rest, mid-blink and full closure. Rook's wider rest pose uses his native eye-wide shapes and preserves the full-blink endpoint.

### Save compatibility

Preserve numeric and descriptive IDs, personality references, fit-review keys,
dialogue triggers and pose IDs embedded in saved frames. Keep the transient
pose-sequence and created-emote playback IDs distinct from each saved
creation's UUID. Preserve the current created-emote frame schema and storage
keys, including the 30-creation and 200-favorite limits. Any later storage or
identity migration needs its own tested migration.

Current device-local fit badges are personal review records. They are not a
global studio approval and must not silently become one.

## Runtime ownership and future extraction

Preserve one prepared local hero owner and independent actor mixers, actions,
phase, materials and morph weights. Keep the existing lazy garage compilation,
world preparation, disposal and completed-fade cutoff. Immutable geometry and
textures can be reused according to the resource guide; UUID-bound clips and
live actions cannot simply be shared across different players.

A later playback extraction should make the existing clock and evaluation
order explicit before changing it:

1. Identify the owner: garage preview, world gait, seated pose or server-timed
   vehicle interaction.
2. Restore the previous frame's additive corrections.
3. Evaluate the base pose at the owner's playhead/phase.
4. Apply explicitly supported layers and the existing contact/appearance
   corrections in their established order.
5. Advance secondary motion under documented pause/reduced-motion rules.
6. Re-render dependent contact data only when its inputs changed.

This is a future extraction plan, not a new runtime API. Preview seek, rate
and freeze require deterministic sampling and explicit cue behavior before
they become controls. Preview pause must not pause or complete an authoritative
world transition. Nearby observers sample accepted phase, including late joins.

Animation cues may present a key toss, facial reaction, subtitle or camera hint.
Quest grants, item/vehicle ownership and shared-world consequences retain their
existing authoritative owners. Character cues use the equipped voice through
the existing foreground voice owner; they must not revive a default second
voice during vehicle entry.

## Production intake and review

Keep source definitions, generated runtime data and review evidence distinct.
Do not move every source file or replace the compiler in one taxonomy change.
The initial catalog adapter gives the current modules one inspectable index;
subsequent authoring/runtime extractions can follow with stable public imports.

| Stage | Required evidence | What it does not prove |
| --- | --- | --- |
| Source intake | Stable identity, known references, finite duration/keys, normalized ordered times, declared props, provenance | Natural movement or garment fit |
| Rig binding | Existing Vesper and Rook rig targets, finite tracks, rest restoration, cleanup and independent actors | Every outfit or contact surface |
| Playback | Start, hold, stop, reselection, interruption, cancellation and explicitly declared loop behavior | Seamless loops merely because looping is possible |
| Artistic review | Front/side/rear motion, balance, weight transfer, hands, shoulders, hips, knees, transitions and timing | Physical-device frame time |
| Appearance review | Representative stock/fitted clothing, skirts, sleeves, heels, hair and held props through the whole motion | All combinations from a single reviewed outfit |
| Gameplay integration | Resolved movement, root ownership, real interaction anchors, authority and recovery | Multiplayer visual behavior from protocol tests alone |
| Device review | Named phone/browser, cold/warm entry, clip changes, sustained frame times, memory and real touch/controller use | Universal performance on all hardware |
| Publication | Exact tested source and verified staging publication | A visual/device approval that was never performed |

Keep review status scoped to content revision, rig, outfit, relevant vehicle,
source hashes and recorded environment. Use candidate, structurally checked,
visually reviewed for named combinations, and device measured as separate
evidence. A single approved boolean is too broad.

The first artistic review batch should cover everyday high-frequency behavior:
idle → walk → brisk walk → run → stop, turning, driver seat/entry/exit, greeting,
key handoff, pointing, celebration, relaxed stance and practical crouching.
Check both player bases before expanding personality variants. Existing stock
gait bounds in the movement guide remain scoped to their original fixtures.

For a future complete-motion importer, validate units, axes, required bones,
ordered times, normalized rotations, loop endpoints, root policy and source
rights before compilation. Guard temporary rig mutation with restoration even
on failure. Do not reinterpret the pose importer as such an importer.

## Measured optimization queue

The source audit identifies candidates, not frame-rate improvements already
achieved by this change.

| Candidate | Next measurement | Safety boundary |
| --- | --- | --- |
| Space Buns shoulder-contact depth pass | Count the extra 256 × 256 render while moving and while holding an unchanged pose | Reuse only until affected transforms, morphs, geometry and visible surfaces change; preserve accepted hair clearance |
| Motion compilation on same-root remount | Compilation count/time for repeated entry and actor handoff | Account for rest transforms, fit, face targets and UUID binding; never share mutable actions |
| Large library result sets and fit badges | DOM/update cost and visible-card load during search and scrolling | Retain accessible focus, favorite state and scroll restoration; no premature GPU claim |
| Folding-map prop meshes | Submitted draws per animated panel | Merge only compatible static pieces inside a panel; preserve hinges, grips and disposal |
| Shared pause behavior | Frozen-pose stability and secondary/render work | Keep current correction order and the authority of world interactions |

Each optimization gets its own baseline, count/timing result and visual parity
check. Do not mix a hair/contact solver rewrite into the Wardrobe taxonomy PR.
Keep renderer submissions, CPU calculations, resource memory and opening
latency separate when reporting results.

## Working sequence for agents

1. Run the animation catalog audit and inspect its coverage and warnings.
2. Preserve IDs, authoring saves, trial ownership and the existing runtime
   resolver for every entry being reorganized.
3. Regenerate and check static drawings when source poses change.
4. Check navigation and draft preservation before visual polish.
5. Inspect portrait, short landscape, desktop and enlarged text in the actual
   rendered UI; JSDOM cannot certify hit areas or framing.
6. Record source tests, rendered evidence, actual device limits and publication
   separately. Update the audit instead of turning a proposal into a claim.
