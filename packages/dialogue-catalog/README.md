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
The existing personality enum is provisionally mapped to dialogue weights, with
no change to saved profile schema or emote selections. Specialty allocation and
point-based personality UI are future work. Existing voice profiles are not yet
assigned; the director returns metadata for a future audio/animation consumer.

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
5. Add character creation point allocation, preserving existing profile IDs and
   save compatibility through a tested migration.
6. Add offline generation adapters and Voice Studio audition/approval controls.
7. Expand jokes, recurring gossip, branching conversations, reactions, and
   localization in independently reviewable batches.

## Verification

From repository root: `npm run test:dialogue` (catalog and director suites).
The original catalog readback passed 766 inline assertions; the initial director
function passed 28 inline behavioral checks. The saved Node test suite and full
frontend build require CI/local execution; do not confuse these with in-browser
or physical-device validation. The tests check catalog structure and scheduler
contracts, not audio quality, network security, UI, or device behavior. Runtime integration tests
must cover event dedupe, priority, cooldowns, missing audio, map gesture separation,
spoofed commands, cross-team leakage, and interrupted dialogue.

No purchased or third-party media are included. Apple Music is deferred; broadcaster
and podcast permissions must be documented separately before integration.
