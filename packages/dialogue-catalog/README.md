# Avensky dialogue catalog v1

Status: draft catalog and client director with local garage/workshop adapters.
No generated audio; no Rust/network dialogue adapters. Browser build and device review pending.
The versioned JSON is independent of the voice engine and the runtime.

## Authoring

- Stable IDs identify entries, turns, commands and triggers. Do not recycle IDs.
- Each entry links a trigger and optionally adds eligibility predicates, context,
  relationship or specialty requirements. Personality preferences weight variants;
  they never lock essential commands. Conversation speaker assignments must remain
  consistent until a terminal turn or interruption.
- The 16-point personality and 4-point specialty budgets are provisional. Caps are
  5 and 2 respectively. Neither changes competitive abilities or information access.
- The proposed event names are adapter contracts, not existing engine API names.
  Evaluate typed predicates against authorized fresh observations; missing values
  fail closed. Entry and trigger predicates must both pass. Use monotonic cooldowns,
  event deduplication, per-audience rate limits and recent-line history.
- Fictional lore names are draft; review naming and canon before publication.
  No real-player personal information, generated player names or invented histories.
- Voice profiles are per-character and independent of personality, language and
  accent. Evaluate Kokoro, Chatterbox, Qwen3-TTS and Piper offline with identical
  audition scripts. Pin model/voice versions, review licenses, record provenance,
  approve takes and store asset IDs only after actual generation and review.
  Pending audio is not a playable asset. Subtitle fallback only.
- Emote cues are semantic requests, not actual animation IDs. Map to verified
  existing animations; skip unsupported cues and preserve movement/control state.

## Director and local UI

The pure director in `director.mjs` consumes catalog events with injected monotonic
clock and an explicit scene and actor. `director.d.mts` defines the frontend API.
The director validates context, event age, source, predicates and consent; tracks
cooldowns and bounded repeat history; chooses weighted variants deterministically;
and advances conversation turns. It drops busy lower-priority events instead of
queuing stale chatter. Higher priority interrupts an interruptible line; priority
100 can interrupt a lower-priority protected line. Non-self audience scopes are
rejected unless an explicitly trusted adapter authorizes them. This is not a
server security boundary; no multiplayer adapter is installed.

`frontend/src/game/dialogue` integrates the existing committed garage route,
Heroes workshop readiness, World Editor route, acknowledged wardrobe changes and
vehicle default/paint saves. No hover, try-on or failed save events. Departure,
match, health, player session and map events remain unwired. The idle timer starts
at 45 seconds of inactivity, then 95 seconds between opportunities. It stops for
menus, hidden tabs, garage driving and loading. Pending audio stays silent.

The subtitle panel reuses `menu-panel-frame`, active `--app-*` palette tokens,
menu text scale, high-contrast mode and safe-area spacing. Settings → Audio has
independent subtitle and ambient-chatter switches (on by default for alpha).
The existing personality enum remains the starter style and emote preset. New
point builds override local dialogue weights when a valid allocation exists.
Voice profiles are not assigned yet; the director returns metadata for a future
audio/animation consumer.

## RPG dialogue progression (device-local alpha)
 
The creator's Character Build landing and Character → Self growth use five
illustrated destinations: Attributes, Personality, Interests, Style, and Talents
& Skills. Only the chosen child is displayed; Back returns to the landing.
Style retains starter identity and signature emotes, not the clothing editor.
The existing controller and shared game buttons are used. LT/RT or 1/3 moves
focus among creator landing tiles; activation opens a child. Saved characters
allocate additional points in Character → Self growth. The 50 rank-gated lines are original
catalog entries, not UI-only mock dialogue. The preview reads the actual catalog
through rankDialogue.mjs, which also supplies the director's rank check. Locked
previews are explicitly labeled. Missing, unknown or out-of-range actor ranks
cannot unlock entries. Selecting a row changes only the preview, never the
allocation or live dialogue; +/− commits points independently. Preview audio
is not generated or played.

| Pool | Initial spendable points | Rank range | Per ten character levels |
| --- | --- | --- | --- |
| Attributes | 12 | 1–10 | +2 |
| Personality | 16 | 0–5 | +1 |
| Interests | 4 | 0–2 | +1 |

Budgets are cumulative and bounded by total rank capacity, calculated from the
server-provided character slot level, not a second client XP counter. Unspent
points carry over; refunds are allowed within the budget in this alpha. There
is no repeatable grant transaction to duplicate at a milestone. Initial values
are balance proposals, not final progression requirements. Rank thresholds
are 3/6/9 for attributes, 3/5 for personality and 2 for interests.

Allocation is stored in a versioned localStorage record scoped to the confirmed
account and character slot, after successful creation. It is device-local only;
there is no Rust profile schema migration or cloud synchronization yet. No
points affect combat, health, driving performance, sensors, permissions or
access to tactical commands. Do not use these local values in a server
authority decision.

### Compact creator layout

The character and existing left-side garage framing remain unchanged. The final
creator step uses a right-side five-tile landing or a single child inspector
with a compact budget bar, independently scrolling allocation rows and selected
rank dialogue preview. Tiles use original lightweight vector art and live point
or acquired-dialogue counts; no new image requests or preview canvases. The name and existing Create/Continue action stay reachable. Wide panels
show the preview alongside the list; short landscape layouts use a side preview
when there is space, otherwise a compact stacked preview. Very short layouts
scroll rather than hiding the controls. Touch targets remain at least 44 CSS px.
The row's preview button remains focusable at a rank cap or zero budget; disabled
increment/decrement controls return focus to that row after an edit. The existing
secondary controller cycle moves focus on the landing without entering a section. No new
palette, modal or camera shot is introduced. Review 1920×1080, 1280×720,
844×390 and 640×360 in Pit Wall and Navy, with controller, touch and keyboard,
including enlarged text, capped and depleted budgets, switching sections, and
returning from name entry. Browser/device verification remains required.

### Focused training and server migration (next)
 
Add a server-owned character progression record with a schema version, rank
allocation, authoritative lifetime level, milestone budget and verified
training progress per attribute. Use server-validated completion events with
unique IDs, caps and rate limits; persist the grant and completion ID atomically
and reject replay. Each attribute can be raised through focused training even
between level milestones. Suggested training categories: strength workouts,
endurance activities, precision driving/handling for dexterity, engineering
challenges for intellect, visible landmark discovery for perception, social
tasks for charisma, sustained goals for willpower, and non-wagering chance
challenges for luck. No rewards for AFK loops or client-only telemetry.
Design threshold costs and activity definitions before implementing grants.
Do not imply these activities or bonuses already exist. Move profile saves
to server-owned validation and migration before enabling multiplayer use.
 
## Integration order

1. Inspect actual garage routing and committed wardrobe/vehicle selections. Emit
   only after successful transitions or settled changes; never on hover. Enter
   World dialogue follows confirmed admission and departure. Heroes and World
   Editor use their station-open completion.
2. Add a client director with cooldowns, interruption and subtitle fallback.
3. Add validated session and match adapters; ensure consent and authorized audience.
4. Add six wheels (movement, objective, support, awareness, social, vehicle).
   Minimap click/tap creates a ping; hold chooses context, drag pans. Wheel commands
   may reference an existing validated ping but cannot place one. No automatic
   hidden enemy coordinates, no exact locations from audible-only observations.
   Server must independently validate team, match, command permissions and rate.
   Competitive automatic observations require an explicit fairness review.
5. Complete server-owned point allocation, level rewards and focused training;
   device-local creator and Details UI are implemented in draft.
6. Add offline generation adapters and Voice Studio audition/approval controls.
7. Expand jokes, recurring gossip, branching conversations, reactions, and
   localization in independently reviewable batches.

## Verification

From repository root: `npm run test:dialogue` (catalog, director, progression, rank-preview and poke suites).
The original catalog readback passed 766 inline assertions; the initial director
function passed 28 inline behavioral checks; the new progression model passed
17 inline budget, cap, validation and unlock checks. The saved Node test suite and full
frontend build require CI/local execution; do not confuse these with in-browser
or physical-device validation. The tests check catalog structure and scheduler
contracts, not audio quality, network security, UI, or device behavior. Runtime integration tests
must cover event dedupe, priority, cooldowns, missing audio, map gesture separation,
spoofed commands, cross-team leakage, and interrupted dialogue.

No purchased or third-party media are included. Apple Music is deferred; broadcaster
and podcast permissions must be documented separately before integration.

### Character, Wardrobe, Profile, and poke interaction

The garage retains its four existing physical stations. Character and Profile
are distinct header links: Character opens Self growth, Body, and Emotes;
Wardrobe opens Apparel alone; Profile uses the existing authenticated account
page (including admin-only invitations). Talents & Skills reports acquired
rank-based dialogue and the next unlock per attribute/trait/interest; a link
opens the existing emote browser. Independent skill XP, training rewards and
new emote entitlement rules are not implemented. The artwork is vector
illustration, not captured model screenshots.

In the main garage, three deliberate actor taps within 2.5 seconds can produce
one playful subtitle reaction (12 variants, personality-weighted, 30-second
cooldown). The original actor raycast must hit on press and release; reject
long presses, movement over 8 CSS px, cancellation and multitouch. The burst
is reset across scenes. Dragging still turns the actor after the tap threshold.
Dialogue is local, observes subtitle consent, and is disabled in loading,
hidden, driving and editor contexts. The creator and workshop use other
preview paths; poke integration there, an animation cue, and generated voice
audio remain future work. No multiplayer command or gameplay stat change.

QA: test parent/child Back and focus restoration, preservation of draft points,
name entry, wardrobe fitting and save, profile return and permissions, emote
browser return, both desktop and mobile landscape, and deliberate actor taps
versus drag/multitouch/camera gestures. The new pure tap/burst logic passed 19
inline checks; the preceding dialogue CI suite passed. The latest full build
and physical-device checks remain necessary before merging.
