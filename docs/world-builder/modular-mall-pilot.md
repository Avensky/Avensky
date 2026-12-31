# Modular mall: first working-door preparation

The regional mall roadmap starts with the existing Plaza Bonita-inspired mall.
Keep its 16 furnished shops and four equipped food units, fit out the 26 remaining
shells, and retain GW07 as the sole rotating operating makers shop. The first
fixed tenant is GE02, a stationery and art shop. A usable entrance comes before
repeating the module or adding more shopping districts.

## Current delivery

PR #619 corrected the obsolete 2,048-object check in parking attachment to use
the existing shared layout limit. All four PR workflows passed; it merged as
`0a9a069f62b7a58fc085fb07a055dc892b26fc31`. The matching staging run
[`49187175991`](https://github.com/Avensky/Avensky/actions/runs/49187175991)
published that revision. This changes the placement guard, not the authored
world, global object/shape limits or mall door behavior.

The first GE02 deliverable is a private geometry candidate and reproducible
preparation recipe. It is not registered as a live asset. The original whole
mall remains unchanged and registered. The separate eight-metre modular
prototype still has its own unresolved native walking gate.

## Why the named door did not work

The prepared GE02 node named `Empty_GE02_Door_Leaf` contains only its metal
handle. The actual panel was merged into the storefront's hoarding primitive;
the printed hoarding also crosses the opening. Animating that node by name would
move the handle while leaving a visible and physical barrier behind it.

Preparation must recover the complete panel and handle, split the matching
print, and remove the same leaf from static collision. Retain the frame, walls
and floor. Bind every selector to the exact private source revision, preserve
the source files, and reject a changed source instead of silently selecting
different triangles.

The measured source hinge is approximately `[8.09, 0, 47.157]` metres, with a
vertical +Y axis. A -90-degree candidate swing opens toward the shop's +X side.
The frame opening is about 0.90 m wide and 2.10 m high. These are source-asset
measurements, not a survey of the real shopping center. The generated manifest
retains exact values and independent static/leaf hashes.

## Reproduce the private candidate

Use the exact prepared mall source on the private export host, with the existing
frontend dependencies installed. The decoder verifies the original GE02 chunk
and its texture identities before writing the decoded copy. The Python recipe
requires NumPy and verifies its source bindings before selecting the panel.
Both output directories must be fresh; keep them outside the source directories
and outside this public repository.

```sh
node scripts/assets/decode_shopping_mall_door.mjs \
  --prepared /private/mall-prepared \
  --output /private/ge02-decoded \
  --node-modules-owner frontend
python3 scripts/assets/prepare_shopping_mall_door.py \
  --prepared /private/mall-prepared \
  --decoded /private/ge02-decoded \
  --output /private/ge02-door-candidate
```

The outputs include separate static and hinged-leaf GLBs, a hinge-local leaf
collider, the whole mall collision with only that leaf removed, exact closed/open
review poses, preservation checks and a manifest. These contain commercial
derivatives and remain private. The source repository contains only the recipe,
synthetic tests, requirements, workflow and this guide.

The review GLBs deliberately embed the original images to make inspection
self-contained. They are not optimized streaming assets. Restore the existing
shared-texture delivery pattern and measure the runtime payload before activation.

Run the focused public checks with:

```sh
python3 -m pip install -r scripts/assets/mall-door-requirements.txt
python3 -m unittest discover -s scripts/assets/tests -p test_prepare_shopping_mall_door.py -v
node --check scripts/assets/decode_shopping_mall_door.mjs
```

## Native integration remains the next gate

Use one separately identified pilot owner and stable door ID
`sd-plaza-bonita/GE02/entry-01`. The current mall placement source hash binds the
mandatory shell; it does not uniquely identify a changed GE02 chunk. Bind the
new static collision, moving leaf, art and content revision together before
admitting the candidate. Do not silently apply it to existing mall saves.

The existing drawbridge supplies the appropriate narrow runtime pattern:

- `world/authored_layout.rs` and `physics.rs` create and move a kinematic body
  before the physics step. A closed door and an open door both retain collision
  at the actual pose; opening must not disable the surrounding walls.
- `server.rs` resolves the authenticated player's room. `Hub::validate_reach`
  supplies authoritative walking reach, ground and obstruction checks. A door
  command requests a desired open/closed state so duplicate input is idempotent.
- `state.rs` and `snapshot_wire.rs` carry complete motion state. Both full and
  compact client decoders must restore it, and the renderer changes only the
  instance's cloned leaf, never a shared cached source mesh.
- Check the moving leaf against actual solid geometry and every room walker's
  capsule. Walkers are logical Hub actors, so a Rapier world query alone will
  miss another player occupying the doorway.

Required native evidence is closed-block/open-pass in both directions, two
clients observing identical motion, obstructed-close protection, wrong
room/revision and remote-reach rejection, duplicate requests, reconnect during
motion and while open, and translated/rotated placement. The live room's state
and durable restart persistence are distinct checks.

The near-cap regional collision budget still needs a current native measurement
before activation or additional fit-out. Source geometry checks and offline
stills do not count as native collision, multiplayer or physical-phone evidence.

## Remaining mall program

After GE02 works in the native runtime, fit out its fixed tenant and apply the
same proven entrance handling to GW03/UW03 and the other public units. Then
accept modular repeats, ends, corners and entrances; connect landscaped plazas,
existing buildings and parking; prove upper mall access and the first basement;
add entertainment and mixed-use tower cores. Regional centers must coexist in
the single San Diego–Baja world before their completion is accepted.
