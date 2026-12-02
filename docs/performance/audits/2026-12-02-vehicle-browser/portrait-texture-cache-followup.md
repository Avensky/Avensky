# Portrait, texture, and cache follow-up

Read-only source and local asset inspection on 2026-12-02. The inspected source
began at `e04207322ddfd4366df2130dca39fd404b4b4eec` and was rebased to
`1a68a2f3278119a99e6b0fdb50d7e9b17711f97b` on main
`0e920883adbffb87553ac01c5e2322ae747af810`; the relevant inspected files did not
change. This audit does not measure runtime heap growth, physical-device FPS,
network timing, or a signed-in staging session. No production code or asset was
modified for this inspection.

## Findings

### The inspected browse exteriors avoid image decoding

The BRZ and AE86 **medium and near** GLBs have no image or texture records. They
use geometry and material/vertex colors. This removes vehicle-image decoding
from these two cars' exterior-loading path, while the authored room, driver,
reference portraits, and other scene resources remain separate costs.

The full BRZ contains 24 image records, but they are **12 WebP/fallback pairs**.
The installed Three `EXT_texture_webp` loader selects the WebP source, so adding
all 24 decoded images would double-count this budget. The file contains
1,326,276 bytes of encoded images including fallbacks, or about 7.3% of its
18,193,436-byte GLB. Its largest image is 1024 × 512. The full AE86 has one
1 × 1 WebP despite its much higher triangle count. These inspected models do not
support an explanation that large portrait files or oversized vehicle textures
alone cause the opening delay.

| Model/tier | GLB bytes | Image records | Selected distinct image sources | Selected encoded image bytes | Calculated RGBA8 base bytes | Calculated RGBA8 bytes with all mip levels |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| BRZ full | 18,193,436 | 24 | 12 | 278,406 | 7,865,344 | 10,487,160 |
| BRZ medium | 143,452 | 0 | 0 | 0 | 0 | 0 |
| BRZ near | 586,208 | 0 | 0 | 0 | 0 | 0 |
| AE86 full | 2,622,332 | 1 | 1 | 44 | 4 | 4 |
| AE86 medium | 193,364 | 0 | 0 | 0 | 0 | 0 |
| AE86 near | 573,172 | 0 | 0 | 0 | 0 | 0 |

The RGBA8 columns are dimension-based calculations for one copy of each selected
image, not measured CPU or GPU residency. Renderer formats, texture transforms,
additional copies, driver allocations, render targets, geometry, and browser
image caches are excluded. WebP compression reduces encoded bytes; these
calculations make no claim that WebP remains GPU-compressed.

### Edited appearances do not create growing model files

`heroLoadouts.ts` stores a small normalized appearance record per vehicle.
`VehiclePreviewModel.tsx` prepares its object from `[scene, model, showroomPath]`;
appearance changes update existing owned materials and are not a preparation
dependency. `prepareGarageFleetVehicle.ts` likewise clones owned materials and
shares the source geometry and textures. The factory GLB path does not incorporate
paint, finish, or metallic values.

The chooser reference and customization header explicitly use `cacheOnly` in
`HeroWorkshop.tsx` (around lines 350 and 355). The Appearance → Portrait view
(around line 487) is the intentional cold-bake entry. Its baker still loads a
separate full GLB and prepares a temporary renderer, PMREM environment, and
320 × 216 image. It does not reuse the main scene's decoded vehicle. This is a
remaining explicit-preview cost, already excluded from ordinary selection.

### Portrait caches are bounded; model caches retain visited assets

| Resource | Inspected lifetime | Implication |
| --- | --- | --- |
| Finished vehicle portrait images | `readyPortraits` retains at most 48 data URLs | Paint history does not add unlimited entries to this map. |
| Vehicle portrait job/result cache | Separate map, default limit 48; serial work and shared consumers | Its resolved promises also retain image strings. The two maps need not contain identical keys; 48 is not a universal bound on all portrait references. |
| Character portrait images | Separate cache of 24 object URLs; oldest URL revoked on insertion | A different pipeline from vehicle portraits; its worker terminates after the job. |
| Fleet exterior assets | `entries` keeps completed model/tier art; `bases` keeps decoded seeds; neither evicts | Revisited exteriors are cheap, but session residency grows with distinct models/tiers. The current supported fleet is finite, not an unlimited paint-key cache. |
| Full vehicle GLTFs | R3F/Drei loader cache; no menu-level eviction or lifespan | Visiting Customize for several different vehicles retains decoded originals for reuse. Owned prepared materials are disposed on unmount. |

`fleetAssets.ts` has at most two active loader jobs and two Draco workers. Releasing
a selection drops its queued interest, but **does not abort an already-active
load/decode**. A new third choice can therefore wait behind two abandoned active
loads. Those completions populate the shared cache. The selected model identity
still protects the display from a stale response. This is a scheduling limitation
to measure on throttled requests, not evidence of a stale-model defect or a
measured memory leak.

The full GLTF cache behavior was verified in installed dependencies:
`@react-three/drei` 10.7.7 delegates to `@react-three/fiber` 9.5.0 `useLoader`,
which calls `suspend-react` 0.1.3 without a lifespan. `useAssetGLTF.clear` removes
the cache entry but does not itself dispose resources. Do not add unconditional
disposal at menu exit: traffic, main-garage previews, gameplay, and other
consumers can share these objects. A future residency budget needs ownership
tracking and explicit protection for mounted consumers.

### Explicit portrait cleanup deserves a focused follow-up

`bakeHeroPortrait.ts` creates a raw Three GLTFLoader, whereas `useAssetGLTF.ts`
registers `embeddedTextureImages` for embedded-image compatibility. The raw
loader can use ImageBitmapLoader. `disposeVehicleAsset.ts` deduplicates and
disposes geometries, materials, and textures, but does not close exclusive image
bitmaps. Installed Three 0.181.2 GLTFLoader documentation explicitly calls out
special disposal for ImageBitmap resources.

This is a concrete ownership gap to test in **repeated explicit portrait bakes**,
including canceled loads; this source audit does not establish browser memory
growth. A fix should close each exclusively loaded bitmap once, after its
renderer no longer needs it, without closing images owned by a shared loader
cache. Also compare the baker's embedded-image path under the actual retained
sign-in CSP before deciding to change its loader. This predates the new chooser
and is not a blocker for merging its cache-only presentation.

### One factory card has more decoded pixels than the others

The sixteen factory WebPs total 167,914 encoded bytes. Fifteen are 320 × 216;
`hawaii-rescue.webp` is 1000 × 600 (15,516 encoded bytes). A single RGBA8 decode
budget for all sixteen is 6,547,200 bytes, including 2,400,000 for Hawaii. This
does not measure the browser's image cache. Right-sizing that card is a modest
future asset pass, with source licensing and visual quality checked separately;
it is not evidence that this one card explains the full Vehicle route's lag.

## Recommended next measurements

1. Rapidly select three uncached exteriors under throttled network/CPU conditions.
   Record active/abandoned jobs and selected-model time to first coherent frame.
2. Repeat browse → Customize → Back across a fixed roster, then repeat the same
   roster. Record source-cache keys, renderer memory counters, heap snapshots,
   and plateau behavior. Distinguish intentional cache residency from unreleased
   instance resources before setting an eviction budget.
3. Repeat and cancel explicit styled-portrait bakes, measuring bitmap lifetime,
   renderer/context release, and the UI's long tasks. A cache-only header should
   remain at zero cold bakes throughout.

These are bounded next audits, not an assertion that the whole menu is now fast
on physical desktop and phone hardware. No merge-blocking regression was found
in the inspected portrait/texture path.

## Reproduction and provenance

Read the current source files with `rg`/`nl`, then inspect materialized GLB JSON
chunks and their image bufferViews with Python/Pillow. The following command
reproduces the selected image count, encoded bytes, base RGBA8 calculation, full
mip calculation, file size, and asset digest from the repository root. It does
not render, modify, or export the model images.

```sh
python3 - <<'PY'
import hashlib, io, json, pathlib, struct
from PIL import Image
root = pathlib.Path('frontend/public/models/vehicles/land/sports-cars')
for model in ('brz', 'ae86'):
    for name in ('model.glb', 'lod-medium.glb', 'lod-near.glb'):
        path = root / model / name
        data = path.read_bytes()
        assert data[:4] == b'glTF', f'Materialize the LFS asset: {path}'
        chunks, offset = {}, 12
        while offset < len(data):
            length, kind = struct.unpack_from('<II', data, offset)
            offset += 8
            chunks[kind] = data[offset:offset + length]
            offset += length
        doc = json.loads(chunks[0x4e4f534a])
        selected = {t.get('extensions', {}).get('EXT_texture_webp', {}).get(
            'source', t.get('source')) for t in doc.get('textures', [])}
        selected.discard(None)
        encoded = base = mips = 0
        for index in selected:
            view = doc['bufferViews'][doc['images'][index]['bufferView']]
            start, length = view.get('byteOffset', 0), view['byteLength']
            blob = chunks[0x004e4942][start:start + length]
            encoded += length
            with Image.open(io.BytesIO(blob)) as image:
                width, height = image.size
            base += width * height * 4
            while True:
                mips += width * height * 4
                if width == height == 1:
                    break
                width, height = max(1, width // 2), max(1, height // 2)
        print(model, name, len(data), hashlib.sha256(data).hexdigest(),
              len(selected), encoded, base, mips)
PY
```

| Inspected source | SHA-256 |
| --- | --- |
| `frontend/src/game/alpha/heroPortraitCache.ts` | `4b33463d0f44400de48433afaac0eda52b3ba32ba4179ef6c64657312ca8869a` |
| `frontend/src/game/alpha/HeroPortrait.tsx` | `03fa5f4102e56f844d89a9f1dc0ba177437d6d5b1a56d78d4d6e054ad43676cb` |
| `frontend/src/game/preview/bakeHeroPortrait.ts` | `c549610f9283d4d973bd12627dca157b23061a6737abb20b4843e492782bfe0c` |
| `frontend/src/game/preview/disposeVehicleAsset.ts` | `52dbe70a6c96e15deefdd33a516b4d0cdec384fcf5cf0ba76eb4b285273ac81e` |
| `frontend/src/vehicles/fleetAssets.ts` | `53a8597306c4e09aea387266e527c188d7e89a2ab929df8a9f98e3ec16b5d7de` |
| `frontend/src/assets/useAssetGLTF.ts` | `0c655b7194af3900babec99cde60552331b11b64ccc1d4874d852a7e0534e712` |
| `frontend/src/assets/embeddedTextureImages.ts` | `0bd1aebda13763050312ff36555acce1a740e74e51487155143139c827e19caa` |
| `frontend/src/game/preview/VehiclePreviewModel.tsx` | `b74161aefdbeabef635da4309f0a650a65713af3849a4af91daae38e4501f376` |
| `frontend/src/game/preview/FleetVehiclePreview.tsx` | `178ef2ece0e1d3934424ed0546ddd1d1959f509d6f5d4ab9eee2a6a13987c4f6` |
| `frontend/src/game/preview/prepareGarageFleetVehicle.ts` | `a9c266d325daa97a355b6356d79c9ff4183d13e8e1782392d45e5372e1fb13e5` |
| `frontend/src/vehicles/cosmetics/heroLoadouts.ts` | `ddf6583a104a81da05cb6fe8f0c40ebc57869f498f0c4e07acf4bf21b23907fa` |
| `frontend/src/game/heroes/HeroWorkshop.tsx` | `9e4de0f2bd83cb5c909d1e8ac4675882fa589bb85e5c29dd6d3a6ac53ee22c5b` |

The BRZ/AE86 asset hashes are also recorded in
[the quality evidence](fleet-preview-quality-audit.md). Existing behavioral
checks for queued cancellation, shared consumers, and cache-only headers are
documented in [the prior workshop audit](../2026-12-02-vehicle-workshop/README.md);
those tests were not rerun during this read-only follow-up.
