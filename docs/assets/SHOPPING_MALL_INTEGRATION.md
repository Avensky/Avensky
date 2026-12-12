# Shopping mall integration checkpoint

## Current state

The source implementation merged in [PR #584](https://github.com/Avensky/Avensky/pull/584)
at `e45d7609f8b2927031184fb9d32a121798908d43`. All eight PR workflows passed.
[Staging deployment 48935221879](https://github.com/Avensky/Avensky/actions/runs/48935221879)
published that exact revision at 2026-12-12 05:19:45 UTC and confirmed that the new
game image accepted WebSockets. This is deployed integration code; the mall
descriptor remains deliberately `ready:false` pending the activation prerequisites.
Private publication evidence is recorded below. This checkpoint does not establish
a playable deployed mall, renderer acceptance, multiplayer mall acceptance, or
physical-phone performance.

[PR #585](https://github.com/Avensky/Avensky/pull/585) subsequently registered the
fully verified private publication at `58a6d632d3babf38e2567cab67309f431c40a3a1`.
[Deployment 48936713622](https://github.com/Avensky/Avensky/actions/runs/48936713622)
published that revision at 2026-12-12 05:33:35 UTC. Its installed asset release
`e4dc66b25c86a32286c4ac34376ffbcab371aa818c5ec947ae0325dddded1807`
contains all 337 mall URLs with exact manifest hash/size parity. The game image
already matched, so existing sessions continued. The deployment's three gateway
probes covered existing entry models, not mall URLs; live mall requests remain
unverified.

[PR #587](https://github.com/Avensky/Avensky/pull/587) merged the separate public
integration-test server at `1004a315ac11494d3727ad5a6d5e9f28345ebf73` after all
five PR workflows passed. This preserves the existing authentication and driving
checks without giving PR jobs access to purchased geometry. The merged tree also
preserves the newer Loft and yacht-pier integrations.
[Deployment 48941799449](https://github.com/Avensky/Avensky/actions/runs/48941799449)
published that exact revision at 2026-12-12 06:38:41 UTC and confirmed WebSockets
on the new game image. Its sealed installed asset release
`fd5255e14f66a3b6641d6faa8ceac35ab08d1f2b1d6e7994ff6c4bf697357d9a`
retains all 337 mall URLs with exact manifest hash/size parity. This publication
still leaves `ready:false`; the operator-owned helper installation is unconfirmed.

The current production proof is
[native run 48941799464](https://github.com/Avensky/Avensky/actions/runs/48941799464)
at that merged revision: exact private readback, **18/18 mall movement checks,
3/3 planar controls, and 1/1 production authentication/session-transfer test with
zero skips**. The private collider was removed afterward. Artifact `16602858720`
contains only the two nonsecret native/readback reports; its 31,025-byte archive
has SHA-256 `b3679563572751678c5708940843d7501458baef69802aa8c4492bbaee117d3c`.
The session test establishes production startup and account/device transfer;
it does not walk networked players through the mall.

The owner authorized collider creation, integration, and continued work until the
mall is usable. A dedicated continuation task owns this scope. Before changing
anything, check the branch, PR, workflow runs, current checkpoint and any active
worker so a later run does not duplicate work already in progress.

## Source and preparation

The supplied `Shopping_Mall.glb` is a complete glTF 2.0 scene in metres with Y up.
Its SHA-256 is `271c2c3c57c57268ff562508c5a959ff55daf03f1b4aebe66d2d039adc8fa1f4`;
its original length is 427,537,596 bytes. It contains 4,512 mesh placements,
1,604 mesh definitions, 434 materials and 288 embedded images. The accompanying
sneaker and bicycle shop sources are preserved separately; they are outside this
mall activation step.

The prepared visual set contains 58 independently loadable GLBs and 278 shared
JPEGs, totaling 115,221,578 bytes (73.05% smaller than the source). Textures retain
their material channels with a maximum 1,024-pixel dimension. Meshopt compression,
repeated-mesh instancing and same-role joins reduce duplication. These are byte
and geometry measurements, not a measured frame-rate claim.

The authored footprint includes the outdoor apron: 280.003998 × 360 metres, with
vertical bounds −1.15 to 20.3 metres. The main interior is roughly 46 × 128 metres.
The ground floor is Y=0 and the upper galleries are Y=5.5. Preserve origin
`[0,0,0]`; apply the placed object's position, yaw and size only once.

## Collision behavior

Private collision has three role meshes: floor, walls and roof. The optimized
candidate contains 439,553 triangles and 257,066 vertices. Its finalized runtime
payload is 15,909,511 bytes. The exact revision is recorded in
`avenlab-server/src/assets/models/shopping-mall.json`.

- Floors, plaza surfaces, four walking ramps and fixture boxes remain exact.
- The upper atrium stays open; real bridges at Z=±20 remain supported.
- Sixteen north/south sliding entrance leaves are prepared open using measured
  ±1.464-metre X translations. The visual exporter uses the same offsets.
- Escalator treads have four continuous walking ramps. This provides walking
  access; powered escalator movement is not implemented.
- Lift doors and other unimplemented moving doors retain closed solid collision.
- 512 floor/plaza/ramp/fixture pieces are value-identical after optimization.
  Meshoptimizer reported a maximum 4.999993-mm simplification error, and measured
  bounds changed by at most 5 mm. This is not a Hausdorff-distance guarantee.

The original and optimized candidates each passed 57 real-geometry probes,
including entrance clearance, floor samples, gallery paths and atrium gaps.
The review route bypasses the information desk and uses X=±5.5 for the galleries
to clear planters. Actual controller replay and native-server evidence are
tracked separately below.

## Runtime and editor contract

The existing route is **World Editor → Build → Scene Kits → Shopping mall**.
The kit places one editable `prefab-shopping-mall-galleria` at native scale. It
does not fit the 280 × 360-metre site into the much smaller existing procedural
retail halls or replace an installed map.

Activation also requires a configured asset-release catalog containing every
mall chunk, texture and collider. Public builds without that catalog keep the
mall kit and copies unavailable and do not fetch or retry imported mall drafts.
An explicit complete local review catalog uses the same route; the generic
local-file fallback does not establish mall delivery. Selecting an available kit
loads collision lazily, and placement still waits for its verified bytes.

The browser verifies private collision length and SHA-256 before allowing mall
placement or testing. Cached/imported drafts receive the same guard. The server
accepts only the exact registered source/collision revision. Visual chunk
unloading never removes authoritative collision. Three mandatory shell sections
remain loaded; interior sections follow camera distance with hysteresis. Exact
registered image paths use the installed asset gateway and shared texture
ownership, so one departing room cannot dispose another room's image.

The ordinary regional road/café pilot remains a separate contract. This large
authored model is not added to that pilot's fixed payload budget.

## Reproduce preparation

Keep the source, all derived geometry, images, tickets and recipient private key
outside the public Git checkout. Only code, aggregate metadata and public
certificate belong in this repository. Commands use a private working directory
chosen by the operator:

```bash
python3 scripts/assets/prepare_shopping_mall.py --help
node scripts/assets/optimize_shopping_mall_collision.mjs /private/mall/collision /private/mall/collision-optimized
python3 scripts/assets/validate_shopping_mall.py /private/mall/collision-optimized --output /private/mall/collision-optimized/mall-collision-validation.json
node scripts/assets/prepare_shopping_mall_visuals.mjs /private/source/Shopping_Mall.glb /private/mall /private/mall/entrance-offsets.json
node scripts/assets/finalize_shopping_mall.mjs /private/mall /private/mall/collision-optimized/mall-placement-colliders.json
node frontend/scripts/build-shopping-mall-review.mjs --output /private/mall/review
python3 scripts/assets/shopping_mall_delivery.py validate /private/mall
```

The collision manifest records `doors[].openWorldDelta`; the visual preparation
input is `{ "openEntranceOffsets": { "exact leaf name": [dx,dy,dz] } }` for the 16
opened leaves. Rebinding collision changes the manifest digest; regenerate the
review export after every revision. The authoritative current counts and hashes
are in the committed descriptor, standalone delivery manifest, and private
`shopping-mall-release.json` receipt.

## Delivery and activation sequence

### Verified private publication

[Authorization run 48935221890](https://github.com/Avensky/Avensky/actions/runs/48935221890)
completed successfully for source `e45d7609f8b2927031184fb9d32a121798908d43`.
All 43 encrypted batches were received by the private export workspace. Eight
disjoint sender receipts establish full remote GET/readback for all **337 exact
objects, 131,131,089 bytes**: 58 visual GLBs, 278 images and one collider payload.
Every object's length and SHA-256 matched the committed manifest. No transfer
failed, and no commercial bytes, private keys or readable tickets entered GitHub.

The sanitized [publication receipt](shopping-mall-publication.json) binds the
complete object set, source commit, authorization run and hashes of the eight
sender receipts. The combiner rejected partial proof, required exact batch and
object coverage, matched the source metadata, and passed the committed native
publication validator before creating that record. The verified catalog is now
registered in `frontend/scripts/staging-private-asset-catalogs.json`; this registers
asset access and does not change the descriptor's `ready:false` activation gate.

The publication commit triggered the independent native workflow, which passed
its exact private readback and all 18 mall checks plus 3 planar controls. The
earlier public native job established compilation/contracts only; the completed
private evidence is recorded below.

The source deployment's separate
[World asset delivery run 48935221864](https://github.com/Avensky/Avensky/actions/runs/48935221864)
reported 130 of 175 pre-existing models verified and 45 Three Cities
`Industrial-*`/`Infill-*` paths with `AccessDenied`. It contained no mall URLs.
This did not prevent staging publication and is separate from the complete mall
sender readback; the error alone does not prove whether those older objects are
missing or their reads are denied. No permissions were changed.

### Remaining activation order

1. Install the reviewed deployment helper through the authorized operator-host
   maintenance connection.
2. Verify the public integration-server checks and the trusted-main private
   production checks, then activate the descriptor in a focused verified change.
3. Verify the deployed revision, authenticated mall asset requests, actual
   controller walking, two-client contacts and reconnect. Record phone/controller
   evidence separately. Add an approved shared-world parcel only after checking
   its measured road/frontage access against current world-core work.

The installed root-owned helper is an independent prerequisite. A repository
commit does not replace `/usr/local/lib/avensky/staging_game.py`. The narrow host
installation, using the reviewed main checkout, is:

```bash
sudo install -o root -g root -m 0755 /path/to/reviewed-main/deploy/frontend/staging_game.py /usr/local/lib/avensky/staging_game.py
```

The restricted release SSH key cannot perform this maintenance and must not be
expanded or repurposed. The new helper reuses the existing read-only object
reader, verifies the exact collider into `/data/staging/mall/<sha>.bin` before
stopping the current game, and preserves the prior revision for rollback. Keep
activation off until this installation is confirmed. See
[private delivery instructions](../../scripts/assets/README.md#shopping-mall-delivery-and-activation).

### Public integration tests and private production checks

Ordinary pull-request session and driving tests use the separately named
`avensky-public-fixture-server` binary. Its fixed public catalog contains three
original quads with a distinct source identity. It shares the production server's
startup, authentication, persistence and simulation code, including the unchanged
collision validator. The synthetic descriptor is active, so its own missing or
corrupt collision file still fails startup. The full existing session and driving
assertions remain enabled with `AVENLAB_ENV=staging`.

The fixture binary requires an explicit numeric loopback bind and collision path,
rejects CLI options, and identifies itself as a public test fixture. The optional
`public-integration-server` Cargo feature enables only this additional target.
It cannot select fixture data inside `avenlab-server`: that production entrypoint
always binds the committed private catalog, and Docker builds and copies only
the production binary. Process checks verify missing-file, corrupt-file, bind,
and production-versus-synthetic identity rejection before listeners start.

To run the public tests without purchased assets:

```bash
cargo build --locked --manifest-path avenlab-server/Cargo.toml --features public-integration-server --bin avenlab-server --bin avensky-public-fixture-server
AVENSKY_TEST_PRODUCTION_BIN="$PWD/avenlab-server/target/debug/avenlab-server" AVENSKY_TEST_FIXTURE_BIN="$PWD/avenlab-server/target/debug/avensky-public-fixture-server" node --test deploy/staging-access/public-fixture-catalog.test.mjs deploy/staging-access/public-fixture-server.test.mjs
AVENSKY_TEST_GAME_BIN="$PWD/avenlab-server/target/debug/avensky-public-fixture-server" AVENSKY_MALL_COLLISION_PATH="$PWD/avenlab-server/tests/fixtures/public-mall-colliders.json" node --test deploy/staging-access/session-handoff.test.mjs
```

These checks preserve authentication and existing-map driving coverage; they do
not validate the purchased mall's geometry or its performance. The trusted-main
native workflow separately verifies the exact published private object, replays
the real mall, and runs the session test with the ordinary production binary.
It keeps the existing main-only role, publishes only nonsecret reports, and
deletes the private fixture. No PR storage grant is needed for the public tests.
The operator-owned host helper installation and live mall acceptance remain
separate activation prerequisites.

The trusted-main workflow also contains a dedicated real-mall socket walk. It
reuses the exact private readback and generated review, saves and reopens the
layout through normal editor APIs, exits two cars on the supported apron, and
walks both entrances plus the full 31-waypoint upper-gallery round trip. Both
clients must observe grounded feet at the expected elevation on advancing ticks.
An upper-floor reconnect must preserve the world, map revision and walking
position while removing the old actor. Ordinary inputs use no jump, teleport or
replacement floor. Its separate `mall-network-walk.json` report contains hashes
and route observations only. Missing inputs and protocol failures fail the test;
they cannot become skipped success. Local itinerary and negative-input checks
passed, but the first trusted-main network execution remains pending at this
source checkpoint. Record its actual outcome before claiming networked mall
movement acceptance.

## Evidence and remaining checks

Passed during preparation: ten synthetic collision tests; 57 geometry probes on
each candidate; independent optimized/input parity; sixteen catalog, placement
and scene-kit tests; eight private-delivery tests; four visual-export dependency
tests; frontend typecheck and lint (zero errors); deployment helper tests. A
Docker-only rollback test was skipped because that runtime was unavailable.

All 58 actual GLBs decoded through NodeIO and MeshoptDecoder. All 278 registered
images passed exact length/hash and full CPU pixel decoding. This checked 949
mesh nodes, including 452 GPU-instanced nodes containing 3,274 instances, 10,607
accessors and 10,699,411 transformed vertex samples. Roles and preparation totals
matched. The largest decoded escape beyond recorded source bounds was 1.113 mm
from visual quantization. This is a decoding check, not rendered appearance.

The final private collider SHA-256 is
`508ceaed04251bd3718e7205018cfcd63c0924073d3bbb13b91a791b5c195202`.
Local Rapier JS 0.12 replay passed 16 of 18 checks. At identity/native scale, the
31-waypoint continuous route covered 224.37 metres through the entrances, ramp,
galleries and bridges, then returned outside without teleporting. Rail stops,
atrium falling and support transforms passed. Two rotated long-walk checks
stalled; independent two-triangle floor controls also stalled with that older
controller. Do not label the complete physics suite passed or change valid
floor geometry based only on this result. The server uses Rapier 0.22 and
`FIX_INTERNAL_EDGES`; its completed exact private replay is described below.

### Completed native verification

[Native run 48936713551](https://github.com/Avensky/Avensky/actions/runs/48936713551)
checked out publication revision `58a6d632d3babf38e2567cab67309f431c40a3a1`,
downloaded the exact collider with the existing narrowly scoped read-only role,
and independently verified all 15,909,511 bytes and the registered SHA-256. The
replay passed **18/18 mall checks and 3/3 independent two-triangle floor controls**.
The native test itself completed in 1.37 seconds; its walking simulation proceeds
at 60 Hz, not wall-clock real time.

Six checks passed for each placement: the continuous south entry/ascent/gallery/
bridge/descent/exit route; the north entry; east and west glass-rail stops; falling
through the atrium to the authored ground floor; and support alignment. Placements
were the original transform, translation `[123.5,3.25,-211.75]` with yaw 37 degrees,
and that transform with nonuniform scale `[1.08,1.03,0.96]`. The native-scale
31-waypoint route covered 224.36 m over 93.18 simulated seconds. It used no jumps,
upward input, route teleports, replacement floor boxes or geometry changes.

This resolves the older JS controller's floor-stall concern for the tested routes
and transforms. It does not instantiate Hub/network state, vehicle transitions,
map streaming, rendered visuals, or multiplayer sessions. No physical-device or
live mall traversal acceptance is claimed.

Artifact `mall-native-verification-48936713551-1` (ID `16601260896`) contains only
`mall-object-readback.json` and `mall-native-replay.json`. Its archive is 31,029
bytes with SHA-256
`2429d8faa2ea9ffb0f3770fc8bcab1287a1cd4e138361ed4f7749266a706b9a7`.
Both files were recovered and the archive identity/member list verified. The
workflow removed its temporary private collider after replay; the commercial
geometry was never placed in a GitHub artifact.

Keep later activation, gateway and live traversal evidence pinned to its actual
deployed revision and tested placement.
Rust/Cargo and a working browser binary were not available in the preparation
workspace. The attempted official browser download was denied by the network,
and the cloud browser could not access the local preview. No renderer screenshot
or browser success is claimed from those attempts.

Before `ready:true`, provision the exact private collider for native staging-mode
CI. Both `deploy/staging-access/session-handoff.test.mjs` and the shared
`driver-fixture.mjs` inherit `AVENSKY_MALL_COLLISION_PATH` and start the actual
server with `AVENLAB_ENV=staging`. This also affects environment-isolation's
tech-yard/rail checks, World Builder server checks and mountain-drive checks.
Changing their environment to `test` would disable the staging session gate and
remove the behavior under test. Preserve the real startup/rollback guarantee.

The existing trusted-main native workflow can provide the exact collider using
its read-only, one-object policy after compilation, then execute the unchanged
tests without AWS credentials in their environment and delete the file afterward.
The ordinary PR workflows are untrusted, contents-read-only jobs. Their full
pre-merge tests therefore need an approved trusted candidate execution lane before
activation; do not grant private fixture access to arbitrary PR code or skip the
tests to flip the flag. No new credentials, IAM changes or test bypasses were made.

## Shared-world placement proposal

Scene Kit availability does not automatically place the mall in the shared world.
A measured, unreserved candidate south of Palm Avenue in `binational_practice`
uses position `[720,2.5,2030]`, yaw `0`, and native size
`[280.003998,21.45,360]`. Its horizontal footprint is
X `579.998..860.002`, Z `1860..2220`. Do not apply the regional frame's 0.125
horizontal geographic scale to the building.

Bounds checks with 4 m clearance found no non-terrain overlap on main
`ef3fd840eaedbaced6f67948cb6372557848a7f9` or World Core PR #520 head
`160cff9bd59b09d1f431bb28122f1b9929976952`; 121 terrain samples were dry and
supported. The terrain range is Y `0.496927..2.390550`. These are source checks,
not a reserved parcel, rendered approval, or a native replay at this placement.

The north walking approach is `[724,2.5,1960]`; the road-facing apron edge is
`[724,2.455,1860]`. PR #520's Palm Avenue sidewalk ends about 23.68 m away, and
the current terrain is about 1.24 m below that apron edge. A supported approach
and perimeter treatment are required before installation. Preserve the corridor's
existing road, transit, bay and spawn IDs.

The source map has 2,046 objects and 1,046,397 serialized bytes against limits of
2,048 objects and 1,046,528 bytes. Inserting the mall Scene Kit alone produces
1,046,996 bytes, before adding its approach. PR #520 already uses 2,047 objects
and owns this corridor. Resolve regional packaging with World Core on the accepted
source before adding a named mall placement; do not overwrite that draft from the
older main generator. No installed world was modified by this preparation.
