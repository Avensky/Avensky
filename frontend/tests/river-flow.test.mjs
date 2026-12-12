import test from "node:test";
import assert from "node:assert/strict";
import { riverFlowAt, riverFlowField } from "../src/worldBuilder/generation/riverFlow.ts";
import { riverValley } from "../src/worldBuilder/generation/riverValley.ts";
import { lakeAster } from "../src/worldBuilder/generation/lakeAster.ts";
import { pondGarden } from "../src/worldBuilder/generation/parkPond.ts";

const doc=riverValley(), water=doc.objects.filter(o=>o.piece==="excavated-water");
const close=(a,b)=>assert.ok(Math.abs(a-b)<.00001,`${a} differs from ${b}`);

test("downstream distance and cross-channel coordinates agree along every shared row boundary",()=>{
  const field=riverFlowField(doc.objects);
  assert.equal(field.size,120);
  let turns=0;
  for (let i=0;i<water.length;i++) {
    const flow=field.get(water[i].id), center=riverFlowAt(flow,water[i].position[0],water[i].position[2]);
    close(Math.hypot(...center.direction),1);
    assert(center.direction[1]>.5,"flow must continue downstream around bends");
    if (Math.abs(center.direction[0])>.2) turns++;
    assert(flow.end[2]>flow.start[2]);
    if (i===water.length-1) continue;
    const next=field.get(water[i+1].id);
    assert.deepEqual(flow.end,next.start);
    for (const offset of [-8,0,8]) {
      const x=flow.end[0]+offset, z=water[i].position[2]+water[i].size[2]/2;
      const a=riverFlowAt(flow,x,z), b=riverFlowAt(next,x,z);
      close(a.distance,b.distance);close(a.cross,b.cross);close(a.halfWidth,b.halfWidth);
      close(a.direction[0],b.direction[0]);close(a.direction[1],b.direction[1]);
    }
  }
  assert(turns>40,"river flow follows the bends, not a fixed global direction");
});

test("a rotated and translated river retains the same downstream phase and bank coordinates",()=>{
  const angle=37*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const transform=([x,y,z])=>[c*x+s*z+81,y+4,-s*x+c*z-23];
  const moved=water.map(o=>({...o,id:"land-1-"+o.id,position:transform(o.position),yaw:37}));
  const original=riverFlowField(doc.objects), shifted=riverFlowField(moved);
  for (let i=0;i<water.length;i++) for (const offset of [-6,0,6]) {
    const [x,y,z]=water[i].position, [px,,pz]=transform([x+offset,y,z]);
    const a=riverFlowAt(original.get(water[i].id),x+offset,z);
    const b=riverFlowAt(shifted.get(moved[i].id),px,pz);
    close(a.distance,b.distance);close(a.cross,b.cross);close(a.halfWidth,b.halfWidth);
    close(c*a.direction[0]+s*a.direction[1],b.direction[0]);
    close(-s*a.direction[0]+c*a.direction[1],b.direction[1]);
  }
});

test("render subsets use resident channel frames and ordinary ponds keep their non-directional ripples",()=>{
  const resident=riverFlowField(doc.objects), selected=water[60];
  const visible=water.filter((_,i)=>i>=40 && i<80 && i!==60);
  // Renderer visibility and selected-object exclusion index this resident
  // field; none of those operations may rebuild a truncated channel.
  const localFrames=visible.map(o=>resident.get(o.id));
  assert.equal(localFrames[0],resident.get(water[40].id));
  assert.equal(riverFlowField(doc.objects).get(selected.id),resident.get(selected.id));
  assert(resident.get(water[40].id).start[2]>100);
  assert.equal(riverFlowField(lakeAster().objects).size,0);
  assert.equal(riverFlowField(pondGarden("park")).size,0);
  assert.equal(riverFlowField([{...selected,solid:true}]).size,0);
});
