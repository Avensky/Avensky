import test from "node:test";
import assert from "node:assert/strict";
import { addPiece, emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { initialFinish, paintFaces } from "../src/worldBuilder/document/roomFinishes.ts";

test("Paint a room, keep shared wall sides independent and reset without changing geometry",()=>{
  let doc=emptyLayout("paint_test");
  for(const piece of ["wall","floor","ceiling","wall"]) doc=addPiece(doc,piece,[0,0,0]);
  doc.objects[3].locked=true;
  const [wall,slab,ceiling,locked]=doc.objects;
  const front=paintFaces(doc,new Map([[wall.id,"front"]]),initialFinish);
  const wood={...initialFinish,material:"wood",scale:2,angle:90,roughness:.3};
  const painted=paintFaces(front,new Map([[wall.id,"back"],[slab.id,"front"],[ceiling.id,"back"],[locked.id,"front"]]),wood);
  const copy=parseLayoutText(layoutJSON(painted));
  assert.deepEqual(copy.objects[0].finishes,{front:initialFinish,back:wood});
  assert.deepEqual(copy.objects[1].finishes,{front:wood});
  assert.deepEqual(copy.objects[2].finishes,{back:wood});
  assert.equal(copy.objects[3].finishes,undefined);
  assert.deepEqual(copy.objects.map(o=>o.parts),doc.objects.map(o=>o.parts));
  assert.equal(doc.objects[0].finishes,undefined);
  assert.deepEqual(paintFaces(copy,new Map([[wall.id,"back"]])).objects[0].finishes,{front:initialFinish});
  for(const bad of [{scale:0},{angle:400},{roughness:2},{material:"unlisted"},{tint:"red"}]){
    copy.objects[0].finishes.back={...wood,...bad};
    assert.throws(()=>parseLayoutText(JSON.stringify(copy)),/finish/);
  }
});
