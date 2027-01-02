# Editor controls

`WorldBuilderPanel` routes projects, vehicle editing, collision editing and the layered world workspace. In `LayeredWorldEditor`, open Shop and choose All Pieces to search the catalog. `PieceCatalogPage` filters the pieces. Choosing a piece starts placement. Place Here adds it to the draft.

Open Details for the selected piece. `LayoutInspector` shows one section at a time and `SpawnInspector` edits teams, coordinates and heading. Keep numeric fields local until blur or Enter so each edit has one undo step.

`EditorWorldControls` handles world source and detail. Settings owns the palette. Inspector mode, detail and the chunk guide are local preferences and stay out of saved layouts.
