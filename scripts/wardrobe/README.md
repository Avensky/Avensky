# Court Doubles front drape

These authoring recipes apply to one reviewed private Tennis Dress revision on
the Vesper rig. The model, embedded textures and intermediate exports stay
outside this public repository. Each recipe rejects unexpected input hashes
and verifies its complete output hash. The rebuild and walk bake require NumPy.

## Shape and movement

The earlier front flattening reduced the separation between the skirt's fold
peaks and valleys. Its fabric shader also suppressed front texture and normal
detail. Restoring those details alone brought back the broad forward swell
below the waistband.

The revised fit separates that broad shape from the folds:

1. `restore_tennis_ruffles.py` restores the original front positions and normals
   inside the accepted sleeve revision. All other bytes, including the improved
   sleeve binding and contact corrections, remain unchanged.
2. `rebuild_tennis_front_drape.py` subtracts a smooth upper-front envelope. Each
   overlapping layer at the same horizontal position and height receives the
   same depth shift. Horizontal positions, heights and fold separation remain
   intact. The original normals follow the deformation's inverse transpose.
   Relative `Seated` morph deltas compensate for the base change, preserving
   the ruffled seated shape produced by step 1.
3. `bake_tennis_walk_drape.py` smooths the *authoring target* for leg influence
   across the front panel, then expresses the difference through the existing
   73 walking correction samples. It leaves the model's actual skin weights,
   all existing corrections, standing samples and seated samples unchanged.
   The lower outer correction tapers to retain thigh clearance.

The runtime fabric patch in `tennisFabric.ts` now applies the weave repair to
the sleeves. The front uses its authored texture and normal detail, while the
existing piece and outfit dye controls remain in place.

This does not add a cloth solver, an extra skirt shell, another draw part or a
new runtime correction format. Walking corrections apply to `walk-casual`;
other emotes that select the standing library retain their existing leg
deformation. This recipe does not repair unrelated skirt/corset combinations.

## Reproduce the private export

Use the original dress, the accepted flattened dress and its matched Vesper
actor. Keep each input and output at a distinct private path. The script
constants identify the exact reviewed revisions; there is no force option for
unreviewed models.

```sh
python3 scripts/wardrobe/restore_tennis_ruffles.py \
  --original /private/original/tennis-dress.glb \
  --current /private/accepted/tennis-dress.glb \
  --output /private/restored/tennis-dress.glb
python3 scripts/wardrobe/rebuild_tennis_front_drape.py \
  --dress /private/restored/tennis-dress.glb \
  --output /private/foundation/tennis-dress.glb
python3 scripts/wardrobe/bake_tennis_walk_drape.py \
  --dress /private/foundation/tennis-dress.glb \
  --actor /private/vesper/actor.glb \
  --output /private/final/tennis-dress.glb
python3 -m unittest discover -s scripts/wardrobe -p 'test_*.py'
```

Each export writes a receipt alongside the model. Publish only the final
walking-baked dress using the existing
[private wardrobe publisher](../assets/README.md#publish-the-next-pack), with
`--only local-tennis-dress`. Verify both private object readbacks before
promoting its hash and size in `frontend/scripts/staging-fitted-assets.json`.
The intermediate exports are for authoring, not activation.


## Reviewed result and checks

The final dress is `55e67238bd008e92cd25972bcf4283716eb718d2d6838a1b93e51978d284b0a2`
(12,611,480 bytes). Both the private digest key and
`dresses/tennis-dress--55e67238bd00.glb` passed full readback verification before
runtime promotion. The old `ed08efc2…` runtime object remains available for
rollback.

The rebuilt envelope changes 167 front vertices by at most 14.0617 mm. The
original overlap layers keep their ordering in the sampled cross sections;
there are no affected triangle flips. The fresh walk bake adds 17,933 per-sample
moves, with a maximum move of 9.0267 mm, and preserves every earlier move.

On the same rebuilt foundation, the maximum sampled front edge-stretch ratio
falls from 1.853 to 1.271 across the 73 walking poses. The 216 intermediate poses
show the same improvement. Actual runtime nearest-two selection produced no
sampled front penetration deeper than 1 mm across 103,431 in-range triangle-center
checks. A bounded BVH nearest query must also check the returned distance: an
outside-radius candidate initially produced one false contact flag. An
unrestricted nearest query, triangle intersections and eight ray-parity checks
confirmed that point was outside the body with 40.779 mm nearest clearance.

Seated samples 0, 34, 68 and 77 preserve the *restored ruffled* geometry to float
precision after the envelope change. They are not geometrically identical to
the earlier flattened staging dress. Contact-normal rotation before morphing
causes a small rendered lighting difference in sample 68; exact seated lighting
parity is not claimed. Existing seated coverage and fold-edge issues still need
separate review. Upper-body geometry and normals remain unchanged.

Blue and rose dyes are distinct; piece and outfit controls produce identical
colors, and restoring Original restores the original appearance. The four
focused wardrobe checks cover saved Vesper tennis choices, donor resolution,
desktop/mobile dress preparation and keeping the last complete outfit while a
new selection loads.

Executed source checks:

```sh
python3 -m unittest discover -s scripts/wardrobe -p 'test_*.py'
python3 -m unittest discover -s scripts/assets -p 'test_wardrobe_delivery.py'
npm --prefix frontend run typecheck
# From frontend/:
node --test tests/game-boundary.test.mjs tests/menu-routing.test.mjs tests/pose-pack-import.test.mjs tests/tennis-contact-normals.test.mjs
node --test --test-name-pattern='saved Vesper tennis|staging opens a dress|wardrobe resolver|last complete outfit' tests/wardrobe-preview.test.mjs
# From the repository root:
VITE_DEPLOY_ENV=staging VITE_RUST_WS_URL=wss://api-staging.avensky.com/ws/ VITE_PLAYER_ONBOARDING=1 npm --prefix frontend run build -- --mode staging
```

The authoring suite passed 14 tests, the delivery suite 11, the game/menu/pose
and normal suite 11, and the focused wardrobe suite four. See the
[measurement receipt](../../docs/assets/evidence/tennis-front-drape.json) for
asset provenance, motion ratios, timing, seated limitations and the container
configuration. The headless rendering and CPU timings do not establish
physical-phone performance or broader alpha approval.
