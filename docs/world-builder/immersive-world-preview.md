# Immersive World Editor preview

Owner correction: December 13, 2026, America/Los_Angeles. Baseline main:
`f786ff72879b2acc134aae3755ae703cfd0e4f34`.

## Presentation contract

Avensky's editor is a full-screen mobile game application. The world canvas
fills the background; the approved angled header and Settings theme remain.
Landscape keeps the scene on the left and the active tool inspector on the
right. Portrait keeps a visible scene above a compact lower inspector, with
Hide/Tools available in either orientation. Do not replace this with a website
hero, catalog landing page, duplicate 3D previews or a map-service dependency.

Reuse `WorldEditorHeader`, `WorldButton`, `FullCanvas`, `LayoutScene`,
`LayoutPlan`, the existing touch/controller router and `useEditorCameraViewport`.
The viewport observer measures the actual painted controls and reframes the
lens around them without changing the player's orbit target or eye position.

## Implemented slice: WBE-V1

The compact World view control exposes a continuous logarithmic zoom range,
Overview / Area / Site / Close scale stops, the existing Auto / Low / High
detail preference, Fit current area, Hide/Tools, and additional 3D / Top / Plan,
pan and orbit controls. Stops are lens scales around the current focus; they do
not select a new district, floor, building or save destination.

The 3D camera publishes its actual distance, focus, height above focus and
visible target-plane span. The UI labels camera height as above focus, not
terrain altitude or geographic elevation. Plan reports its visible width.
Values are authored game metres; geographic references use a separately
recorded frame and scale. The standalone source-bound preview is not satellite
photography or a claim of uncompressed GPS distances.

`worldViewCamera.ts` preserves the existing in/out/left/right commands and adds
a finite, clamped `zoom-to` command. Zoom dollies the existing orbit ray rather
than changing viewport-owned `camera.zoom`, changing scope or incrementing
`cameraRevision`. Readout updates are change-driven, limited to 10 Hz while
moving, with an exact final sample. There is no new idle frame loop.

Plan gains two-finger pinch/pan parity. A second finger converts the gesture to
navigation, cancels pending placement/drag and restores pre-gesture selection.
Single touch placement commits on release. Pointer cancellation, capture loss,
hidden pages and stale documents cannot commit the canceled edit.

## Cheap overview, existing detail nearby

The editor starts with source geometry before its camera lens is measured, so
a cold far view does not mount detailed mall/model children just to determine
that they are distant. The overview reads every source object and uses shared
primitive instances plus one merged source terrain mesh. Terrain diagonals,
yaw, elevations, ramp grades and stable source IDs remain attributable. Models
use registered bounds without decoding the GLB. A picked source ID continues
through the existing editor selection and permissions path.

Initial visual tuning enters overview above a 2,000-world-metre target-plane
span and returns to existing detailed rendering below 1,600 metres. The gap
prevents repeated load/unload oscillation while pinching. These are initial
presentation thresholds, not measured device limits or new world caps. The
actual camera FOV, aspect and viewport-owned zoom determine span, rather than
distance alone. Wireframe, precision excavation/valley previews, yacht arrival
playback and deck views keep their existing detailed path.

The far branch avoids generated lamp/rail expansion, river-flow detail and full
reference model admission. The selected object and placement preview can still
use their existing detailed renderer. Overview children are mounted in place
of the full layout renderer, not over an invisible fully loaded copy. Owned
overview geometry is disposed when unmounted; shared source/model resources
retain their existing ownership rules. Nothing here changes gameplay meshes,
authoritative physics interest, native bodies or the core streaming pipeline.

### Source accounting

Installed source: `binational_practice_colliders.json`, SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
The file and every saved world/object identity remain unchanged.

| Overview input or output | Count |
| --- | ---: |
| Complete authored source objects | 2,468 |
| Covered source IDs | 2,468 |
| Source terrain objects | 1,484 |
| Terrain vertices | 19,057 |
| Terrain triangles | 17,866 |
| Shared box instances | 2,517 |
| Geometry batches for this source | 2 |

The current source file is 1,367,744 bytes; its serialized authored layout is
1,366,840 bytes. A fresh `parseLayout` and near-path `withHighwayLamps(railObjects)`
check passed with 2,468 records and no rail expansion. Authored complexity is
20,468 / 20,480, leaving 12 legacy units. This is not a live Rapier count.
Current source guards remain 3,584 authored objects, 20,480 complexity units,
8 MiB layout bytes and 4,096 fitted rails. The separate editor server document
path admits 2,048 submitted objects / 2 MiB; its existing digest-bound patch
path, not a raw full-document submission, handles the larger compiled region.
The offline sector exporter keeps its 2,048-record / 1 MiB limits. These distinct
contracts still need the owned streaming/storage migration before unrestricted
regional expansion; cheaper camera art cannot make them disappear.

The generic overview supports up to four geometry groups (terrain, boxes,
wedges and decks). Counts exclude selected detail, markers, editor chrome,
reference boxes and other editor overlays; they are not a measurement of all
scene draw calls, GPU memory or frame time. No first-1,500 portrait truncation
is used. No authored/placement/complexity, payload or native collider cap is
raised. This does not replace partitioned source storage, client chunk
admission or the independently owned native IW1 lifecycle gates.

## Review path and evidence

Open the current San Diego–Baja update in World Editor. Use View → Top for an
overhead view, zoom continuously or choose a scale stop, select a source
feature, then use the existing object focus/area controls before fine editing.
The right tool component stays usable while the canvas remains visible.
Change Detail using the existing preference; Hide exposes the whole scene.
Plan provides the source drawing and pinch navigation without a WebGL context.

The portable HTML review is an **offline UI preview** derived from the same
source map and the actual shared theme/header assets. Its rendered SVG/PNG
illustrations are **offline UI renders**, not browser screenshots, engine
captures, staged routes or native collision evidence. It performs no world
save, deployment, asset download or multiplayer admission.

Required focused verification covers complete source-ID coverage and immutability,
rotated/elevated terrain and graded ramps, visual hysteresis, viewport lens and
camera target preservation, finite logarithmic zoom, input ownership, pinch
cancellation and existing editor selection/save flows. Keep the required CI
gates intact. Physical phone performance, GPU asset-loading traces, native
movement and final authenticated staging review remain separate open gates.

At the baseline, staging deployment run `49206090819` failed with
`[Errno 28] No space left on device`; there was no publication receipt. A
successful source/CI check does not make this UI live. Recheck current delivery
and host capacity before release; do not repeat failed publishing attempts or
remove releases that still own private asset catalogs. Preserve the existing
operator maintenance boundary and all other lanes' work.
