# Avensky

Avensky is a browser-based game engine for vehicle simulation, world building, and real-time multiplayer.

## Play locally

Use Node 24, npm, stable Rust with Cargo, and Git LFS. A normal clone from a remote that hosts the game models uses these commands.

```sh
git lfs install
git lfs pull
npm ci
npm --prefix frontend ci
npm run dev
```

Open **http://localhost:5174**. Choose **Player profile → Continue as guest**. Open **Heroes** for character appearance, poses and the vehicle garage. Choose **Explore → Sandbox** to select a world and drive. The browser connects to the Rust game server on port 9001.

If you received the transfer bundle, follow its **START-HERE.md** before installing dependencies. Preparing models on first launch takes longer than subsequent launches.

### Review the world or prepare an update

On private staging, open **Garage → World Editor → World updates → Inspect items**
and select an item. **Inspect shopping mall** opens the mall directly. Inspection
does not require creating an update, placing an object or saving a world.
For final driving and walking checks, return to the staging Garage and choose
**Enter World**. The editor's **Test & Save** checks an authoring session; it is
not final acceptance of the deployed shared world.

**My world** contains update drafts for the same San Diego–Baja world. Older
local maps remain recoverable in **Archive**. Follow the
[single-world checkpoint](docs/world-builder/single-world-staging.md): freeway
connections and elevations first, railroad expansion afterward, and a planned
Logan home/garage once its road frontage is established. See the
[world editor guide](frontend/src/worldBuilder/README.md#prepare-world-updates).

### Harbor dispatch

In **Harbor Loop** free drive, open **Mission Log → Dispatch**. Answer a friend's call with a 4WD, request roadside help, or haul bed cargo or a loaded recovery flatbed with the Sierra. The tow yard is on South Avenue. [See the driving and recovery guide](docs/HARBOR_DISPATCH.md) for bay limits, owner release and multiplayer checks.

### Essential controls

**Space** is the normal brake; hold **B** for the e-brake. **C / F6** changes the
driving camera and **F** gets out after stopping in a supported shared world.
On a standard controller, use **LT** to brake/reverse, **B** for the e-brake,
**View** for camera and **Y** to get out or interact. **Camera** and the **Pause**
cog use the top-right header; **Get out** and **Comms** sit beside the physical
controls. The persistent Actions toolbar and its brake-hint strip are removed.
The optional Actions menu still opens with Shift+C or controller LB+RB+View
and includes Get out, Comms, Map, Mission Log and Controls, including on foot
and with optional instruments hidden. Driver view stays attached to the
displayed car while menus are open; look-around turns about the seated eye.
The private garage uses F/Y to park and C/F6/View for its two
manual views. See [driving controls](docs/DRIVING_CONTROLS.md) for the complete
context and the distinct latched parking lever.
The [camera and controls repair record](docs/DRIVING_VIEW_REPAIR.md) documents
the seated view, garage glass and associated validation limits.
**Controls → Camera** now provides a live per-vehicle placement tool, with
Save/Cancel, orbit inspection and an optional landscape BRZ touch layout.
See the [camera placement and impact audit](docs/CAMERA_PLACEMENT_AUDIT.md) for
the wiper correction, lethal-wall regression and remaining crash-reproduction
limits.
When a connected vehicle is disabled, recovery keeps the same world running
and gives you an exterior orbit: drag to look, pinch/scroll to zoom, or use
controller RS and LB/RB. The confirmed alive packet restores your previous
view. See the [world recovery audit](docs/WORLD_RECOVERY_AUDIT.md) for input
continuity, reduced scenery rebuild work and performance evidence limits.

Quest details, work status and earned AVB are in **Mission Log** (`L` or
Actions → Mission Log). The compact radio/mission area carries brief updates;
**Clear** and Actions → **Clear popups** dismiss notices while retaining progress
and history. The starter Harbor is unarmed. Later story weapon unlocks and
vehicle-specific installations remain planned; 3v3 keeps its existing kits.

## Project boundary

| Part | What belongs here |
| --- | --- |
| Game server | Player sessions, vehicle input, rigid-body gameplay, world state and match rules in `avenlab-server`. |
| Game client | React Three Fiber scenes, vehicle rendering, gamepad and touch controls, characters, wardrobe and poses in `frontend`. |
| Shared game data | Character, wardrobe and appearance catalogs in `packages/wardrobe-catalog`. Both the client and server consume these files. |
| Future packages | A second consumer can extract character behavior, model loading or a simulation interface when it needs the same behavior. Keep private solver implementations and experimental datasets in their own repositories. |

The Rust server consumes the versioned `avenlab-physics` crate. The client receives game state over WebSocket. A future experiment can use the same model or simulation package at that boundary. Soft-body solvers and automotive signal research belong in private projects. Review redistribution rights for each model before a public source release or portfolio deployment.

Hawaii and Louisiana use the shared six-point displacement model. The [Harbor Loop handling notes](docs/HARBOR_LOOP.md#existing-watercraft-on-this-map) cover helm response, fuel endurance, moving decks and the server replay.

[World weather](docs/WEATHER.md) moves across the map. Drivers can see a storm approaching, feel crosswinds on exposed roads and use automatic or manual wipers. The simulation and renderer share local wind, rain, wet grip and swell.

## Deployment environments

Development, staging, and production use different game WebSocket endpoints and player-data volumes. The production browser client uses `wss://api.avensky.com/ws/`. Staging uses its own endpoint and volume. See [Deployment environments](docs/DEPLOYMENT_ENVIRONMENTS.md) for build modes and the staging Compose file. See [Player accounts and onboarding](docs/PLAYER_ONBOARDING.md) for the staged SQLite migration and rollout.

See [Scaling architecture](docs/SCALING_ARCHITECTURE.md) for the server map, asset pipelines and a first performance experiment.

[Character rendering and shared work](docs/CHARACTER_RENDERING.md) defines reuse
across Vesper and Rook: shared immutable face data, one compatible bone palette
per actor, independent player appearances, and bounded animation updates. Its
audit separates CPU/resource savings from draw calls and device frame times.

[Animation library and production workflow](docs/ANIMATION_PIPELINE.md) organizes
Wardrobe's illustrated Emotes and Poses beside Body, preserves outfit previews,
and defines catalog validation, content ownership and scoped visual/device
review. Its [source audit](docs/animation/audits/2026-12-02-library/README.md)
separates the existing library from proposed sequencer and playback features.

## World, story and character direction

The [Infinite City streaming program](docs/world-builder/infinite-world-streaming.md)
records the original goal reaffirmed on December 13: one continuous San Diego–Baja
world, reusable assets and bounded active regions. Current regional streaming
pilots retain full server collision; the next milestones separate authored
world size from resident physics, rendering and network budgets. This direction
does not claim that native collision streaming is already delivered.

The [world and quest roadmap](docs/WORLD_ROADMAP.md) organizes the next development milestones: a living shared Harbor, the Borrowed Keys vanilla campaign, character continuity, and later city expansions. Ordinary quests and NPC relationships belong in the shared world; selected objectives can be contested and require real respawn waits. Only scenes that need a different story state or incompatible action use a limited instance.

Read [world design](docs/WORLD_DESIGN.md), [the quest-authoring pipeline](docs/QUEST_PIPELINE.md), [character creation and future models](docs/CHARACTER_CREATION_PLAN.md), and [the full story and progression plan](docs/STORY_PROGRESSION.md). These are development plans. The [staging open-world guide](docs/STAGING_OPEN_WORLD.md) distinguishes existing behavior from remaining work.

The [careers and jobs pipeline](docs/CAREER_AND_JOBS_PIPELINE.md) covers repeatable driving work, life-sim careers, promotions, and optional sidequests such as building a race car after work. It includes a contract brief and staging playtest checklist.

[AVENSKY TECH Yard](docs/TECH_YARD.md) introduces the shared three-bay starter business and Uri's voiced delivery offer. His recorded shop-car loan leads into [First Delivery](docs/FIRST_DELIVERY.md): Inez's editable Harbor shop and quay pickup, a shared finite shipment, a bounded public conversation and a one-time 500 AVB reward saved to the character career. Existing delivery careers remain compatible. The rookie race, first vehicle title and complete campaign remain later milestones.

[Dorian original looks](docs/assets/DORIAN_ORIGINAL_LOOKS.md) records seven native outfit assemblies and their private archive limitations. These candidates preserve the fitted [Uri v1](docs/assets/URI_DORIAN_CHARACTER.md) as the default; they do not register new runtime models or change Uri's identity.

The game currency is **AvenBits (AVB)**, with a Bitcoin-inspired identity. Existing balances and receipts keep their amounts under the compatible serialized `cash` fields; match Credits remain unchanged. Continue the economy work in [AvenBits and existing Credits](docs/STORY_PROGRESSION.md#everyday-avenbits-and-existing-credits). [Store bundles](docs/STORY_PROGRESSION.md#future-avenbits-store-bundles) are planned future work.

## Verification

```sh
npm run build
npm --prefix frontend run typecheck
cd frontend && node --test tests/game-boundary.test.mjs tests/menu-routing.test.mjs tests/pose-pack-import.test.mjs
```

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml` from the root to exercise the Rust game logic. Production hosting needs a WebSocket route at `/ws/` to the Rust server, or a `VITE_RUST_WS_URL` set at build time. This repository does not configure a domain.

## Vesper’s alpha fitting room

The fitting-room pass covers Space Buns & Loose Waves, the villager hairstyle with its hair piece, and Mia Braided Ponytail. The fitted space buns bind to the current actor rig and use a spring with clearance against the moving shoulders and dress. The garage and Wardrobe use the equipped character’s hairstyle, palette, and saved Mia grooming. Older device outfit presets restore their hairstyle when selected.

Classic Braid (`Village_Braid_01`) uses Vesper’s original bonnet-compatible braid and bundled bonnet. While this style is active, the bonnet cannot be removed or replaced; saved headwear choices remain stored and resume after switching styles. Its chin bow remains a separate toggle. The saved style ID and dyes are unchanged. The exposed, bonnet-free repair was not accepted and is retained only for rollback, with no new private asset upload. The [hair review guide](docs/STAGING_HAIR_PREVIEW.md#classic-braid) records the bonnet requirement and the full Hooded gown’s covered-head exception.

Vesper’s hairstyle picker now omits Natural, and new Vesper creation starts with Classic Braid. Existing Natural saves and Rook’s starter hair keep their behavior. The current fit pass seats the Bow-Tied Ribbon Curls bow above the hair, settles Feathered Curtain Layers’ outward ends, brings Braided Ponytail’s rear length closer to the body, and clears Ribbon-Tied Crown Braids over the worn bodice. These changes reuse the existing private GLBs. The four corrected cuts share lazy, cached portraits of their current runtime fit in creation and Wardrobe; the other static cards are retained. See the [bow and loose-length review](docs/STAGING_HAIR_PREVIEW.md#bow-and-loose-length-fit-pass) for scope and remaining checks.

The five Medieval Kaftans are accepted for NPC and side-character use. They share a fitted waist and hip contour, finer cloth detail, and a belt fit over the fabric. Owner-review refinements soften 01's hip transition, give 02's hanging belt tail more room, and close 03/05's front openings beneath their existing folds. Kaftan 04 retains its bell sleeves with repaired shoulder seams and coordinated cuff motion. The [kaftan fit record](docs/assets/MEDIEVAL_KAFTAN_FIT.md) distinguishes this non-hero appearance pass from the remaining sleeve, device and animation review.

The five native armor vests now share a closer torso fit while retaining their seated shoulders and layered details. Lower torso vertices follow the body when the arms rise. Riveted vest uses its intact existing source for both tiers because its old mobile simplification breaks the shell and hardware. The [armor fit record](docs/assets/ARMOR_FIT.md) gives the measured shape improvement, mobile cost and remaining roleplaying appearance/device review.

The fitted GLBs are installed separately. The hair and wardrobe catalog entries resolve against the installed models in local development or the verified asset manifest in staging. See [asset clearance](docs/ASSET_CLEARANCE.md) and [private staging assets](docs/CLOUD_ASSETS.md) for the asset release procedure. The scoped shoulder check covered 318 walk poses and 244 steering and pedal poses in the private alpha. Headwear and physical-device performance remain to be verified.

## Credits

The shared garage uses community-authored workshop props. [Workshop model credits and adaptations](frontend/public/open-art/garage/CREDITS.md)

Frontend inspiration from Domenicobrz’s R3F-in-practice. The upstream project identifies its code license as MIT. Bundled third-party assets retain their own notices.

- “T-90M (With interior) [FREE]” by DerpDude. [Model](https://skfb.ly/oWGUu) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- “Panzer II (Pz.Kpfw. II)” by vmatthew. [Model](https://skfb.ly/oTOqy) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- “2024 GMC Sierra 1500 AT4X” by Ddiaz Design. The game derivative adjusts pivots and sockets, batches meshes, names paint and simplifies geometry. [Model](https://sketchfab.com/3d-models/2024-gmc-sierra-1500-at4x-41d0b29e3d2f4854a9b6349ccf918a1e) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

