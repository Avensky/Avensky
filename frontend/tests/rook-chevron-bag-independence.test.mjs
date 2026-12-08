import assert from "node:assert/strict";
import test from "node:test";
import catalog from "../../packages/wardrobe-catalog/rook-layer-pieces.json" with { type: "json" };
import hood from "../../packages/wardrobe-catalog/rook-layer-support.json" with { type: "json" };
import { createServer } from "vite";

test("Chevron flap bag is a standalone pouch across shirts and belts", async () => {
  const vite=await createServer({
    server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom",logLevel:"error",
    define:{
      __ROOK_DORIAN_ENABLED__:"true",
      __STAGING_ASSET_RELEASE__:"null",
      __ROOK_LAYER_ASSET_PATHS__:JSON.stringify([...catalog.filter(x=>x.source==="medieval").map(x=>x.url),hood.url]),
      __DRESSING_ROOM_IMPORTED_IDS__:JSON.stringify(["dorian-original-06"]),
    },
  });
  try {
    const {withRookLayer,previewRookPiece,rookLayersFor,rookMedievalOutfit,withRookDye}=
      await vite.ssrLoadModule("/src/game/characters/rookWardrobe.ts");
    const {getRookLayer,validRookWardrobe}=
      await vite.ssrLoadModule("/src/game/characters/rookWardrobeValidation.ts");
    const id="rook-medieval:pouch-outfit-01";
    const bag=getRookLayer(id);
    assert.equal(bag.slot,"pouch");
    assert.deepEqual(bag.requires,undefined,"Chevron bag may attach without the original outfit");
    const original={id:"jules-okafor",outfit:"dorian-original-06",
      rookWardrobe:{slots:{top:"dorian-original-06:shirt",pants:"rook-base:pants",shoes:"rook-base:shoes",
        belt:"rook-base:belt"}}};
    const preview=previewRookPiece(original,bag);
    assert.equal(preview.rookWardrobe.slots.top,"dorian-original-06:shirt");
    assert.equal(preview.rookWardrobe.slots.belt,"rook-base:belt");
    assert.equal(preview.rookWardrobe.slots.pouch,id);
    assert.equal(validRookWardrobe(preview.rookWardrobe),true);
    const dyed=withRookDye(preview,id,"bag","#374857");
    assert.equal(dyed.rookWardrobe.dyes[id].bag,"#374857");
    const newShirt=withRookLayer(dyed,"top","rook-medieval:shirt-01");
    assert.equal(newShirt.rookWardrobe.slots.pouch,id,"shirt changes retain independent bag");
    assert.equal(newShirt.rookWardrobe.slots.top,"rook-medieval:shirt-01");
    const noBelt=withRookLayer(newShirt,"belt");
    assert.equal(noBelt.rookWardrobe.slots.pouch,id,"removing belt leaves independent bag");
    const removed=withRookLayer(noBelt,"pouch");
    assert.equal(removed.rookWardrobe.slots.pouch,undefined);
    assert.equal(removed.rookWardrobe.slots.top,"rook-medieval:shirt-01");
    assert.deepEqual(rookLayersFor(original),original.rookWardrobe,"previews don't mutate source save");
    const full=rookMedievalOutfit(original,1);
    assert.equal(full.rookWardrobe.slots.top,"rook-medieval:outfit-01");
    assert.equal(full.rookWardrobe.slots.belt,"rook-medieval:belt-outfit-01");
    assert.equal(full.rookWardrobe.slots.pouch,id,"full Chevron set still includes bag");
    assert.equal(validRookWardrobe(full.rookWardrobe),true);
  } finally { await vite.close(); }
});
