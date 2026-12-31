import assert from "node:assert/strict";
import test from "node:test";
import { MODEL_ASSETS, modelAsset, newModel } from "../src/worldBuilder/models/modelCatalog.ts";
import { landingStageDistance, landingStageLod, landingStageRole } from "../src/worldBuilder/models/landingStageModel.ts";
import { isMooringPier, mooringPierFrame } from "../src/worldBuilder/generation/pierMooring.ts";
import { makePieceObject, pieceById, layoutJSON, parseLayoutText, emptyLayout } from "../src/worldBuilder/document/layoutDocument.ts";

test("measured pier modules register as editable prefabs with valid physical surfaces and revisions", () => {
  const assets = MODEL_ASSETS.filter(asset => asset.id.startsWith("lsp-"));
  assert.ok(assets.length >= 30);
  const ids = new Set();
  for (const asset of assets) {
    assert.ok(!ids.has(asset.id)); ids.add(asset.id);
    assert.deepEqual(asset.origin,[0,0,0]);
    assert.ok(asset.size.every(v => v > 0 && Number.isFinite(v)));
    assert.equal(asset.lods[0].lod,0);
    assert.ok(asset.lods.every(l => /^[a-f0-9]{64}$/.test(l.sha256) && l.url.startsWith("/models/world/landing-stage-pier/")));
    for (const mesh of asset.colliders) {
      assert.ok(["floor","walls","roof"].includes(mesh.role));
      assert.ok(mesh.vertices.every(p => p.length === 3 && p.every(Number.isFinite)));
      assert.ok(mesh.indices.every(t => t.length === 3 && t.every(i => Number.isInteger(i) && i >= 0 && i < mesh.vertices.length)));
    }
    const piece=pieceById("prefab-"+asset.id);
    assert.ok(piece,asset.id);
    const item=makePieceObject(piece,"pier-registration",asset.label,[0,4,0],90);
    assert.deepEqual(item.model,newModel(asset));
    const layout={...emptyLayout("coastal_district"),objects:[item]};
    assert.equal(parseLayoutText(layoutJSON(layout)).objects[0].model.source_sha256,asset.lods[0].sha256);
  }
});

test("authored pier detail has stable distance bands and never changes collision", () => {
  const asset=modelAsset("lsp-straight"), model=newModel(asset), before=structuredClone(model);
  assert.equal(landingStageLod(asset,2,"auto"),0);
  assert.equal(landingStageLod(asset,48,"auto",0),0);
  assert.equal(landingStageLod(asset,60,"auto",0),1);
  assert.equal(landingStageLod(asset,140,"auto",1),1);
  assert.equal(landingStageLod(asset,170,"auto",1),2);
  assert.equal(landingStageLod(asset,2,"low"),2);
  assert.equal(landingStageLod(modelAsset("lsp-pontoon"),1000,"auto"),0);
  assert.deepEqual(model,before);
  assert.equal(landingStageRole("MOD_Straight_Deck","LSP_Deck_Wood"),"floor");
  assert.equal(landingStageRole("MOD_Straight_Rail_L_09","LSP_Iron_Main"),"walls");
  assert.equal(landingStageRole("MOD_Kiosk_Body","LSP_Roof_Zinc"),"roof");
  const quay=modelAsset("lsp-marina-guest-quay");
  const item=makePieceObject(pieceById("prefab-"+quay.id),"long-quay","Quay",[0,-1,0],90);
  assert.ok(landingStageDistance(quay,item,{x:0,y:.6,z:46})<2,"standing near the far end retains nearby art");
});

test("native pontoon mooring measures the boarding floor, including rotation and resize", () => {
  const asset=modelAsset("lsp-pontoon");
  const o=makePieceObject(pieceById("prefab-lsp-pontoon"),"native-berth","Native berth",[12,4,20],90);
  o.size=[...asset.size];
  assert.ok(isMooringPier(o));
  const frame=mooringPierFrame(o);
  assert.ok(Math.abs(frame.top-4)<.001,"the deck is at its anchor, not at the top of its railing");
  assert.ok(frame.span>17 && frame.span<19);
  assert.ok(frame.width>4 && frame.width<7);
  assert.equal(frame.yaw,180);
  o.size[0]*=2;
  const resized=mooringPierFrame(o);
  assert.ok(Math.abs(resized.span-frame.span*2)<.001);
  assert.equal(resized.top,frame.top);
  o.model.visible.floor=false; assert.equal(isMooringPier(o),false);
  o.model.visible.floor=true; o.model.collision.floor=false; assert.equal(isMooringPier(o),false);
  o.model.collision.floor=true;
  o.solid=false; assert.equal(isMooringPier(o),false);
  const bank=makePieceObject(pieceById("prefab-lsp-marina-regional-bank-48"),"member-bank","Member bank",[0,.75,0],0);
  assert.equal(isMooringPier(bank),false,"compound banks require a real berth, not their whole bounding rectangle");
});
