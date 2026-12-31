import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clothingChange, stepDressing, pullOn, waistFit } from "../src/game/characters/clothingChange.ts";

const initial = { character: {id:"mara-vega"}, outfit:{id:"dockwear"}, appearance:{hair:"braid"},
  garments:{}, removedClothing:[], bag:false };

test("select a dressing gesture from the changed clothing, including Rook layers", () => {
  const change = patch => clothingChange(initial, {...initial,...patch})?.id;
  assert.equal(change({garments:{top:"top-01"}}), pullOn.id);
  assert.equal(change({garments:{dress:"local-tennis-dress"}}), pullOn.id);
  assert.equal(change({garments:{pants:"pants-01"}}), waistFit.id);
  assert.equal(change({removedClothing:["skirt"]}), waistFit.id);
  assert.equal(change({removedClothing:["sleeves"]}), "109");
  assert.equal(change({garments:{shoes:"local-wave-wedges"}}), "110");
  assert.equal(change({removedClothing:["hat"]}), "188");
  assert.equal(clothingChange({...initial, appearance:{color:"#826911"}}, {
    ...initial, appearance:{hair:"natural"}, garments:{skirt:"skirt-01"},
  })?.id, waistFit.id);
  const rook = {...initial, character:{id:"jules-okafor"}, rookWardrobe:{slots:{}}};
  assert.equal(clothingChange(rook,{...rook,rookWardrobe:{slots:{outer:"coat"}}}).id,pullOn.id);
  for (const patch of [{}, {appearance:{hair:"braid",color:"#ffffff"}}, {bag:true,removedClothing:["hat"]},
      {appearance:{hair:"bob"},removedClothing:["hat"]}, {character:{id:"other"},garments:{pants:"pants-01"}}]) {
    assert.equal(change(patch), undefined);
  }
});

test("change once at contact for every supported frame rate", () => {
  for (const hz of [15,30,60,120]) for (const slot of ["top","skirt","shoes","hat","sleeves"]) {
    const take = clothingChange(initial, {...initial,removedClothing:[slot]});
    assert.equal(stepDressing(take,10), "play");
    let swaps=0, step=0;
    for (;step<3*hz + 100;step++) {
      const action=stepDressing(take,1/hz);
      if(action==="swap") { swaps++; assert.equal(take.progress,take.swap); }
      if(action==="done") break;
    }
    assert.equal(swaps,1);
    assert.equal(take.progress,1);
  }
});

test("twelve distinct NPC date stories have complete paths and four themes", () => {
  const stories=JSON.parse(readFileSync(new URL("../../avenlab-server/src/social/relationships/stories.json",import.meta.url),"utf8"));
  assert.equal(stories.length,12);
  assert.equal(new Set(stories.map(s=>s.id)).size,12);
  for (const theme of ["coast","neighborhood","music","rivalry"]) {
    assert.equal(stories.filter(s=>s.theme===theme).length,3);
  }
  for(const s of stories) {
    for (const field of ["opening","playful","sincere","playfulReply","sincereReply","offer","accept","decline","together","solo"]) {
      assert.ok(s[field].trim().length>0);
    }
    assert.notEqual(s.together,s.solo);
  }
});
