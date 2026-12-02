# AVENSKY TECH Yard — Uri's first job

The shared starter business is **AVENSKY TECH Yard**. Uri, the creator's male
in-world persona, runs the technology and delivery side. The first yard groups
three adjacent bays around one public forecourt: **01 Mechanics**, **02 Bodyshop**,
and **03 Starter Bay**, under the **AVENSKY TECH** sign. This establishes the working business lot before adding
more warehouses, tenants, fuel stops or another city.

The sign-in/roster/menu still use the same authored `garage_special.glb` and
`LiveGarage`. Their personal furniture layout stays with the account. Passing
the shutter admits the player to the official shared `harbor_gate` world and its
public Tech Yard. The yard, Uri, other arriving drivers and ordinary quest
conversations share that room. Adding a bay does not create another private
copy of the starter neighborhood.

## Play the opening

1. Select a character and road vehicle in the existing garage, then use **Enter
   World**. **Drive** remains the manual way to leave the same garage for the
   same admitted free-drive room.
2. Stop on clear ground in the Tech Yard and get out using **F**, controller
   **Y**, or the touch action. Approach **Uri** at the AVENSKY TECH work area.
3. Talk and accept the keys. Uri gives the selected shop demonstrator to the
   character for the delivery run. The server records which vehicle was lent;
   the confirmed handoff drives the short key-toss presentation and subtitles.
4. Visit **Inez** and accept **First Delivery**. Collect the shared quay shipment,
   then return to Inez for the existing **500 AVB** reward.

Uri's job is the new way into the existing delivery pilot. It does not mark the
rookie race complete or grant a vehicle title. A shop loan, a garage preference
and the future one-time owned starter entitlement are separate concepts. The
alpha vehicle catalog remains available; this increment does not introduce a
vehicle shop or restrict existing match kits.

The delivery checks the recorded borrowed model. If a player leaves for a match
or chooses another road car, the loan remains saved; select the recorded car
again to continue that job. A garage favorite and the 3v3 role kit are not
silently changed by the work contract.

Careers that already accepted or completed Inez's delivery retain their stage,
cargo recovery rules, reward receipt and AvenBits. They do not have to replay a new
prerequisite. A completed Inez receipt finishes the loan's work; there is no
second payout or compulsory return quest.

An older saved Harbor layout without a valid Uri marker keeps its original
Inez entry point. It does not ask the player to find an NPC absent from that
installed map revision.

The delivery pays **AvenBits (AVB)**, the game's Bitcoin-inspired currency.
Existing balances and reward receipts retain their amounts at a 1:1 rename;
the compatible serialized `cash` fields continue to carry that balance. Match
Credits keep their existing role and amounts. See [the AvenBits economy](STORY_PROGRESSION.md#everyday-avenbits-and-existing-credits)
for progression values and [future store bundles](STORY_PROGRESSION.md#future-avenbits-store-bundles)
for the planned purchase flow. Bundles are not part of this playable job.

## Entry and physical clearance

The reported Enter World error named
`/models/harbor-generated/dock-facades.glb`. That facade bake is optional in the
staging asset manifest. The arrival preloader now checks the published asset
list before warming it, and the building renderer uses its authored fallback
when it is absent. The installed map, room admission and actual spawn
acknowledgement remain required. Optional scenery must never own admission.

Both entry paths target the server-designated official Harbor, with free-drive
mode. Harbor Gate reuses the Harbor Canal district, which explains the family
resemblance to the CTF map; it is a distinct free-drive room and map variant.

Garage clearance must agree with the visible wall and shutters. Test the
rotated car against the actual finite wall segments and doorposts, rather than
requiring its entire world-axis bounding width to fit through the opening while
any part of the car touches the wall. Keep each vehicle's measured footprint.
Test a normal coupe and the wide pickup, forward and reverse, while keeping
closed shutters, doorposts and furniture solid.

The shared yard uses authored arrival locations and server-owned occupancy.
An arrival requires a clear chassis and supported wheels. A full arrival area
must give a recoverable wait/retry instead of overlapping cars or spawning a
driver inside a wall. Do not change CTF team allocation to fix public arrivals.

## Uri authority and presentation

Uri extends the same social request connection, character progression and
persistent database as First Delivery. His public interaction uses
`uri_get`, `uri_talk`, `uri_accept` and `uri_cancel`; replies include `uri`, and
the personalized social view includes the same confirmed state. The stable
quest ID is `borrowed_keys.uri`; the loan key is
`borrowed_keys.uri.shop_demonstrator`.

| State | Meaning |
| --- | --- |
| `meet` | This career can meet Uri and accept the first delivery loan |
| `loaned` | The accepted loan records the lender, vehicle and issue time; visit Inez |
| `finished` | The existing Inez receipt proves that the job is complete |
| `legacy` | Existing delivery progress remains valid without a new prerequisite |

Actions bind to the admitted world and full map revision. The server checks
the actual grounded walker, reach and line of sight. Uri has one bounded
conversation at a time, with cancellation, departure and disconnect recovery.
Personal progress is not public NPC ownership.

The loan record identifies **Uri** as lender and `shop_demonstrator` as its
provenance. Accepting twice cannot create a second loan, repeat the shared
handoff or grant money. The visual keys are an effect of the committed action;
clicking a local animation cannot authorize a loan or complete Inez's job.
The short shared handoff gives nearby clients the same action. Subtitles and
ordinary controls remain usable if audio is muted or unavailable, and reduced
motion must not change quest authority.

Five original voice takes are bundled for the offer, keys, reminder, completed
job and returning legacy career. Their text is in
[the Uri dialogue catalog](../packages/dialogue-catalog/uri-prologue.v1.json);
[voice provenance](../packages/dialogue-catalog/uri-voice-provenance.v1.json)
records the pinned Kokoro model, stock male blend, output hashes and durations.
[The generation script](../scripts/generate-uri-voice.py) reproduces the takes
from separately installed model files. Model/runtime downloads do not belong
in the public game repository.

Uri's first detailed character uses the privately supplied Dorian model and
fitted work clothing. The installed staging release selects it only for Uri;
the supported lightweight male avatar remains the loading/unavailable fallback.
The new rig has authored idle, talking and key-toss clips, while the existing
NPC identity, anchor, voice and saved quest records stay in place. See the
[character contract, provenance and verification limits](assets/URI_DORIAN_CHARACTER.md).
It remains an editable creator persona, not a reconstructed likeness. Recorded
dialogue must use original lines and a documented synthetic voice or an
explicitly supplied performance; do not claim a clone of the creator's voice.

## Build the next quest with the world builder

Keep the Tech Yard, its signs, approach lanes, walking area, arrival anchors and
Uri's marker in the installed map source. Move them as ordinary placements,
then rebuild collision, approach preview, navigation and the installed catalog
together. Preserve the existing Inez anchors and circuit route. Follow
[First Delivery](FIRST_DELIVERY.md) and [the quest pipeline](QUEST_PIPELINE.md)
for the distinction between an editor test room and the rewarded official map.

| Authored ID | Purpose |
| --- | --- |
| `tech-yard-bay-1` through `tech-yard-bay-3` | Interior parking/work spaces corresponding to the three visible shutters |
| `tech-yard-exit-1` through `tech-yard-exit-3` | Primary shared arrival positions outside those shutters |
| `quest-uri` | Uri's server-resolved position and facing direction |
| `tech-yard-uri-approach` | Clear customer position for walking, conversation and the keys handoff |
| `quest-inez` and `quest-inez-shipment` | Existing delivery destination and finite shared pickup; preserve both IDs |

The source is [the Tech Yard generator](../frontend/src/worldBuilder/generation/harborTechYard.ts),
called by [the Harbor builder](../scripts/build-harbor-gate.mjs). The customer
drive and return connect to the existing pit lane. Rebuild through the same
Harbor, World Builder catalog and driving-map scripts as First Delivery; do not
patch only the preview JSON or a live map's collision file.

For each next quest, author a compact environment need before enlarging the
district: a loading stop, safe walking approach, driveable return, NPC anchor,
camera view and public availability rule. Prove those with the actual vehicle
and a second player. Use that concrete task to improve phone editing and shot
composition; the editor's camera never becomes a gameplay requirement.

Future business-lot work can add a staffed mechanical bay, paint and bodywork,
a fuel stop with service, warehouse deliveries and named friends as tenants.
Those services require their own validated transactions and schedules. The
three signs alone do not implement repairs, purchases or autonomous workers.

## Story continuity

This prologue gives the reluctant hero a first employer and a reason to care
about the neighborhood. Uri takes a practical chance on an unknown driver;
Inez sees whether that trust was deserved. Nico's later rookie-race opportunity
still leads to the first owned car in [Borrowed Keys](STORY_PROGRESSION.md).
The base-game loyalty, relationship and rescue arc remains intact. New cities
extend that same career after the vanilla story rather than replacing its
opening or resetting possessions.

## Verification boundary

The focused implementation was checked with these separate gates:

| Gate | Observed result |
| --- | --- |
| Frontend integration | 68 tests passed across garage preload/admission/boarding/departure/clearance, map/lane integrity, Inez and Uri state/input, targeting and session recovery |
| AvenBits follow-up | 19 focused quest/UI tests passed after the rename; an existing `cash: 12500` payload renders as 12,500 AVB, with the same stored amount and no dollar/Cash label in the current offer, reward or completion notice |
| Native quests and physics | 19 focused quest tests passed, covering the existing Inez job, Uri's authority/persistence and the native yard; five yard, one Harbor admission and two walker checks passed again against the final paving bundle |
| Two live protocol clients | Two independently signed-in accounts entered the same native server room, spawned a Sierra and BRZ without overlap, physically walked to Uri, observed NPC contention and the same committed handoff; retry preserved one loan and neither career received a currency grant (the balance was then labelled Cash) |
| Generated maps | Harbor, driving-map and highway-lane freshness checks passed |
| Build | TypeScript and the staging frontend build passed |
| Browser presentation | Actual components inspected at 390×844, 844×390, 320×568 and 1440×900; dialogue, objectives and touch controls fit without overlap or clipped buttons |
| Yard geometry | Actual generated placements inspected from front and oblique cameras; signs and openings align, and coincident paving surfaces were corrected |

The regression commands are maintained in
[the environment isolation workflow](../.github/workflows/environment-isolation.yml).
The real two-client test is
[`deploy/staging-access/tech-yard.test.mjs`](../deploy/staging-access/tech-yard.test.mjs),
run with `AVENSKY_TEST_GAME_BIN` pointing to the binary built with
`cargo build --locked --manifest-path avenlab-server/Cargo.toml`.
It uses actual account admission, WebSockets and grounded walking, without
test-only teleports or locally invented quest acknowledgements.

The build commands were `npm --prefix frontend run typecheck` and
`NODE_OPTIONS=--max-old-space-size=2048 VITE_DEPLOY_ENV=staging VITE_RUST_WS_URL=wss://api-staging.avensky.com/ws/ VITE_PLAYER_ONBOARDING=1 npm --prefix frontend run build -- --mode staging`.
The native quest gate was
`cargo test --locked --manifest-path avenlab-server/Cargo.toml server::tests::quests`.

Browser screenshots used a controlled presentation fixture and authored context
geometry where detailed local art was unavailable. They verify rendering and
touch layout, separately from the live protocol test. They are not a physical
phone, a signed-in staging session, a full-world performance measurement or
human approval of the generated voice performance. Those reviews remain open.
The full unrelated native suite is not claimed green by these focused gates.
