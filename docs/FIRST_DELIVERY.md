# Harbor Gate: First Delivery

This is the first playable slice of **Enough for the Weekend**, Q04 in [Borrowed Keys](STORY_PROGRESSION.md). It builds the working neighborhood and shared quest authority before connecting Nico's borrowed race car, the rookie race and the full opening chapter. [AVENSKY TECH Yard](TECH_YARD.md) now introduces new careers to this job through Uri's delivery loan. The pilot remains in the official Harbor Gate room; it does not mark Q01–Q03 complete or issue an owned starter car.

## Play the job

1. Select your character and a supported road car in the existing garage's Vehicle station, then choose **Enter World**. A new career meets Uri at the shared AVENSKY TECH Yard and accepts the delivery keys first. The loan records the actual selected car. Follow the First Delivery objective toward Inez's parts shop on the west avenue.
2. Park on clear ground and get out. Approach Inez on foot, then use **F**, controller **Y**, or the touch interaction button to talk. Accept the delivery during your conversation turn.
3. Follow the objective to the marked shipment at the quay. Approach on foot and collect it. You can drive or walk between the two stops.
4. Return to Inez, talk and hand over the parts. The server records completion and pays **500 AVB once for that character career**. AvenBits (AVB) is separate from existing match Credits.

The currency rename preserves every existing amount and receipt at 1:1. The
serialized `cash` fields continue to store and transmit the same AvenBits
balance; a previously earned 500 remains 500 AVB and does not become eligible
for another grant. Match Credits and their prices remain unchanged. Continue
from [the AvenBits economy](STORY_PROGRESSION.md#everyday-avenbits-and-existing-credits)
for the Bitcoin-inspired identity, progression values and planned store bundles.

Existing accepted or completed deliveries remain valid without replaying Uri's
new introduction. A loan-backed run requires the recorded road-car model; the
HUD identifies it if the player switches to another car. Match role kits and
the saved garage favorite remain independent. The supported on-foot vehicles
are advertised by the server, so the client must not keep a BRZ-only gate.

The exchange stays in the shared world. If Inez is already talking to another player, wait for the short turn to end. If another driver takes the shipment first, the crate disappears for everyone and returns after **60 seconds**. Waiting does not reserve the next crate. You can leave the stop and return; a late or repeated request cannot take the already-consumed generation.

The job survives leaving and reconnecting to the same compatible Harbor revision. If the admitted world or map revision changes, an unfinished cargo entitlement returns to collection with an instruction to collect a replacement crate; a completed receipt and earned AvenBits remain intact. Another player's collection does not complete your job, and another player's delivery does not pay you. The current pilot has one personal recipient per successful claim; party credit and repeatable delivery contracts are later work.

## Build the environment and quest together

The parts shop uses the existing public repair-shop building. Its customer forecourt, counter, quay apron and walking approaches are ordinary editable placements in Harbor Gate. They remain part of the same map as the garage departure and Quayside Circuit.

Two stable authored object IDs bind the quest to the environment:

| Object ID | Purpose | Authoring rule |
| --- | --- | --- |
| `quest-inez` | Inez's standing position and interaction point | Keep the marker on reachable ground with room for a player to approach |
| `quest-inez-shipment` | Shared crate spawn and collection point | Keep the marker reachable from the quay apron and clear of the drive lane |

Move the placements in World Builder instead of copying coordinates into quest code. The server reads both positions and Inez's facing direction from the active authored layout; clients display the positions the server confirms. The NPC and available shipment are runtime visuals, so a consumed crate cannot remain visible as a second permanent scenery prop.

These markers use the existing layout schema. Do not rename or duplicate their IDs when moving a stop. Preview or export edits remain drafts until the existing map installation workflow applies them. An unsupported map, missing anchor, incompatible revision or unreachable interaction must fail safely while preserving earned career progress.

For the generator-owned installed Harbor, the source pipeline is:

1. Author the Harbor addition through [the first-delivery generator](../frontend/src/worldBuilder/generation/harborFirstDelivery.ts) and [Harbor Gate builder](../scripts/build-harbor-gate.mjs).
2. Regenerate the installed map, approach preview and catalog through the existing scripts. Regenerate directed lanes from the same layout.
3. Validate both outward and return routes, walking support at each anchor, unobstructed interactions, garage departure and the circuit.
4. Install the compatible bundle and use its confirmed anchors and revision for the quest. A changed editor camera or hidden editor layer never changes gameplay authority.

```sh
node scripts/build-harbor-gate.mjs
node scripts/sync-world-builder-map.mjs
node scripts/build-driving-map.mjs
```

That rebuild starts from Harbor Canal Blue and the generator; it replaces the generated Harbor Gate file. Keep World Builder edits in their saved/exported draft and use the supported installation path for those edits. Do not run the generator over an edited exported map and assume it preserves those changes. Geometry test drives in personal editor worlds do not authorize the official Harbor's AvenBits reward.

**Apply & Test Drive** defaults to an isolated editor test session. A user with the existing `edit_main_world` permission can choose **Save World & Test Drive** for the official Harbor only when that target has no connected players. The saved definition is used when the Harbor runtime is next created; an older runtime retained for reconnect must first be released. Leave the editor and enter the official Harbor in a supported road car to test the rewarded job against the admitted revision. Use the recorded model for an active Uri loan. A personal copy of the map cannot issue that reward.

For a repository publication, export the map, curate the change into the Harbor source/generator, rebuild the derived files and pass the freshness checks. Installing an exported file alone without reconciling its source will fail the generator check. Source changes, saved-world overrides and an active runtime are distinct states; always verify the revision actually admitted by the server.

## Authority and persistence

The pilot extends the existing social request connection and the existing persistent character progression. It does not create a second login, save file or database for money.

| Boundary | Required behavior |
| --- | --- |
| Career | Quest stage, carried entitlement and AvenBits follow the stable active career; changing character must not transfer them |
| World | Actions belong to the currently admitted official Harbor room and compatible anchor revision |
| Interaction | The server checks its own grounded walker position, proximity and clear reach; client coordinates or a UI button are not evidence |
| Shared shipment | The server arbitrates the first valid claimant, consumes one generation and persists the next availability time |
| Conversation | Inez has one 15-second exchange at a time, with explicit cancellation and disconnect/expiry recovery; a short 3-second cooldown gives the next driver an opening |
| Reward | Completion and the one-time 500 AVB grant commit together through existing persistence; retries return the recorded state |
| Presentation | Mission Log, compact updates, marker, crate and AvenBits details reflect confirmed state; an expired local countdown does not itself spawn a crate or pay money. Clear dismisses presentation without changing history, progress or rewards. |

The command family is `quest_get`, `quest_talk`, `quest_accept`, `quest_collect`, `quest_deliver` and `quest_cancel`. Mutations include the current world and map revision; collection also includes the spawn generation. `map_snapshot.data.map_revision` is the SHA-256 of the complete admitted map/collider definition, not just the two anchor positions. Admission commits a sequence advance when that bundle changes. Personalized `social_state.data.quest` and command results carry the viewer's progress plus public NPC/shipment availability. Another career's quest history or balance is not part of that public availability.

This is a focused implementation, not the generic declarative quest schema illustrated in [the quest pipeline](QUEST_PIPELINE.md). Keep later mission definitions separate from the adapter that displays confirmed objectives and mission radio notices. Add repeatable contracts only with a server-issued attempt identity and reward uniqueness for that attempt.

## Acceptance walkthrough

Use two independent characters in the same Harbor room:

1. A talks to Inez; B sees her occupied. Cancel, disconnect or let the turn expire, then let B talk. Each player can accept the delivery.
2. A and B reach the same available shipment. Submit both collections for the same generation. Exactly one receives cargo; both see the consumed crate.
3. B remains incomplete, can move away and later sees the new generation after the real respawn. Restart the server or empty the room during the wait; the persisted timer still governs availability.
4. A returns to Inez and receives 500 AVB. Reconnect and retry the delivery. The balance remains 500 AVB higher, not 1,000 AVB higher.
5. Switch to another character on A's account. That career has independent progress and AvenBits. Return to A's original character and recover its completed state.
6. Exercise a failed persistence commit, forged/stale generation, wrong world/revision and out-of-range or airborne interaction. No rejected command consumes cargo or grants money.
7. Move an anchor in a draft, export/apply through the supported pipeline and verify the actor, target and server interaction move together. Recheck route support and collision at the new location.

Record server tests, browser component checks, a full two-client walkthrough and physical-phone performance as separate evidence. Automated fixtures do not establish that an actual phone completed the route.

## Verification record — December 1, 2026

The implementation starts from main `6c5ac616bcf7a7fc10cc32af1741113f02ea5724`. The associated pull request records its exact candidate commit, final Rust totals, CI checks and staging deployment result.

| Check | Evidence and limits |
| --- | --- |
| Authored source and derived outputs | Harbor builder, directed-lane generator and map catalog `--check` commands pass. The new map tests check both anchors, walking approaches, driving paths in both directions, arrival clearance and the preserved circuit. |
| Focused frontend | 15 tests pass across the first-delivery map, quest model/store, actual React/input adapters and existing hub targeting. Input tests use a mocked transport; the server remains the authority. |
| Supporting frontend regressions | 34 tests pass in the game-boundary, menu-routing, pose-pack, delivery-map, driving-lane, hub-targeting, garage-admission, garage-departure and session-recovery command. Some overlap the focused command; these counts are separate runs, not 49 unique tests. |
| TypeScript and release build | Typecheck and the supported staging build pass. The first parallel build attempt was killed; a bounded-heap rerun completed. The ordinary local asset-preparation path requires separately installed Git LFS/private art. |
| Original browser layout | The initial HUD components were inspected in headless Chromium at 1440×900, 390×844, 844×390 and 320×568, including the former job card. That card has since moved into Mission Log; current presentation checks are recorded with the follow-up change. Accept still uses the real client adapter and waits for a confirmed response. |
| Browser environment limits | Visual inspection used the actual authored geometry and lightweight NPC with a component fixture, not a live Rust session. Missing private/model bytes produced existing road-asset load errors and prevented a full asset-quality check. This is not physical-iPhone performance or a completed live two-phone walkthrough. |
| Native authority coverage | New Rust integration tests exercise two connected careers against the actual Harbor collision map, consumed generations, persisted cooldown/restart, NPC turns, career isolation, revision recovery, native reach and SQLite rollback. Full-suite results must keep the baseline failures below visible. |

Three unrelated full-suite failures reproduce on the untouched inspected main revision: `naval::tests::ship_buoyancy_keeps_a_floating_hull_near_the_authored_water_line`, `tank_barrage::tests::every_deployable_vehicle_can_spend_charge_and_fire_without_targets`, and `world::authored_layout::tests::boarding_rail_collision_tracks_the_ramp_on_both_banks`. They are not fixed by this delivery change. Do not describe the full repository test suite as green while they remain.

The focused commands are now included in the existing deployment-environment CI workflow. Reproduce the local gates with:

```sh
npm --prefix frontend run typecheck
cd frontend
node --test --test-concurrency=1 tests/harbor-first-delivery-map.test.mjs tests/harbor-quest.test.mjs tests/harbor-quest-controls.test.mjs tests/hub-targeting.test.mjs
cd ..
cargo test --locked --manifest-path avenlab-server/Cargo.toml server::tests::quests
cargo test --locked --manifest-path avenlab-server/Cargo.toml -j 2 -- --test-threads=2
VITE_DEPLOY_ENV=staging VITE_RUST_WS_URL=wss://api-staging.avensky.com/ws/ VITE_PLAYER_ONBOARDING=1 npm --prefix frontend run build -- --mode staging
```

## Next: a mobile editor built around this scene

Use this delivery block as the first practical task for the [layered World Builder plan](WORLD_BUILDER_NAVIGATION.md), building on the [current mobile panel work](WORLD_BUILDER_MOBILE_UI.md). The next editing loop is specific: select the district, focus Inez's block, move the counter and anchor, inspect the walking approach, test the delivery, and return to editing without losing the selected object or undo history.

For the cinematic pass, add optional saved establishing views and a readable focus transition from street to storefront to counter. Keep one mounted world canvas, touch camera controls, one details sheet on phones, controller focus and a reduced-motion alternative. The player's route, entry and exit remain visible. A camera presentation must not silently create a private quest instance or replace the shared garage.

Later work connects the borrowed-car opening, a real race outcome, first ownership and Sol's shared encounter. NPC schedules, repeatable work boards, roadside assistance, server-owned romance, necessary historical scenes, housing and expansion cities remain subsequent milestones in [the world roadmap](WORLD_ROADMAP.md).
