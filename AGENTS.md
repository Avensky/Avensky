Codex instructions for Avensky
Project scope
Avensky is the public-facing browser vehicle game engine. Treat Avensky/Avensky as the canonical game repository, separate from AvenLab research. Do not copy private soft-body solvers, vehicle hacking or CAN-bus research, datasets, secrets, or experimental code into this project.
Structure
- frontend/: React, TypeScript, React Three Fiber / Three.js, drivers, garage, wardrobe, poses, vehicles, mobile UI and world editing.
- avenlab-server/: Rust multiplayer server, player sessions, gameplay and match rules.
- packages/wardrobe-catalog/: shared wardrobe and appearance data.
- docs/: alpha readiness, architecture, evidence, and asset provenance.
- Use the existing versioned physics integration boundary rather than importing private engine sources.
Build and validation
- Use Node 24, npm, stable Rust/Cargo and Git LFS.
- Install: npm ci and npm --prefix frontend ci.
- Frontend: npm run build and npm --prefix frontend run typecheck.
- Targeted tests: cd frontend && node --test tests/game-boundary.test.mjs tests/menu-routing.test.mjs tests/pose-pack-import.test.mjs.
- Rust tests: cargo test --locked --manifest-path avenlab-server/Cargo.toml.
- Record executed commands and outcomes. Separate passing code tests from visual verification and device performance.
- For performance changes, supply a reproducible baseline, measurements, parity checks and environmental limits.
Garage presentation
- Sign-in, character selection, Play and Heroes share the authored garage_special.glb and LiveGarage scene. Make garage edits there for all four screens.
- For sign-in, character selection, creation, Profile, or their menu handoffs, read [the approved menu guide](docs/MENU_DESIGN.md). For Wardrobe and Vehicle, follow its [creator-to-workshop pipeline](docs/MENU_DESIGN.md#from-character-creation-to-garage-customization) and exercise the station round trips before merging.
- Use the shared angled header components and theme styles for menu changes. Center the brand in the painted tab face, give joined tabs a continuous themed top edge and a single themed divider, and preserve the larger mobile touch target. Check both orientations when a shared header changes.
- Keep the two corner tabs prominent and the inner tabs shorter. Use the shared face heights, spacing and safe-area padding across the roster, Profile and creator. The A-shaped brand mark supplies the initial letter. Profile transitions retain the selected actor and its current gesture. Show pending work in the UI layer.
- Reuse the shared branded Back tab. At a given viewport and text scale, the full chevron and Avensky wordmark have one width across screens. Use the shared compact chevron and A mark when space is tight. Pin Back beside the horizontally scrollable section tabs on a single line. If both header groups compete for space, put the right group above that intact left row. Check focus visibility and Back width across screens at phone widths.
- Treat the Garage as the player's private room and its four stations as the menu. Keep one garage canvas, carry the selected actor and vehicle forward, and introduce detail as the player reaches each stage.
- Enter World is a visible departure. Begin preparing the admitted destination while the actor boards, drive through the real shutter, and reveal gameplay after its first map frame. Exercise this on a cold load and during a failed admission.
- Keep new workshop props editable and their labels and collision footprints attached to their placements. Preserve the open center and the drive lane in default layouts. See the layout and handoff checks in the menu guide.
Characters and appearance
- For creator expansion, new models, or character-to-world continuity, read [the character creation plan](docs/CHARACTER_CREATION_PLAN.md). Keep the current creator usable; add model/rig capabilities incrementally without replacing character career IDs, wardrobe IDs or existing compatible choices.
- Mara Vega and Rook Okafor are the original starter rigs. Preserve save IDs, rigs, existing working animation and network compatibility.
- The numbered Espresso hair cards (01–12) are retired from alpha. Keep archived fits out of the active hairstyle catalog.
- The alpha fitted lineup uses the 15 native collection styles plus Braided Ponytail and Space Buns & Loose Waves. Keep Loose Curl Mane, Curly High Ponytail and Side-Swept Curls available for a final fit review. Preserve their per-style color controls.
- Five Pack 7 tops and five corset components have alpha approval individually, not for all layered outfit pairings.
- Regular skirt/corset contact failures and engine PBR visual checks remain outstanding.
- Keep accepted silhouette, skirt waist heights, hairline, corset lacing, body coverage and animation behavior unless a task explicitly targets them.
- Validate new hair for UVs/opacity, scalp clearance, head turns, hoods, clothing, material color and target mobile performance.
Living world, maps and quests
- Start with [the world roadmap](docs/WORLD_ROADMAP.md). Read [world design](docs/WORLD_DESIGN.md) for shared state and maps, [the quest pipeline](docs/QUEST_PIPELINE.md) before authoring or implementing objectives, and [story and progression](docs/STORY_PROGRESSION.md) for Borrowed Keys, economy and expansions. Compare the current [staging world guide](docs/STAGING_OPEN_WORLD.md) before claiming a feature exists.
- Extend [First Delivery](docs/FIRST_DELIVERY.md) as the initial environment/quest integration pilot. Preserve its stable authored anchor IDs, installed map revision, shared first-claim policy and per-career reward receipt. Use the real shop-to-quay editing task to guide the next mobile/cinematic World Builder pass; a presentation fixture is not multiplayer or physical-device evidence.
- Continue the shared starter business through [AVENSKY TECH Yard](docs/TECH_YARD.md): three adjacent bays, Uri's work introduction and a recorded delivery loan. Keep the personal menu garage separate from shared arrivals, preserve existing Inez careers, and distinguish a shop loan from an owned starter car. Optional scenery preloads must respect the installed asset manifest and never reject a valid world admission. Validate angled door clearance against finite wall segments and allocate public arrival space on the server before adding more tenants.
- Shared play is the default for ordinary quests, work, NPC conversations and romance. Players should see one another doing these activities. Declare any necessary private/party/historical instance per quest step, with a reason and a safe return; do not instance every quest or date automatically.
- Some objectives intentionally allow another player to arrive first, interrupt the attempt or consume the opportunity. Specify server-owned claims, credit eligibility, NPC occupancy, real respawns and retry behavior. Normal waiting is valid gameplay; permanent stuck states, duplicate grants and accidental cross-player completion are defects.
- A public event may change its shared room under authored rules. Keep navigation, collision, actor state and recovery consistent for everyone there. An earlier narrative version of a place uses a pinned compatible content bundle on current supported code; it never restores an old career save or obsolete server executable.
- Preserve the single authored garage and the existing admission flow. Reuse the same account/character persistence and physical database. New quest, AvenBits and relationship authority must be keyed to the correct stable career, with atomic, deduplicated rewards. Client bulletins, dialogue previews and cached UI state do not grant progress.
- Use **AvenBits (AVB)** for player-facing game currency, rewards and prices; First Delivery pays **500 AVB**. Preserve existing serialized `cash` fields, numeric balances, receipt IDs and reward uniqueness at a 1:1 amount. Do not create a second wallet or rename a stored field without an explicit migration. Match Credits remain unchanged. Continue from [the AvenBits economy](docs/STORY_PROGRESSION.md#everyday-avenbits-and-existing-credits); Bitcoin-inspired presentation and [future store bundles](docs/STORY_PROGRESSION.md#future-avenbits-store-bundles) do not establish an implemented purchase flow.
- Keep NPC relationship history per career distinct from the shared NPC actor and schedule. A conversation may occupy a bounded turn; cancellation and disconnect must release or expire it. Model public interruptions explicitly without turning ordinary quest contention into unconsented combat.
- Treat map editing as a source-to-derived-artifacts pipeline: directed transport layers, walking access, quest anchors, collision, lanes, installed catalogs and world revision must agree. A closed route requires a valid detour or blocked-event admission. Validate stacked roads and tunnel entrances at the correct level.
- Prove the two-player shared job and conversation before broadening population or geography. Test one necessary history instance and return separately. Follow roadmap milestones; the first five alpha quests are only the beginning of the complete vanilla game.
- Preserve AvenBits, Credits, starter grant uniqueness, existing vehicles/homes/relationships and 3v3 role balance across later cities. Additional character models and expansions must extend a saved career rather than restart it.
- Keep implementation status honest. Record source revision, executed checks, multiplayer evidence, visual inspection and physical-device limits separately. This plan does not authorize treating unimplemented schemas, NPC schedules or quest contracts as existing APIs.
Asset rights
- For a multi-style hair update, follow the [native fitting recipes](scripts/hair/README.md#fitting-the-remaining-pomiya-collection) and [wardrobe pack publication](scripts/assets/README.md#wardrobe-pack-for-phone-and-staging). Use the shared Warm Chestnut portrait palette for every hairstyle card and the real white Top 05 for Vesper. Verify placement, binding, the shared release, and any on-device import separately.
- Publish new private fits directly from the machine holding the exports. Update their SHA-256 and byte length in the catalog, then build with `python3 scripts/assets/wardrobe_pack.py --source /private/exports --output /private/fits.zip --only ID` (repeat `--only` for a batch). The verified publisher is `AvenskyStagingWardrobePublisher`, configured through the GitHub **staging environment variable** `STAGING_ASSET_ROLE_ARN`. The game's staging reader only serves downloads.
- With authenticated `gh`, run `wardrobe_delivery.py publish /private/fits.zip --only ID` against the merged catalog. With the GitHub connector, generate a fresh recipient, commit its public certificate with the catalog, then download the merged run's encrypted `wardrobe-ticket` and use `wardrobe_delivery.py send` with the retained private key and the same IDs. Both paths write the hash key and the revision under `hairstyles/` or `tops/`. Confirm both readbacks match the catalog size and SHA-256. Lightsail requires the signed `bucket-owner-full-control` header on writes. [Commands and retry procedure](scripts/assets/README.md#publish-the-next-pack)
- For a replacement whose current model is already live, the publisher accepts a reviewed `pending-wardrobe.json` and `--pending`. Upload and hash both private copies first, then promote the verified revisions and their cards in the game catalog. [Two-step publication](scripts/assets/README.md#publish-the-next-pack)
- Do not commit purchased source hair, clothing, character archives, extracted textures or modified commercial models to this public repository without checking redistributable licensing.
- Prefer source-safe fitting code, manifests, tests, import recipes and documentation. Document any assets that are intentionally installed separately.
Workflow
- For Avensky updates, merge the focused PR after its checks pass and verify the staging deployment so the owner can review it on a phone. Honor any request to hold a specific change.
- Make focused branches and PRs. Do not merge unrelated performance, hair, pose and wardrobe tasks.
- Preserve existing saved profile schema and IDs, unless a migration is implemented and tested.
- When a task changes the alpha status, update the relevant README/readiness documentation with remaining blockers.
- Always differentiate candidate, fitted, provisionally approved, fully approved, integrated, tested on a physical device and ready to ship.
- For previously uploaded digest keys, organize them using [the verified server-side copy workflow](scripts/assets/README.md#organize-a-verified-manual-upload-inside-lightsail).

Continuation checkpoint
- Read [the November 29 handoff](docs/PERSONAL_HANDOFF.md) when resuming prior character, dialogue, tactical or hair work. Prefer the strongest accepted assets and small proven fitting operations; do not attempt a universal geometry optimizer before a reproducible pilot. Verify current branches and storage availability rather than relying on an old checkpoint.
- For account migration without downloadable attachments, read [GitHub-only handoff](docs/GITHUB_ONLY_HANDOFF.md). Recover current approved hair GLBs using `scripts/assets/recover_private_hair.py` and an authorized private storage identity. Never assume catalog metadata or a local verification receipt proves a remote upload.

