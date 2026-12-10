# River Valley

Open a project in **World Editor → Landscape → River Valley**. The preview draws a two-way road in white and its bridge in gold. The default valley has a 480 m downstream extent, a 544 m road and a 151 m bridge section including its approaches within the highlighted interval. The road has open ends. It is a draft for connecting districts.

## First edit

1. Drag a numbered bend vertically or select a bend with the arrow buttons and use the plus and minus buttons. Each of nine stations, 60 m apart, controls the bend, water width, distance from the shoreline to the bank top, and peak height. **Pin** keeps that station's settings when **Next valley** varies the others. Neighboring slopes still blend into the pinned point.
2. Choose **Stay on bank**, **Upstream**, **Middle** or **Downstream**. The road and bridge follow the chosen reach. **Review valley** checks the alignment, water, lanes and export limits. **Create River Valley** saves the current project and opens an independent browser draft. Lake Aster and Harbor keep their own layouts.
3. Open **River Valley** again inside the new draft. Move bend 5 or raise its ridge and review. Shading identifies changed terrain sectors. The 3D scene previews the proposed layout. **Adjust** or Back leaves the draft unchanged. **Apply changes** commits the controls, ground, water, roadway, supports, planting and generated starts in one undo step. **Save as new project** keeps both versions.
4. An edit affecting a hand-modified, removed or locked piece stops with a warning. Restore the piece or choose **Review in a fresh project** to generate from the controls alone. The original keeps all manual work. Separate custom objects, district names, moved spawns and edits outside the change stay in place on an ordinary apply. Check nearby hand-built structures and moved starts after regeneration.

## Shared data and limits

The versioned controls live in the browser layout and world export. The server consumes the realized objects and can omit editor controls on a server-only round trip. Keep the browser project or export for parametric editing. The tool samples bounded Hermite curves, then builds joined triangle grids with the existing terrain colliders. Short water runs use the shared water and seabed conventions. The road shares Lake Aster's graded slabs, paint and lane recovery. Both directions must stay connected through all 96 road sections. Preview rebuilds a candidate from the prior recipe and compares it with the actual draft before replacing changed pieces.

## River scenery pass

New valleys use recipe `version: 1, scenery: 2`. Their 120 water strips are `excavated-water`, the existing inland water type. The visible surface, physical swimming lookup and camera immersion lookup share the same level at **0 m**. Ripples change the shading normal only; this river no longer inherits the ocean's geometric swell. The raised road and its bridge, guardrails, lane definitions and approach supports retain their original alignment.

The flow follows the channel downstream through each bend. Shared strip-boundary frames carry channel center, downstream distance, half-width and direction into one instanced water draw. Narrow stretches have small localized riffles; wider stretches retain calmer surfaces. This is an animated material, not a fluid solver or a gameplay current. The material responds to the scene's directional light and environment; it does not add planar reflections of the surrounding trees and cliffs. Reduced motion freezes its animation.

Flow frames come from the full resident authored object array before selected objects, visibility or stream filters remove rows. The selected editor piece uses the same field as its neighbors. A weak cache tied to that immutable source array avoids retaining every visited scene. `riverFlowField(objects)` and `riverFlowAt(frame, x, z)` in `generation/riverFlow.ts` expose the channel data for capture diagnostics. Ordinary lakes and ponds keep their existing non-directional material.

The new cross section adds a submerged shelf and two low bank levels between the channel and the original road shelf. Small shoreline offsets and differing bank heights break up the smooth walls. Sand pockets, darker wet stone, 55 additional shoreline boulders and 34 broadleaf bank trees appear in the default valley; the original mountain pines and outcrops remain in place. Decorative props interpolate onto the same terrain triangles used by the collider. New tree crowns leave clearance below the real graded bridge deck, including a small wind margin. The default remains eight joined terrain patches, 96 road sections and 192 driving lanes, with **1,231 objects** and a **1,803,054-byte** map export. The 2,048-object and 2 MiB export limits still apply during review, including extra authored objects.

These improvements use the existing procedural terrain, water and vegetation systems. They do not activate the owned River Mountains asset pack. Importing that pack still requires a resolved source archive and the existing private asset pipeline.

## Compatibility with saved valleys

A recipe without `scenery` remains the original generator. Opening, importing or exporting such a project preserves its realized objects and old recipe; it does not silently upgrade water or replace banks. **Review valley** prepares the new scenery and **Apply changes** installs it using the normal undoable edit. The comparison regenerates the exact original baseline before deciding which objects can be replaced.

Manual changes, locks or deletions on affected water or terrain stop the upgrade, just as they stop an ordinary bend edit. Separate custom objects, renamed groups, moved spawns and changes to unchanged objects remain authored. **Review in a fresh project** creates the new scenery independently when the older project needs to keep those edits. Export/import and browser project storage retain the `scenery: 2` marker. Unknown scenery values are rejected. The layout and server object schema do not change.

The compatibility fixture `frontend/tests/fixtures/river-valley-v1.json.gz` is the actual default layout exported before this change from `1e5191e0`. Its uncompressed layout JSON SHA-256 is `60d7636c86e920ff9395237ec3558c8446fa6e10e6abeb5a04f2b42b2e790af8`. The tests reopen that saved document, check exact legacy regeneration and exercise protected manual edits during an explicit upgrade.

The bridge uses fixed crossing choices, smooth approaches, a 12% grade ceiling and a sampled clearance floor of 6.5 m over the still water at the lane edges and center. Pilings stay on the approaches. These are design checks. Run full vehicle sweeps and exercise both directions and the water passage in weather before accepting a playable event. Arbitrary intersections, automated cut versus tunnel choices, open-ended point placement, race gates and autonomous neighborhoods remain future work. Physical phone and multiplayer review remain open.

Run the geometry and editor checks from the repository root.

```sh
node --test frontend/tests/river-valley.test.mjs frontend/tests/river-flow.test.mjs frontend/tests/inland-water.test.mjs
npm --prefix frontend run typecheck
```
