# Avensky world and quest roadmap

Direction recorded December 1, 2026. The owner wants a world that feels inhabited: players see each other working, racing, meeting people and pursuing NPC relationships. Some objectives are genuinely contested, and arriving second can mean waiting for a respawn. Use an instance only for the part of a quest that needs a different story state or incompatible scene.

This is the entry point for the new world plan. It records intended behavior and a sequence for implementation. [AVENSKY TECH Yard](TECH_YARD.md) adds Uri's shared starter business and delivery loan before [First Delivery](FIRST_DELIVERY.md), the initial shared-job slice. Population schedules, new character models, the full campaign and historical world instances remain planned.

## Read the right plan before editing

| Document | Owns |
| --- | --- |
| [Story and progression](STORY_PROGRESSION.md) | Complete Borrowed Keys vanilla campaign, characters, racing references, AvenBits and housing proposals, and future city expansions |
| [World design](WORLD_DESIGN.md) | Shared-world defaults, justified instances, NPC occupancy, contested objectives, world life, map goals and revision consistency |
| [Storm survival and city recovery](STORM_SURVIVAL.md) | Playable reference, San Diego–Baja hurricane and tornado missions, debris, shared road repairs, tow and mail jobs, release checks and rollback |
| [Storm improvement pipeline](WEATHER.md#storm-improvement-pipeline) | Harbor storm priorities, shelter and sound, wet surfaces, regional weather, and checks for driving, sailing and future flight |
| [Quest pipeline](QUEST_PIPELINE.md) | Authoring flow, proposed quest contract, authoritative state and rewards, competition, respawns, checkpoints and multiplayer acceptance |
| [Tunnel discovery and guild access](QUEST_PIPELINE.md#tunnel-discovery-and-guild-access) | Shared destinations, career service calls, social visits, guild premises and optional world events |
| [Character creation](CHARACTER_CREATION_PLAN.md) | Preserve the current creator and careers; extend model and rig capabilities as additional assets arrive |
| [Staging open world](STAGING_OPEN_WORLD.md) | Current Harbor entry, route authoring, source commands and remaining runtime work |
| [Approved menus](MENU_DESIGN.md) | Existing controller, touch, camera, garage and character handoff behavior |

Read [AGENTS.md](../AGENTS.md) first. The newer shared-world direction in these plans supersedes the earlier campaign draft's blanket personal/party isolation for dramatic actions. Shared events can alter a public room under authored rules. The campaign supplies story intent; world and quest documents define how that intent works with other players present.

## Continuous-world infrastructure priority

The first [Bay Loop](../frontend/src/worldBuilder/generation/unifiedDistrictAtlas.json)
starts at the family garage in Barrio Logan. Connect Logan Avenue and Chicano
Park to Downtown, the Coronado Bridge, Coronado, the full Silver Strand and
Imperial Beach. Return via Palm Avenue and I-5. The same milestone includes
a short, public [underwater highway](world-builder/underwater-highway.md)
between Imperial Beach and the Downtown waterfront. Both directions must
work during a bridge closure. The tunnel is still planned.

The staging room has garage markers in Logan and Imperial Beach. Preserve
each career’s move-in and the server’s parking checks. Verify the driveway,
doors and streets from the BRZ in the [same shared world](world-builder/single-world-staging.md).
The district plan and earlier renders alone cannot establish which buildings,
street connections or tunnel approaches are playable. Review models in Inspect
items, then check the installed route in Enter World. Keep road grades and
overpass clearance ahead of new rail expansion.

The owner reaffirmed the original Infinite City goal on December 13, 2026:
**one continuous San Diego–Baja world with bounded active regions**. Follow
[the streaming implementation program](world-builder/infinite-world-streaming.md)
for IW0 source accounting, IW1 native collision residency, IW2 partitioned
storage/client interest, IW3 shared assets and interiors, and IW4 integrated
acceptance. These infrastructure milestones support the living-world plan.
Independent implementation proceeds while existing Bay Loop/Coronado route
gates remain open. The legacy authored shape budget is not a live collider
count; preserve current guards until validated replacement paths exist.

## Baseline and remaining work

[South Bay corridor integration](world-builder/south-bay-corridors.md) adds the reviewed I-5, SR-54, I-805, SR-125 and H / East H district to the existing San Diego–Baja source, with native mall/college GPS arrivals and terrain-owned greenery. It preserves the Coronado landing and replaces the overlapping I-5 section through explicit boundary transitions. The initial candidate nearly fills the unchanged authored-complexity budget; geometry, native driving, visual and physical-device acceptance are recorded separately in that guide.

[U4 regional contract pilot](REGIONAL_CONTRACT_PILOT.md) adds optional versioned manifests, shared-feature ownership, physical saved-anchor validation, and an asset-free two-sector road/water fixture for the single San Diego–Baja world. Invalid candidates are rejected before replacing the active world. The [regional readiness pilot](REGIONAL_READINESS_PILOT.md) prepares and releases primitive geometry by sector, retains shared bridge geometry, and holds each car or walking actor until its occupied/swept sectors are ready. The [remote payload pilot](REGIONAL_PAYLOAD_PILOT.md) now fetches versioned primitive records, verifies and persistently caches their bytes, renders the fetched records, and gates staging activation on complete storage readback. Its two-client HTTP test covers partial/corrupt delivery, independent peer travel, same-body Retry and a warm reconnect. The [measured model dependency pilot](REGIONAL_MODEL_PILOT.md) extends that path to a fixed road LOD and café model, with verified retained draw resources and a private actual-model browser gate before staging activation. Full client source snapshots and server collision remain resident. Broader model/LOD coverage, travel modes, persistent location migration, ownership permissions, real geography and physical-phone performance remain open.

[Detachable roadside rails](WORLD_DESIGN.md#detachable-roadside-rails) covers independent impact panels on transport models, generated parking and the fence kit. Verify visual transitions and two-client driving on staging before signing off on mobile performance.

The [connected coastal route pilot](REGIONAL_COASTAL_PILOT.md) joins the verified model approaches to a 651 m coastal drive across three streamed sectors. Its scenic revision holds the road 5–7.4 m above the ocean, adds exposed cliffs, two sandy coves with connected pull-offs, inland ridges and a shallow marsh, and paints the curved two-way pavement. Terrain-owned procedural vegetation follows physical surfaces and releases with its owners. The World Editor retains the original verified course and separate editable drafts; focused two-driver acceptance covers the turnarounds, both rest stops and cold/warm delivery. Six production-renderer views include the driver's eye and marsh channel. [Seven private Swamp Forest candidates](SWAMP_FOREST_PREPARATION.md) are prepared for later optimization and activation; the commercial plants are not active dependencies yet. These are authored local coordinates; surveyed geography, actual sea/air traversal and physical-device performance remain open.

The [river and scenic lighting pass](RIVER_LIGHTING_PASS.md) gives new River Valley drafts flat inland water, bend-following surface flow and shallow sand/stone banks. Older drafts upgrade only after review and preserve edit guards. The coastal pilot and river drafts share the sky, key light and water sun direction, optional bounded shadows and an occluded flare. Existing road geometry is retained. The paid River Mountains source has prior inventory evidence and an older storage route; its [read-only verification](assets/RIVER_MOUNTAINS_SOURCE.md) precedes derivative activation. Dense forests on both sides of the mountain road and a fitted tunnel remain next scenery work.

[Breakaway lights](WORLD_DESIGN.md#breakaway-lights) adds individual highway masts, streetlamp impacts and local outages in Summit Crossing. Check damage and recovery across clients.

[Driving routes and reserved parking](WORLD_DESIGN.md#driving-routes-and-reserved-parking) connect the HUD and cockpit GPS to authored decks and live bridge closures. Free Drive now saves one bay per profile per world. The server test returned a BRZ to all 64 generated Summit Crossing bays. Next, check both GPS displays during a lift cycle, then have two drivers contest a bay, reconnect and return on the correct deck. Phone and controller checks remain open.

[Spiral parking structures](WORLD_DESIGN.md#spiral-parking-structures) add Airport and Downtown presets with one two-way spiral, a rooftop and optional B1 and B2. Test the ramp in both directions with two drivers and measure street, ramp and roof frame times on a phone. A separate building above the garage and independent up and down ramps remain future work.

[Regional Drive](WORLD_DESIGN.md#regional-drive) connects Downtown, Airfield and Alpine in one editable Free Drive project. Original stock Regional Drive projects can now add Sound Viaduct, both additional garages and the coastal trails in place. The released layout was upgraded and read back from the local server with all 192 bays. [Regional upgrade and driving checks](REGIONAL_TRAILS.md#upgrade-a-saved-world). Check the uninterrupted tour and local detail on a phone.

[City Parcels](WORLD_DESIGN.md#city-parcels) offers an Arcade-aligned diagonal boulevard with four fitted sidewalks, 15 infill buildings and aerial detail switching. Crown and Flatiron are split. Foundry, Mercantile and Arcade still share geometry within each group. Next, check roof and entrance boundaries before separating those sections and measure detail switching during a physical phone drive.

[Downtown Circuit](WORLD_DESIGN.md#downtown-circuit) connects a Civic Center basement garage to a street loop, a lit tunnel and two surface crossings. Change the neighborhood mix while keeping the road network fixed. The next useful check is a two-driver garage merge with a phone recording through the tunnel and back into daylight.

[Airfield Circuit](WORLD_DESIGN.md#airfield-circuit) connects the terminal straight, marina and inlet viaduct to a rooftop garage. Test the merge with two drivers and compare phone frame times at the gantry, on the roof and over the channel. Time trials and public traffic diversion remain future work.

[Summit Ridge Loop](../frontend/src/worldBuilder/README.md#summit-crossing-and-modular-transport) brings the measured river viaduct, tunnel, city underpass and garage into a continuous circuit. Seed 41 with two decks and forested peaks has 1,885 editable objects, 1,070 wind-animated pines and 400 individually detachable panels along the dirt return. The terrain triangles also supply the drivable surface. GPS offers three stops and a route back to the reserved floor. Upgrading a stock crossing is optional and undoable. Edited layouts are protected.

The editor pilot completed both directions. Local two-driver checks covered the ridge, descent joint, underpass, garage entrance, occupied returns, reconnects and vertically stacked bays. To repeat the crest and descent runs with the staging-capable server, run `AVENSKY_TEST_GAME_BIN="$PWD/avenlab-server/target/release/avenlab-server" node --test deploy/staging-access/summit-drive.test.mjs`. The crest, descent and garage-ramp tests move only the start pads. On the 43.89 m garage ramp, both clients observe both cars pass in opposite lanes, keep wheel contact and stop on opposite decks 4 m apart. The Alpine and Regional admission checks use the generated starts. Add `AVENSKY_FULL_LAP=1` to the command to repeat the full forest loop from the stock pads. Both BRZs completed it locally with four grounded wheels at each sample, slowing for the city underpass and garage turn. Local Chromium review with the Structures and Transit packs confirmed the detailed viaduct, tunnel, garage bays and ceiling. The lighter tunnel lining closes the visible gap between model detail levels in Auto. At about 65 km/h, a separate two-BRZ probe found a loss of all four wheel contacts just past the tunnel crest, around z = 282–284 m. Both cars regained contact on the descent. Reproduce with `AVENSKY_UNDERPASS_PROBE=1 AVENSKY_TEST_GAME_BIN="$PWD/avenlab-server/target/release/avenlab-server" node --test --test-name-pattern="high-speed Summit city underpass" deploy/staging-access/summit-drive.test.mjs`. The grade transition and physical-phone frame times remain open.

[Alpine Circuit and scenic roads](WORLD_DESIGN.md#alpine-circuit-and-scenic-roads) join a measured crossing to a winding mountain return and a two-level garage. Preview the complete lap and carve graded bends into the shared terrain. **Fast lap** previews braking zones for the current lane geometry. The server tests now exercise the BRZ at the portals, around the complete lap and against a single graded rail panel. New Alpine layouts use longer portals and fitted bend joints. The full-throttle BRZ now keeps all four contacts through both portals on three seeds. [Adaptive pine rendering and optional outer ridges](WORLD_DESIGN.md#alpine-forest-rendering-check) extend the valley while retaining the driving line and garage. Open forest frees 320 pieces for road edits. [Switchback pass](WORLD_DESIGN.md#switchback-pass) surveys the Alpine west slope, cuts two connected hairpins and binds the longer driving line to the timed lap. [Auto Road and Grass Creator](WORLD_DESIGN.md#auto-road-and-grass-creator) survey two pins on the edited map and plant terrain-following grass. [Harbor airfield and parking studies](TRACK_AND_PARKING_REFERENCES.md) propose an airport straight, a waterfront return and garages above and below street level. Next, compare the forest on a physical phone, inspect the scaled portal art and verify a broken rail with two drivers.

Baseline inspected: `Avensky/Avensky` main at `f69272f79491e07dbc1e5a1006819ee79676b474`. The observations below come from code and repository documentation, not a fresh physical-device or deployment test.

| Area | Existing foundation | Work to prove next |
| --- | --- | --- |
| Character creation and career | [Onboarding](PLAYER_ONBOARDING.md) and [catalog adapter](../frontend/src/game/characters/characterCatalog.ts) describe the creator and saved character slots | Use the same career in new quest, AvenBits and relationship systems; expand models later |
| Garage to Harbor | [Staging guide](STAGING_OPEN_WORLD.md) documents admission, boarding, spawn confirmation and other players on foot | Measure and preserve continuity while adding quest actors and interactions |
| Map authoring | [World Builder](../frontend/src/worldBuilder/README.md) and the staging guide describe editable maps, directed lanes, multi-level crossings and installation | Stable quest anchors, NPC routes, event occupancy and consistent published map bundles |
| NPC conversations | [Social menus](../frontend/src/game/social/README.md) have per-character local relationship history and stable contacts | Server-owned relationship milestones and a coherent shared NPC actor/schedule |
| Dialogue and mission presentation | [Dialogue catalog](../packages/dialogue-catalog/README.md) and [mission radio](../frontend/src/store/missions/README.md) supply presentation contracts | Authority-confirmed world events, quest state and rewards; UI notices do not grant progress |
| World economy | [Current progression](../avenlab-server/src/alpha/progression.rs) supplies milestone Credits and a persistent per-career AvenBits (AVB) balance with the one-time 500 AVB First Delivery receipt | A generalized ledger, store bundles and ownership transactions remain future work; preserve existing serialized `cash` amounts, receipts and earned Credits |
| New campaign and expansions | Authored design in this document set | Implement and validate in focused milestones; a written quest is not a playable quest |

Do not mark a feature complete because its UI, catalog entry or mock scene exists. Record what the server accepts, what survives reconnecting, what another player sees, and what actual hardware has demonstrated.

The currency direction is **AvenBits (AVB)** with a Bitcoin-inspired identity.
Existing saved `cash` balances and reward receipts retain the same amounts at
1:1. Continue economy work from [AvenBits and existing Credits](STORY_PROGRESSION.md#everyday-avenbits-and-existing-credits).
[Store bundles](STORY_PROGRESSION.md#future-avenbits-store-bundles) are a later
increment with validated purchases and durable grant records; they do not
replace the shared job and campaign milestones below.

The first implementation builds on main `6c5ac616bcf7a7fc10cc32af1741113f02ea5724`, including the existing World Builder mobile panels and subsequent layered-navigation plan. It adds Inez's shared delivery and an editable workshop/quay route. This is a partial W1 milestone: the NPC is stationary at her counter, and autonomous routines, the Sol encounter and broader population are still outstanding. See [the pilot and verification record](FIRST_DELIVERY.md) for the runtime boundary and remaining evidence.

## Milestones in implementation order

### W0 — Stable entry and content identities

Preserve the usable creator, selected actor, single authored garage and Harbor admission. Identify the real server and client owners for careers, world membership, dialogue and map revisions. Define stable quest, step, NPC and anchor identities without inventing a second login, database or career identifier. Confirm the behavior with two characters and two clients before layering more story on top.

Exit evidence: both players arrive in the same admitted Harbor, see each other, and keep the correct character and vehicle through departure, failed admission and reconnect. Existing main functionality is a starting point to verify, not a claim that every future milestone is already supported.

### W1 — A small piece of living shared world

Add one named working NPC, a short authored routine and one useful job in a small Harbor block. Place a finite shared pickup or opportunity at a reachable anchor. Two players can accept compatible work; one can reach the objective first, while the other receives accurate availability information and waits for the authored respawn or chooses other work.

Use this slice to prove NPC occupancy, server arbitration, shared actor visibility, real respawns and resumable objectives. A player who loses the opportunity must not be secretly placed into a private clone or receive completion for the other player's action.

Exit evidence: the competing requests produce one valid claim, the losing attempt remains recoverable, the resource returns according to policy, and no duplicate reward appears after reconnect or repeated requests. A bounded shared conversation is visible to the second player and releases correctly after cancellation or disconnection.

### W2 — Borrowed Keys opening chapter

**A Place to Start** at AVENSKY TECH Yard introduces Uri with voice and subtitles, a shared keys handoff and a loan record. It connects to the existing Inez job and supports legacy delivery careers. The [Rookie Cup pilot](CAREER_AND_JOBS_PIPELINE.md#borrowed-keys--rookie-cup-pilot) exercises a head-to-head race and the first title transaction on the temporary apron.

Implement Q01–Q05: Nico's borrowed car, a novice race, route-aware first ownership, Inez's legitimate paid work, and a relationship introduction. Make ordinary travel, work and social beats shared. Specify the race's event membership, course occupancy, credit and retry behavior; a public event does not acquire different physics or difficulty for different entrants.

Retain the 3v3-first route and its single starter grant. Prove first-car ownership as an authoritative transaction tied to the correct career, and preserve the existing one-time 500 AVB delivery receipt. Target the earlier 45–75-minute chapter length only as a playtest hypothesis.

Exit evidence: win, loss, restoration, 3v3-first, disconnect-at-reward and return-to-origin paths preserve one starter entitlement and the correct history. The shared-job slice from W1 remains part of the same world.

### W3 — Shared relationships and one necessary instance

Extend a named NPC's routine into a short public outing or date. Prove a single coherent NPC actor, each participant's personal history, and visible nearby players. Give authoring an explicit choice between a harmless bystander, a supported interruption and a bounded occupied turn.

Then implement one genuinely incompatible historical scene using an earlier narrative version of a place. Pin its complete content/collision/navigation bundle while running current supported game code. Preserve current career progress, return safely to the shared present and handle a party with different quest histories. Keep this scene small so its admission and replay rules can be proved.

Exit evidence: the player stays shared during ordinary social play, enters the special scene only at its declared boundary, and returns without resetting choices, duplicating rewards or leaving an NPC locked. A two-client test confirms different map states never share contradictory collision or objective state.

### W4 — A home region worth inhabiting

Develop Harbor's day/night routines, businesses and night meets, then Aster Ridge and Lake Aster. Add the AE86 delivery chain, FR-S lake circuit and GT-R/Charger event. Expand directed driving lanes, walking access, tunnels and viaducts around these actual activities. Use neighborhood generation with editable parcels and protected circulation; add housing through a verified ownership path.

Plan the [Point Loma service pilot](CAREER_AND_JOBS_PIPELINE.md#service-calls-at-shared-tunnel-destinations) alongside the tunnel work. Test two different jobs and a non-working guest at one shared destination. Every main career should eventually reach each shared discovery site through its own work. Guild premises can follow later. Keep the membership limit open.

Exit evidence: schedules connect to reachable places, public events resolve and recover, map edits update all derived artifacts, and a measured mobile budget holds with nearby players and ambient actors. Trolley passenger service and larger autonomous city growth remain separate increments until their movement, authority and performance are proved.

### W5 — Complete vanilla and continue life after it

Complete the rescue, recovery, investigation, tactical choices and final acts. Select shared or instanced execution for each step using the documented criteria. Keep an attainable home, the central resolution, Nico's repayment and all promised signature routes in vanilla. Test post-story jobs, relationships and repeatable events against earlier-chapter players in the same public world.

Exit evidence: the full campaign reaches an appropriate ending from supported branches without forced daily grind, inaccessible mandatory resources or erased possessions. Players can continue ordinary shared life afterward.

### W6 — Another city in the same career

Prototype one Vela City neighborhood with a travel handoff, one existing owned car, one local contact and one event. Keep old homes, money, relationships and origin rewards intact. Prove this small transfer before expanding the city or undertaking the Cairnfall and Sundrift concepts.

## Future world event candidate — Outbreak

The [pandemic scenario](QUEST_PIPELINE.md#optional-world-events) is the first choice to explore for an optional event in the existing region. Reuse service locations and public refuges. Keep the vanilla campaign complete on its own. The city expansion track and the event release schedule are separate decisions.

## Future expansion candidate — Underwater vehicle exits and exploration

Let players leave a sunken vehicle, swim to a bank or dock, and discover objects hidden on the riverbed or seafloor. Start with one crossing where a player can see a landmark from the sinking car, then try reaching it on foot or by swimming. Measure the time from the wreck to a usable shore exit with touch and controller. Keep a quick return to land available to players who want to resume driving.

Before scheduling the expansion, decide how passengers exit an overturned car, where players can climb out of the water, and how the owned vehicle is recovered. Test the driver, passengers and vehicle together across reconnects. Swimming, underwater exits and discoverable objects are future work.

## Working rules for every increment

Use a focused branch and follow the existing merge and staging workflow. Keep authored story data, server authority and presentation responsibilities distinct. Extend the installed map and asset pipelines; generated world catalogs are outputs, not parallel hand-edited sources. Do not increase map breadth, NPC counts and simulation complexity in the same unmeasured change.

For a runtime change, record the applicable targeted tests and current build gates, the exact revision, two-client results, and controller/phone evidence. Use a reproducible scene when measuring frame time, network traffic and server ticks. For a documentation-only change, verify changed links, proposed examples and internal consistency; do not describe unrun runtime tests as passed.

Finish each milestone with an updated status and the next concrete gap. Fixes and world systems continue through the shared game updates; future cities add authored places and stories. Avoid turning every idea in this plan into an immediate alpha requirement.
