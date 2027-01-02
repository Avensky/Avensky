# Vesper swimwear and fitted underwear

Vesper's separately fitted base layers live in Apparel → Underwear. The bra and briefs slots accept different styles. Choosing a fitted piece previews it by revealing the corresponding part of the outfit. The normal Equip and Discard actions apply. Restore a top, skirt or trousers to layer the outfit again. Selecting the built-in bra or briefs restores its existing cut and dye controls.

The outerwear catalog holds the connected dress from style 02 and the separate wrap skirt from style 03. Style 01 has a separate garter belt. Keep draped skirt panels, long hanging ribbons, straps, and their hardware with the garment that supports them. The full Vesper donor is `/models/characters/female/wardrobe/vesper-body.glb`. Fit to its complete skin, retain its joint order and inverse binds, and export only the garment geometry plus its rig. A cut actor body can omit precisely the skin these panels need to cover.

Private GLBs install at `frontend/public/models/characters/female/wardrobe/swimwear/`. Regenerate the shared rows with `node frontend/scripts/index-vesper-swimwear.mjs /private/fits`. The indexer checks the 32 expected files against Vesper’s reference rig before writing the catalog. The `swimwear-exports.json` catalog carries the garment slot, UI label, material dye defaults, byte length and SHA-256 for each export. Start the local frontend after installing the files. The browser's existing asset definitions show these foundation cards when their models are installed. Re-equipping a fitted piece restores its own saved dye. The built-in cuts retain their original save keys.

For future imports, request an OBJ or FBX per garment with a rest-pose source avatar and units, named pattern groups, UVs, a material assignment list and the matching maps for every style. Use a separate opacity map where lace contains holes. Supply base color, OpenGL normals, roughness and metallic maps, plus dye masks when fabric and hardware share an atlas. Keep material channels `fabric`, `binding` and `hardware` explicit in the GLB material extras (`tintChannel`). Only list a binding control in the catalog when that channel exists. A provisional solid is a fit preview until the corresponding surface maps arrive.

Use the collection's release catalog and its private publisher for staging. After all garment checksums have been read back, register `packages/wardrobe-catalog/swimwear-exports.json` in the staging private asset catalog registry. Test both mixed underwear and concealed layers in the signed-in wardrobe.

## Artist materials and motion checks

The 32 fitted exports share one verified texture set per style. Keep each top and bottom independently dyeable. When reindexing, retain the reviewed `pbrAtlasSha256` only for byte-identical maps with matching texture semantics, sampler and UV layout. The geometry indexer alone cannot certify atlas sharing.

- **08 Lace panel** and **09 Cutout** use the artist's opacity in the base texture on UV0. Blend the lace and keep the bindings and metal fittings opaque. Preserve the body behind the openings. The revised shoulder fit also moves the back adjusters with the straps on 09.
- **10 Side tie** uses the original solid weave, OpenGL normal and surface maps. The source has no opacity map. Keep its ties and openings in the mesh.

With the private fit directory, Vesper actor and complete body donor installed, set `VESPER_SWIM_MODELS`, `VESPER_ACTOR` and `VESPER_BODY` and run `node --test tests/vesper-swimwear.test.mjs` from `frontend`. The material check decodes the six replacement exports and samples the UVs used by the lace triangles. Without those private inputs, record the skipped checks separately.

In the signed-in wardrobe, inspect 08 and 09 front and back, including oblique views against both light and dark dyes. Check the shoulder straps during a swim stroke and the 09 back adjusters during a run. Inspect the side bands while walking and the hip crease during bench sit and stand. A mesh crossing can be hidden inside a fold. Check for visible breaks before signing off. Mix an 08 top and 09 bottom, cover and reveal them, then discard to verify the equipped outfit is unchanged.
