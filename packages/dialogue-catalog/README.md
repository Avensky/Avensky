# Avensky dialogue catalog v1

Status: authored draft, not wired to frontend or Rust events. No generated audio.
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

From repository root: `node --test packages/dialogue-catalog/catalog.test.mjs`.
This verifies catalog structure and selected predicate contracts, not game runtime,
audio quality, network security, UI, or device behavior. Runtime integration tests
must cover event dedupe, priority, cooldowns, missing audio, map gesture separation,
spoofed commands, cross-team leakage, and interrupted dialogue.

No purchased or third-party media are included. Apple Music is deferred; broadcaster
and podcast permissions must be documented separately before integration.
