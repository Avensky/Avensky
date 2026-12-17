# Avensky dialogue catalog v1

Status: draft catalog and client director with local garage/workshop adapters.
Fixed audio plays in auditions, the personal garage, Wardrobe, the garage room editor, nearby Harbor conversations and the Mission Log family message. English subtitles can be enabled independently.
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

## Voice auditions

Open **Settings → Audio** to choose an audition voice and line, then play or
stop the preview. Character creation and Audio settings use the same fixed
voice-specific takes for four existing garage, wardrobe, vehicle and playful lines.
The color reaction starts with the character considering a different color in their own language. The garage song has a separate audition with the English lyric caption.
The clips play on demand and stop when the player changes sample or voice,
leaves the panel, or hides the page.

New characters choose a voice under **Character build → Voice**. Starter
style supplies the suggestion unless a single personality trait at rank 3 or
higher has the highest rank. The creator shows ten female or ten male voices
based on the current body and remembers each body's draft selection. Players
can audition and save a Natural, Relaxed, or Brisk pace. The audition changes
speed while preserving pitch. Audio settings can switch between the two lists and defaults to the equipped
voice when it belongs to the selected category. Auditions leave the saved voice
alone. To change a saved character's voice and pace, choose a take under
**Character → Voice** and press **Equip voice**.
Older slots retain their voice ID and default to Natural. The older Warm
profile remains available to saved characters. Garage idles use the original
pace of the recorded take.

The first audition lineup uses voices from the comparison reel alongside three additional Pocket voices.
Clips were synthesized offline from original Avensky lines with
[Kokoro 82M v1.0](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0) and
[kokoro-onnx 0.4.9](https://github.com/thewh1teagle/kokoro-onnx) (MIT).
The ONNX release files were `kokoro-v1.0.int8.onnx`
(SHA-256 `6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb`)
and `voices-v1.0.bin`
(SHA-256 `bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d`).
The Pocket takes use [Kyutai Pocket TTS 4.0.1](https://huggingface.co/kyutai/pocket-tts)
(CC BY 4.0), with the stock English weights and voice embeddings pinned at
[revision a7056f5](https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/tree/a7056f505a4a8ca72d8b5fb1440071d6f1a35739)
(model SHA-256 `4c56cbd171c63e8a26ea61f5d48b8a0cd8f3c51f4652c0ab9a19bfcced8c931d`).
Each take was synthesized and mastered to a −19 LUFS target with a −2 dBTP ceiling.

| Profile | Voice and source |
| --- | --- |
| Grounded | Kokoro, 74% `am_michael` and 26% `am_fenrir` |
| Dry | Open Line C, 72% `bm_george` and 28% `bm_lewis` (British English) |
| Warm | Kokoro, 78% `af_bella` and 22% `af_heart` |
| Clear | Pocket Alba, casual voice performed by Alba MacKenna (CC BY 4.0) |
| Bright | Pocket Eve, CSTR VCTK Corpus speaker p361 (CC BY 4.0) |
| Quick | Open Line B, 70% `am_puck` and 30% `am_eric` (American English) |
| Steady | Kokoro, 62% `am_eric` and 38% `am_onyx` |
| Velvet | Pocket Vera, CSTR VCTK Corpus speaker p229 (CC BY 4.0) |
| Poised | Pocket Azelma, CSTR VCTK Corpus speaker p303 (CC BY 4.0) |

See [Kyutai's stock voice credits](https://huggingface.co/kyutai/tts-voices)
and the [CC BY 4.0 license](https://creativecommons.org/licenses/by/4.0/).
The audition exports contain synthesized Avensky dialogue.

The three recorded solo idles use the same voice profiles and mastering,
with leading silence trimmed to match the garage gestures. They are available
in the Audio audition picker as well.

## Refreshing the ten male heroes

The final pass after any legacy garage, social, banter or family pack regeneration is:

```sh
python scripts/record_male_heroes.py /path/to/models /path/to/fresh-session --install
```

Use a new session directory for each cast or script revision. The renderer skips completed MP3s for interrupted sessions. It uses kokoro-onnx 0.6.1, ONNX Runtime 1.32.0, numpy, ffmpeg, praat-parselmouth 0.4.7 and the Japanese dictionary below. It updates 446 garage and banter clips, 128 social clips and 20 family takes while preserving existing filenames. A profile uses one blend across its native and English readings. The Spanish variety labels describe the script and phonemizer, not a verified actor birthplace. The older individual generators below document the original sessions.

## Voiced garage idles

In the private garage main menu, after 12 seconds without menu activity,
the next eligible gesture can start its matched line. The director retains
the 90-second idle cooldown and keeps higher-priority captions ahead of idle
speech. Reduced motion uses a recorded line without moving the actor.
**Character voices** in Audio enables recorded garage and workshop greetings, repeated-tap
reactions, idle lines, and committed wardrobe-item and vehicle-selection reactions.
**Ambient character chatter** controls spontaneous idle lines. Subtitles are a
separate setting. The browser needs a tap, click, or key press to enable playback.
A visible recorded line can start when browser audio becomes ready, and a
recording already playing can finish after its caption expires.

| Gesture | Line |
| --- | --- |
| Comfortable weight shift | What to do, what to do... |
| Quiet thank you | It's surprisingly quiet today. |
| Admire the car | Maybe I'll go for a drive. |

### Garage stories and harbor radio

A newly created career opens its first personal-garage visit with the equipped character singing “Tide Rolls In.” The creation acknowledgment arms this performance once on the device. With voices enabled, it waits for browser audio to unlock and for an active radio, conversation or voice preview to finish. Its English caption is “♪ Sun goes down. The tide rolls in. ♪”. The same character can sing it again in the personal garage after at least eight minutes, on a quiet idle turn between ordinary reactions. Character Voices controls the audio. Ambient Dialogue controls the idle reprise. Existing careers keep their arrival bookmark and can hear the song on an idle turn. Mom’s blue bowl, the bathroom mirror, the bus ride to the shop and the gesture-matched lines remain in the regular rotation.

Harbor radio rotates three fictional items at UTC midnight. A character can comment once per date on this device. The Luma Vex visit, ferry and Rico Vane meet give the character something to remember about family. They are ambient lore. Gameplay objectives and NPC appearances still come from the world systems.

Layout reactions follow the server's successful save. Room lights, floor, neon and theme react to actual local preference changes. Wardrobe reactions follow the existing equip acknowledgment. Idle opportunities observe the existing 90-second spacing across these rooms and stop while a menu covers the scene.

### Garage banter

Six new variants cover garage idles, committed coat and vehicle changes, light
edits and the existing deliberate tap reaction. The jokes use the same speaker
and cooldowns as the other reactions. The English captions preserve the point of
each joke while the Spanish casts use regional word choices and the Japanese
cast uses its own phrasing. Listen to the missing socket and parking lines from
the Garage audition list.

Regenerate the three `banter-*.zip` packs with
`scripts/generate-garage-banter.py` using `en`, `es` or `ja` and the
approved voice files described here. English also needs the pinned Pocket
weights, stock voice embeddings and the CrispASR CLI. The build serves each
take separately.

### Japanese and Spanish casting

**Character → Voice** and **Settings → Audio** share the recordings. Each Japanese and Spanish profile covers the same 39 garage, wardrobe, editor and family lines, including **Family · Big brother** and **Idle · Humming**. **Wardrobe · Ready for the shop** previews the Spanish feminine or masculine agreement. Captions use the original English text. Each recording is a separate on-demand MP3.

| Spoken variety | Female | Male |
| --- | --- | --- |
| Japanese | Hana (gentle), Yui (playful), Mio (very high, lilting) | Ren (warm), Sora (brighter, easygoing), Daichi (low, measured) |
| Latin American Spanish | Luz (general Latin American), Alma (Rioplatense) | Mateo (Mexico), Gael (general Latin American) |
| Spanish from Spain | Irene | Pablo |

The Japanese script is in `garage-ja.v1.json`. Character readings in `garage-ja-variants.v1.json` vary familiarity and register within each gender. Mio asks her brother about her seat with お兄ちゃん. Sora often drops the pronoun and Daichi calls his brother 兄貴. Spanish uses `garage-es.v1.json` with regional wording and explicit alternatives for gender agreement when it applies. The speaker alone changes *peinada/peinado*. An object's grammatical gender stays with the object.

#### Recording recipes and credits

The Japanese recordings use the pinned Kokoro files above, Misaki 0.9.4 Cutlet and UniDic Lite 1.0.8. Hana uses `jf_alpha`. Yui uses 68% `jf_tebukuro` and 32% `jf_alpha` at 1.06×. Mio uses `jf_tebukuro` with a 3.5-semitone lift. The male cast uses native Japanese phonemes with three different stock blends. Ren combines 68% `jm_kumo` with 32% `am_michael`, Sora combines 61% `jm_kumo` with 39% `am_puck`, and Daichi combines 64% `jm_kumo` with 36% `bm_george`. Their dialogue uses no offline pitch shift. The audition pace setting remains independent.

[Kokoro's voice credits](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md#japanese) identify Television Nishinippon announcers' readings of [手袋を買いに](https://github.com/koniwa/koniwa/blob/master/source/tnc/tnc__tebukurowokaini.txt) and [蜘蛛の糸](https://github.com/koniwa/koniwa/blob/master/source/tnc/tnc__kumonoito.txt) in the Koniwa collection, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). These recordings synthesize original Avensky lines.

| Spanish profile | Recording source |
| --- | --- |
| Luz and Gael | Kokoro `ef_dora` for Luz. Gael uses 62% `em_alex` and 38% `am_michael`. Both use the Latin American Spanish frontend. |
| Mateo | Kokoro, 79% `em_santa` and 21% `am_puck`. Mexican script with Latin American Spanish pronunciation. |
| Alma | Piper `es_AR-daniela-high`, trained by Larcanio. The source is the Argentine volunteer recordings in [OpenSLR 61](https://openslr.org/61/), © 2018–2019 Google, Inc., described by Guevara-Rukoz et al. (2020). Alma's synthesized Avensky takes are offered under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). |
| Irene | Piper `es_ES-sharvard-medium`, speaker F (1), from the [SHARVARD corpus](https://datashare.ed.ac.uk/handle/10283/574) by Vincent Aubanel, María Luisa García Lecumberri and Martin Cooke, LISTA Consortium, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The recordings are synthesized dialogue. |
| Pablo | Kokoro, 55% `em_santa` and 45% `em_alex`, with the `es` frontend. |

The Piper files for Spain and Mexico use [revision a60bfb1](https://huggingface.co/rhasspy/piper-voices/tree/a60bfb1358818a92675b3a2d9d48fb8ea47035c1/es). Daniela uses [revision 670c4b3](https://huggingface.co/rhasspy/piper-voices/tree/670c4b326e8dfbdbbe6c14a9c5f56d4bb93dcd05/es/es_AR/daniela/high). Place the named ONNX files and matching JSON configs alongside the two pinned Kokoro files. Use Piper 1.3.0, kokoro-onnx 0.4.9 and ffmpeg. Both generators accept `--only` with profile IDs. The pack writer normalizes mono 24 kHz, 64 kbps MP3s to a −19 LUFS target and −2 dBTP ceiling. Vite publishes each take with its content hash.

```sh
python scripts/generate-garage-ja.py --model /path/to/kokoro-v1.0.int8.onnx --voices /path/to/voices-v1.0.bin --only mio sora daichi
python scripts/generate-garage-es.py --models /path/to/models
```

The separate Mexican casting reel opens with Mateo, then uses [Qwen3-TTS VoiceDesign](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign) to try three original adult male readings directed toward rural Sonora, Los Altos de Jalisco and Yucatán. Each reads “Mamá dejó la llave en la mesa. Si alcanzo el camión, llego al taller antes de las ocho.” The model used text directions alone. These regional targets are auditions outside the game roster. Native-speaker casting review and physical-device listening remain open.

## Speaking with the same voice in two languages

The equipped voice supplies the character's first language. Private garage, Wardrobe and room-editor dialogue use that voice's native recordings. In **Character → Voice** or **Settings → Audio**, select a social line and alternate between the native language and English to compare the two readings. Japanese voices keep their original blend, pitch and pace. Spanish speakers keep their original model and speaker. The English practice lines for the four Piper profiles use a short script with pronunciation cues. English profiles have one English reading per intent.

On foot in the Harbor, **Comms → Social** offers eight lines to nearby drivers. The server checks each addressed listener against the existing 2.5 m conversation reach and obstructions. Everyone hears the same take. A group sharing Japanese or Spanish uses that language, including across Spanish regional varieties. A mixed group uses English in the speaker's own voice. English captions follow the dialogue subtitle preference. The parts-shop owner Inez speaks Spanish with a Spanish-speaking hero and English with other heroes. Accepting her delivery or returning the shipment cues a short answer in the hero's equipped voice after server confirmation.

The opening and idle reprise share a single pre-rendered performance per voice in `song.zip`. From the next UTC calendar day after the career’s first garage visit on the device, **Mission Log → Messages** offers a voicemail from the hero’s sister. Her message keeps its own three-note family signature and follows the hero’s native language. Players can replay it or read its transcript.

The scripts are `social-speech.v1.json`, `inez-speech.v1.json` and `sister-message.v1.json`. The recordings use the stock models and attributions above. The English Pocket social takes use the [CSTR no-cloning GGUF conversion](https://huggingface.co/cstr/pocket-tts-GGUF/tree/d10681033bba2211a03e65a741a7951462b04252), SHA-256 `4a2fbce8e24766d32a50d82bfef3f2c6c6b19a8fcb78ea23220d4a0639228655`, and the corresponding Kyutai prepared voice embeddings. Inez blends 70% Kokoro `ef_dora` and 30% `af_sarah` at −1.5 semitones. The sister uses one blend across all three languages, 45% `jf_alpha`, 35% `ef_dora` and 20% `af_heart`. The family motif uses the original recorded voice, raising the second note three semitones and lowering the last note two semitones from the opening pitch.

```sh
python scripts/generate-social-voices.py --models /path/to/models --only mio mateo inez
python scripts/generate-social-voices.py --models /path/to/models --pocket-dir /path/to/pocket --crispasr /path/to/crispasr --only clear
python scripts/garage_family_hum.py
python scripts/generate-sister-message.py --models /path/to/models
```

## Director and local UI

The pure director in `director.mjs` consumes catalog events with injected monotonic
clock and an explicit scene and actor. `director.d.mts` defines the frontend API.
The director validates context, event age, source, predicates and consent; tracks
cooldowns and bounded repeat history; chooses weighted variants deterministically;
and advances conversation turns. It drops busy lower-priority events instead of
queuing stale chatter. Higher priority interrupts an interruptible line; priority
100 can interrupt a lower-priority protected line. Non-self audience scopes are
rejected unless an explicitly trusted adapter authorizes them. This is not a
server security boundary. Nearby Social speech uses the separate server-validated Harbor action described above.

`frontend/src/game/dialogue` integrates the existing committed garage route,
Heroes workshop readiness, World Editor route, acknowledged wardrobe changes and
vehicle default/paint saves. No hover, try-on or failed save events. Departure,
match, health, player session and map events remain unwired. The fallback timer starts after 45 seconds of inactivity (12 with reduced motion), then checks every 95 seconds. Visible gesture starts can supply an earlier garage opportunity. Menus, hidden tabs, driving and loading suppress idles.

The subtitle panel reuses `menu-panel-frame`, active `--app-*` palette tokens,
menu text scale, high-contrast mode and safe-area spacing. Settings → Audio has
independent subtitle and ambient-chatter switches (on by default for alpha).
The existing personality enum remains the starter style and emote preset. New
point builds override local dialogue weights when a valid allocation exists.
The garage audio adapter resolves local takes against the equipped profile.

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

From repository root: `npm run test:dialogue` (catalog, director, progression, rank-preview, poke and tactical suites).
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

## Tactical communication and minimap (local alpha prototype)

The driving HUD has a separate Comms launcher beside the physical controls,
a circular category wheel, and eight commands per category. The six categories are
Movement, Objective, Support, Awareness, Social and Vehicle. All 48 commands
come directly from the catalog, with neutral fallback subtitles and no
personality/level gate. Selecting a command closes the wheel. Social lines addressed to nearby drivers on foot use the server-confirmed Harbor conversation. Other commands and solo selections display a local preview.

Controls: the Comms launcher opens categories directly. Shift+C and View while
both bumpers are held retain their optional Actions menu, which includes Comms.
Either stick aims at a sector, arrows/D-pad follow its visible position, and
LB/RB or Q/E cycle choices. Enter/A confirms; Escape/B backs up a layer.
Keyboard 1–8 selects the numbered sector once. The touch launcher opens the
same wheel; deliberate sector taps activate, while swipes and cancelled
gestures do not. The active label appears in the center, and each newly opened
page requires a neutral stick before aiming. Opening the
overlay releases driving inputs through existing menu routing; multiplayer
simulation does not pause. The central Minimap action opens the map layer
but does not create a ping. D-pad/arrows move a map cursor, A/Enter places
the personal marker on the map, LB/RB or Q/E zooms. Touch and mouse may tap
directly within the rendered map. Curved sectors use the existing theme colors;
the surrounding Back/Close controls retain their shared chamfered frames.

Pings use the SVG screen transform and the coordinate captured at press,
including off-road points within the displayed map. Reject outside clicks,
multitouch, long presses, cancellation, and travel over 8 CSS pixels; dragging
does not place a ping (map panning is not implemented). A single personal
marker lasts 30 seconds; subsequent valid taps replace it, subject to a
600ms local cooldown. The existing road GPS destination and route continue
to work when a road is within the previous 80m snap tolerance. Off-road
misses do not replace the GPS destination. Clear Ping is independent from
Clear GPS. A command can reference the active personal ping but cannot
create one. Go to ping is disabled for missing/expired markers. Scope is
player, room, team, map and match phase; leaving/changing session clears
the marker and local preview. Local commands have a one-second cooldown.

Tactical pings and team commands still use local UI validation.
Server work for those features remains: implement whitelisted request/acknowledgment schemas,
validate actual session/team/match, legal position and map bounds, ping
ownership/expiry/visibility and rate limits, replicate only to authorized
recipients, and pass only accepted events to the director. No hidden enemy
location may be inferred or attached to awareness commands; retain the
existing minimap contact visibility policy. World-space tactical markers remain planned. Review real device/controller behavior and layout; the pure
catalog/gesture checks do not prove runtime integration. Run npm run
test:dialogue and frontend build before promotion.

The English male picker includes Spark (audition C, Supertonic 3 M1), Echo (F, Kokoro am_echo) and Fable (G, Kokoro bm_fable). Each retains its four original audition takes under `dialogue/takes`. The other garage and social lines are in the corresponding actor packs. Render those packs with `python scripts/record_shortlisted_voices.py VOICE MODEL_DIRECTORY`. Spark uses sherpa-onnx's Supertonic 3 model directory. Echo and Fable use the pinned Kokoro ONNX model and speaker styles. All three voices play from recorded assets.
