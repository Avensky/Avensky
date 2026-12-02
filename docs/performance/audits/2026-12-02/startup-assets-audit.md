# Startup, assets, and character preparation audit

## Result and scope

**Reference source:** `049b04e67c25b0d481d6ec82c236ff9f674ff96f` on 2026-12-02. This is a current snapshot baseline, not a before/after optimization comparison. Product source was unchanged for these measurements. The startup audit tool gained a current-only mode and transitive optional-route reporting; no gameplay or asset behavior changed.

The staging JavaScript build completed. Its existing startup guard then **failed**, correctly detecting road collider geometry in the Main import closure. The initial application closure is **712,537 gzip bytes**; loading Main brings that to **1,218,701 gzip bytes**. Entering a driving world with its HUD has a deduplicated static closure of **2,513,708 gzip bytes**, before runtime models, images, sounds, decoder requests, and any further dynamic imports.

Asset inspection found no materialized GLBs in the character/vehicle inventory checked by the existing residency tool. Therefore this checkout supports bundle and asset-metadata measurements, but **does not support fresh character-fit timings, decoded texture estimates, or real asset residency measurements**. Git LFS pointers and approved private asset metadata describe separately delivered content. Their presence does not establish that the staging deployment is broken.

Raw evidence:

- [Startup bundle and route closures](startup-bundle.json)
- [Existing local asset inventory](startup-asset-residency.json)
- [Staging asset metadata, catalog coverage, and character preflight](startup-asset-metadata.json)

## 1. JavaScript and CSS baseline

The audit used Node 24.22.3, installed `rolldown-vite` 7.2.5, the current Vite configuration, staging feature gates, and the default sealed staging asset manifest. `AVENSKY_PREBUILT_ASSETS` was unset. Sizes below are emitted file bytes and the sum of Node zlib's default gzip result for each file. They are not measured HTTP response sizes or download durations. Vite's console gzip estimate uses different compression settings and should not be mixed into this table.

| Static closure | JavaScript bytes | JavaScript gzip bytes | CSS bytes | CSS gzip bytes |
| --- | ---: | ---: | ---: | ---: |
| `index.html` and its static imports | 2,668,081 | 712,537 | 175,654 | 32,832 |
| Initial closure plus `GameUI` / Main | 4,185,895 | 1,218,701 | 365,563 | 74,021 |

The initial closure includes both script entries in [`index.html`](../../../../frontend/index.html): the persistent live garage and the React app. [`App.tsx`](../../../../frontend/src/App.tsx) defers `GameUI`, while welcome/roster selection and the shared garage have initial imports. “Through Main” is the static dependency closure of `GameUI`, including code for other screens imported by that module; it does not imply that every component renders while Main is visible.

The largest initial emitted files are:

| Emitted file | Raw bytes | Gzip bytes |
| --- | ---: | ---: |
| `index-TD1NGQUl.js` | 1,495,459 | 378,705 |
| `three.module-DGWkHxqf.js` | 714,248 | 184,624 |
| `garagePointLights-CROusnpo.js` | 180,193 | 56,132 |
| `react-three-fiber.esm-DWDPAL6B.js` | 159,865 | 50,704 |
| `GLTFLoader-CbDt5W3y.js` | 43,461 | 12,571 |
| `LiveGarage-DzpvCcWx.js` | 33,338 | 12,201 |

These are bundled file boundaries. A generated filename does not prove that every byte comes from the similarly named source module. Package installation size and total build-directory size are not measures of this initial closure.

### Optional routes: additional files after Main

The old tool reported only the own-chunk sizes of two optional screens. The extended tool follows each dynamic entry's static imports and subtracts files already present in Main. It still does not execute the route or follow that route's later dynamic descendants.

| Route | Own entry gzip bytes | Additional JavaScript gzip bytes after Main | Additional CSS gzip bytes after Main |
| --- | ---: | ---: | ---: |
| Hero selection | 3,283 | 7,100 | 863 |
| Hero workshop | 68,844 | 72,661 | 13,591 |
| Social panel | 15,520 | 15,520 | 1,745 |
| World contents | 78,770 | 1,267,242 | 2,192 |
| Driving HUD | 25,281 | 1,042,156 | 12,481 |
| Garage editor | 11,593 | 1,023,923 | 2,846 |
| World Builder panel | 73,436 | 1,099,641 | 14,082 |
| Debug menu | 4,464 | 1,026,180 | 0 |

Do not add these rows: their shared dependencies would be counted repeatedly. Taking the set union of Main, WorldContents, and DrivingHUD yields **81 JavaScript files, 9,027,796 raw bytes, and 2,513,708 gzip bytes**. This union is computed from the saved per-route file lists. It excludes runtime asset requests and dynamically loaded descendants such as the World Builder scene.

### Confirmed startup gate failure

The existing gate finds `road-colliders.json` in `assets/roadCatalog-CCrajYGa.js`, which Main imports. The entire emitted chunk is **384,030 raw / 71,019 gzip bytes**. Those figures describe the chunk, not an exact per-module attribution.

One direct, source-confirmed import path is:

1. [`GameUI.tsx`](../../../../frontend/src/game/GameUI.tsx) imports `TacticalWheel`.
2. [`TacticalWheel.tsx`](../../../../frontend/src/ui/Tactical/TacticalWheel.tsx) imports `Minimap`.
3. [`Minimap.tsx`](../../../../frontend/src/ui/Minimap/Minimap.tsx) imports `buildDrivingMap`.
4. [`drivingLanes.ts`](../../../../frontend/src/navigation/lanes/drivingLanes.ts) imports `roadAsset`.
5. [`roadCatalog.ts`](../../../../frontend/src/worldBuilder/roads/roadCatalog.ts) statically imports the full road collider JSON.

There are other consumers, including CockpitPanel's Minimap. Fixing only one visible menu would not necessarily remove the dependency. The lane builder reads road identity, size, and surface bounds from the catalog; that use does not need its triangle arrays. Separating lightweight road metadata from collider geometry is a concrete next optimization to investigate, while preserving authored geometry/revision checks and every runtime consumer that actually needs triangles.

### Large shared world/editor dependency

Several optional routes import `assets/vehicleCatalog-DCTWuFRW.js`, **4,100,248 raw / 991,172 gzip bytes**. This must not be described as four megabytes of vehicle metadata. The corresponding source vehicle registry is only **3,785 bytes**.

The source graph also brings in [`modelCatalog.ts`](../../../../frontend/src/worldBuilder/models/modelCatalog.ts), which imports:

- [`commercial-buildings.json`](../../../../avenlab-server/src/assets/models/commercial-buildings.json): **4,114,191 source bytes**, 44 asset records including collider vertices and indices.
- [`placement-colliders.json`](../../../../avenlab-server/src/assets/models/placement-colliders.json): **20,967 source bytes**, one asset record.

WorldContents imports `builderStore`; that imports `worldProjectStore`, which imports `layoutDocument`, which imports `modelCatalog`. DrivingHUD reaches those stores through EditorDriveBar. GarageEditor imports worldProjectStore directly. DebugMenu reaches them through builderActions. Thus even small optional UI entries can pull the full model/catalog graph. The large commercial collision table is the dominant source-side explanation for this shared cost. The build did not retain per-module rendered-size attribution, so this audit does not assign an exact percentage of the emitted chunk to that table.

The useful follow-up is to separate editor document parsing and library enumeration from runtime controls, then inspect which collider data the active map still needs. A filename-based manual chunk split alone would move files without reducing the route's required bytes.

## 2. Asset availability and coverage

The existing [`audit-asset-residency.mjs`](../../../../frontend/scripts/audit-asset-residency.mjs) inspects GLB metadata without image decoding. For this checkout it reports:

| Local inventory scope | Referenced paths | Materialized GLBs | LFS pointers | Missing paths |
| --- | ---: | ---: | ---: | ---: |
| Combined character / vehicle inventory | 320 | 0 | 307 | 13 |
| Character inventory | 166 | 0 | 153 | 13 |
| Vehicle inventory | 154 | 0 | 154 | 0 |

The 307 pointer files contain **40,314 bytes of pointer text** and declare **783,636,804 bytes** of source assets. Neither number is decoded memory. Thirteen missing paths include optional standalone corset tiers, two revision candidates, and the body donor. The runtime has fallback selection rules; missing candidate paths do not mean every outfit is unusable.

The tool's zero image/decoded-byte totals are **unavailable measurements**, because it could not inspect any actual GLB image payload. They must not be presented as zero texture use. With materialized assets, its “logical RGBA full mipmap” metric would still be an inventory estimate, not measured GPU residency: actual format, mip choice, texture sharing, active route, and renderer lifetime matter.

### Sealed staging manifest differs from local-file availability

[`staging-release.mjs`](../../../../frontend/scripts/staging-release.mjs) builds release metadata from tracked asset hashes/declared sizes plus approved private catalogs. For the configuration audited here, release ID is `9fe13a37705bd6f304f6615965dcf1b9988d1cc376b0216ff3892e33e921ba9f`.

| Catalog scope | Available paths in release metadata | Declared bytes |
| --- | ---: | ---: |
| All streamed assets | 568 | 2,536,757,114 |
| Character assets | 188 | 505,158,174 |
| Vehicle assets | 154 | 480,999,264 |

These scopes overlap; the character and vehicle rows are subsets of the total. This is whole-catalog availability, not simultaneous residency or an initial download. No private or LFS asset bytes were downloaded for this audit.

Representative declared files show why asset measurements must remain separate from JavaScript:

| File | Declared bytes |
| --- | ---: |
| Canonical `garage_special.glb` | 1,364,240 |
| Vesper garage actor tier | 4,192,432 |
| Vesper portrait actor tier | 5,499,572 |
| Vesper full source | 21,097,900 |
| Rook full source | 20,177,128 |

These are encoded source sizes. The names “portrait” and “garage” do not by themselves establish which is smaller or faster. The live garage requests its room model outside the JavaScript manifest closure. Actual character/vehicle requests depend on saved selection, fallback resolution, and available generated tiers.

With no supplied prebuilt metadata, this audit's release has zero generated vehicle-preview mappings and zero compatible wardrobe-revision overrides. A deployment prepared with `AVENSKY_PREBUILT_ASSETS` can have different generated choices. Use its exact release metadata for a production route comparison; this audit does not assert what a running remote deployment has cached or serves.

### Existing inventory tool misses newer catalog selections

The residency tool's active-garment summary includes 68 curated records, of which 66 are active, plus zero discovered records. Current Vite asset definitions additionally include **7 active fitted garments** and separately validate **20 fitted hair entries** against approved release hashes. All seven and all twenty are present in the audited staging release metadata.

The current runtime active imported-garment set is therefore **73**, while the older local audit reports **66**. Local directory traversal may discover materialized files, but that is not equivalent to catalog selection and release availability coverage. Extend the audit to use the same complete catalog inputs and exact release selection contract before treating its garment summary as a complete runtime inventory.

## 3. Retained resources: confirmed source behavior

These are ownership/budget findings from current code, not a measured heap profile or a demonstrated leak.

| Resource | Ownership / retention | Practical interpretation |
| --- | --- | --- |
| Wardrobe fit snapshots | [`wardrobeFitCache.ts`](../../../../frontend/src/game/characters/wardrobeFitCache.ts) defaults to 12 entries and 16 MiB of accounted buffers/layout text; LRU eviction; oversized entries excluded. | Bounded CPU cache. Its accounting excludes general JS object overhead and all textures. A cache hit still validates inputs and creates/restores geometry. |
| Per-warp memo | [`wardrobeWarpMemo.ts`](../../../../frontend/src/game/characters/wardrobeWarpMemo.ts) caps 30,000 entries, 16 probes, 3,892,168 typed-array bytes at the cap. | Temporary data for one eligible warp; not retained by the fitted model. Several transient allocations can still contribute to peak memory. |
| Loaded GLTF sources | [`useAssetGLTF.ts`](../../../../frontend/src/assets/useAssetGLTF.ts) delegates to installed Drei/Fiber loader caching. Successful responses are retained without a configured lifespan. | No global app byte/count budget is visible here. The explicit clears found in actor/transition paths reset failed loads, not a general eviction policy for successful assets. |
| Fleet source art | [`fleetAssets.ts`](../../../../frontend/src/vehicles/fleetAssets.ts) has strong maps for model/tier requests and seeded base art; two concurrent loads and two Draco workers; release only decrements users. | Queue demand is bounded, but successfully loaded art is not evicted/disposed by this module when users reach zero. Long sessions that encounter more models/tiers can retain more art. No actual retained byte total was measured. |
| Static vehicle batch geometry | [`staticVehicleBatches.ts`](../../../../frontend/src/vehicles/tools/staticVehicleBatches.ts) shares merged geometry while users exist, then deletes and disposes it at zero users. | It does not retain an unused batch cache. Weak buffer identity bookkeeping does not independently retain the source buffers. |
| Vehicle bounds and driver-fit metadata | [`VehiclePreviewModel.tsx`](../../../../frontend/src/game/preview/VehiclePreviewModel.tsx) uses WeakMaps keyed by source objects/layouts. | These maps do not keep source assets alive on their own; a separate GLTF source cache can still retain their keys. |
| Preview/actor clones | [`useCommittedResource.ts`](../../../../frontend/src/game/characters/useCommittedResource.ts) releases committed resources on replacement/unmount; [`villagerModel.ts`](../../../../frontend/src/game/characters/villagerModel.ts) disposes owned materials, fitted geometry, and skeletons. | Clone cleanup and source-cache eviction are different responsibilities. Source assets can remain available for reuse after a rendered clone is released. |
| Generated showroom asset | Preview cleanup calls [`disposeVehicleAsset.ts`](../../../../frontend/src/game/preview/disposeVehicleAsset.ts) when its exclusive showroom URL leaves. | Renderer allocations are released, while decoded loader data intentionally remains cached. Disposal is not equivalent to dropping every CPU reference. |

The canonical LiveGarage persists across welcome/menu/world transitions by design and can hold its last frame during world admission. Treating that retained room as an accidental duplicate would conflict with the existing continuity design. A useful residency experiment should measure the same room plus actor/vehicle selection changes, not create a second backdrop.

## 4. Character preparation: blocked preflight, no timing claim

[`audit-character-preparation.mjs`](../../../../frontend/scripts/audit-character-preparation.mjs) rejects pointer bytes before parsing. Both accepted base actor tiers are pointers here, and the common body donor is missing. The preflight is saved in `startup-asset-metadata.json`; the fitting counts/timing commands were not executed against substitute geometry.

After materializing the exact required assets, run counts first with `--include-default-desktop`. The accepted fixture set uses explicit garage or portrait actors, whereas normal desktop GarageDriver can combine a portrait base with garage garment tiers. The default-desktop case resolves that current production path separately. Its current-runtime geometry oracle is distinct from the fixture set's historical acceptance oracle (`0e81afeab830870989492bc69d52dfac17c0a23c`).

Only then run timing samples in an exclusive CPU window. The timing tool warms modules/assets before clearing the wardrobe fit cache: its “cold” run is **fit-cache cold**, not network-, browser-, module-, or renderer-cold. It excludes texture decoding, shader compilation, frame rendering, and user-visible loading latency. Historic README timing numbers and reports missing from this checkout are not fresh evidence for this revision.

## 5. Reproduction and next work

From the repository root, the deterministic local inventory is:

```sh
node frontend/scripts/audit-asset-residency.mjs \
  > docs/performance/audits/2026-12-02/startup-asset-residency.json
```

Run the bundle command with **`frontend` as the working directory** so Babel resolves its compiler plugin from the installed frontend dependencies:

```sh
env -u AVENSKY_PREBUILT_ASSETS \
  VITE_DEPLOY_ENV=staging \
  VITE_RUST_WS_URL=wss://api-staging.avensky.com/ws/ \
  VITE_PLAYER_ONBOARDING=1 \
  node scripts/audit-startup-bundle.mjs --current --mode staging \
  --output ../docs/performance/audits/2026-12-02/startup-bundle.json
```

The command writes the report before enforcing the collider gate. Its nonzero exit for this snapshot is expected evidence of the finding above. A default local build would require materialized road GLBs; it was not used to bypass that requirement. The staging plugin still copies non-streamed public files despite the audit's `copyPublicDir:false` override, so temporary-directory size is not the JavaScript closure. Temporary build directories were removed. No build duration is presented as startup latency.

After asset materialization, from `frontend`:

```sh
node scripts/audit-character-preparation.mjs --mode counts \
  --include-default-desktop \
  --output ../docs/performance/audits/2026-12-02/startup-character-counts.json

node scripts/audit-character-preparation.mjs --mode timings --samples 8 \
  --output ../docs/performance/audits/2026-12-02/startup-character-timings.json
```

Recommended order of follow-up:

1. Remove the confirmed metadata-to-collider import dependency from Main, then rerun the existing startup guard with the same release configuration.
2. Separate editor-only document/catalog dependencies from world HUD controls; verify the actual active-map collision and editing requirements before promising a byte reduction.
3. Update residency catalog coverage and materialize only a bounded, representative character/vehicle route. Measure cold fit, warm revisit, and repeated selection pressure with exact asset hashes.
4. Use that route's heap/renderer counters to decide whether fleet and successful GLTF-source eviction needs a budget. Preserve active shared assets and the single persistent garage; do not infer a leak from strong retention alone.

This pass changes audit tooling and evidence only. It does not change asset streaming, fitting, collision, selected models, or runtime cache policy.
