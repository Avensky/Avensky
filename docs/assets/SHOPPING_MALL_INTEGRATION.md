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

The publication commit triggers the independent native workflow. Its exact
private readback and walking results remain pending until that workflow runs;
the earlier public native job established compilation/contracts only.

The source deployment's separate
[World asset delivery run 48935221864](https://github.com/Avensky/Avensky/actions/runs/48935221864)
reported 130 of 175 pre-existing models verified and 45 Three Cities
`Industrial-*`/`Infill-*` paths with `AccessDenied`. It contained no mall URLs.
This did not prevent staging publication and is separate from the complete mall
sender readback; the error alone does not prove whether those older objects are
missing or their reads are denied. No permissions were changed.

### Remaining activation order

1. Merge the focused verified-publication change after its public checks pass.
   Keep `ready:false`; the registered files do not by themselves enable the mall.
2. Inspect the resulting independent native private readback and actual controller
   replay. Correct real failures before activation.
3. Install the reviewed deployment helper through the authorized operator-host
   maintenance connection.
4. Establish trusted private fixture provisioning for the full staging-mode CI
   tests, then activate the descriptor in a focused verified change.
5. Verify the deployed revision, authenticated mall asset requests, actual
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
`FIX_INTERNAL_EDGES`; its exact private replay is the next decisive check.

Record CI, remote readback and staging evidence here as it becomes available.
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
