# Avensky everyday animation roadmap

47 milestones cover 594 actions and interaction cases. The goal is playable routines with original motion. One clip can support several actions, and an action can need several clips. This is a planning snapshot for the shared animation draft on 2026-12-15. It does not establish completeness against any game or pack.

## 2026-12-19 — milestone 12 + 45–47: Unload dishwasher

- [x] Reconciled open shared successor #710 at `a28e67b99c47b7984d3b7b06d935b0c0bff28dd5`; Load dishwasher already completed. Library roadmap re-read: 47 milestones / 594 cases; 78 hero-preview actions, 17 earlier studies, seven provisional passes, 492 to verify in this cumulative branch checklist. Prior feedback (oven mitts, best-of-three, single high five, dap and no duplicate drinks) retained. Target only San Diego–Baja / Barrio Logan (`binational_practice`); current main `7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd` contains its collider, navigation and district sources. Independent preview only: no map, saves, world-drafting or live authority change.
- [x] `unloadDishwasher` (8.8 s), separate local preview take: clean cup supported in pre-opened upper rack after completed cycle; reuse the calibrated load motion's reversed grip/extraction path, turn upright, place on empty side counter, open grip and recover. Separate face cues. No residue mesh, one cup identity through rack/right hand/counter, shared local dish/rack/kitchen claims with load/wash/rinse. Reject dirty/unconfirmed cycle, missing/occupied cup/rack, blocked route, busy hands, occupied landing and displaced fixtures. Interrupt releases only owned claims and resets the preview, not live transferred inventory. Generated rack at catalogued Loft 13 island height; actual owned dishwasher and cup mesh/collider unavailable.
- [x] Tested parent `a28e67b9` plus nine changed .mjs files sorted by path and concatenated: SHA-256 `0a86ef5c36e56cb4f48999fe7f4a66e5ce943428a1a14e066f48c1c4dcc70508`. Node 476/476 (eight new unload tests; home joints, evening, sofa, all activities and practice mirror). Both local hero roles, exact reverse grip continuity, supports, busy hands, explicit clean/cycle guards, interruptions, stale claim and shared occupancy checked. No thresholds weakened.
- [x] Fresh private fitted browser bundle SHA-256 `14884d825810f2df47e0d06e7e7e1d087e6bbaf5725e2de31aa9366c8ff257b9`: strict exit 1, 71 scenes, 243/243 attempted, 66 clear, 0 review, 0 failed, 177 unavailable, 32,494 actor frames, no page errors. Vesper unload 529 frames at 60 Hz, 0 flags, max wrist bend 54.541°, wrist roll 10.076°, forearm roll 89.405°, hand step 3.847°/frame and zero reach miss/torso estimate/return drift and angle. Prior Vesper load remains clear.
- [x] Fresh browser skinned mesh contact (not old preview or proxy): 529 frames, 217 full grip, 4,398 hand and 58,639 garment vertices/frame, exit 0 and 0 flags. Max thumb/opposed/support gaps .004/.001/.003 mm; right cup overlap .035 mm (5.983 s), cup/rack overlap .243 mm (0.000 s), both within unchanged 0.5 mm tolerance. Minimum right hand/station 13.291 mm, garment/station 13.184 mm, foot drift zero to reported precision. Actual full-material frames inspected at 0, 3.75 grip/detail/reverse, 4.75 lift, 5.25 overhead/reverse turn, 6.60 lower, 7.15 counter dock, 7.74 release and 8.80 rest. Private evidence: Avensky-Unload-Dishwasher-Frames.jpg and Avensky-Unload-Dishwasher-Checks.json.
- [ ] Dorian Original 06 exact catalog GLB (13,531,632 bytes, expected SHA-256 `c96d85507ef6b1e6392a760a39694951119703d7f0b99115f9ff0ef47f3a60e5`) still unavailable on exact-size search and Library title search; recovered old bytes rejected. Windows builder/local assets unavailable. Rook exact base separately evaluated on male targets, not a registered case or Dorian substitute: exploratory 529 frames, right wrist bend 60° at 7.467 s (29 frames). The known load-side Rook fit remains unresolved, no Dorian/Rook skin contact approval. No in-world route/collider, multiplayer, persistence, physical-device or user visual approval. Next: Hand off a clean plate, then dry/store dishes; revisit 06–07 and paired contact gaps with exact assets.

## 2026-12-19 — milestone 12 + 45–47: Load dishwasher

- [x] Reconciled #710 at `0bad761fd5666339c8df31ddc0d763737c45c754`; Rinse a cup completed. One new action, 77 hero-preview actions, 17 earlier studies, seven provisional passes, 493 to verify. Best-of-three, single high five, dap, no duplicate drinks, approved oven mitts and all prior motion IDs/live authority unchanged. Owner map direction: San Diego–Baja/Barrio Logan (`binational_practice`), verified main `7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd` contains its existing collider/navigation and district sources. This is map-independent review work; no map/saves/drafting edits or actual main-world validation.
- [x] `loadDishwasher` (8.8 s): one used hollow cup on a side counter, opposed right-hand grip, lift, turn its mouth down, slide along the locating tine into a pre-opened upper wire rack, set down, open grip, withdraw and recover. Drawer remains open; no cleaning cycle or inventory mutation. Local dish/kitchen claims reject missing, occupied, full, closed or running appliance, busy hands, obstruction, moved fixture and interruptions. Same cup identity at every phase; rollback releases only this ticket. No separate catalogued dishwasher or cup in `packages/world-catalog/interior-furniture-items.json`. Generated upper drawer fixture at Loft 13 island height 0.837209 m; not native owned collider validation.
- [x] Tested source based on `0bad761f`: combined SHA-256 ten changed .mjs files sorted by path and concatenated: `b08c942287576f9c75390e49ed947ab3b71c63bfa8313c5dadbe82076885c298`. 468/468 Node tests (eight new dishwasher tests; home-joints, evening, sofa, all activities and practice mirror).
- [x] Initial Vesper fit: right torso 94.180 mm (5.483 s), wrist bend 60° (1.450 s) and cup penetration 1.485 mm (1.700 s). Intermediate reach miss 33.565 mm (4.850 s), torso 52.872 mm (5.533 s); first full contact scan clothing vs lower cabinet 34.595 mm (4.850 s). Corrected approach height, shallow rack reach, elbow-out/down rotation, axial insertion, wire basket and moved lower appliance chassis under its counter. Unchanged limits.
- [x] Fresh packed private browser build SHA-256 `a9c0d2594b04e5c4017898d4cbc02579639c354325c0134771089a67af392379`. Strict 70 scenes, 241/241 attempted, 65 clear, 0 review, 0 failed, 176 unavailable, 31,965 actor frames, no page errors; exit 1 for unavailable Dorian cases (including paired Rook). Vesper dishwasher: 529/529 clear, wrist bend 54.541°, wrist roll 10.076°, forearm roll 89.405°, hand step 3.847°/frame, zero reach miss, torso estimate and return drift/angle.
- [x] Fresh full-material browser skinned contact/fixture check at 60 Hz: exit 0, 529 frames (217 fully gripped), 4,398 hand and 58,639 garment vertices per frame, zero contact flags. Opposed thumb/finger/support max gaps 0.004/0.001/0.003 mm; right hand/cup overlap 0.035 mm at 2.817 s and cup/rack 0.243 mm at 4.850 s within unchanged 0.5 mm tolerance; minimum hand/station 13.291 mm, clothing/station 13.184 mm. Foot drift zero to reporting precision.
- [x] Fresh full-material frames inspected at 0, 1.50 s grip, 2.20 s lift, 3.55 s overhead/reverse inversion, 4.85 s detail/reverse placement, 5.48 s open grip, 6.38 s withdrawal, 8.80 s rest. Evidence: Avensky-Load-Dishwasher-Frames.jpg and Avensky-Load-Dishwasher-Checks.json. User visual approval pending.
- [ ] Exact Dorian Original 06 (13,531,632 bytes) still unavailable; repeated local exact-size and Library title searches found no replacement, old 11,795,312-byte GLB rejected. Windows native builder/assets unavailable. Rook exact base independently loaded, experimental solo male-target post-IK scan 529 frames flagged right wrist bend 60° at 1.333 s (29 frames); elbow-only trial did not resolve, no proxy substitution, no Rook contact/registered case, paired dap still blocked on Dorian. Refit Rook/Dorian separately when Dorian is restored. Main-world owned fixture, approach, persistence, multiplayer and user visual approval remain open. Next: Unload dishwasher (clean state only, same item identity), dry/store dishes; revisit earlier 06–07 and paired contact gaps.

## 2026-12-19 — milestone 12 + 45–47: Rinse a cup

- [x] Reconciled open successor #710 at `20c6926d0f242b58f8e642a02e447ae6c46b0be3`; Wash dishes was already implemented. One new action: 76 hero-preview actions, 17 earlier studies, seven user-provisional passes, 494 to verify. Existing best-of-three, single high five, dap, no duplicate drinks, and oven-mitt approval preserved. All prior motion IDs and live authority unchanged.
- [x] `rinseCup` (9.8 s): one hollow used ceramic cup on dry drainboard, opposed right-hand grip, lift to sensor tap, small swirl, tip and drain, dock, separate release and planted arm recovery. Local dining and kitchen claims reject missing/dropped/occupied cup, occupied or missing sink/tap, busy hands, blocked approach and water unavailable. Changes during playback cancel and release only this ticket; replay restores starting props. No in-world transfer, need change or fluid simulation.
- [x] Ownership/fixture check: the known owned Loft 13 island is 0.837209 m tall, with authored-proxy collision; fixed kitchen is part of the shell. No verified independent owned cup/sink/tap asset available. Generated review station and hollow ceramic cup are explicitly fixtures, not owned-mesh acceptance.
- [x] Tested source based on `20c6926`: combined SHA-256 of ten changed .mjs files sorted and concatenated: `1f188a0bf9dc4e5557bd7b2dd246b4f5fcfd23a629504221b6876a106fc18428`. All 460 Node tests passed (nine new cup tests; home joints, evening, sofa, activities and practice mirror).
- [x] First Vesper joint/mesh scan flagged 52.81 mm reach miss (1.450 s), 60° wrist bend (0.883 s) and 1.50 mm cup penetration (7.167 s). Opposed thumb below rim, fuller grip, and open approach/withdrawal refit; after thumb refit 58.04° wrist bend at 1.050 s was corrected by changing the open palm approach. No QA limits changed.
- [x] Fresh private packed browser build (SHA-256 `6b17d4e0e694033c5fc153f11548cf6f3c79ebe6b98c80576495cdef483b89a5`): strict 69 scenes, 239/239 attempted, 64 clear, 0 review, 0 failed, 175 unavailable, 31,436 actor frames, zero page errors. Vesper rinse has 589/589 frames clear, peak wrist bend 54.031°, forearm roll 73.610°, wrist twist 10.069°, hand step 4.448°/frame, zero reach miss, torso estimate and return drift/angle. Strict exit 1 due missing exact asset, not a full pass.
- [x] Fresh fitted browser skin/clothing/fixture scan at 60 Hz: exit 0, 589 frames (367 full-grip), 4,398 hand and 58,639 garment vertices per frame. Zero contact flags, maximum opposed thumb/finger/support gaps 0.004/0.001/0.003 mm; minor skin overlap 0.035 mm at 5.800 s within unchanged 0.5 mm tolerance, minimum right hand/station 13.291 mm and clothing/station 31.391 mm. Zero foot drift to reporting precision.
- [x] Fresh full-material visual frames examined at 0, 1.50 s grip, 2.90 s fill, 4.20 s overhead/reverse swirl, 5.85 s detail/reverse drain, 7.50 s dock, 8.60 s recovery and 9.80 s rest. Thumb now visibly hugs the vessel; planted feet and clear return. Private evidence: Avensky-Rinse-Cup-Frames.jpg and Avensky-Rinse-Cup-Checks.json; owner visual approval remains open.
- [ ] Dorian Original 06 exact catalog asset remains unavailable (13,531,632 bytes, SHA-256 `c96d85507ef6b1e6392a760a39694951119703d7f0b99115f9ff0ef47f3a60e5`; old recovered asset rejected). Rook exact base (20,177,128 bytes; `7064be29916b18762c5c8df289d1fd662cbfa08397918133a4f21f34c9d9c0c3`) recovered and loaded independently, but paired dap needs Dorian. Windows builder and native owned fixtures unavailable. Dorian grip/contact, exact owned-collider approach, live multiplayer state, persistent inventory/hygiene, and final owner approval open. Next: Load dishwasher/Unload dishwasher; return to earlier 06–07 and Dorian contact gaps when assets are available.

## 2026-12-19 — milestone 12 + 45–47: Wash dishes

- [x] Reconciled #710 (`systems/everyday-life-animations`) at `e93a21a612fcc1349d03cdf0f646d3094e2c075a`. Carry dishes completed in the prior checkpoint. The existing seven provisional passes, best-of-three, single high five, dap, no duplicate drinks and approved oven mitts remain unchanged. Converted one earlier study into a fitted preview: 75 hero-preview actions, 17 earlier studies, 495 to verify. No existing motion ID or live authority change.
- [x] `washDishes`: 10.4 s, same ceramic plate supported over the basin, left hand steadies its rim, right hand lifts and scrubs with one sponge, docks it before the sensor rinse, releases and returns. Planted feet and face cues. Both hero cases registered; local dining/kitchen claims deny missing, busy, blocked and occupied fixtures or a competing carry/scrape; interrupt stops water, returns the preview props, and releases only the correct claim. No actual need, dish inventory, network transfer or physical fluid simulation.
- [x] Owned item check: Loft 13 fixed kitchen is part of the shell; its separately catalogued kitchen island has 0.837209 m height and authored-proxy collision. No separate sink, sponge or plate item. The removable rack, wash platform support rails, sink/tap and sponge are generated review fixtures at that height. Owned GLB collision and route acceptance remain open.
- [x] Tested source based on `e93a21a`: combined SHA-256 of the ten changed .mjs files sorted by path and concatenated: `ce48b62d8d779c0d85c9b696904911988969359157da38cd49105f8dcb23441f`. Node 451/451 (9 wash tests, plus home-joints, evening, sofa, activities and practice mirror). New actual contact check explicitly rejects top-only sponge touches; checks near thumb, opposed middle finger and another supporting digit, then the whole withdrawal.
- [x] Initial fitted Vesper scan flagged right-hand/plate penetration 8.998 mm (2.667 s), sponge penetration 11.845 mm (6.650 s), station penetration 17.499 mm (1.483 s), torso proxy depth 28.349 mm (4.183 s). First grip refinement still entered the sponge 3.931 mm at 6.950 s and showed two contacts on the top, not a grasp. Refit opposed thumb/finger grip, right-biased scrub arc, shallower hinge and opening clearance; thresholds unchanged.
- [x] Fresh private packed browser build (SHA-256 `171abdad8de2b6394ca5de42b26c812d283457f18fdedc6e1049d61887675a2c`), strict 68 scenes, 237/237 cases attempted, 63 clear, 0 review, 0 failed, 174 unavailable, 30,847 actor frames, no page errors. Vesper wash has 625/625 frames clear: wrist bend 53.993°, forearm roll 97.918°, wrist twist 18.787°, hand step 6.384°/frame, torso estimate 2.492 mm (below 5 mm review), zero reach miss and hand return drift/angle. Strict exit 1 due unavailable heroes, not a full pass.
- [x] Current fresh fitted browser skinned contact at 60 Hz: exit 0, 625 frames, 4,398 visible hand vertices and 58,639 garment vertices per frame. No threshold flags; opposed right thumb/middle gaps 0.031/0.003 mm, supporting finger 0.250 mm; left thumb/lower 0.100/0.060 mm. Residual skin overlap within unchanged 0.5 mm tolerance (left plate 0.243 mm at 1.500 s, right sponge 0.362 mm at 6.467 s). Minimum right plate clearance 0.095 mm, station 0.336 mm, clothing/station 58.838 mm, foot drift <.001 mm.
- [x] Fresh full-material browser visual review checked start, grip 1.60 s, lift 2.20 s, scrub 3.27 s, overhead/reverse 4.18 s, dock 6.32 s, rinse 7.40 s, arm recovery 8.42 s and end 10.40 s. Private evidence: Avensky-Wash-Dishes-Frames.jpg and Avensky-Wash-Dishes-Checks.json. Fixture appearance is still a review stand, not the owned kitchen. Owner approval pending.
- [ ] Current exact Dorian Original 06 still missing: catalog 13,531,632 bytes, recovered 11,795,312 bytes (digest `238501ae98ea725acca59162e62412bd6035ddecf51cada7cdddf06f338896d0`); Library filename search and local exact-size check found no replacement. Rook and Windows builder/local assets unavailable. Recheck Dorian grip and all earlier missing cases when assets return. No substitute, no final owner approval, no live multiplayer/owned-collider or persistent hygiene state validation. Next: Rinse a cup then Load dishwasher; revisit exact Dorian rim/handle and earlier 06–07 gaps.

## 2026-12-19 — milestone 12 + 45–47: Carry dishes to sink

- [x] Reconciled the active successor draft #710 (`systems/everyday-life-animations`) at `3550348e1da1b51fd5b7bf11f83ada8629bc699e`. Prior 73 hero-preview actions, 7 provisional passes, best-of-three, single high five, dap, no duplicate drinks, approved oven mitts and motion IDs retained. Roadmap 12: 1 new action, 74 hero-preview actions total. No live authority change.
- [x] `carryDishes`: 9.8 s, one used plate, supported pickup, both grips, two alternating lateral steps (0.60 m total), sink-side dry drainboard placement, distinct release and actor-relative rest. Mirrored left/right station direction; face the counter naturally. Local reservations span dining and kitchen maps. Deny absent plate, missing/occupied sink, busy hands, unstable plate, swept aisle obstacle, drop or interrupted claim; release only the correct reservations. This is deterministic preview rollback, not in-world drop or multiplayer authority.
- [x] Rechecked owned item metadata: Loft 13 fixed kitchen belongs to the shell; the only separately catalogued kitchen surface is the measured 3.28897 × 1.020001 × 0.837209 m island (authored-proxy collision). No separate sink, drainboard or plate inventory entries. The preview therefore uses the measured island height and generated fixture geometry, not owned prop collision validation.
- [x] Tested source based on `3550348e`: combined SHA-256 of the ten changed .mjs files sorted by path and concatenated: `da9f39d32797730b155acd56e9b523dbcfc8d4fbf5b7ac8095d23e856f9f8d01`. Node 442/442 (10 carry tests, plus home joints, evening, sofa, all activities and practice mirror). The first visual lift at 2.35 s exposed a fingertip-only floating appearance despite the initial joint pass. Vesper now opposes thumb and lower finger against the rim; contact audit separately checks both surfaces.
- [x] Fresh strict browser run (packed SHA-256 `c5054a919a67b79d68610a1595da7848d3d7808f68db7d98e5c20579608eb0fa`): 67 scenes, 235/235 cases attempted; 62 clear, 0 review, 0 failed, 173 unavailable, 30,222 actor frames, no page errors. Both Vesper directions clear all 1,178 actor frames at 60 Hz; peak wrist bend 50.032°, forearm roll 57.868°, hand step 4.343°/frame, zero torso/reach/return drift. Strict exit 1 is intentional for incomplete asset coverage; unchanged limits.
- [x] Final full-texture WebGL review: grip 1.63 s, lift 2.35 s, lateral steps 3.13/4.65 s, overhead 5.60 s, lower 6.90 s, reverse release 7.30 s and rest 9.80 s on both routes. Browser skinned-contact probes: 1,178 frames, 4,398 hand and 58,639 garment vertices per frame; 0 threshold flags. Max thumb gap 0.100 mm, lower finger gap 0.060 mm; residual skin/surface overlap within 0.5 mm tolerance (right 0.244 mm at 6.900 s; left 0.243 mm at 2.817 s right route / 4.417 s left route). Min hand/station +25.103 mm, clothing/station +46.756 mm, clothing/plate +117.108 mm; foot error/drift below .001 mm. Final visual approval remains with owner.
- [ ] Repeat strict and the new contact scan with the exact Dorian Original 06 (expected 13,531,632 bytes, SHA-256 `c96d85507ef6b1e6392a760a39694951119703d7f0b99115f9ff0ef47f3a60e5`; recovered old asset 11,795,312 bytes, digest `238501ae98ea725acca59162e62412bd6035ddecf51cada7cdddf06f338896d0`). Rook and the Windows builder / owned GLB assets remain unavailable; no substitute. Real owned-collider approach, route, drop/recovery and two-client persistent transfer remain open. Earlier Dorian rim/handle and stack/clear contact checks remain open; next new action Wash dishes, then Rinse a cup.

## 2026-12-19 — milestone 12 + 45–47: Scrape scraps contact regression

- [x] Reconciled PR #541: closed and merged at `7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd` (former head `92c3e47931865e6012b7d35b66ed77c2b661ce`). Its 73 hero-preview actions, provisional greetings and oven-mitt feedback are retained. No open continuation was found; continue on the dedicated draft branch `systems/everyday-life-animations`, not main.
- [x] Reproduced the fitted Vesper left rim overlap 1.027 mm at 1.483 s and right handle overlap 1.631 mm at 6.067 s on current merged source. Reduced squat 116→85 mm with a forward hinge, adjusted the left rim and the dock/work grip. Extended a new actual skinned-vertex contact audit through approach and release: caught 3.113 mm handle entry at 6.883 s after the initial correction; a smooth 10 mm axial clearance arc while opening/closing fixed it without changing prop ownership or the full-grip frame. No Dorian pose changes or live authority changes.
- [x] Tested source on `7cc96f12`; combined SHA-256 (player, scrape-contact-check, scrape-scraps-motion, checker CLI, scrape activity tests in that order): `40fffc01b66ea4214aaba42e2f96f4471123fd34248122690bffb736a6bf5738`. Cumulative Node: 432/432 (9 scrape tests; two additional regressions, home joints/evening/sofa/all activities/practice mirror).
- [x] Actual Vesper skinned contact: 565 frames at 60 Hz, 4,398 visible hand vertices; 0 flags. Left rim min +1.464 mm at 1.483 s, right handle min +0.548 mm at 4.333 s; max held gaps 1.464/1.605 mm (right at 5.917 s), hand/table min +13.639 mm, foot drift <.001 mm. Separate fitted skin checks: hand/rest >=29.509 mm, hand/caddy >=33.644 mm, pants/table >=63.873 mm, shoe/leg >=199.153 mm. Joint audit: 565 frames, 0 flags, max wrist bend 55.127°, wrist roll 16.772°, forearm roll 82.026°, finger angle 52.040°, joint/finger/hand steps 9.053°/4.163°/5.128°, reach/torso depth/return drift/angle zero. Discarded shallower 60 mm squat candidate (wrist bend 60° at 1.30 s, reach 13.704 mm at 1.40 s); thresholds unchanged.
- [x] Fresh private build and strict browser run (66 scenes, all 231 listed cases including Rook variant): 60 clear, 0 review, 0 failed, **171 unavailable**, 29,044 sampled actor frames. Exit 1 due unavailable cases, not a full strict pass. Baseline on same source before the refinement: 230 listed, 60 clear, 170 unavailable (Rook excluded). Exact hero Vesper loaded; original outfit 06 retrieved from older private previews is 11,795,312 bytes (SHA `238501ae98ea725acca59162e62412bd6035ddecf51cada7cdddf06f338896d0`), but merged catalog requires 13,531,632 (SHA `c96d85507ef6b1e6392a760a39694951119703d7f0b99115f9ff0ef47f3a60e5`). Original native Library archive is 36,586,560 bytes and not a substitute. No overrides or proxy assets. Dorian-dependent cases, Rook base and Windows builder unavailable.
- [x] Reviewed fitted Vesper grip, both passes, overhead, side, return, release and idle in fresh full-material Chromium. Table/utensils remain generated preview fixtures, not verified owned loft props. Final visual approval, exact Dorian recertification, owned colliders, actual multiplayer/rejoin and live integration remain open. Private Library evidence: `Avensky-Scrape-Contact-Frames.jpg` and `Avensky-Scrape-Contact-Checks.json`. No bundled preview or GLB in Git.
- [ ] Retry exact Dorian Original 06 and Rook/Windows assets; run full strict (do not carry forward the previous complete pass). Recheck minor Dorian rim/handle and stack/clear mesh contacts. Next new action: Carry dishes to sink (one plate identity, supported pick-up, collision-safe planted route, drop/interrupt/occupied sink), then Wash dishes and Rinse a cup. Do not repeat completed first-pass batches.

## 2026-12-17 — milestone 12: Scrape scraps (tested preview)

- [x] Reconciled shared PR #541 at `75f354ab5f5ed66b9a413db6260262504496ed2a` (72 prior hero-preview actions). Recovered the earlier interrupted source checkpoint and preserved prior provisional passes.
- [x] **Scrape scraps**: 9.4 s, both fitted heroes, supported plate held by the left hand, two separate short right-hand scrapes into one caddy, dock and release the same utensil, planted return. Local preview claims deny missing/occupied/empty/full props, blocked approach and busy hands; interruption and competing clear/scrape release only the correct claims. No live inventory, gameplay authority or existing motion ID changes.
- [x] Tested source based on `75f354ab5`; combined SHA-256 of the seven changed motion/preview modules and scrape test file: `e6d18f786d23ac305ee19ad2cff9c8de53dd03857096b1faca621d3fbea0a229`. Node: 430/430 (7 scrape tests, including 60 Hz prop support/contact); includes home-joints, evening, sofa, all activities and practice mirror.
- [x] **Strict browser** on freshly rebuilt full fitted hero preview: 66 scenes, 230/230 clear, 232,056 actor frames at 60 Hz, no review, failed or unavailable cases; unchanged thresholds. Supersedes earlier browser-crash gate for the cumulative suite. Two new hero cases, 1,130 frames. Exact private hero assets, no proxy rig. Rook unavailable.
- [x] Original Vesper torso depth 42.161 mm at 4.05 s repaired. Actual fitted skin scan found right hand/stand overlap (Dorian 5.50 mm at 1.30 s; Vesper 5.22 mm at 6.95 s) and handles penetrating fingers (6.52/6.41 mm at 1.40 s). Revised lower dock, narrow shank support, role-specific grip/curl and release. Key final clearances over 565 samples per hero: hand/rest support >=26.66 mm, hand/table >=10.11 mm, pants/table >=22.48 mm, shoe/leg >=163.33 mm; foot drift <.001 mm. Shank rests without blade impalement, handle clear of rest. Subtle residual contact overlap left rim 1.67 mm Dorian/1.03 mm Vesper at 1.48 s; grip cylinder .84 mm Dorian at 6.42 s / 1.63 mm Vesper at 6.07 s. Retain as close-up visual refinements, not strict joint flags. Exact skin/mesh geometry sampled, texture rendering separately reviewed.
- [x] Full-material fitted browser views checked grip, scrape, transfer, overhead, release and rest on both heroes; earlier untextured CPU frames were not counted as final visual evidence. Generated table/utensils, not a verified owned prop station. No Windows builder, Rook, server reservation/rejoin or final user approval; not live.
- [ ] Next: address residual stack/clear rim contacts if reproducible, then Carry dishes to sink (one identity, safe pickup, route, drop/interrupt), Wash dishes and Rinse a cup. Apply 45–47 throughout; do not repeat earlier completed batches.

## Next review

- **01–02** Review the five sofa takes on both full rigs. Check the grip, the partner's gaze, the page turn and both hands at rest. The shutter is simulated.
- **03** Review the end seats with two, four and six diners. Repeat with the near aisle blocked. Guest stand-ins reuse the two hero rigs. The reservation is local to the preview.
- **04–05** Check both sides of the Gray House bed, the wrist at the nightstand, the leg swing and the blanket. The second sleeper stays in place. The duvet follows authored motion. Interactive cloth and multiplayer checks remain open.
- **06–07** Review Wash hands, Dry hands, Brush teeth and Rinse mouth on both heroes. Check the mirror wave, cheek contact and hand return after washing the face.
- **45–47** Apply the transition, simultaneous action and recovery checks from the first milestone.

## Evidence

- **To verify · 492** Check the existing library and inventory before scheduling new motion. Some actions may already exist.
- **Provisional pass · 7** The body motion passed a first review. Faces, outfits and integration still need checks.
- **Hero preview · 78** A scene with the hero models is available for review. Several actions can share a scene.
- **Earlier study · 17** An earlier motion study exists. Recheck it with the current characters and props.

The seat and greeting reviews cover body motion. The earlier household sketches are references for retesting. A row has no release sign-off until it passes the in-world checks.

## Checks for every applicable action

- Find the object in the inventory. Verify the mesh, collider, usable surfaces, approach space and occupancy before starting. Keep each prop tied to a single owner.
- Test both heroes in their fitted outfits. Check fingers, wrists, shoulders and planted feet in close-up, from the reverse angle and during the whole return to rest.
- For shared scenes, test swapped roles, different heights and late arrivals. Both players must see the same prop, timing and result. Leave a clean path for a decline or interruption.
- Confirm that the action can start in the world, change the intended need, skill or relationship once, and finish or cancel without leaving a locked seat or a duplicate item.

## Milestones

### 01 · Sofa and phone (At home)

Seat on the Loft 13 cushion. Keep the same phone throughout.

- **Hero preview** — Show a photo, Scroll and reply, Take a sofa selfie.
- **To verify** — Answer a call, Decline a call, Leave a voice note, Check notifications, Switch to speaker, Hand over a phone, Return the phone, Reach for a charger, Put the phone down.

### 02 · Books and shared attention (At home)

The free hand turns one page while the other supports the spine.

- **Hero preview** — Read and turn a page, Read together.
- **To verify** — Pull a book off a shelf, Open to a bookmark, Scan a recipe, Read aloud, Look up a word, Show an illustration, Save a page, Close a book, Shelve a book, Drop a book and recover.

### 03 · Seats and access (At home)

Test two, four and six seats. Walk around a blocked seat and release a reservation on cancel.

- **Provisional pass** — Take a seat, Invite someone to sit, Talk across a table.
- **Hero preview** — Pull a chair out, Push a chair in, Stand without disturbing a neighbor.
- **To verify** — Slide past a guest, Swap seats, Scoot along a sofa, Wait for a free place, Bring another chair, Rest on a barstool.

### 04 · Bed entry and bedside phone (At home)

Test both bed sides with the other side occupied. Clear the frame and land on the floor.

- **Hero preview** — Sit on bed edge, Swing legs onto mattress, Lie back, Reach to nightstand, Text in bed, Get out on either side.
- **To verify** — Roll onto side, Prop up on pillow, Read in bed, Check an alarm, Snooze, Help someone sit up.

### 05 · Sleep and bedding (At home)

Leave enough clearance for a second sleeper. The blanket follows the hands and legs.

- **Earlier study** — Wake and stretch.
- **Hero preview** — Pull up covers, Sleep on back.
- **To verify** — Settle on side, Turn under covers, Snore, Wake from a bad dream, Nudge a sleeper, Wake a partner gently, Make the bed, Fluff pillows, Change sheets, Nap on sofa.

### 06 · Bathroom and hygiene (At home)

Reserve the fixture. Check seated and standing exits, water timing and privacy.

- **Hero preview** — Wash hands, Dry hands, Brush teeth, Rinse mouth.
- **Earlier study** — Use restroom, Take a shower.
- **To verify** — Flush, Replace tissue, Floss, Draw a bath, Soak in tub, Dry with towel, Knock on occupied door.

#### 06 and 45–47 review checkpoint, 2026-12-15

- [x] Tested the basin changes based on `c336257a04`. All 33 Node tests
  passed. The direct 60 Hz scan on the fitted Dorian and Vesper rigs cleared
  44 cases across 20 scenes, including all 1,732 new actor frames. No limits
  changed. Local reservation handles an occupied or missing fixture and
  stale release. Water stops on retreat and both hands return to rest.
- [ ] Repeat the strict browser run with Chromium installed. Inspect garment
  and finger contact with textures, especially the towel presses. Software
  geometry views were partial. Rook, owned bathroom colliders, in-world
  approaches and two-client cancellation remain unverified.
- [x] Brush teeth on both heroes, based on `fc7da71e48`. Fixed right wrist
  bend at 9.62 s on return and adjusted thumb contact on the handle. All
  39 Node tests passed. The direct fitted 60 Hz scan cleared 46 cases in
  21 scenes (68,874 actor frames, including 1,298 brushing frames). Checked
  untextured pickup, front and side strokes and release on both heroes.
- [ ] Verify textured contact, especially fingers and lips, in Chromium.
  The toothbrush and stand are local fixtures.
- [x] Rinse mouth, based on `0a768684f0`. Both heroes scoop, sip, swish
  and release over the bowl. Fixed wrist bend at 2.25–3.30 s, torso
  overlap at 3.30 s and crossing pinkies on lift. All 44 Node tests passed.
  The direct 60 Hz scan cleared 48 cases in 22 scenes (69,884 actor frames,
  1,010 for rinse). Both feet stayed planted. Tested local tap contention,
  missing parts, cancellation and stale release. Browser checks remain
  blocked by missing Chromium. Recheck finger and lip contact in textured playback.
- [ ] The Loft 13 manifest lists no separate basin or mirror. Confirm
  owned geometry, colliders and approach before in-world use.

### 07 · Grooming and outfits (At home)

Use the actual mirrors and garment layers. Keep both wrists outside sleeves on the return.

- **Hero preview** — Practice in a mirror, Wash face, Check makeup, Check shirt collar.
- **To verify** — Comb hair, Tie hair back, Adjust glasses, Apply lotion, Change top, Change trousers, Slip on shoes, Tie laces, Hang a coat.

#### 07 and 45–47 review checkpoint, 2026-12-15

- [x] Mirror practice on both heroes, based on `11d84e2173`. All 52 Node
  tests passed, including shared basin occupancy, missing glass, stale
  release, camera projection and render interruption. The fitted 60 Hz
  scan cleared 50 cases in 23 scenes (70,822 actor frames). The 938 mirror
  frames showed no joint flags, foot drift or hand return error.
- [x] Checked untextured front, shoulder and return poses. Changed Dorian's
  view and widened the glass so the reflected wave stays in frame.
- [ ] Chromium missing. Check textured hair, face and sleeves in WebGL.
  The mirror is a preview fixture. Owned geometry, approach colliders,
  Rook and two-client interruption still need review.
- [x] Wash face on both heroes, based on `6654fe8a44`. All 57 Node tests
  passed including tap availability, interruption, replay and stale release.
  Dorian's wrist bend flagged at 3.58 s left and 5.03 s right. Rotated
  the palms and spaced the fingers away from the nose. The fitted 60 Hz
  rescan cleared 52 cases in 24 scenes (71,736 actor frames). No foot
  drift or return error across the 914 new frames.
- [x] Inspected untextured scoop, cheek contact, release and rest from
  multiple angles. Preview only. The strict browser command could not
  launch Chromium. Textured review and user approval remain open.
- [x] Check makeup on both heroes, based on `f32bb8f0e9`. All 62 Node
  tests passed, including mirror contention, interrupted release and missing
  glass. Dorian's right arm entered the torso estimate at 2.60 s. Adjusted
  the elbow path and wrist angle. The 60 Hz fitted scan cleared 54 cases
  in 25 scenes (72,602 actor frames). No torso flags, foot drift or return
  error in the 866 new frames. Inspected textured software renders of the
  reflection, taps and release. Chromium WebGL and user review still open.
- [ ] Comb hair and Tie hair back need a comb and compatible hair state.
  No separate comb in the Loft 13 manifest. Vesper already wears a braid
  and headpiece. Neither fitted hair mesh exposed a tie morph.
- [x] Check shirt collar on Original 06 and Vesper's high collar, based on
  `dc6d53f967`. Fixed wrist bend at 2.20 and 4.15 s on Vesper, 3.70 and
  3.75 s on Dorian. Adjusted the trim clearance at 2.82 s. All 67 Node
  tests passed. Fitted 60 Hz scan cleared 56 cases across 26 scenes
  (73,372 actor frames). No foot drift or return error in 770 new frames.
  Reviewed textured software renders and sampled hand-to-garment gaps.
- [ ] Fitted preview lacks glasses and lotion. Check other wardrobe
  assets before outfit changes. Chromium, owned mirror collision,
  multiplayer interruption and visual approval remain open.

### 08 · Coffee and hosting (Food)

Use one persistent batch of one to four drinks. An accepted offer leaves one cup at the recipient's empty place.

- **Hero preview** — Brew coffee, Carry a tray, Set tray down, Offer one cup, Accept a drink, Decline a drink, Toast together, Sip coffee, Fill a water glass, Pour tea, Add milk, Stir sugar, Refill a guest's cup, Wipe a spill.

#### 08 and 45–47 review checkpoint, 2026-12-15

- [x] Accept and decline for one to four cups, based on `b98e32015e`.
  Tested local availability, occupied place, restart and stale replies.
  All 82 Node tests passed across six home suites. The fitted 60 Hz
  scan cleared 68 cases in 26 scenes (99,908 actor frames). No joint
  flags, seated foot drift or hand return errors in the completed replies.
- [x] Corrected hand contact with the table rim at 12.60 and 16.03 s
  and finger penetration at the 20.12 s handoff. Checked fitted meshes
  and textured software views of the offer, refusal, transfer and release.
- [ ] Preview only. Strict browser run needs Chromium. Full hub test needs
  Three.js loaders and Vite. Check WebGL playback, owned props and colliders,
  Rook, two-client cancellation and user review.
- [x] Fill a water glass and fix the coffee press, based on `0eef17430a`.
  The right index missed the button by 21.42 mm at 0.883 s. Fitted skin
  now clears the face by 0.22 mm through both presses. Reviewed textured
  software views of the hold, release and handoff. Tested 1–4 servings,
  missing equipment, occupied place, restart, refusal and local replay.
- [x] 92 Node tests passed. The direct fitted 60 Hz scan cleared 95 cases
  in 26 scenes (150,654 actor frames, 50,746 for water). Four isolated
  tray and seated rig checks also passed with the fitted actors.
- [ ] Chromium headless shell 1234 and the full hub GLTFLoader import
  remain unavailable. Check transparent glass in WebGL and confirm owned
  dispenser, vessel and collider fit. Two-client tests and approval pending.
- [x] Pour tea and Add milk on both heroes, based on `b834eb31e4`.
  Fixed Dorian's spout and lid overlap at 1.23 and 1.18 s and Vesper's
  table graze at 6.50 s (tea) and 5.50 s (milk). Checked fitted hand
  vertices, textured software views, local interruption, missing items,
  wrong fill, contention and stale release. Both are standalone previews.
- [x] 102 Node tests passed across seven suites. Direct fitted 60 Hz
  scan cleared 99 cases in 28 scenes (152,442 actor frames). No foot
  drift or hand return error in 1,788 new frames. No threshold changes.
- [ ] Strict browser check blocked by missing Chromium shell 1234.
  Check WebGL, Rook, owned vessels and colliders, two-client recovery
  and visual approval.
- [x] Stir sugar on both heroes, based on `c284bb89f1`. Adjusted reach
  after table grazes at 0.22 s on Dorian and 0.28 s on Vesper. Fixed
  handle clipping during pinch and release (1.07–1.30 s and 5.50–5.73 s)
  and raised the spoon clear of the cup floor. Inspected fitted hand
  vertices and textured software frames from both sides and overhead.
- [x] 107 Node tests passed across seven suites, including interruption,
  shared occupancy, missing items and rewind. Direct fitted 60 Hz scan
  cleared 101 cases in 29 scenes (153,260 actor frames). No foot drift
  or hand return error over the 818 new frames.
- [ ] Preview only. Strict WebGL run still needs Chromium shell 1234.
  Verify owned spoon and table colliders, Rook and two-client recovery.
- [x] Refill a guest's cup, based on `9825a61626`. Dorian waits for
  Vesper’s reply. One seated cup stays at 22% on refusal or reaches
  78% on acceptance. Local reservation, missing items, interruption,
  stale answers, rewind and recovery covered in 114 passing Node tests
  across eight home suites. The direct 60 Hz fitted scan cleared all
  104 cases in 30 scenes (155,478 actor frames). No flagged times.
- [x] Reviewed nine textured software frames and sampled fitted right
  hands. Closest table clearance was 2.35 mm at 11.92 s on Dorian.
  Both replies ended without foot drift or hand return error.
- [ ] Preview only. Strict browser check blocked by missing Chromium
  shell 1234. Verify WebGL, owned setting and colliders, Rook and
  two-client recovery. Await visual approval.
- [x] Wipe a spill on both heroes, based on `cf9edda0fe`. Fixed thumb
  penetration at 1.40 s on Dorian and 5.20 s on Vesper. Reviewed 14
  software frames and sampled both hands. No foot drift, table clipping
  or return error measured across the 794 new fitted frames.
- [x] 121 Node tests across nine home suites, including hand clearance,
  shared local occupancy, interruption and rewind. Direct 60 Hz fitted
  scan cleared 106 cases in 31 scenes (156,272 actor frames).
- [ ] Preview only. Strict browser launch needs Chromium shell 1234.
  Check WebGL, owned linen and furniture colliders, approach paths,
  Rook and real multiplayer recovery. Await visual approval.

### 09 · Cold prep and pantry (Food)

Doors, bowls and ingredients follow the same kitchen work surface.

- **Hero preview** — Open the fridge, Scan shelves, Take leftovers, Unpack groceries, Put away groceries, Wash produce, Make a sandwich, Measure ingredients, Mix batter, Season a dish, Taste and adjust, Seal a container.
- **Earlier study** — Toss a salad.

#### 09 and 45–47 review checkpoint, 2026-12-15

- [x] Open, scan and close with both heroes, stocked and empty. Based
  on `3f7ffa6c94`. Moved the hinge after reach misses at 2.68 s
  (Vesper 64.48 mm, Dorian 20.71 mm). Refit the rotating grip and
  adjusted the face view. Inspected 18 software frames and both hands.
- [x] 130 Node tests across ten suites including blocked swings, busy
  hands, missing items and interrupted local reservations. Direct 60 Hz
  fitted scan cleared 110 cases in 33 scenes (158,292 actor frames).
  No return error on the four new cases. No inventory changes.
- [ ] Preview only. Loft 13 bounds from the item audit. Verify actual
  door geometry, clothing and colliders, Rook, world approach and two
  clients. Chromium shell 1234 missing. Household archive retrieval
  returned 401, so the earlier study comparison remains open. Await
  visual approval.

#### 09 and 45–47 · Take leftovers, 2026-12-15

- [x] Tested on `12d4ad41f5` plus this change. Both fitted heroes
  carry one jar to the island. Corrected reach at 4.45 and 7.53 s,
  wrist bend at 7.67–7.83 s and lid contact at 7.78–7.80 s. Reviewed
  18 software frames across multiple angles and sampled both hand meshes.
- [x] 135 Node tests in 11 files, including blocked transfers, missing
  parts, local contention and interrupt recovery. Direct 60 Hz post-IK
  scan cleared 112 cases in 34 scenes (159,662 actor frames).
- [ ] Preview only. Strict browser run blocked by missing Chromium shell
  1234. Check owned geometry, colliders, wardrobe, approach, Rook and
  networked ownership before integration. Await user review.

#### 09 and 45–47 · Unpack and put away groceries, 2026-12-15

- [x] Tested on `ed5f6806de` plus this change. One jar moves from
  carton to shelf. Two cans remain packed. Corrected stale transfers
  when a claim or component disappears, including Take leftovers.
- [x] 141 Node tests in 12 files including four headings, replacement
  claims and a shelf blocked mid-carry. Direct fitted post-IK scan at
  60 Hz cleared 114 cases in 35 scenes (161,032 actor frames). Reviewed
  18 software frames and both hand meshes on Dorian and Vesper.
- [ ] Preview only. Strict browser CLI blocked by missing Chromium
  shell 1234. Recheck owned geometry, approach, clothing, Rook and
  two networked clients. Await user review.

#### 09 and 45–47 · Wash produce, 2026-12-15

- [x] Based on `6c8302af69` plus this change. Both fitted heroes wash
  one pepper. Adjusted reach at 4.67 s, wrist bend at 1.58 and 3.92 s,
  free hand at 5.55 s, knee clearance at 1.23 s and return at 5.87 s.
- [x] 147 Node tests in 13 files, including local contention, interruption,
  missing parts and rewind. Direct 60 Hz post-IK scan cleared 116 cases
  in 36 scenes (162,042 actor frames). Reviewed 18 software frames and
  sampled both hands and pants against fixture bounds.
- [ ] Preview only. Chromium shell 1234 missing for strict browser scan.
  Verify owned kitchen, approach, Rook, real clients and visual fit.

#### 09 and 45–47 · Make a sandwich, 2026-12-16

- [x] Tested on `d5d38f2b87` plus this change. Both fitted heroes
  close and press a prepared sandwich. Refit both grips at 1.83 s.
  Reviewed 18 software frames and sampled both hands and pants.
- [x] 154 Node tests in 14 files including missing and displaced
  ingredients, interruption, local contention and rewind. Direct 60 Hz
  fitted scan cleared 118 cases in 37 scenes (162,956 actor frames).
- [ ] Preview only. Strict browser scan blocked by missing Chromium shell
  1234. Verify owned geometry, approach, Rook, two clients and visual fit.
  Filling placement is staged. Next measure ingredients and mix batter.

#### 09 and 45–47 · Measure ingredients, 2026-12-16

- [x] Tested on `0a97d4b372` plus this change. Right and left grips,
  scale readout and release for both fitted heroes. Corrected Dorian’s
  wrist bend at 1.45 and 6.95 s and slowed both lifts and landings.
- [x] 162 Node tests in 15 files including busy hands, four headings,
  interrupted use and competing local claims. Fresh 60 Hz fitted scan
  by actor cleared 120 cases in 38 scenes (164,278 actor frames).
  Reviewed 18 software frames and sampled hands and trousers.
- [ ] Preview only. Strict browser scan blocked by missing Chromium shell
  1234. Verify the owned island, real colliders, approach, Rook, two
  clients and visual fit. Next mix batter, then season a dish.

#### 09 and 45–47 · Mix batter, 2026-12-16

- [x] Tested on `0de71a1410` plus this change. Both fitted heroes brace
  the bowl, whisk four turns, settle the whisk and release in sequence.
  Reviewed 18 software frames and sampled hand and trouser clearance.
- [x] 170 Node tests in 16 files including four headings, occupied hands,
  lost props, interruption, rewind and competing local claims. Direct
  60 Hz fitted scan cleared 122 cases in 39 scenes (165,360 actor frames).
- [ ] Preview only. Strict browser scan blocked by missing Chromium shell
  1234. Check owned geometry, approach, real colliders, Rook, two clients
  and visual fit. Next season a dish, then taste and adjust.

#### 09 and 45–47 · Season a dish, 2026-12-16

- [x] Tested on `a15146dda7` plus this change. Both fitted heroes lift,
  grind three strokes and return the mill. Corrected Vesper’s left torso
  overlap at 2.98 s and both right arms at 3.45 s. Locked the cap while
  carrying. Reviewed 18 software frames and sampled both grips and pants.
- [x] 179 Node tests in 17 files including four headings, missing items,
  competing claims, interruption and rewind. Direct 60 Hz fitted scan
  cleared 124 cases in 40 scenes (166,562 actor frames).
- [ ] Preview only. Strict browser scan blocked by missing Chromium shell
  1234. Repeat with owned geometry, real colliders, Rook and two clients.
  Visual approval pending. Next taste and adjust, then seal a container.

#### 09 and 45–47 · Taste and adjust, 2026-12-16

- [x] Tested on `0a7f8c0ca9` plus this change. Fixed finger overlap on
  the spoon at 1.47 and 7.20 s. Reviewed 18 software frames across both
  heroes and sampled the pinch, lip contact, feet and release at 60 Hz.
- [x] 189 Node tests in 18 files including blocked approach, competing
  claims, interruption and rewind. Direct fitted scan cleared 126 cases
  in 41 scenes (168,772 actor frames).
- [ ] Preview only, with a prepared spoonful. Check Vesper’s lip contact
  at 3.57 s and repeat with owned props, real colliders, Rook and two
  clients. Strict browser scan blocked by missing Chromium shell 1234.
  Visual approval pending. Next seal a container, then 10 flip a pancake.

#### 09 and 45–47 · Seal a container and tasting correction, 2026-12-16

- [x] Tested on `6eabe2a780` plus this change. Removed pump penetration
  around 1.95–3.72 s. Sampled both grips and pants at 60 Hz. Reviewed
  18 software frames and two additional views of Vesper at 3.57 s after
  bringing the soup 1.85 mm closer to her lips.
- [x] 199 Node tests in 19 files including contention, missing parts,
  interrupted strokes, four headings and rewind. Direct fitted scan
  cleared 128 cases in 42 scenes (169,494 actor frames).
- [ ] Preview only. Strict browser scan blocked by missing Chromium shell
  1234. Verify owned loft props, real colliders, Rook and two clients.
  User review pending. Next 10 flip a pancake, then boil water. Revisit
  the earlier salad study when its assets are available.

### 10 · Stove and oven (Food)

Tie each cooking step to a visible food state, including interruption and cleanup.

- **Earlier study** — Cook breakfast, Stir a pot.
- **Hero preview** — Flip a pancake, Boil water, Drain a pot, Transfer to a plate, Slide a dish into oven, Check oven, Reheat a meal, Notice burnt food, Cook alongside a partner.
- **Provisional pass** — Take out a hot dish.

#### 10 and 45–47 · Flip a pancake, 2026-12-16

- [x] Tested on `7b663e3416` plus this change. Shortened the dip to
  clear Dorian’s grips at 2.90 s. Checked both hands and pants at 60 Hz
  and reviewed 18 software frames including catch and release.
- [x] 210 Node tests in 20 files including flight, four headings,
  interruption, competing claims and rewind. Catalog audit passed.
  Direct fitted scan cleared 130 cases in 43 scenes (170,312 actor frames).
- [ ] Preview only. Missing Chromium shell 1234 blocked the strict browser
  run. Check owned cookware, real colliders, Rook and two clients. User
  review pending. Next boil water, then drain a pot.

#### 10 and 45–47 · Boil water, 2026-12-16

- [x] Tested on `a0d95d0c4a` plus this change. Corrected right wrist
  bend on both dial reaches and a stray power light at 7.24 s. Reviewed
  18 software frames and sampled both hands, feet and pants at 60 Hz.
- [x] 221 Node tests in 21 files including replay, heat decay, competing
  claims, four headings and cancellation. Catalog audit passed. Direct
  fitted scan cleared 132 cases in 44 scenes (171,370 actor frames).
- [ ] Preview only. Strict browser check blocked by missing Chromium
  shell 1234. Check owned cookware, real colliders, Rook and two clients.
  User review pending. Next drain a pot, then transfer to a plate.

#### 10 and 45–47 · Drain a pot, 2026-12-16

- [x] Tested on `14bab624b6` plus this change. Pivoting grips cleared
  wrist bend at 4.13–4.63 s. Reviewed 18 fitted software frames and
  sampled hands, pants and planted feet. Full grip gaps below 0.17 mm.
- [x] 233 Node tests in 22 files, including water clearance, missing
  items, four headings, contention, interruption and rewind. Direct
  60 Hz fitted scan cleared 134 cases in 45 scenes (172,332 actor frames).
- [ ] Preview only. Strict browser CLI blocked by missing Chromium
  shell 1234. Recheck owned props, live colliders, Rook and two clients.
  User review pending. Next transfer to a plate, then slide a dish into oven.

#### 10 and 45–47 · Transfer to a plate, 2026-12-16

- [x] Tested on `1153708cc5` plus this change. Fixed 2 mm of backslide
  at 3.79–3.82 s and a missing griddle claim. Checked both cooks from
  five browser angles, including grip, release, clothing and recovery.
- [x] 246 Node tests in 23 files and catalog audit passed. Both direct
  and strict Chromium 141 scans cleared 136 cases in 46 scenes at 60 Hz
  (173,150 actor frames each). The browser blocker is resolved using
  `CHROMIUM_EXECUTABLE_PATH` and SwiftShader. No joint flags remain.
- [ ] Preview only. Rook absent from this offline bundle. Check owned
  cookware, production colliders and two clients. User review pending.
  Next slide a dish into the oven, then check the oven.

#### 10 and 45–47 · Slide a dish into oven and Check oven, 2026-12-16

- [x] Load a prefilled drawer, latch and release. Corrected rail overlap
  and exact end pose. Both grips stayed within 0.17 mm of fitted hand
  vertices. Check oven keeps both hands free and the door shut. Increased
  Dorian's trouser clearance at the base from 9 to 30 mm at 2.82 s.
- [x] Tested on `69fba7fd7a` plus this change. 260 Node tests in 24 files
  and catalog audit passed. After a renderer crash, the strict 60 Hz
  Chromium retry cleared 140 cases in 48 scenes (174,474 actor frames).
  Direct scan cleared all four oven cases. Reviewed both actors in WebGL.
- [ ] Preview only. User review, Rook, owned appliance and dish, production
  colliders and two-client verification remain open. Next remove a hot
  dish with protected hands, then reheat a meal.

#### 10 and 45–47 · Take out a hot dish, 2026-12-16

- [x] Lift, draw out and land on the trivet with both protected grips.
  Corrected a 13 mm tray overhang at 0–1.82 s and extended the pull to
  3.78 s for smooth travel. Tested blocked paths, unavailable items,
  lost claims, interruption and replay against local fixtures.
- [x] Tested on `40375fc34f` plus this change. 268 Node tests in 25 files
  and catalog audit passed. After initial load crashes, strict Chromium
  at 60 Hz cleared 142 cases in 49 scenes (175,316 actor frames).
  Inspected both fitted heroes from grip to rest. Sampled hand vertices
  stayed within 0.17 mm of the grips during holds and at least 31 mm
  from the hot ceramic bounds throughout.
- [ ] Preview only. User approval, Rook, Windows build, owned kitchen
  props, production colliders and two-client checks remain open.
  Next reheat a meal, then notice burnt food and cook alongside a partner.

#### 10 and 45–47 · Oven mitt correction, 2026-12-16

- [x] User feedback supersedes the upright carrier grips. Use a normal
  rimmed baking tray with mitts on both hands. The pan clears the rack
  before descent and remains on the trivet through release. The mitts
  follow the fitted arms and are hidden in other takes.
- [x] Tested on `0d0a80f1` plus this correction. 269 Node tests and
  catalog audit passed. Strict fitted 60 Hz scan cleared all 142 cases
  across 49 scenes (175,316 actor frames). A separate 842-frame contact
  scan on both heroes found the padded contact within 1 mm of the
  flange during the carry; skin stayed at least 1.4 mm clear of the lip.
  Corrected Dorian's trouser clearance at 4.90 s from -22.7 to +22.9 mm.
- [x] User approved the corrected oven-mitt preview visually on
  2026-12-16 (provisional pass).
- [ ] Private preview with generated baking pan, mitts, oven and trivet
  on the Loft 13 footprint. Owned props, Rook, Windows build, production
  colliders and two-client verification remain open. Continue with
  reheat a meal.

#### 10 and 45–47 · Reheat a meal, 2026-12-16

- [x] Set time and press Start on a closed, preloaded microwave.
  Show plate rotation, timer and light; lower the arm and return to rest.
  Warm one meal at the end of a compressed cycle. Retrieval is separate.
- [x] Tested on `908ad8bfd5` plus this change. All 278 Node tests in
  26 files and catalog audit passed. Power loss, opening the door,
  missing or moved food, occupied hands, blocked paths, stale claims
  and interruption leave no duplicate meal. Corrected Vesper's index
  penetration at 2.77 s; both heroes' fingertip gaps below 1.3 mm.
  The fresh direct fitted 60 Hz scan cleared 144 cases across 50
  scenes (176,278 actor frames), including the 962 reheating frames,
  without changing limits. Corrected the timer segments after seeing
  the display in Chromium. Earlier strict Chromium partitions cleared
  60 cases before the display fix; longer shared-motion runs crashed.
- [x] Fresh strict Chromium 60 Hz retry cleared both new cases (962
  actor frames) from identical asset bytes with no flags. Reviewed 14
  WebGL contact, heating, release and rest frames on both fitted heroes.
- [ ] Preview only. Full strict Chromium regression retry and user visual
  approval pending. Microwave, meal and plate are local fixtures; owned assets,
  Rook, Windows builder, production colliders and two-client checks
  remain open. Next notice burnt food, then cook alongside a partner.

#### 10 and 45–47 · Notice burnt food, 2026-12-16

- [x] Owner feedback preserved: a conventional one-handle skillet sits
  on an already unpowered hob. Notice residual smoke, recoil, waft and
  lower the hand before inspecting the one burnt meal. No touching the
  hot pan, cleanup or game-authoritative food/need mutation.
- [x] Tested on `7ddbe47ede` plus this change. 286 Node tests in 27
  files and catalog audit passed. Test missing/moved/rotated parts,
  busy hands, shared local claims, blocked approaches at four headings,
  power/food-state change, stale release, interruption and rewind.
  Full direct and strict Chromium 60 Hz scans each cleared 146 cases
  across 51 scenes (177,168 actor frames), including the previously
  blocked full browser regression. No thresholds changed.
  Revised the initially curled waft hand at 2.45–3.59 s to open fingers.
  The focused fitted 60 Hz scan cleared 890 actor frames with unchanged
  limits. Sampled fitted post-IK hand vertices against prop and
  head/torso bounds, plus pants vs cabinet: minimum head clearance
  146 mm, sampled torso 48 mm, pan/handle 161 mm; foot drift <1 mm.
  Reviewed 14 fresh WebGL frames from both actors.
- [ ] Private preview only. User approval, owned props, Windows builder, Rook, production colliders
  and two-client operation remain open. Next cook alongside a partner.

#### 10 and 45–47 · Cook alongside a partner, 2026-12-16

- [x] Playable paired take on one Loft 13-sized island: two 1.30 m-separated
  lanes, staggered batter and seasoning, swapped tasks, acknowledgment
  and a declined invitation with both hands parked. Preserves solo
  tools and motions; no additional food, need or relationship mutation.
- [x] Tested on `66cbbaf1fd` plus this change. 293 Node tests in 28
  files and the catalog audit passed. Seven new tests cover both role
  orders, offer identity, decline, missing/occupied items, busy hands,
  blocked approaches, disconnect, stale release, rewind and rejoin
  with simulated local state. The unrelated hub detailed joint test
  could not start: offline Three GLTFLoader module absent.
- [x] Fresh fitted Dorian and Vesper direct and strict Chromium 60 Hz
  scans each cleared 150/150 cases across 52 scenes (180,824 actor
  frames), including four paired variants (3,656 frames). No flags,
  unchanged thresholds. On both accepted role orders, actual post-IK
  skin/garment samples had minimum hand-to-own-torso bounds clearance
  17.4 mm at 7.583 s (Dorian seasons), partner hand lateral separation
  610 mm, counter clearance 37.6 mm, board clearance 28.8 mm, pants
  to base clearance 17.0 mm; planted foot drift <1 mm. Reviewed 18
  fresh frames including front, overhead, reverse and recovery.
- [ ] Private preview only; final visual approval, actual owned
  furniture/utensils, production colliders, Windows builder, Rook
  and two-client authority remain open. Local interruption rolls the
  preview back; a smooth server-driven mid-action recovery is still
  needed. Next 11 set places, then call everyone to eat.

### 11 · Meals and groups (Food)

Test utensils, mouth contact and one plate per place at all table sizes.

- **Earlier study** — Carry a plate, Serve pancakes, Eat breakfast.
- **Hero preview** — Set places, Call everyone to eat, Take a portion, Pass a dish, Take a bite, Use a napkin, Talk while eating, Raise a glass, Offer last piece, Thank the cook, Pack leftovers (open box).

#### 11 and 45–47 review checkpoint, 2026-12-16

- [x] Set places, based on `26cb43212a` plus this change. One complete
  place moves from the near tabletop to the selected eating position.
  Both fitted heroes cover all 12 positions across 2/4/6-seat layouts
  (24 cases, 11,256 new actor frames). Seven new Node tests cover
  staged ownership, seek/replay, missing/occupied and displaced
  fixtures, blocked approaches, busy hands, concurrent local hosts,
  late cancellation and stale releases.
- [x] 300 Node tests passed (all activities, home joints and practice
  mirror). Both direct and strict browser 60 Hz scans clear all
  174/174 cases across 53 scenes (192,080 actor frames); no review
  flags, failures or unavailable cases; thresholds unchanged.
  Initial left-hand torsoDepth at 2.35 s (Dorian 47.15 mm, Vesper
  81.439 mm) and Dorian reachMiss at 3.65 s (25.007/18.158 mm)
  corrected by side-lip grip and stance. Sampled mesh vertices also
  exposed tabletop/utensil overlap; raised the grip and moved the
  utensils away from contact. Final six-seat sample: hand/table
  clearance 17.34/27.58 mm, hand/torso bounds 24.61/18.88 mm,
  hand/cutlery bounds at least 9.93/8.21 mm (Dorian/Vesper).
  Dorian left lip contact has a conservative 0.44 mm box overlap;
  glove fabric and exact triangle intersection remain to inspect.
- [x] Inspected 32 textured frames for 2/4/6 seats, both heroes,
  with grip, lift, move, release, reverse, overhead and full body.
  All 425 catalog IDs validate. No new gameplay or authority change.
- [ ] User visual approval, actual owned dining furniture/props
  and colliders, approach/walking between seats, in-world persistent
  setting ownership, networked cancellation and smooth transition
  from a cancelled lift remain open. Recheck Rook and the Windows
  builder when available. Detailed hub test cannot import
  `three/addons/loaders/GLTFLoader.js` in the offline test fixture.
  The browser test uses freshly compiled current sources with the
  private fitted asset bytes, not an old motion preview.
- [x] Call everyone to eat, based on `0506e6b2fc` plus this change.
  Both hosts, both replies, 2/4/6 seats (12 paired cases, 9,960
  actor frames). Silent attention gesture, palm indication,
  nod or polite palm-out decline; no direct contact. The same
  setting layout is fully arranged before the call with one
  stationary serving platter. Eight new tests cover no duplicates,
  free-seat selection, decline without seat ownership, unavailable
  guest/meal/table/aisle, late disappearance, concurrent local
  clients and stale release. Shared preview table claim prevents
  concurrent setting and invitation.
- [x] 308 Node tests passed (all activities, home joints and
  practice mirror); direct fitted 60 Hz joint scan 186/186 cases,
  54 scenes and 202,040 actor frames, unchanged limits, no flags.
  Fitted skin and sampled garment mesh checks for both replies and
  both hosts on six-seat layout: hands clear own torso bounds by
  at least 44.0 mm Dorian and 100.4 mm Vesper, clear fixture
  bounds by 196.4/160.1 mm, other hands by 886.7 mm or more;
  planted foot drift 0. No touching or prop transfer.
- [x] Inspected 24 different-angle software-rendered fitted frames
  with 512 px texture copies (actual skinned meshes; not production
  WebGL or full-resolution material evidence).
- [ ] Strict browser scan retried three times: two Chromium target
  crashes, then the reduced-heap final-build retry did not produce
  JSON after 150 seconds and was stopped. Rerun with adequate memory;
  the direct fitted scan and software mesh frames are separate evidence.
- [ ] User approval, owned loft table/prop colliders, Rook and
  live multi-guest routing/voice/acceptance remain open. The
  silent preview shows one guest reply and neither actor walks
  or sits. The Windows asset/workspace builder is unavailable.
  Detailed hub test still cannot import `three/addons/loaders/GLTFLoader.js`
  in the offline fixture.
- [x] Take a portion, based on `264e201fe9` plus this change.
  One bread roll or fruit travels from a shared serving dish to
  the seated hero's own plate. Dorian Original 06 and Vesper
  corset/pants each have a fitted right-hand grip and clear outside
  approach/return arcs; the left stays free. The remaining roll
  and other place never move. Twelve targeted tests cover each
  variant, grip and release, deterministic seek, displaced/missing
  props, occupied seat/plate, busy hands, blocked reach, local
  client contention, late interruption/disconnect and stale claims.
- [x] 320 Node tests passed (all activities, home joints and
  practice mirror). Direct and strict browser 60 Hz scans both pass
  190/190 cases, 55 scenes, 203,676 actor frames, zero flags,
  unavailable cases or browser page errors. Four new fitted cases
  contribute 1,636 frames and include return-drift checks. Repaired
  initial reachMiss 56–103 mm at 1.55 s, Vesper fruit elbow
  jump 21.2° at 1.017 s and Dorian roll thumb 119.4° at
  1.55 s without weakening thresholds. Prior Chromium failure
  resolved with the private local HTTP split build.
- [x] Inspected 24 actual WebGL frames at grip (1.55 s, two angles),
  lift (2.65 s), landing (4.24 s), release (4.84 s, overhead)
  and lap return (6.80 s). Skin vertex checks after the correction:
  planted feet drift 0, hand-to-torso sample bounds ≥5.58 mm
  (Dorian), ≥29.69 mm (Vesper); hand-tabletop ≥13.55 mm and
  hand-dish ≥1.55 mm; sampled pants clear tabletop ≥132.9 mm.
  Vesper bread-roll pinky penetrates the ellipsoid proxy by 1.43 mm
  (2.267 s; skin compression/real surface contact to review).
  Dorian's original black-hand material and strap remain unchanged.
- [ ] User visual approval, owned round bus table/food assets,
  actual colliders, larger 4/6-place layouts, Rook, four headings
  and authoritative multiplayer item transfer/drop/rejoin remain
  open. Preview interruption resets only its fixture; no inventory,
  needs or live server changes. Windows builder unavailable.
  Detailed hub test still lacks `three/addons/loaders/GLTFLoader.js`
  in the offline fixture.
- [x] Pass a dish, based on `050a0167b9` plus this change. Both
  fitted heroes can offer the shared serving dish; the recipient
  accepts or declines. The dish slides level across the table,
  supported throughout. Both right hands guide opposite rim
  quadrants, with owner switching at 4.66 s while both grips are
  engaged; release occurs before each outward return. Decline
  moves no food. One prop persists on seeks and one local
  reservation claims the dish/table/seats/actors. Seventeen new
  tests exercise role/reply variants, fixed grip, smooth return,
  planted feet, reverse seek, stale invitation, busy or missing item,
  occupied seat, local contention, late disconnect and displaced dish.
- [x] Repaired initial donor elbow jumps (22.59°/23.38°) and
  hand jump (20.86°) at 1.317 s, Vesper free left wrist bend
  at 4.100–4.133 s (60° maximum), and Dorian free-hand
  conservative torso overlap of 7.61 mm at 6.083 s / 7.92 mm
  at 7.867 s. The final fitted 60 Hz skin sample has no foot drift;
  minimum hand-to-own-torso bounds 6.27 mm (Dorian), 29.79 mm
  (Vesper), tabletop ≥12.59 mm, dish base ≥7.83 mm, food ≥13.19 mm,
  pants-to-tabletop ≥136.69 mm, opposing right-hand sample
  bounds ≥83.76 mm. The first WebGL review also revealed toes
  near the pedestal: moved both planted foot targets backward
  130 mm. The final shoe-to-pedestal sample bounds are ≥68.93 mm,
  with opposing shoe half-plane clearance ≥164.79 mm.
  Dorian rim proxy touches by
  0.57 mm at 4.317/4.750 s; Vesper thumb is 1.59 mm from
  the lip, other pads 2.86–4.33 mm. Review this contact visually
  rather than treating the proxy as exact collision proof.
- [x] Final revision: all 337 Node tests passed (17 new); catalog
  validated 425 unique motion records. Fresh fitted strict Chromium
  60 Hz scan passed 194/194 cases, 56 scenes, 206,876 actor frames,
  no flags or unavailable cases and no page errors. The first
  final-build browser attempt crashed while running the skin scan;
  sequential retry passed. Four new variants contribute 3,200
  frames; reviewed 22 final WebGL frames across contact/reverse,
  overhead, decline, release and full-body recovery.
- [ ] Owned round table/dish, true colliders, larger layouts,
  Rook, headings and server-owned multiplayer transfer/rejoin
  still unverified. Local reset is not gameplay authority. No
  live deployment. User approval remains open. Windows builder
  unavailable; detailed hub test still lacks
  `three/addons/loaders/GLTFLoader.js`.
- [x] Take a bite, based on `e23e3b5c87` plus this change. Four
  variants: Dorian Original 06 / Vesper corset and pants × roll / fruit.
  One piece leaves the personal plate at 1.64 s, reaches the fitted
  lip at 3.38 s, loses a cap at 3.66 s, lands on the same plate at
  5.65 s, releases at 6.16 s and both hands settle by 8 s; no duplicate.
  Fourteen new tests cover all variants, planted recovery, rotating
  grip, deterministic seek, unavailable/busy/occupied/moved props,
  blocked reach, local contention, disconnect and stale releases.
- [x] 351 Node tests passed (all activities, home joints and practice
  mirror); final strict Chromium 60 Hz scan passed 198/198 cases,
  57 scenes, 208,800 actor frames (1,924 new); zero flags, failures,
  unavailable cases or page errors, unchanged thresholds. Initial
  wrist bend warnings of 60° at 2.733/2.717 s (Dorian roll/fruit)
  and 3.383 s (both Vesper foods) resolved by rotating the grasp
  with forearm flexion rather than lifting horizontally. Final
  new-case maxima: wrist bend 33.374°, forearm roll 112°, wrist roll
  21.631°, joint step 5.238°/frame, finger step 7.381°/frame,
  reach miss .004 mm, torso depth and hand return drift/angle zero.
  The first full browser run crashed; fresh sequential retry passed.
- [x] Inspected 36 textured WebGL contact, release, reverse, face
  and rest frames. Fresh source rebuild used the verified previous
  private fitted asset bytes (not previous animation). Fitted skin
  samples: tabletop ≥13.55 mm, plate base ≥1.55 mm, shoe/base
  ≥68.93 mm, pants/table ≥147.46 mm, lip anchor error ≤.14 mm,
  zero foot drift. Closest sampled hand-to-face triangles ≥7.68 mm
  (Vesper fruit 3.66 s). Conservative Dorian torso box overlap
  at .117 s is not a mesh collision result; strict torso proxy
  clear and visual recovery inspected. Bread-roll ellipsoid proxy
  overlaps by 2.52 mm (Dorian 4.183 s) / 1.73 mm (Vesper 1.967 s);
  review grip compression, not a collision sign-off.
- [ ] Visual approval, jaw/chewing and utensil variants, owned
  round table/food and actual physics colliders, larger layouts,
  Rook, headings, authoritative consumption/drop/rejoin and live
  multiplayer remain open. Local fixture reset restores no world
  inventory. Windows builder and private Rook asset unavailable.
- [x] Use a napkin, based on `b973b9885f` plus this change. Two
  variants: Dorian Original 06 / Vesper corset and pants. One folded
  teal linen leaves the table beside the personal plate at 1.64 s,
  dabs at 3.35/3.94 s with a small withdrawal in between, lands at
  5.98 s, releases at 6.45 s; both hands settle by 8.40 s. Nine
  new Node tests cover single ownership, facing, planted recovery,
  rotating grip, deterministic seek, missing/occupied/moved props,
  blocked reach, busy hands, local meal contention and stale release.
- [x] 360 Node tests passed (all activities, home joints and practice
  mirror). Final strict Chromium 60 Hz scan: 200/200 cases, 58
  scenes, 209,810 actor frames (1,010 new), no flags, warnings,
  failures, unavailable cases or page errors; thresholds unchanged.
  Initial fitted skin/table overlap at 1.567 s (Dorian 10.90 mm,
  Vesper 11.45 mm) repaired with raised grips. Dorian right thumb 2
  rotation warning (112.197° at 5.567 s) repaired with a linen-specific
  grasp. Final new-case maxima: wrist bend 33.374°, forearm roll
  112°, wrist roll 26.848°, finger rotation 101.973°, finger step
  6.796°/frame, joint step 5.238°/frame, reach miss .004 mm,
  torso depth and return drift/angle zero.
- [x] Fitted skin samples over the whole 60 Hz action: hand/table
  clearance ≥6.55 mm, hand/plate ≥93.24 mm, shoe/base ≥68.93 mm,
  pants/table ≥147.46 mm, foot drift zero. Sampled actual face
  triangles at both dabs (3.35/3.94 s) were within .31 mm of the
  linen (Dorian signed nearest negative .31 mm, Vesper .29 mm
  positive) after adjusting the cloth contact, not the joint limits.
  No hand-to-face penetration in 11 samples per hero. Linen envelope
  proxy overlaps fingers by ≤2.44 mm; review cloth compression.
  Dorian's conservative torso box touches a hand sample at .117 s,
  not proof of mesh interference; strict torso proxy is clear.
- [x] Inspected 18 textured WebGL frames (pickup, two dabs,
  withdrawal, set-down, release, side and full-body seated rest)
  on both heroes. Cloth stays beside the plate at reset; palms
  return to the existing seated idle above the lap.
- [ ] Visual approval, actual owned linen/table and world physics
  colliders, other headings, larger layouts, Rook, authoritative
  item ownership, disconnect and rejoin remain open. The preview
  folds are authored geometry, not simulation cloth. Windows
  builder and Rook asset unavailable; the private fitted Dorian/
  Vesper bytes were recovered from the previous verified bundle,
  and today's preview was rebuilt from current source.
- [x] Talk while eating, based on `8b60356572` plus this change.
  Four paired variants: Dorian or Vesper leads, accept or decline.
  Both face one another at the round table. A conversational palm
  gesture and listener nod precede alternating fitted roll/fruit
  bites (2.25–10.25 s and 10.60–18.60 s); reply gestures occur
  only while the speaker's food is parked. The other person listens
  while lowering/releasing food. Decline preserves both servings;
  all hands return to the seated lap. Nine new regression tests
  cover turn-taking, role swaps, planted feet, mouth/food ownership,
  deterministic seek, unavailable or moved props, occupied seats,
  busy hands, consent, contention and stale/interrupt release.
- [x] 369 Node tests passed (all activities, home joints and practice
  mirror); final strict Chromium 60 Hz scan passed 204/204 cases in
  59 scenes (215,482 actor frames, 5,672 new), zero flags, unavailable
  cases, failures or page errors. Thresholds unchanged. New-case
  maxima: wrist bend 42.013°, wrist roll 25.643°, forearm roll 112°,
  finger angle 103.862°, finger step 7.381°/frame, joint step
  7.978°/frame, hand step 8.273°/frame, reach miss .004 mm; zero
  torso depth, hand return drift and angle.
- [x] Whole-action 60 Hz fitted skin sampling: feet planted, hand/
  tabletop clearance ≥14.10 mm, plate base ≥7.41 mm, shoe/base
  ≥68.93 mm, pants/table ≥147.46 mm, other food ≥241.37 mm. A
  Dorian rim near-graze at 7.817/16.167 s (.019 mm) prompted a
  shallower lip; final rim surface clearance ≥.456 mm at pickup
  (3.817/12.167 s) and vertices in the rim's vertical band remained
  outside by ≥1.00 mm. Guarded the lip/base in the fixture test.
  Food envelope approximation overlaps Dorian's grasp by ≤2.52 mm
  at 6.433/14.783 s (review compression); Vesper food clearance
  ≥.859 mm. Actual face triangle samples at the two bite windows
  found hand/face ≥7.68 mm and no signed near hand penetration.
  Food intentionally contacts the lips (signed near overlap ≤3.45 mm
  for Dorian roll and .62 mm for Vesper fruit before the bite). Conservative Dorian torso AABB touches
  a hand sample early in gestures; strict torso proxy is clear.
  42 targeted skinned hand/forearm-to-trunk triangle samples
  (excluding shoulder junctions, not an exhaustive cloth collision
  check) found no negative-near approach; Dorian's nearest was
  24.13 mm (2.24 s and decline rest), Vesper had no nearby trunk
  triangle in the local search grid.
- [x] Reviewed 27 textured WebGL frames of both leads and replies,
  with side, detail, overhead, face and full body views: initial
  gesture, lip contact, both set-downs, declined untouched servings
  and seated recovery. Face close-ups show fitted blink/smile/brow
  channels; hands obscure the food from straight ahead at the bite,
  so review contact from the side. Visual approval remains yours.
- [ ] Visual approval, actual owned table/plate/food and physics
  collision, other headings/layouts, Rook, jaw/chew/lip-sync,
  world consent, authoritative consumption, drop, disconnect and
  rejoin remain open. Preview is silent conversation gestures,
  blink/smile/brow and fitted food motions, not a simulated jaw
  or live multiplayer action. Windows builder and Rook asset
  unavailable; rebuilt from current source with the verified
  private Dorian/Vesper asset bytes.
- [x] Raise a glass, based on `5197546027` plus this change.
  Two independently owned upright water-glass fixtures, each with
  one coaster; either hero leads, paired accept or decline. No clink,
  sip, new drink, transfer or refill. The leader lifts at 1.31 s,
  accepted partner at 1.66 s; separated acknowledgment around 3.4 s,
  place at 6.0/6.35 s, gentle hand returns by 8.2 s. Declining
  partner leaves their glass stationary. Nine regression tests cover
  four cases at 60 Hz, reverse seek, planted feet, grasp/release,
  busy/missing/blocked seats and props, wrong or stale reply,
  shared-table contention, disconnect, displacement and claim cleanup.
- [x] 378 Node tests passed (all activities, home joints and practice
  mirror). Final strict Chromium post-IK scan passed 208/208
  cases in 60 scenes (219,426 actor frames, 3,944 new), zero flags,
  unavailable cases, failures or page errors; thresholds unchanged.
  New-case maxima: wrist bend 48.543°, wrist roll 12.815°, forearm
  roll 94.671°, finger angle 58.992°, finger/joint/hand steps
  4.220°/5.259°/3.112° per frame, reach miss .003 mm; zero torso
  depth, hand return drift and angle. One intermediate scan's
  Chromium renderer crashed; the complete fresh final scan passed.
- [x] Fitted visible skin vertex sampling at 60 Hz across all four
  cases: corrected initial Dorian glass-envelope overlap (18.98 mm,
  1.233/2.10 s), Vesper overlap (7.52 mm, 1.233 s), shoe/base clip
  (10.13 mm at rest) and Vesper coaster clip (3.50 mm, 5.983 s).
  Reused the independent side-grip frame, planted feet back 130 mm,
  and refined Vesper's grasp height and lateral spacing only for
  this take. Final held envelope clearance ≥.075 mm (Vesper 1.317 s,
  or 1.667 s following the leader), hand/table ≥4.13 mm, hand/coaster
  ≥1.21 mm, partner's glass ≥342.50 mm, shoe/base ≥68.93 mm and
  pants/table ≥147.46 mm; zero planted foot drift. This is skinned
  vertex distance to the tapered fixture envelope, not collision
  physics or a contact-force solver. Dorian's ring finger may sit
  ~3.85 mm off the surface and Vesper's thumb ~4.34 mm; review grip.
- [x] 21 current textured WebGL frames inspected across both leads
  and replies, including hands, reverse, overhead, faces, full body
  and return. Both glasses remain separated; Dorian's glove obscures
  part of the glass from the near side. Conservative torso boxes
  touch samples during the approach; 40 targeted skin/forearm versus
  trunk triangle samples found no negative-near approach (Dorian's
  nearest 24.13 mm; no nearby Vesper trunk triangle). This is not
  exhaustive fabric collision. Visual approval remains yours.
- [ ] Final visual approval, actual owned glass/table/coaster
  catalog and colliders, other layouts/headings, Rook, gameplay
  state, server consent and interruption/rejoin remain open.
  The fixture and simulated water are generated; Windows builder
  and distinct Rook rig unavailable. Current preview rebuilt from
  the verified private fitted Dorian/Vesper asset bytes. No live
  action or inventory authority change.
- [x] Offer last piece, based on `5f261e2d17` plus this change.
  Dorian and Vesper face each other with a shared platter containing
  exactly one roll. A palm-up offer and nod precede the recipient's
  single right-hand transfer to their own empty plate. The decline
  leaves the roll on the platter; giver never touches it. Nine tests
  cover swapped roles and replies, seeking, hand/seat/plate checks,
  missing and displaced props, blocked approach, count, stale and
  wrong respondent, competing claims and interruption/disconnect.
- [x] 387 Node tests passed (all activities, home joints and practice
  mirror). Direct 60 Hz post-IK scan of the four new fitted cases
  passes all 3,512 actor frames with zero flags; maxima wrist bend
  53.816°, wrist roll 25.639°, forearm roll 112°, finger angle
  103.862°, finger/joint/hand steps 7.399°/8.518°/8.802° per frame,
  reach miss .003 mm; torso depth and return drift/angle zero.
- [x] 60 Hz visible skinned vertex samples exposed initial Vesper
  roll envelope overlap (3.748 mm at 7.10 s release; 1.43 mm at
  4.15 s grasp) and plate rim overlap (1.063 mm at 6.84–6.85 s).
  Raised this take's Vesper grip by 3 mm, reduced her pinky curl
  and fitted a shallower lip on the generated plate. Final held
  roll clearance ≥.102 mm, hand/table ≥14.10 mm, hand/plate rim
  ≥.522 mm, untouched roll ≥18.25 mm, no planted foot drift.
  100 targeted forearm/hand versus visible trunk triangle samples
  found no negative-near sample; nearest Dorian 24.13 mm, no
  nearby Vesper trunk triangle. This is surface sampling, not
  exhaustive cloth or physics collision. Vesper finger distances
  up to 5.70 mm remain for visual review.
- [x] Both direct and strict Chromium 60 Hz scans cleared all
  212/212 cases in 61 scenes, 222,938 actor frames, no flags,
  unavailable cases, failures or page errors; thresholds unchanged.
  Four served-preview attempts crashed the Chromium target (one
  with reduced texture decoding); final strict --file on the freshly
  packed current private hero source passed. The packed preview
  also opened, played, paused, swapped sender, declined and sought
  rest without browser errors.
- [x] Inspected 25 full-textured WebGL frames across both roles and
  replies, scene, hands, reverse, overhead, full body and face
  angles. Both accept paths retain the one roll and place it on
  the correct plate; both declines leave it on the platter.
  Dorian's glove obscures some near-side grip and face response
  remains subtle. Also inspected 22 software-rendered mesh frames
  with reduced-resolution texture samples as separate evidence.
- [ ] User visual approval, actual owned loft table, plate and
  food inventory/colliders, alternate headings and layouts, Rook,
  live server agreement/interrupt/rejoin and gameplay routing
  remain open. Windows builder unavailable. The current private
  Dorian/Vesper asset bytes are preserved; this is preview-only.
#### 11 and 45–47 review checkpoint, 2026-12-17

- [x] Thank the cook, based on `ba02cc4871` plus this change.
  Two seated heroes, diner and cook swap roles. The diner raises
  an appreciative open palm and nods; the cook replies with a
  warm nod and open palm, or declines further conversation.
  Both hands recover independently; no food, drink, plate or
  relationship transfer. Nine new tests cover both roles and
  replies, 60 Hz targets and deterministic seek, local contention,
  meal availability, blocked/occupied places, busy hands,
  missing/externally displaced plates, wrong/stale reply and
  interruption/disconnect.
- [x] 396 Node tests passed (all activities, home joints and
  practice mirror). Targeted direct 60 Hz post-IK scan cleared
  all four new cases (2,600 actor frames). Maxima wrist bend
  43.333°, wrist roll 34.093°, forearm roll 112°, finger angle
  6.652°, finger/joint/hand steps .185°/8.379°/8.259° per frame,
  reach miss .003 mm, torso depth and return drift/angle zero.
- [x] Actual fitted visible skin vertex samples at 60 Hz:
  hand/table clearance ≥25.22 mm; hand/plate rim ≥106.29 mm;
  shoe/base ≥68.93 mm; pants/table ≥147.46 mm; zero foot drift.
  A conservative Dorian torso box overlapped approach samples;
  112 sampled actual hand and forearm versus trunk triangle
  checks show no negative-near sample, nearest Dorian 24.13 mm,
  no nearby Vesper trunk triangle. Not exhaustive cloth collision.
- [x] Full direct current fitted 60 Hz post-IK suite: 216/216
  cases across 62 scenes, 225,538 actor frames, no flags,
  missing probes or failures. No proxy or old preview used.
- [x] Inspected 22 actual fitted-mesh CPU-rendered frames (both
  roles/replies, scene, close, reverse and overhead, and rest).
  Palm gestures and separated plates read clearly; wrist/torso
  recovery and planted feet look clean. Reduced texture sampling
  and angles limit facial review; this is not WebGL evidence.
- [ ] Fresh packed --strict --json --file attempted twice:
  Chromium target crashed at page.evaluate, then waitForFunction.
  Current fitted direct suite cleared; WebGL frame capture and
  browser playback smoke also crashed. Retry strict/browser
  and review facial expressions with more renderer memory.
- [ ] Final visual approval, owned loft table and plates and their
  physics colliders, Rook, alternate headings/layouts, actual
  world routing, two-client acceptance, disconnect and rejoin,
  and relationship effects remain open. The Windows builder
  remains unavailable. The fitted Dorian/Vesper asset bytes are
  preserved; only a private preview and local state are exercised.
#### 11 and 45–47 review checkpoint, 2026-12-17

- [x] Pack leftovers, based on `1a816193e0` plus this change.
  A seated hero moves one bread roll or piece of fruit from
  a remaining-food dish into an open reusable box. A fitted
  side grasp, elevated carry, vertical landing, open fingers
  and outside return keep the left hand free. Separate action
  from Take leftovers (fridge) and Seal a container. No lid
  snap or connected fridge-store transaction is implemented.
- [x] 407 Node tests passed (all activities, home joints, practice
  mirror). Eleven new tests verify both heroes/kinds, 60 Hz
  hand/foot targets, support and single owner, seek/rewind,
  unavailable/closed/occupied container, route, both hands,
  missing/displaced items, competing local claims and disconnect.
  Initial pour-only enumeration test included the new table
  action; excluded it explicitly while retaining the original
  eleven pour cases.
- [x] Direct current fitted 60 Hz joint scan, four new cases,
  1,636 actor frames, no flags. Max wrist bend 53.816°, roll
  11.714°, forearm roll 94.671°, finger angle 103.862°, finger/
  joint/hand step 7.399°/5.600°/2.145°, reach miss .003 mm,
  torso depth, return drift, return angle and foot drift zero.
- [x] Fitted mesh 60 Hz contact: initially Dorian shoe/base
  overlapped 10.13 mm at rest; fixed by planting feet 13 cm
  farther from the pedestal, final shoe/base ≥68.93 mm.
  Hand/table ≥17.55 mm; box floor ≥1.55 mm and walls ≥12.50 mm.
  Vesper's approach/release into the roll initially overlapped
  up to 3.75 mm; improved open-finger arc. Residual roll envelope
  overlap 1.43 mm at 3.40 s during held soft food; inspect.
  Dorian fruit/dish rim 0.31 mm at 1.517 s, also review visually.
  64 targeted fitted hand/forearm-to-trunk triangle frames,
  no negative near samples; not exhaustive fabric collisions.
- [x] Full independent current fitted scan: 63 scenes, 220/220
  post-IK cases, 227,174 actor frames at 60 Hz; zero flags or
  unavailable cases. No threshold changes.
- [x] Current Vesper served WebGL played and captured both food
  variants (14 frames). Both heroes inspected using 28 current
  fitted CPU mesh views (reduced texture sampling), including
  grip, carry, release, return and overhead. The new HTML is
  private and freshly built; no hero visual pass implied.
- [ ] Both mandated strict browser attempts (fresh packed file
  and served URL) crashed in Chromium page.evaluate. Browser
  capture crashed switching to Dorian; a second solo attempt
  timed out on selection. No complete strict browser receipt
  or full-texture Dorian review. Retry with renderer memory.
- [ ] Final approval, box-lid closure, owned inventory/physics
  colliders and alternate headings, Rook, world routing, live
  authority and multiplayer disconnect/rejoin remain open.
  Current Windows builder unavailable; private fitted assets
  preserved and fixture geometry not published.
- [ ] Next: 12 Clear the table, then Stack plates, Scrape scraps,
  Carry dishes to sink, Wash dishes and remaining cleanup.
  Preserve provisional greetings and approved oven mitts.

### 12 · Dishes and cleanup (Food)

No duplicates during tray transfers. Release every claimed dish on interruption.

- **Hero preview** — Clear the table (one used plate into collection tray), Stack plates (add one to two supported plates), Scrape scraps (two scraps into the caddy), Carry dishes to sink, Wash dishes, Rinse a cup, Load dishwasher, Unload dishwasher (Vesper fitted; Dorian registered but blocked).
- **Earlier study** — Clean together.
- **To verify** — Hand off a clean plate, Dry a dish, Store dishes.

#### 12 and 45–47 review checkpoint, 2026-12-17

- [x] Clear the table, based on `dad9ebcef4` plus this change.
  Standing Dorian Original 06 or Vesper in corset and pants,
  with a left/right collection tray. One used ceramic plate is
  lifted with both hands, lowered onto the empty tray, released
  and returned to independent rest. Sauce marks stay on the
  plate. Multiple dishes, walking to the sink and scraping are
  separate actions, not implied by this preview.
- [x] 415 Node tests (all activities, home joints and practice
  mirror), eight new tests. Includes both rigs/collection sides
  at 60 Hz, tray support and lip clearance, one plate, missing
  and moved items, occupied tray/seat/hands, loose food, blocked
  approach, contention, interruption, disconnect and stale release.
  Concurrent process run was killed by memory pressure; the
  serial test run passed all 415.
- [x] Current fitted direct post-IK scan: 224/224 cases across
  64 scenes, 229,050 actor frames at 60 Hz, no flags or errors.
  Four new clear-table cases (1,876 actor frames). Independent
  per-hero workers restarted after memory kills; every expected
  actor/row was sampled. Bounds unchanged. Initial Vesper
  torso depth 22.59 mm (5.08–5.15 s) and wrist bend 60°
  (1.35/2.35 s), Dorian reach 17.77 mm at 1.50 s and wrist bend
  60° at 1.72 s were repaired with planted lateral weight shift
  and forward reach. Final maxima: wrist bend 38.624°, wrist
  roll 6.404°, forearm roll 105.186°, finger angle 39.173°;
  finger/joint/hand step 2.354°/4.862°/4.133°, reach .004 mm,
  torso depth and both return measures zero.
- [x] Current fitted mesh contact at 20 selected frames per
  variant (80 total): initial Dorian hand/table penetration
  10.63 mm at 1.40 s, corrected with raised ceramic foot and
  revised grip, transfer and tray spacing. Final hand/table and
  tray floor >=8.10 mm, wall >=6.47 mm; shoe/table-leg >=163.33
  mm. Planted-foot drift <.001 mm. Residual tapered ceramic/rim
  grip overlap 2.58 mm (Dorian, 3.68/4.50 s) and 2.51 mm
  (Vesper, 1.50/4.59 s) needs final contact review. No full
  60 Hz mesh collision scan: renderer/worker memory pressure.
- [x] 14 actual fitted CPU mesh views (reduced textures), seven
  each Dorian/right and Vesper/left, covering grasp, lift,
  landing, release, overhead and rest. Full-texture browser
  contact, facial expressiveness and exhaustive garment
  intersections remain unverified.
- [ ] Mandatory strict browser runner attempted with the
  fresh packed hero file and current served URL; Chromium
  crashed before the full report. No browser pass claimed.
  Retry with renderer memory. The split direct scan is not a
  substitute for that browser gate.
- [ ] Owned table/tray/plate availability and physics colliders,
  alternate headings and heights, Rook, real routing, definitive
  visual approval, multiplayer authority and rejoin remain open.
  No Windows builder; private fitted assets reused without
  publication. No change to gameplay authority or existing IDs.
- [x] Stack plates, based on `39d315063` plus this change.
  Separate selectable 7.8 s action; either fitted hero and either
  tray side. Lift one used plate, align above two fixed lower
  dishes, settle on the stack before release. Exactly three
  ceramic items; no loose scraps or walking implied. Local shared
  claims prevent clear/stack concurrency; missing, unstable,
  occupied, moved or incompatible-count stacks deny or cancel.
  Interruption returns the moved plate to its starting place.
- [x] 423 Node tests, 8 new (all activities, home joints,
  evening, sofa, practice mirror); serial low-memory per-file
  runs after worker kills. Final focused clear/stack rerun passes.
- [x] Current fitted direct post-IK scan: 228/228 cases, 65
  scenes, 230,926 actor frames at 60 Hz, zero flags/errors;
  354 actor/row samples after resuming a killed worker.
  Four new stack cases, 1,876 frames; unchanged thresholds.
  Max bend 38.744°, wrist roll 6.129°, forearm roll 105.352°,
  finger angle 39.173°, finger/joint/hand step
  2.354°/4.779°/4.133°, reach .004 mm, torso depth and
  both return measures zero.
- [x] 22 selected mesh samples per new variant (88 total).
  Hand/table >=11.10 mm, tray floor >=15.24 mm, wall >=9.84
  mm, lower plates >=10.21 mm, shoe/leg >=163.33 mm,
  planted foot drift <.001 mm. Lifted Vesper's stack grip 6 mm
  after initial 2.37 mm rim overlap; now .86 mm at 3.40 s.
  Dorian residual rim overlap 2.77 mm (right 4.20 s, left
  1.50 s). Trial adjustments did not resolve Dorian or the
  earlier clear-table grip without changing contact; prior
  clear take retained. Continue close-up grip review.
- [x] 14 current CPU mesh views (Dorian/right and Vesper/left),
  hands, reverse, overhead and rest. Texture rendering was
  killed; untextured actual fitted geometry reviewed, not a
  full-material visual pass. Face/outfit collision review open.
- [ ] Strict browser checker attempted fresh file and final
  served build, Chromium page crashed at navigation; no report.
  Windows original builder and separate Rook mesh unavailable;
  owned dish/table/tray colliders, physical routing and server
  authority/rejoin remain unverified. Final visual approval
  pending; no changes to live gameplay or motion IDs.
- [x] Scrape scraps completed in the cumulative checkpoint above.
- [x] Carry dishes to sink and Wash dishes completed as fitted Vesper preview increments above.
- [x] Rinse a cup, Load dishwasher and Unload dishwasher completed as isolated fitted Vesper preview increments above.
- [ ] Next: Hand off a clean plate, Dry a dish, Store dishes. Exact Dorian / Rook and world checks remain open.

### 13 · Surface and floor cleaning (Housework)

Follow actual counter edges. Keep the tool head on the target plane.

- **Earlier study** — Wipe counter.
- **To verify** — Polish mirror, Dust shelf, Sweep floor, Use dustpan, Mop spill, Wring mop, Vacuum rug, Move obstacle, Pick up clutter, Clean tub, Scrub sink, Empty trash, Take bins out.

### 14 · Laundry and linens (Housework)

A garment remains in exactly one place through basket, machine, line and drawer.

- **To verify** — Collect clothes, Carry laundry basket, Sort colors, Load washer, Add detergent, Transfer to dryer, Hang laundry, Take laundry down, Fold a shirt, Iron trousers, Put away clothes, Change towels.

### 15 · Repairs and improvements (Housework)

Show inspection, work, failure and recovery at the correct fixture height.

- **To verify** — Inspect a leak, Turn off tap, Fix faucet, Unclog sink, Check broken appliance, Replace light bulb, Hang a picture, Measure a shelf, Assemble a chair, Paint a wall, Test repair, Call for help.

### 16 · Doors and arrivals (Housework)

Use the hinge side and handle height. Reverse out safely when the route is blocked.

- **To verify** — Ring doorbell, Knock, Peek through door, Unlock door, Pull door open, Push door open, Hold door, Welcome visitor, Take delivery, Check mailbox, Leave keys, Close curtains, Switch on light.

### 17 · Greetings and games (Social)

Synchronize the pair in world space. Recheck both role directions and different heights.

- **Provisional pass** — Best-of-three hand game, Single high five, Dap and hug.
- **To verify** — Wave hello, Handshake, Fist bump, Introduce two guests, Polite nod, Quick hug, Long reunion hug, Wave goodbye, Respond to a missed greeting.

### 18 · Conversation and listening (Social)

Use speaker and listener turns. Share attention among two to six people.

- **To verify** — Start small talk, Listen, Agree, Disagree, Ask a question, Explain with hands, Tell a story, Tell a joke, Whisper, Share news, Interrupt politely, Change topic, Join a group, Leave a group.

### 19 · Support and conflict (Social)

Keep refusal, apology and de-escalation available without forcing contact.

- **To verify** — Check on a friend, Offer comfort, Request a hug, Offer a tissue, Cheer up, Give advice, Celebrate success, Tease, Argue, Show frustration, Set a boundary, Apologize, Accept apology, Walk away.

### 20 · Adult affection and dating (Social)

Require a mutual invitation for partner contact. A decline returns both actors to independent idles.

- **To verify** — Exchange a glance, Compliment, Flirt, Offer flowers, Give a gift, Accept a date, Decline a date, Hold hands, Walk together, Lean on shoulder, Cheek kiss, Brief kiss, Slow dance, Propose, Respond to proposal.

### 21 · Parties and traditions (Social)

Reserve group positions before moving anyone. Late arrivals join on a safe beat.

- **To verify** — Invite guests, Greet host, Put out snacks, Light birthday candles, Sing together, Blow out candles, Serve cake, Open a present, Group photo, Cheer, Give a speech, Exchange rings, Throw petals, Say goodbyes.

### 22 · Expressions and body language (Social)

Test readable face close-ups, blink timing and expressions while sitting and standing.

- **To verify** — Neutral breathing, Smile, Laugh, Raise eyebrows, Squint, Frown, Tear up, Look surprised, Blush, Roll eyes, Yawn, Sigh, Look bored, Shift nervously, Relax shoulders.

### 23 · Home entertainment (Skills)

Track the remote and the correct point of interest from different seats.

- **To verify** — Turn on TV, Channel surf, Watch a film, React to a goal, Hide eyes at a scare, Share popcorn, Use a controller, Play together, Win a game, Lose a game, Listen to radio, Change music, Dance alone, Dance in a group.

### 24 · Computer and schoolwork (Skills)

Scale to desk height and test laptop, mouse, keyboard and shared work surfaces.

- **To verify** — Open laptop, Type, Move mouse, Browse internet, Send email, Video chat, Write a story, Debug code, Study notes, Do homework, Tutor a student, Take a test, Close laptop.

### 25 · Instruments and performing (Skills)

Keep the fretting wrist clear, drape the strumming arm over the guitar and follow the beat.

- **Earlier study** — Play acoustic guitar, Play violin, Play upright piano, Play keyboard, Play hand drums, Play a duet.
- **To verify** — Change chords, Tune strings, Sing with a mic, Practice scales, Miss a note, Perform for tips, Take a bow.

### 26 · Arts and making (Skills)

Keep brush, lens and workpiece aligned. Show novice errors and skilled variations.

- **To verify** — Set up an easel, Paint, Sketch, Show artwork, Hang finished work, Shape clay, Sew fabric, Knit, Work at a bench, Frame a photograph, Pose for a portrait, Write in a journal.

### 27 · Logic and group play (Skills)

Respect turns, piece ownership and selected difficulty.

- **To verify** — Set up chess, Move a piece, Think through a move, React to checkmate, Deal cards, Draw a card, Play a card, Shuffle, Place puzzle piece, Roll dice, Teach a game, Accept a rematch.

### 28 · Garden and food growing (Outside)

Vary grip and reach for ground beds, raised planters and tree canopies.

- **To verify** — Dig a planting hole, Sow seeds, Water plants, Weed a bed, Prune a shrub, Feed plants, Harvest fruit, Pick herbs, Take a cutting, Repot a plant, Arrange flowers, Give away produce.

### 29 · Exercise and sports (Outside)

Match contact and breathing to pace, stamina, terrain and equipment.

- **To verify** — Warm up, Jog, Use treadmill, Do push-ups, Do sit-ups, Stretch, Practice yoga, Lift weights, Use exercise bike, Shoot hoops, Pass ball, Catch ball, Cool down.

### 30 · Water and fishing (Outside)

Link entry, depth, current, shore and a clear exit. Check both dock heights.

- **To verify** — Climb pool ladder, Step into shallows, Dive into pool, Tread water, Swim laps, Float on back, Splash a friend, Climb out, Cast a line, Reel in a catch, Release a fish, Pack up tackle.

### 31 · Parks and outings (Outside)

Keep picnic, fire and park furniture anchors stable across mixed slopes.

- **To verify** — Spread picnic blanket, Open picnic basket, Use park grill, Roast food, Sit on grass, Sunbathe, Watch sunset, Fly kite, Look through telescope, Collect shells, Skip a stone, Camp in tent.

### 32 · Weather and everyday reactions (Outside)

Use weather, held objects and available cover to select the right response.

- **To verify** — Open umbrella, Close umbrella, Run for shelter, Shake off rain, Brace against wind, Shield eyes, Shiver, Warm hands, Wipe brow, Step around puddle, Jump at thunder, Check on neighbor.

### 33 · Errands and stores (Community)

Validate item stock and a clear checkout before transferring a purchase.

- **To verify** — Pick up basket, Browse shelf, Inspect a product, Compare items, Try on accessory, Queue for checkout, Scan purchase, Tap card, Accept receipt, Carry shopping bags, Return an item, Ask store clerk.

### 34 · Café and hospitality (Community)

Seat the right group. Use table and order IDs to keep servings straight.

- **To verify** — Greet customers, Escort party, Read menu, Place order, Take order, Prepare a drink, Serve correct seat, Ask for refill, Bring check, Pay bill, Leave tip, Bus table.

### 35 · Work and school (Community)

Show arrival, routine, collaboration, outcomes and departure on shared assets.

- **To verify** — Clock in, Open locker, Put on uniform, Take attendance, Raise hand, Write on board, Give presentation, Take meeting notes, Coach a colleague, Accept feedback, Receive award, Clock out.

### 36 · Getting around (Community)

Coordinate walking and vehicle entry with the movement team. Keep current vehicle clips intact.

- **To verify** — Check directions, Wait at stop, Signal a cab, Board bus, Tap transit pass, Hold rail, Find a train seat, Exit at stop, Cross at light, Offer passenger seat, Stow luggage, Fasten seatbelt, Unload trunk.

### 37 · Life events and care (Community)

Use safe routing and age-appropriate interactions. Interrupts should leave both people free.

- **To verify** — Announce news, Welcome a new family member, Celebrate promotion, Visit a friend, Check temperature, Rest when ill, Bring soup, Visit clinic, Offer a steady arm, Mourn a loss, Place flowers, Share a memory.

### 38 · Infants and caregivers (Family)

Build and verify small rigs first. Keep head and body supported through any transfer.

- **To verify** — Lift from crib, Cradle infant, Bottle feed, Burp infant, Rock gently, Change diaper, Place in crib, Soothe crying, Play peekaboo, Offer a toy, Tummy time, Practice crawling.

### 39 · Toddlers (Family)

Use child-height anchors. Test caregiver reach, support and safe cancellation.

- **To verify** — Take first steps, Hold caregiver hand, Ask to be picked up, Carry toddler, Seat in high chair, Help with a spoon, Stack blocks, Learn words, Help wash hands, Read at bedtime, Tuck in, Comfort after a fall.

### 40 · Children and school days (Family)

Use child-specific reach. Keep interaction selection appropriate to age and relationship.

- **To verify** — Pack schoolbag, Draw a picture, Play pretend, Use playground slide, Climb play structure, Play tag, Trade toys, Ask for help, Do a chore, Study with parent, Show a report card, Ask for a bedtime story.

### 41 · Teen and elder routines (Family)

Adapt movement to the individual body and mobility settings. Check multiple generations together.

- **To verify** — Meet classmates, Practice a speech, Prepare for a dance, Pose for graduation, Help with technology, Share a family recipe, Walk with cane, Stand with support, Put on reading glasses, Teach a hobby, Look through albums, Host a family meal.

### 42 · Pets and animal care (Extended)

Separate companion rigs and species-specific reach. Check paws and hands against each surface.

- **To verify** — Greet a dog, Pet a cat, Fill pet bowl, Clip a leash, Walk dog, Throw a toy, Fetch, Brush fur, Teach a trick, Use scratching post, Clean litter box, Visit vet.

### 43 · Neighborhood and seasonal events (Extended)

Keep distinct from everyday requirements. Expand after core interaction checks.

- **To verify** — Decorate a room, Wrap a gift, Exchange gifts, Join a parade, Visit a market stall, Carve a pumpkin, Build a snowman, Rake leaves, Water fight, Attend festival, Join dance floor, Watch street performer.

### 44 · Adventure and fantasy (Extended)

Optional genres use separate rigs and effects. Keep ordinary life actions available on return.

- **To verify** — Explore a cave, Research an artifact, Unpack a campsite, Photograph wildlife, Use binoculars, Visit a lookout, Practice stage magic, Try a costume, React to an apparition, Float as a ghost, Transform a disguise, Return to normal.

### 45 · Movement and interaction transitions (Systems)

Use current movement clips first. Test all four headings and narrow spaces before creating new clips.

- **To verify** — Approach an object, Turn in place, Step sideways, Walk backwards, Step up, Use stairs, Open door while carrying, Pass in a narrow aisle, Stop at queue mark, Change direction mid-walk, Back out of blocked route, Recover from a stumble.

### 46 · Needs and simultaneous actions (Systems)

Reconcile busy hands, gaze and mood. An action must leave its props and posture consistent.

- **To verify** — Show hunger, Fight sleep, Signal bathroom urgency, React to poor hygiene, Seek company, Look for fun, Chat over coffee, Watch TV while eating, Read while seated, Talk while cooking, Text while walking, Pause a task to listen, Resume a task.

### 47 · Social acceptance and recovery (Systems)

Apply to every applicable milestone from day one. Simulate two clients and interrupted ownership.

- **To verify** — Offer an interaction, Wait for consent, Accept an invitation, Decline gracefully, Cancel before contact, Release during contact, Recover from missing prop, Handle occupied station, Return held object, Stop on disconnect, Rejoin at shared phase, Resume independent idle.

## Scope references

Use The Sims 4 as a breadth benchmark. Compare the activities a player can complete, including learning, mentoring and family care. Use Avensky rigs, assets, timing and choreography throughout.

- [EA Help on learning and mentoring](https://help.ea.com/en/articles/the-sims/the-sims-4/skills/)
- [EA Help on parenting](https://help.ea.com/en/articles/the-sims/the-sims-4/parenting-skill/)
