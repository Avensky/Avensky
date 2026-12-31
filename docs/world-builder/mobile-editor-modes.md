# Mobile World Editor: modes and capability catalog

Owner request: 13 December 2026, America/Los_Angeles. This is the implementation
direction and navigation prototype contract, not a claim that the five modes
have already replaced the production editor.

## Immersive world view takes precedence

The owner subsequently rejected the standalone catalog website presentation.
Use the existing full-screen world canvas, shared Avensky angled header and
Settings theme. In landscape, keep the scene visible on the left and the active
tool component on the right. In portrait, use a compact, collapsible lower
inspector. The catalog is a reference for finding tools, not the app shell.

[The immersive preview implementation](immersive-world-preview.md) adds a
continuous view scale and a cheap source-derived overview to that existing
editor. Zooming changes visual detail in the same world. Editing ownership,
room/save identity and native collision residency remain explicit and separate.
Do not reinstate the earlier four-cards-above-fold requirement or a landing
page between the player and the canvas. Small pictures belong inside the
active inspector where they explain a choice.

## One world, five tasks

Keep **San Diego–Baja → district → selected site** in the persistent header.
The current update, save destination and status belong beside that context.
World is a location and update context, not a sixth phone mode or a new-world
selector. Use five thumb-reachable modes:

| Mode | Question it answers | Principal groups |
| --- | --- | --- |
| Land | What ground and landscape supports this place? | Landforms, excavation, grass, planting, water pieces, landscape recipes |
| Connect | How can people and vehicles reach it? | Roads, freeways, ramps, junctions, bridges, tunnels, lanes, sidewalks, transport references |
| Build | What spaces and access does the site need? | Buildings, structure, construction planes, doors, stairs, parking, finishes |
| Furnish | What goes into and around the space? | Furniture, arrangements, lights, props, signs, street furniture, searchable piece catalog |
| Review | Can I understand, inspect and test this update? | Inspect Items, selection/outline, diagnostics, exports, editor checks, final staging route and evidence |

The existing seven tabs are World, Generate, Connect, Build, Shop, Items and
Test. Shop is currently free placement; there is no purchase transaction in
that catalog. Preserve every existing handler and stable item identity while
moving its entry point. Do not introduce a second item inventory or currency.

The source audit binds three overlapping views: 36 terrain/transport groups,
35 build/place/inspection groups and 141 workflow/control records. These are
212 audit records, not 212 unique implemented features. Source registration
counts include 856 world pieces, 336 model definitions, 29 scene kits and 208
inspection entries; these counts do not establish installed or playable assets.
The source baseline is `734b08ea2425db616b4d0e41e6132f7e1406d1a0`, plus the
focused terminology/help/export candidate captured in this change.

## Phone interaction

- First view: the current world fills the screen behind the approved angled
  header. Keep location/update context, the view scale and the active tool
  readable without covering the scene. **Inspect Items** needs no placement.
- Integrate the five proposed modes into the existing editor navigation in a
  later adapter; keep the same canvas through every switch. Use small static
  pictures for choices inside the inspector, rather than a page of tool cards.
- A selected tool occupies the right inspector in landscape and a compact lower
  sheet in portrait. Hide/Tools temporarily exposes the whole scene while
  preserving selection, placement, the update and its explicit active level.
- Keep common selection, move, rotate, snap, height, undo and redo contextual.
  Move advanced coordinates, source data and diagnostics into an expandable
  detail section. Do not duplicate them in every mode.
- Search indexes aliases such as Shop, Buy, Place, Props and Furnish. A search
  result identifies its mode, current path and availability. Preserve search,
  scroll and selection when closing the detail sheet.
- Use the approved angled Avensky header, shared buttons, one foreground input
  owner, accessible names and selected/expanded state. Touch targets are at
  least 44 CSS pixels. Support safe areas, enlarged text, reduced motion,
  portrait/landscape and keyboard/controller Back with focus return.
- Back closes a tool, then its group, then returns to the update. A single tap
  must not pass through to a newly opened panel or place an object behind it.

These interactions are proposed until their production handlers and input
tests are integrated. A standalone prototype changes no game world or save.

## Lightweight visual cards

Use original small SVG diagrams for terrain, curves, slopes, floors and
inspection. Use pre-rendered asset stills only where the exact object matters;
keep licensed asset derivatives in the existing private asset route. Cards do
not start WebGL scenes, download GLBs or decode model textures.

Suggested card delivery targets, to measure during production integration:

- SVG navigation illustrations: normally below 8 KiB each.
- Asset thumbnails: 320–480 pixels, generally 15–40 KiB WebP/AVIF, with a small
  fallback and fixed dimensions to prevent layout shifts.
- Load visible cards first; lazy-load later rows, cancel obsolete work and
  reuse digest-keyed cached stills. Keep the existing bounded paging pattern.
- Start one live model preview only after selection. Release it on close and
  preserve metadata browsing if the asset is unavailable.

These are UI design targets, not measured device results or replacement world,
collider, residency or placement-helper budgets. The existing portrait path
can fetch a model to produce its first image; converting that cold path to
prepared stills is a concrete integration task.

## Honest capability labels

| Label | Meaning |
| --- | --- |
| Available control | Implemented source path; asset, permission and environment gates still apply |
| Needs asset | Catalog metadata exists, installed asset availability still needs verification |
| Partial | A useful subset exists; explain the remaining behavior |
| Planned | No exposed complete implementation; show description without an executable action |
| Legacy workflow | Currently creates or selects a separate prototype; not a normal shared-world destination |
| Staging verified | Exact deployed revision and specified native evidence are recorded |

Do not infer a gameplay pass from a category name, collision overlay or code
test. House16 authored door rotation is not replicated native door behavior;
construction planes through floor 128 are not usable tower floors; a bowling,
arcade or karaoke building is not a working activity. Keep the original mall
registration distinct from the separate 8 m derivative's open native gate.

General raise/lower/flatten/smooth brushes are not currently exposed as one
complete terrain editor. Geographic import is distinct from world XYZ object
transforms and gameplay GPS. Road Rails denotes guardrails, not railway.

## Review and save destinations

Use explicit destination labels, not one ambiguous Save action:

1. **Save update on this device** preserves the current browser working copy.
2. **Check editor session** uses the existing isolated authoring test controls.
3. **Review shared-world update** preserves the existing room/map/permission
   checks before any save to the bound shared world.
4. **Test on staging** directs the owner to Garage → Enter World in the same
   authenticated San Diego–Baja room, with exact deployment and saved-document
   revision. Inspection remains Garage → World Editor → World updates →
   Inspect Items.

The first three labels are proposed organization of existing semantics, not
new APIs. Final acceptance still needs native movement, relevant interactions,
multiplayer/save/reconnect, captures and performance. A generated sample is
labelled Concept; a prototype screenshot is labelled Navigation prototype.

## Delivery sequence

1. **Catalog and checkpoint (this pass).** Save all source-audited abilities,
   paths and gaps; make update/inspection/staging language clear; repair the
   Detailed Tools export callback with a real click regression.
2. **Navigation adapter.** Add the five modes around existing groups without
   rewriting their handlers or creating new worlds. Preserve deep links,
   document identity, history, ownership and controller focus. First pilot:
   Connect → Freeways/Ramps/Elevation controls, then Review → Inspect Items.
3. **Prepared thumbnails and search.** Ship the static card pipeline, explicit
   readiness and on-demand single-item preview; measure transfer, first usable
   interaction and peak memory on a phone.
4. **Convert legacy generators.** Adapt each selected generator to preview a
   bounded addition to the current update, with stable IDs, clear boundary,
   undo and existing budget validation. Do not merely rename Create world.
5. **Staging acceptance.** Check portrait/landscape, touch/keyboard/controller,
   cancellation, error/retry, save destinations and reconnect on exact source
   and deployed revisions. Production integration is complete only after this.

The road pipeline remains first: connect freeway movements and elevations,
then expand railroad/trolley tracks. The requested Logan home and garage are
planned in the existing region; a Build card does not place that property.
See [the owner checkpoint](single-world-staging.md),
[continuous streaming](infinite-world-streaming.md) and
[approved menu behavior](../MENU_DESIGN.md).
