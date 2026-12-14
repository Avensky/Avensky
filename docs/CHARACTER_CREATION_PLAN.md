# Character creation and future models

Status: development direction recorded December 1, 2026. This document extends the existing creator; it does not certify a new model, migration, or feature as implemented. Read [the approved menu guide](MENU_DESIGN.md), [onboarding and saves](PLAYER_ONBOARDING.md), and [root agent instructions](../AGENTS.md) before changing those systems. Follow [the world roadmap](WORLD_ROADMAP.md) for the current milestone.

## Create a person who can live in this world

The player creates a gearhead with a name, appearance, personality, voice, interests, and a history that grows through play. Borrowed Keys supplies the initial opportunity and relationships. Dialogue should recognize the chosen personality without prescribing the player's identity or forcing romance. A close friendship supports the central story too; see [the campaign](STORY_PROGRESSION.md).

Keep the current usable creator while the world and quest foundations develop. Additional bodies, faces, rigs, hairstyles, outfits, and expression sets can arrive later. They should enlarge the choices available to an established career. New models are not prerequisites for delivering the first shared quests.

## Current foundations to preserve

At baseline `f69272f79491e07dbc1e5a1006819ee79676b474`, the [character catalog adapter](../frontend/src/game/characters/characterCatalog.ts) consumes the shared character and appearance catalogs. `VILLAGER_ID` is `mara-vega` and `ROOK_ID` is `jules-okafor`; display names must never be used to guess replacement save IDs. Some wardrobe and fitted-hair capabilities currently depend on those specific rigs. Their existence does not imply that a new skeleton can equip every existing garment.

[Onboarding](PLAYER_ONBOARDING.md#how-the-save-works) distinguishes the account profile from each character's career. The first character retains the legacy profile career ID; later slots have distinct IDs. [The server model](../avenlab-server/src/social/model.rs) owns these saved records. Preserve that compatibility, character names, outfit selections, existing voice choices, and per-character progression.

Preserve each career's **AvenBits (AVB)** and match Credits when changing a model or appearance. The existing serialized `cash` fields carry the same AVB balances and reward amounts at 1:1; the currency rename does not create a new career, wallet or reward entitlement. Continue economy work from [AvenBits and existing Credits](STORY_PROGRESSION.md#everyday-avenbits-and-existing-credits). Future store bundles must bind their grant to the intended saved identity independently of the currently displayed model.

The creator, roster, Profile, Wardrobe, and garage reuse the authored garage scene and existing menu controls. Keep the selected actor and camera continuous. An appearance draft is a preview until the relevant save or equip action succeeds. Character creation returns to the roster, and confirming a character opens the Garage so the player can choose their next activity. A world instance is not a replacement for this established menu flow.

## Build in stages

| Stage | Player outcome | Implementation boundary |
| --- | --- | --- |
| Preserve the alpha creator | Create and resume a character using the installed options | Fix concrete continuity and input defects; reuse existing catalog and save owners |
| Connect the character to the world | The same character leaves the garage, is visible to others, takes work, and builds NPC relationships | Server-owned career and relationship milestones; shared-world representation consistent with saved choices |
| Admit one additional model | A new, validated option appears without changing older characters | Explicit rig capabilities, compatible clothing and animation, private asset delivery, migration only where required |
| Expand customization | More compatible faces, bodies, garments, voices, and expressions | Reuse the same controls and catalogs; add each capability only when it works on that model |

The first stage is not a creator redesign. Follow the existing tab order, shared camera and zoom controls, color channels, Back behavior, and focus rules. Preserve the intended route from character creation to the live garage and then to shared Harbor.

## Keep identity separate from rendering capability

For reuse across the two starter bases, follow [character rendering and shared
work](CHARACTER_RENDERING.md). Share immutable source/derived data and compatible
bone palettes within one actor while retaining each player's own pose,
appearance state and career. Model reuse does not itself batch player draws.

Use the existing save schema as the starting point. The following are responsibilities to preserve or make explicit when a real additional model needs them; these labels are not new wire fields or permission to create a second profile system.

| Responsibility | Stable meaning | What may change later |
| --- | --- | --- |
| Account identity | Sign-in, sessions, account administration, shared account permissions | Authentication implementation through explicit migrations |
| Character career identity | Quest choices, economy, owned vehicles, relationship history, progression | Never replaced merely because appearance changes |
| Model and rig identity | The selected visual base and the skeleton/animation contract it supports | New catalog entries or a validated replacement revision |
| Appearance selection | Saved face, hair, colors, outfit and supported details | Compatible edits and new options using existing stable IDs |
| Voice and personality | The player's saved choices and authored dialogue preferences | Additional validated choices; no silent selection reset |
| World actor identity | A server-authorized representation of the active character | Room membership, network detail level, current action and pose |

Do not infer personality, romance eligibility, driving skill, or competitive strength from a mesh filename. Preserve existing identity choices and compatible voice behavior while introducing any new model-selection mechanism. If a larger customization change needs a schema migration, document the exact old and new records, test existing saves, and provide a recoverable path before activating it.

Changing a model must not create a new career, award another starter vehicle, replay one-time quest rewards, or reset relationships. Changing a model during an exclusive NPC interaction or transfer needs a defined safe completion or cancellation point; it must not create a second actor or retain an abandoned reservation.

## A model intake pipeline agents can follow

1. **Inspect the current catalog and intended use.** Choose the smallest compatible addition. Identify the existing actor, skeleton, garment fits, animations and private delivery recipe that can be reused. Prefer a strong compatible donor over a new universal geometry reconstruction system.
2. **Record the actual asset.** Keep source identity, revision, units, orientation, skeleton, material channels, LODs, required animations and delivery hashes with the established asset metadata. Follow [asset clearance](ASSET_CLEARANCE.md) and the [existing private publisher](../scripts/assets/README.md). Public Git receives source-safe instructions, metadata and code; private source binaries stay in their established storage.
3. **Declare supported capabilities.** Identify working face shapes, hair attachments, garment slots, dye channels, props, expressions and gestures for this model. A candidate's missing capability must not cause another model's working option to disappear. Do not promise all-body clothing compatibility from a successful neutral-pose preview.
4. **Fit the real actor.** Inspect the actual exported rig, skin weights and bind pose. Exercise idle, walking, turning, seated driving, boarding, getting out, and the interaction gestures needed by the first quests. Check clothing, hair, hands, door clearances and seat placement together.
5. **Connect existing presentation.** Reuse the creator and wardrobe tiles, feature framing, shared color controls and save queue. Preserve the last valid actor while another choice loads. A failed asset load keeps a recoverable preview and does not overwrite the saved model or outfit.
6. **Verify world representation.** Confirm that a second player sees the intended character, outfit and relevant interaction. Use supported LODs and compact appearance identifiers; do not send meshes in movement updates or load every installed model when one player enters a room.
7. **Release a focused increment.** Record actual code checks, asset verification, rendered inspection and physical-device evidence separately. Follow existing staging publication instructions. An accepted catalog entry, a privately uploaded asset, and a good phone result are distinct facts.

Upgrade the creator when the new model creates a concrete need. Examples include a model selector that preserves the appearance draft, a capability-specific face control, or an additional compatible voice list. Keep a brief reason when a saved choice is temporarily unavailable, retain its ID, and provide a usable supported fallback without silently deleting the original choice.

## Personality, relationships and quests

The [dialogue catalog](../packages/dialogue-catalog/README.md) already separates authored lines, triggers, personality preferences and semantic emote cues. Extend those contracts through validated gameplay adapters. A local subtitle or preview gesture is not proof that a quest or relationship changed on the server.

Store the player's relationship with a named NPC by stable career and counterpart identity. The NPC's visible actor, schedule and availability belong to the shared room. Several players can have different histories with Inez or Sol while still encountering one coherent public actor. A conversation or date can take a bounded turn in that actor's schedule. Other players remain present; the [world rules](WORLD_DESIGN.md) define when they may interrupt and when they wait.

An especially personal scene may need a limited instance for incompatible story state or choreography. Declare that reason on the quest step through the [quest pipeline](QUEST_PIPELINE.md). Ordinary flirting, dates, work and dialogue must not automatically remove the player from the shared world.

Author personality variants as different ways to express intent. Keep essential controls, transport, jobs and story recovery usable for every supported personality and model. Romance choices remain optional. Existing competitive role balance is independent of appearance, wealth, relationship state and expansion ownership.

## Acceptance for an implemented increment

- Two characters using the same base model retain different names, appearance, voices, AvenBits balances, Credits and relationship history through saves, reconnects and device changes.
- An established character can preview a candidate, cancel it, fail a load, or equip a supported addition without losing its career or existing wardrobe selections.
- Roster, creator, Profile, Wardrobe and Garage retain one authored garage and consistent actor continuity. The selected actor and vehicle survive world admission and return.
- A nearby player sees a shared-world conversation or date consistently with the NPC's current action and occupancy. The observer does not gain the participant's relationship rewards.
- A disconnected character releases or expires its interaction reservation, and the valid checkpoint resumes without duplicate rewards.
- Phone scrolling does not select an item accidentally. Back restores focus. Controller navigation reaches every mandatory action; enlarged text and both phone orientations keep the subject and action visible.
- One additional real model is checked in the garage, while driving, on foot, and beside another player before claiming a reusable multi-model pipeline.

These are future implementation acceptance criteria. This planning change does not assert that the checks above have been executed or that additional models have been integrated.

## Post-alpha fitting goals

Both goals are independent of alpha readiness. During alpha, Rook offers Natural and the [active male cuts](STAGING_HAIR_PREVIEW.md). Vesper can also wear those cuts.

1. **Fit female hairstyles to Rook.** Start with the four deferred transfers. Check the forehead, exposed ears, crown, collar and nape through head turns and driving poses. Confirm dye, portraits and saved choices on both rigs before restoring each pairing.
2. **Fit female clothing to Rook.** Start with one top and one bottom. Author the body masks and weights for Rook, then check seams, coverage and sleeve deformation through idle, reaching, walking and seated driving. Verify layering, dyes and Equip/Discard before expanding the collection.
