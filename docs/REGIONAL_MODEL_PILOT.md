# U4 measured model dependency pilot

This milestone extends regional delivery to two installed, measured assets: the
`road_narrow` LOD0 road and `commercial-cafe-01-3x2`. A sector becomes ready only after
its fetched records and required model bytes have been verified, parsed into
the production draw resources, committed to the scene, and presented by the
current main canvas. The existing server support hold remains in force while
that preparation is incomplete.

## Finite contract

| Input | New contract |
| --- | --- |
| Manifest | Version 3, with a strict `asset_dependencies` registry |
| Sector payload | Version 2, containing the exact dependencies required by its fetched objects |
| Road | `glb-road_narrow`, fixed LOD0; measured surface, curbs and paving |
| Building | `prefab-commercial-cafe-01-3x2`; measured structural floor/wall/roof triangles |
| Dependency identity | Logical URL, exact byte count, SHA-256 and installed catalog fingerprint |
| Source meaning | Full placement transforms, road variants/flow/LOD, model masks, and dependency meaning |
| Catalog meaning | Visual normalization, bounds, road surface/navigation inputs and collider geometry |

The two unique GLBs total **1,816,192 bytes**: 1,234,984 bytes for the road and
581,208 bytes for the café. Repeated placements share the same decoded resource.
The original manifest v1/v2 and payload v1 contracts and fixture bytes remain
unchanged. A future model, LOD, fallback, external image, or different collision
derivation needs an explicit compatible contract; this pilot is not an arbitrary
model importer.

The complete admitted source stays available to client navigation, and the
server keeps full collision for both sectors. The catalog fingerprint binds the
collision that is installed on the server; it does not describe a separately
downloaded collision bundle.

## Measured fixture

[regional-model-contract.json](../frontend/tests/fixtures/regional-model-contract.json)
uses the existing `road_precision` draft admission path as a separate test
document. Its ten objects include two flat measured road sections at Y = 6 m,
two café placements, land, water, a shared upper deck and a protected parcel.
The road is 8.5 m wide at the asphalt surface. Its join is 0.1 m west of the
sector boundary, with the eastern road explicitly borrowed by the western
sector because the measured art crosses that boundary.

Sector bounds use transformed catalog bounds, including asymmetric overhangs.
Road anchor verification checks the actual named measured road body. Both road
and model bodies now carry the authored object identity needed for this support
check. The lower land at Y = 5.8 m makes it possible to distinguish an actual
asphalt tire contact from a fallback land contact in the driving replay.

The café uses its measured structural collision catalog (196 floor, 2,503 wall
and 220 roof triangles). Playable interiors, entrances, employees and business
simulation still need their own authored checks. The fixture does not
replace the installed Road Precision map or author the final San Diego–Baja
coastal route.

## Loading and ownership

One raw-byte pool serves sector files and model dependencies. It permits two
active requests and sixteen queued requests, verifies length and SHA-256 on
cold and cached bytes, and uses the existing 16 MiB/32-entry advisory IndexedDB
cache. An encoded, partial, oversized or corrupt response fails preparation.
Semantic record validation and model parsing happen outside the raw fetch slot,
so two sectors cannot deadlock while waiting for dependencies in the same pool.

The model pool bounds preparation separately. Each GLB must contain its own
geometry buffer and texture images; undeclared image/buffer URIs are rejected
before the parser can fetch them. The existing embedded-image and road-texture
handling is retained. The decoder receives the verified bytes directly; a
normal URL loader, alternate LOD or café fallback cannot replace them.

Sector leases pin verified records and resources while the server still accepts
or may accept their readiness. Mounted mesh leases keep those same resources
alive until React removes the previous committed scene. The final release
disposes source geometry, normalized draw geometry, owned material clones and
textures. Partial failures, cancelled late results and shared-record conflicts
release acquired leases. Retry remains owned by regional residency: three
bounded attempts followed by the existing explicit Retry action.

Each model component registers the resource identity it committed. The canvas
observer only presents a mount token when every resident model identity is
committed. Offscreen rendering, a proxy, a pending loader, an earlier room's
frame or a previous connection epoch cannot grant readiness. A warm byte cache
still needs retained parsed resources, a current scene commit, a canvas draw
and the server readiness exchange. Overlapping consumers may reuse an already
retained parsed resource.

## Staging delivery evidence

The existing main-only regional publisher conditionally writes and fully reads
back the fixed public fixture payloads (now seven with the connected coastal
pilot). It also reads the two selected private
models with GET-only access to their exact existing gateway object candidates.
It follows the same digest-first ordering and only falls back on 403/404;
corrupt or partial data never triggers a fallback to a different object.

Each model must pass a complete byte/hash readback and strict GLB framing and
embedded-resource checks. The files stay in a private runner temporary
directory. `scripts/check-regional-models.mjs` then uses the production byte
transport, model parser and draw preparation in real headless Chromium. It
checks nonempty framebuffer output, shared ownership, the main-canvas callback
and final GPU/resource release. Only a successful report for both exact
dependencies can finalize the same-commit, same-run publication receipt checked
before staging activation. Raw commercial model bytes are not artifacts.

The script's `--road-only` option is a local diagnostic. It produces
`status: "partial"` and `verified: false`, which cannot finalize publication.

## Focused verification

```sh
node scripts/build-regional-model-catalog.mjs --check
node scripts/build-regional-contract.mjs --check
python3 -m unittest discover -s scripts/assets -p 'test_regional_payload_delivery.py' -v
cargo test --locked --manifest-path avenlab-server/Cargo.toml regional
npm --prefix frontend run typecheck
```

From `frontend/`:

```sh
node --test --test-concurrency=2 tests/regional-*.test.mjs
```

After building the staging-capable server:

```sh
AVENSKY_TEST_GAME_BIN=/absolute/path/to/avenlab-server \
  node --test deploy/staging-access/regional-readiness.test.mjs
```

That replay covers both the unchanged graded primitive road and the new
measured road. It checks both clients' tire support, independent peer travel,
the held car's complete footprint, rejection of stale readiness, same-world
recovery, reconnect and reverse return. Readiness is controlled at the socket
boundary in this replay; the separate production scene/resource tests and
private model browser gate establish rendering and byte delivery.

For the main-only actual-model check, after verified readback has populated the
exact logical paths below the private source root:

```sh
REGIONAL_MODEL_SOURCE_ROOT=/private/verified-models \
  node scripts/check-regional-models.mjs --receipt /private/model-smoke.json
```

Chromium software rendering proves decoding, shaders, callbacks and resource
release. It does not establish physical-phone frame times, controller/touch
handling, server collision streaming, or a large-world memory budget.

### Local acceptance results

The implementation passed 70 regional frontend checks (the live-server HTTP
case is intentionally skipped unless its server-binary environment variable
is supplied), 29 Rust regional checks and 16 publisher checks. Type checking,
changed-file lint, both deterministic generator checks and the staging
frontend build also passed. The unchanged primitive replay and the new
measured-road replay both completed successfully.

In the measured-road replay, one BRZ remained held for 429 simulation ticks
with its furthest footprint at x = -0.03665 m, while the second BRZ traveled
46.76 m. All four wheel bottoms stayed on the measured asphalt at y = 6 m;
retry, same-world reconnect and reverse return succeeded. The fixture source
hash was `7d921fb59560bb99eda3fdd540abe1cbcd313f7464caf9f168ea3f1a7775b08c`
and the server map revision was
`fbf61e9248ac4282b48a61f1f88913ec22b12b707a733f4b407d3676a756c242`.

The local actual-model browser check fetched exactly two dependencies and
rendered three cafe draw groups and seven road draw groups. Both produced
nonempty frames, shared a single parsed resource between consumers and
released their source and derived GPU resources after the last owner left.
Local source availability and software-renderer results do not establish
current private storage availability; the main-only readback and browser
receipt remain mandatory before staging activation.

## Next increment

The [connected coastal route pilot](REGIONAL_COASTAL_PILOT.md) now uses this
verified dependency path for a measured continuous climb, three sectors and
repeatable harbor hillside, shoreline and airborne inspection views. Actual
moving-ship and aircraft travel still need separate evidence. Expand
asset/LOD coverage only with corresponding catalog,
delivery and ownership checks. Full-source reduction, authoritative collision
streaming, broader travel modes, persistent location migration and editor
ownership/approval rules remain separate milestones.
