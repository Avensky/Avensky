# River and scenic lighting pass

This milestone improves the editable River Valley generator and the shared
lighting used by the existing coastal pilot. It does not install a new shared
world, replace a saved valley automatically, or activate commercial River
Mountains models.

## Review in the game

Open **World Editor → Generate → River Valley**. A newly created valley uses
the improved scenery. In an existing valley, use **Review valley**, inspect the
preview, then **Apply changes**. Modified, locked or removed generated pieces
remain protected. **Save as new project** provides an independent alternative.

Use **Balanced** or **Original** graphics for the lens flare. Enable the existing
Shadows setting to see the bounded nearby tree and terrain shadows. Fast quality,
low detail, reduced motion, night and submersion suppress the lens effect. These
choices do not remove the actual sunlight or sun disc.

## River changes

- New valleys use the existing `excavated-water` inland surface at a fixed
  physical datum. They no longer receive the ocean swell used by
  `coastal-water-visual`.
- Flow frames are derived from the realized river strips. Animated normals
  follow the bends, with quiet pools, localized riffles and shallow margins.
  Frames and distances agree at strip joins, after editor selection and when
  only a resident subset renders.
- Banks have additional shallow samples, irregular shore edges, wet stone and
  sandy pockets. Small boulders and broadleaf trees sit on the actual bank
  triangles. Their crowns are excluded from the graded bridge slabs.
- The original road alignment, road shelf, bridge, mountain planting, lane IDs
  and spawn IDs remain unchanged for an otherwise identical recipe.
- The optional `scenery: 2` recipe marker selects the new generation. Its absence
  reproduces the old layout exactly, allowing review to compare against the
  correct old baseline before applying changes. The server consumes the existing
  realized object format; no server save-schema migration is required.

The water animation changes surface appearance, not fluid physics. It does not
add a current force to boats or swimmers, or planar reflections of trees and
cliffs. The active scenery is still generated from the existing source-owned
shapes and materials.

## Lighting changes

`worldSun` provides one normalized sun direction to the directional light,
visible sky disc, clearing effects, coastal-water glint and flare. Local cloud
cover changes visibility and warmth without moving the sun. The static
environment texture supplies broad skylight without a second fixed sun hotspot.

The existing western golden-hour cycle now also applies to the verified coastal
pilot, its editable copy and authored River Valley drafts. River recognition
also uses the retained road, channel and terrain identities after live server
admission removes the editor-only recipe. Ordinary road tests
and other coastal districts retain their previous clock behavior. Near-camera
shadow following uses the existing 512/1024-pixel budget and the saved Shadows
setting. Golden hour modestly warms the key light and balances the fill.

The world flare has one soft halo and two faint ghosts. The installed Three
Lensflare addon samples a 16 × 16 depth region after opaque scenery, including
alpha-tested leaves. A single solar-ray sample through the existing cloud tile
also attenuates it behind shader-only clouds. Secondary cameras compute their
own sun position and viewport. No full-scene reflection capture or screen-wide
bloom pass is added. Effect setup and teardown own their resources, including
React StrictMode effect replay.

`world-sun-flare.userData.sunFlare` exposes serializable strength, cloud
transmission, direction, camera and disposal state for capture diagnostics.
`rendered` means the addon was submitted; depth occlusion can still suppress its
pixels. Thin cloud boundaries may differ slightly between the CPU bilinear
sample and the GPU's mip-filtered tile.

## Reproduce the checks and captures

The focused river checks cover an actual saved pre-change draft, export and
browser-storage round trips, protected edits, terrain seams, road support,
physical water height, and downstream coordinates. The lighting checks exercise
actual GPU depth and alpha testing, secondary-camera state, offscreen
suppression, repeated resource disposal and cloud transmission against the
production sky shader.

```sh
cd frontend
CHROME_BIN=/path/to/chrome node --test \
  tests/river-*.test.mjs tests/inland-water.test.mjs \
  tests/terrain-surface.test.mjs tests/coastal-water-view.test.mjs \
  tests/sunlight.test.mjs tests/sun-flare-gl.test.mjs \
  tests/world-sky-lighting.test.mjs tests/weather-field-gl.test.mjs
```

The capture harness renders the actual `AuthoredWorld` and `WorldAtmosphere`,
records the source/bundle identity, fixed cameras and clocks, renderer counts,
water samples and real scene teardown. It captures six views and optionally a
short moving bank view. `--source-root` applies identical cameras to an earlier
checkout for a comparison. The movie uses 15 frames per second with matching
simulation steps; it is a camera inspection, not a vehicle replay.

```sh
CHROME_BIN=/path/to/chrome node scripts/capture-river-lighting.mjs \
  --output /tmp/river-lighting-review --frames 90

CHROME_BIN=/path/to/chrome REGIONAL_MODEL_SOURCE_ROOT=/private/verified-models \
  node scripts/capture-regional-coastal.mjs \
  --output /tmp/coastal-lighting-review --time 1200 --shadows
```

The coastal harness retains the sealed source fingerprint, two exact verified
model dependencies, habitat-owner unload checks and decoded-resource teardown.
Its new lighting options preserve the existing default capture mode. Software
WebGL evidence establishes visual behavior and resource ownership, not physical
phone frame times. Shared driving and device-performance acceptance remain
separate from these fixed-camera captures.

## Owned asset recovery and remaining scenery

The earlier River source inventory and intake route have been recovered. Follow
[River Mountains source recovery](assets/RIVER_MOUNTAINS_SOURCE.md) to verify
the existing archive before scheduling another transfer. A source inventory,
successful full storage readback, prepared derivatives and runtime activation
are distinct states. This milestone does not claim the paid River scene is
already active.

The broader scenic route still needs the selected commercial vegetation,
denser tree sections on both sides of the mountain road, selected overhead
canopies, and a fitted short two-way tunnel candidate on the main road. Preserve
the low coastal road, exposed cliffs, sandy coves and connected stops, inland
hills and marsh during that integration. A specialty giant-sequoia grove remains
optional; another general forest pack is not a prerequisite.
