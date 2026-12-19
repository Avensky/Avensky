import test from "node:test";
import assert from "node:assert/strict";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";
import { emptyLayout, parseLayout } from "../src/worldBuilder/document/layoutDocument.ts";
import {
  applySectorEditAcceptance,
  beginSectorEdit,
  prepareSectorEditAcceptance,
  previewSectorEdit,
  saveSectorEdit,
} from "../src/worldBuilder/document/sectorEditTransaction.ts";
import { selectedRoundaboutAccess } from "../src/worldBuilder/generation/roundabouts.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import {
  commitWorldProject,
  makeWorldProject,
  readStoredWorldProject,
  updateStoredWorldProject,
  updateWorldProjectSectorAcceptance,
} from "../src/worldBuilder/state/worldProjectStorage.ts";

const hash = letter => letter.repeat(64);
const local = (id, x) => ({ id, name:id, piece:"terrain-grid", position:[x,0,0], size:[8,.2,8],
  yaw:0, color:"#505457", locked:false, solid:true, parts:[],
  terrain:{columns:2,points:[[-.5,.5,-.5],[-.5,.5,.5],[.5,.5,-.5],[.5,.5,.5]]} });

function fixture(kitId, acceptedName) {
  const placed = placeSceneKit(emptyLayout("binational_practice"), kitId, null, [0,4,0], 37);
  const group = placed.layout.groups.find(entry => entry.id === placed.groupId);
  const approach = placed.layout.objects.find(object => group.objectIds.includes(object.id) &&
    object.piece.startsWith("section-street-"));
  const east = local(`${kitId}-east-local`, 96);
  const layout = parseLayout({ ...placed.layout, title:`Accepted ${kitId}`, spawns:[],
    objects:[...placed.layout.objects,east] });
  const manifest = {
    format:"avensky-regional-manifest", version:3, world_id:"sd_baja",
    map_id:layout.map_id, source_hash:hash("6"),
    sectors:[
      {id:"u4-west",bounds:[-256,-256,256,256],object_ids:[...group.objectIds],dependencies:[],source_hash:hash("7")},
      {id:"u4-east",bounds:[64,-256,256,256],object_ids:[east.id],dependencies:[...group.objectIds],source_hash:hash("8")},
    ],
    shared_features:[{object_id:approach.id,owner_sector_id:"u4-west",sector_ids:["u4-west","u4-east"]}],
  };
  const transaction = beginSectorEdit(layout, manifest, "u4-west");
  const patch = saveSectorEdit(previewSectorEdit(transaction,
    [{...approach,name:acceptedName}], manifest), manifest);
  const receipt = prepareSectorEditAcceptance(manifest, patch, hash("a"),
    {"u4-west":hash("b"),"u4-east":hash("c")});
  const accepted = applySectorEditAcceptance(layout, manifest, patch, receipt);
  const source = {
    schema_version:2, map_id:layout.map_id,
    coordinate_system:{units:"meters",up_axis:"y",forward_axis:"-z"},
    cell:[512,512], surface:{road_y:4}, layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},
    visuals:[], roads:[], buildings:[], authored_layout:layout, regional_manifest:manifest,
  };
  return { source, layout, approach, accepted };
}

function acceptedLabelEdit(layout, manifest, approachId, name, revisions) {
  const transaction = beginSectorEdit(layout, manifest, "u4-west");
  const approach = transaction.preview_objects.find(object => object.id === approachId);
  assert.ok(approach);
  const patch = saveSectorEdit(previewSectorEdit(transaction, [{...approach,name}], manifest), manifest);
  const receipt = prepareSectorEditAcceptance(manifest, patch, revisions.source,
    {"u4-west":revisions.owner,"u4-east":revisions.neighbor});
  return { receipt, accepted:applySectorEditAcceptance(layout, manifest, patch, receipt) };
}

test("cold storage preserves twice-accepted Canyon T and Civic approach sockets", async () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  Object.defineProperty(globalThis, "indexedDB", {configurable:true,writable:true,
    value:createProjectIndexedDB().factory});
  try {
    for (const entry of [
      {kitId:"circle-t",count:3,label:"Second accepted Canyon approach"},
      {kitId:"circle-five",count:5,label:"Second accepted Civic approach"},
    ]) {
      const accepted = fixture(entry.kitId, `Accepted ${entry.kitId} approach`);
      const access = selectedRoundaboutAccess(accepted.layout, accepted.approach.id);
      assert.equal(access.approaches.length, entry.count);
      const id = `cold-${entry.kitId}`;
      await commitWorldProject(makeWorldProject({name:id,source:accepted.source},{id}));
      const persist = next => updateStoredWorldProject(id, current =>
        updateWorldProjectSectorAcceptance(current, current.document, next));
      const first = await persist(accepted.accepted);
      const second = acceptedLabelEdit(first.document.authored_layout,
        first.document.regional_manifest, accepted.approach.id, entry.label,
        {source:hash("d"),owner:hash("e"),neighbor:hash("f")});
      await persist(second.accepted);

      const reopened = await readStoredWorldProject(id);
      assert.deepEqual(reopened.sector_edit_acceptance, second.receipt);
      assert.equal(reopened.document.regional_manifest.source_hash, second.receipt.next_source_hash);
      const restored = reopened.document.authored_layout;
      assert.equal(restored.objects.find(object => object.id === accepted.approach.id)?.name,
        entry.label);
      for (const socket of access.approaches) {
        assert.equal(socket.id, `${socket.objectId}:road`);
        assert.deepEqual(selectedRoundaboutAccess(restored, socket.objectId), access);
      }
    }
  } finally {
    if (prior) Object.defineProperty(globalThis, "indexedDB", prior);
    else delete globalThis.indexedDB;
  }
});
