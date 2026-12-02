# Avensky continuation handoff — 2026-11-29

Read root AGENTS.md first. This is a checkpoint for continuing in another agent
environment, not a release certificate. The canonical game is Avensky/Avensky.
Keep AvenLab CAN-bus research, soft-body experiments, credentials and proprietary
source assets out of public Git. Continue with small focused changes rather than
starting over or attempting a universal geometry optimizer.

## World and quest continuation — December 1, 2026

The next starter-zone increment is [AVENSKY TECH Yard](TECH_YARD.md): Uri's shared introduction and delivery loan, three neighboring garage bays, wider angled departure clearance and optional Harbor asset preloading. Preserve both NPCs' authored anchors, stable career receipts and the same menu garage. The keys/voice presentation follows confirmed server state. It does not grant an owned starter or implement Nico's race. Check the focused validation record before claiming device performance or a live staging playthrough.

For living-world, campaign, creator or quest work, start with [the world roadmap](WORLD_ROADMAP.md), [world design](WORLD_DESIGN.md), [quest pipeline](QUEST_PIPELINE.md), [character creation plan](CHARACTER_CREATION_PLAN.md), and [story/progression treatment](STORY_PROGRESSION.md). They record the newer shared-world-first direction: ordinary questing and NPC romance remain visible to nearby players, some objectives have real competition and respawn waits, and only justified story steps use an instance or earlier narrative world state. This supersedes blanket personal/party isolation in the earlier campaign draft.

The first concrete addition is [First Delivery](FIRST_DELIVERY.md): Inez's editable parts-shop forecourt and quay collection point, a shared contested shipment with a real respawn, a bounded conversation turn and a one-time AvenBits grant stored in the existing career. Preserve the stable marker IDs and map/reward authority when continuing. It is the Q04 pilot, not completion of the full opening chapter or W1's NPC-routine work. Check its verification record and [staging guide](STAGING_OPEN_WORLD.md) before reporting device or multiplayer evidence. Use this real delivery block to guide the next mobile and cinematic editor increment; new models and city expansions follow later milestones.

## Currency continuation — December 2, 2026

Use **AvenBits (AVB)** for the game's Bitcoin-inspired currency identity. First
Delivery pays **500 AVB** once per career. Existing serialized `cash` fields,
numeric balances, reward receipts and uniqueness rules remain intact at 1:1;
match Credits are unchanged. A rename must not repeat a reward or create a
parallel wallet. Resume from [the AvenBits economy](STORY_PROGRESSION.md#everyday-avenbits-and-existing-credits)
and [future store bundles](STORY_PROGRESSION.md#future-avenbits-store-bundles).
The store's bundle amounts, prices, checkout and purchase grants remain planned;
the next implementation must validate payments and persist each grant once.

## First session

1. Fetch main and all named branches; inspect PR status and current CI. Do not
   reset a dirty checkout or blindly apply an old patch. Record the exact main
   commit and use Node 24 / Rust stable per AGENTS.md.
2. Read scripts/hair/README.md, scripts/assets/README.md, docs/STAGING_AUTODEPLOY.md
   and docs/MENU_DESIGN.md. Current private publisher instructions supersede
   older manual-release guides. Main merges auto-deploy to private staging;
   production promotion remains separately approved.
3. Resume existing fitting work from accepted meshes and existing recipes.
   Inventory verified private source and export files before opening Blender.
   Use the actual head/rig/UVs; do not spend a session inventing geometry or
   rebuilding an accepted hairstyle. Prove a small local change, render it,
   and only batch a demonstrated repeatable procedure.

## Hair checkpoint

The original 12 Espresso exports were produced and provisionally reviewed.
The current fitted-hair catalog (packages/wardrobe-catalog/fitted-hair.json)
has 31 entries at this checkpoint. Its old Hair_07 slot has been replaced by
Flora_01; preserve the old export privately and the existing saved-ID behavior.
The active set includes hair-01 through hair-06 and hair-08 through hair-12,
Flora_01, Curly_01, Curly_02, Curly_03 and Space_Buns, plus later named grooms.
Do not equate catalog registration with current binary availability.

PR #136 was merged into main, commit 99e7feea2557322df4b41db58ad18cf998e22de6.
It changes Space_Buns in both private catalogs to SHA-256
e925ea72722097924bd7bb516739eeb2837ebc1af4586684cf702b2f99bf316a,
23,784,648 bytes. The PR reports verified private upload; the new merge's
staging deployment and remote bytes must be verified independently.
Retain the prior digest for rollback.

- PR #67 / hair/scalp-fit-pipeline-v2: earlier experimental Curly Mane fit
  and evidence; conflicting with main. Preserve branch. Read
  scripts/hair/fit/FEMALE_HAIR_PROGRESS_AND_LESSONS.md and
  scripts/hair/fit/AUTOMATION_READINESS.md on that branch. Do not merge its
  entire obsolete runtime or promote a static review GLB as a skinned asset.
- PR #156 / fix/flora-downward-wave-drape: opt-in recipe for loose Flora tails,
  no regenerated/approved asset. Test actual source and output before promotion.
- Main scripts/hair/curves contains the newer source-pinned native-curve
  recipes. Follow those first for the additional purchased styles, including
  compatible same-look twin braids, flipped curls and space buns. Preserve
  root attachment, silhouette, textures, UVs, 88-joint Vesper bind and saved IDs.
- Use real Face4 skull and original Face BaseColor (not the ID texture).
  Preserve stock braid/bonnet behavior. Use authored caps and small localized
  adjustments; no fake opaque scalp or indiscriminate shrinkwrap, card
  duplication, or geometry mixing. Short/bun styles head-follow first; only
  proven compatible free lengths get optional bounded secondary sway.
- Reopen the exported GLB and bind to the shipped actor. Test front/side/back,
  overhead, +/-25-degree turns, collar/hood/bonnet, original and alternate
  dye, mobile frame time. Capture 320 px shared cards in Warm Chestnut with
  actual white Top 05 on Vesper. Keep private originals, fit receipts and
  comparison LODs. Inspect actual PNG previews, not only numeric metrics.

## Private asset transfer and publication

No commercial GLBs, Blender/FBX archives, purchased textures or private keys
in Git or CI. Do not replace an active catalog digest with unverified bytes.
Check creator permission for the intended staging audience: login does not
prevent retrieval by an authorized browser. Keep unlicensed candidates local.

Use the current main catalog for exact URL, SHA-256 and size. Recover matching
exports from authorized private storage under staging/objects/<sha256> (or
from original private archives), check byte length and full SHA-256, and keep
private originals. Named hairstyle copies are staging/objects/hairstyles/.
Do not publish the old Hair_07 as Flora, or the static CURLY 01 diagnostic
as Curly_01. Missing or mismatching exports remain candidates.

From a checkout of merged main, on the machine holding the private exports:
```sh
python3 scripts/assets/wardrobe_pack.py --source /private/exports --output /private/hair.zip --only Space_Buns
python3 scripts/assets/wardrobe_delivery.py publish /private/hair.zip --only Space_Buns
```
Repeat --only for a batch; use the same IDs on both commands. Prefer an existing
authorized gh session; if only the GitHub connector is available, follow the
recipient/public certificate + encrypted wardrobe-ticket + send procedure in
scripts/assets/README.md. Keep private.pem outside Git; never expose credentials
or signed upload links. The publisher reads back both digest and named objects.
If replacement is needed for a current model, use pending-wardrobe.json with
--pending, then promote exact verified metadata and card in a focused PR.
The staging reader is not a writer. Check the new signed-in staging release
with empty cache and record actual asset readback, site commit and physical QA.
Rollback by reverting catalog revision, not deleting original storage keys.

## Other completed and pending work

- PR #153 / feat/dialogue-catalog-v1 (merged into main at 85fe150ae168fac892235c7bb5be28d815b2b681): 395 original dialogue lines, 80 triggers,
  48 universal commands, garage/workshop subtitle director, RPG point pools,
  five layered growth tiles, independent Character/Wardrobe/Profile routes,
  local repeated-tap reactions and six tactical wheels plus personal map
  pings. See packages/dialogue-catalog/README.md on the branch (or main once
  merged). No generated audio, server-side point migration, focused training,
  world-space ping indicators or multiplayer broadcast. Personal map pings
  and command previews are explicitly local and not server accepted.
- The earlier staging-pointer test failures were addressed by exercising the
  actual distinct tabs, one-layer navigation, point selection and restored focus.
  At head 8e152b4c3907506b759e8402f4cedf8ba9810774, dialogue workflow
  46321540825 and both Cloud asset streaming jobs in run 46321540823 passed.
  PR #153 is merged. Verify the combined main deployment, browser, phone and
  controller QA separately; no physical-device validation is claimed.
- PR #132: older Wardrobe layered layout and illustrated tile implementation;
  conflicts with main. Compare current main behavior and port only missing,
  tested changes, not the whole stale branch.
- Wardrobe W-03 through W-07: #90 -> #92 -> #94 -> #97 -> #101, stacked draft
  branches. Preserve docs/wardrobe-foundation-20261125 and each head. No
  wholesale merge of incomplete save migrations or unrigged garment intake.
  W-07 coat/jacket FBXs are private, unrigged, non-equippable fitting
  candidates. Reuse validated layer rules and existing fitted baseline;
  test pairwise stacks and physical phone before approvals.

## Development and UI rules

Keep current garage palette tokens (Pit Wall default, Navy also checked),
shared chamfered frame and angled header, no new canvas for each pane, live
character visible left and compact right inspector. One layer at a time;
Back/B returns one layer, restores focus. Profile is administrative,
Character owns Self growth, Body and Emotes, Wardrobe is apparel/outfits.
Use actual existing APIs and save IDs. Mobile landscape, 44px controls.
Preserve wardrobe garment layering, corset-over/under, boot/pants and sleeve
rules. Separate geometry, material and motion changes. Start from strongest
available donor instead of automating complex deformation from scratch.

For tactical work, wire server validation and team/match audience before real
messages; no hidden enemy locations, no exact sound-inferred coordinates.
Pings originate only from the map and commands reference existing authorized
pings. Maintain universal essential commands. Voice audition later with
verified model licenses; keep pending audio silent.

Verify with npm run test:dialogue, npm --prefix frontend run typecheck, the
targeted Node tests and supported staging build. Record commands, commit,
actual test outcomes, visual/device evidence and blockers. Keep PRs focused;
merge after checks pass and verify staging, never automatically promote live.

