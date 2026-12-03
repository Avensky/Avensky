# River Valley

Open a project in **World Editor → Landscape → River Valley**. The preview draws a two-way road in white and its bridge in gold. The default valley has a 480 m downstream extent, a 544 m road and a 151 m bridge section including its approaches within the highlighted interval. The road has open ends. It is a draft for connecting districts.

## First edit

1. Drag a numbered bend vertically or select a bend with the arrow buttons and use the plus and minus buttons. Each of nine stations, 60 m apart, controls the bend, water width, distance from the shoreline to the bank top, and peak height. **Pin** keeps that station's settings when **Next valley** varies the others. Neighboring slopes still blend into the pinned point.
2. Choose **Stay on bank**, **Upstream**, **Middle** or **Downstream**. The road and bridge follow the chosen reach. **Review valley** checks the alignment, water, lanes and export limits. **Create River Valley** saves the current project and opens an independent browser draft. Lake Aster and Harbor keep their own layouts.
3. Open **River Valley** again inside the new draft. Move bend 5 or raise its ridge and review. Shading identifies changed terrain sectors. The 3D scene previews the proposed layout. **Adjust** or Back leaves the draft unchanged. **Apply changes** commits the controls, ground, water, roadway, supports, planting and generated starts in one undo step. **Save as new project** keeps both versions.
4. An edit affecting a hand-modified, removed or locked piece stops with a warning. Restore the piece or choose **Review in a fresh project** to generate from the controls alone. The original keeps all manual work. Separate custom objects, district names, moved spawns and edits outside the change stay in place on an ordinary apply. Check nearby hand-built structures and moved starts after regeneration.

## Shared data and limits

The versioned controls live in the browser layout and world export. The server consumes the realized objects and can omit editor controls on a server-only round trip. Keep the browser project or export for parametric editing. The tool samples bounded Hermite curves, then builds joined triangle grids with the existing terrain colliders. Short water runs use the shared water and seabed conventions. The channel stays level. The road shares Lake Aster's graded slabs, paint and lane recovery. Both directions must stay connected through all 96 road sections. Preview rebuilds a candidate from the prior recipe and compares it with the actual draft before replacing changed pieces.

The bridge uses fixed crossing choices, smooth approaches, a 12% grade ceiling and a sampled clearance floor of 6.5 m over the still water at the lane edges and center. Pilings stay on the approaches. These are design checks. Run full vehicle sweeps and exercise both directions and the water passage in weather before accepting a playable event. Arbitrary intersections, automated cut versus tunnel choices, open-ended point placement, race gates and autonomous neighborhoods remain future work. Physical phone and multiplayer review remain open.

Run the geometry and editor checks from the repository root.

```sh
node --test frontend/tests/river-valley.test.mjs frontend/tests/lake-aster.test.mjs
(cd frontend && node --test tests/world-workspace.test.mjs)
npm --prefix frontend run typecheck
```
