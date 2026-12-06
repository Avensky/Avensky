import assert from "node:assert/strict";
import test from "node:test";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { footprint, parseLayout, pieceById, removePiece } from "../src/worldBuilder/document/layoutDocument.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { geographicDistrict, geoDefault } from "../src/worldBuilder/generation/geoDistrict.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { previewWestRidge } from "../src/worldBuilder/generation/westRidge.ts";

const waterfront=(scale=.8,relief="Hills")=>geographicDistrict({...geoDefault,scale,relief,waterfront:true}).layout;
function extend(layout) {
  const result=previewWestRidge(layout);
  assert.equal(result.ok,true,result.reason);
  return result.layout;
}

test("append preserves saved edits, scope membership and both spawns through a layout round trip",()=>{
  const original=waterfront();
  original.title="My waterfront edit";
  original.objects[0].name="My first road";
  original.objects[0].locked=true;
  original.spawns[0].yaw+=3;
  const snapshot=structuredClone(original), layout=extend(original);
  assert.deepEqual(original,snapshot);
  assert.deepEqual(layout.spawns,original.spawns);
  assert.deepEqual(layout.groups.slice(0,original.groups.length),original.groups);
  assert.deepEqual(layout.objects.slice(0,original.objects.length),original.objects);
  assert.equal(layout.title,original.title);
  assert.equal(JSON.stringify(parseLayout(JSON.parse(JSON.stringify(layout)))),JSON.stringify(layout));
  const added=layout.objects.slice(original.objects.length);
  const groups=layout.groups.slice(original.groups.length);
  assert.deepEqual(groups.map(g=>g.name),["West Ridge","Library Square"]);
  assert.equal(groups[1].parentId,groups[0].id);
  assert.deepEqual(groups.flatMap(g=>g.objectIds).sort(),added.map(o=>o.id).sort());
  assert.match(previewWestRidge(layout).reason,/already/);
  const get=id=>added.find(o=>o.id==="west-ridge-"+id);
  assert.equal(get("library").name,"West Ridge Library");
  for (const id of ["bookstore","laundromat","corner-shops","market"]) {
    const store=get(id), template=pieceById(store.piece);
    assert.deepEqual(store.model,template.model);
    assert.equal(store.solid,true);
    assert.ok(store.position[1]>get("lot").position[1]);
  }
  for (const tree of added.filter(o=>o.id.startsWith("west-ridge-park-tree-"))) {
    assert.ok(pieceById(tree.piece) && tree.piece.startsWith("stage-tree-"));
    assert.equal(tree.solid,false);
  }
});

test("both approaches join old pavement in both directions and all lanes clear the physical terrain",()=>{
  for (const [scale,relief] of [[.55,"Hills"],[.65,"Flat"],[.8,"Hills"],[.8,"Valley"],[.95,"Valley"],[1,"Hills"]]) {
    const original=waterfront(scale,relief), layout=extend(original);
    const added=layout.objects.slice(original.objects.length);
    const floor=landSurvey(layout.objects.filter(o=>!o.id.endsWith("-pavement"))),{lanes}=buildDrivingMap(layout.objects);
    const counts=new Map();
    for (const lane of lanes) counts.set(lane.road,(counts.get(lane.road)??0)+1);
    for (const road of added.filter(o=>o.piece==="excavated-road")) {
      assert.equal(counts.get(road.id),2,road.id+" must have two usable lanes");
      const {a,b}=excavationRun(road),dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
      assert.ok(Math.abs(a[1]-b[1])/len<.211,road.id+" grade");
      for(let i=0;i<=Math.ceil(len/2);i++) for(const side of [-5,-2.25,0,2.25,5]) {
        const t=i/Math.ceil(len/2),x=a[0]+t*dx+side*dz/len,z=a[2]+t*dz-side*dx/len;
        const surface=floor(x,z);
        assert.ok(surface!==undefined && a[1]+(b[1]-a[1])*t>surface+.01,road.id+" terrain intrudes");
      }
    }
    for (const [id,pad] of [["harbor","geo-junction-8"],["pacific","geo-junction-0"]]) {
      const first=added.find(o=>o.id==="west-ridge-"+id+"-road-0");
      const pavement=added.find(o=>o.id==="west-ridge-"+id+"-pavement");
      const surface=landSurvey([pavement]);
      for (const slab of added.filter(o=>o.id.startsWith("west-ridge-"+id+"-road-"))) {
        const {a,b}=excavationRun(slab);
        const middle=[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2];
        const lift=surface(middle[0],middle[2])-middle[1];
        assert.ok(lift>=.010 && lift<=.112,"continuous tire contact layer");
      }
      const {a}=excavationRun(first),apron=original.objects.find(o=>o.id===pad);
      assert.ok(Math.hypot(a[0]-apron.position[0],a[2]-apron.position[2])<.01);
      assert.ok(Math.abs(a[1]-(apron.position[1]+apron.size[1]))<.02);
      assert.ok(lanes.some(l=>l.road===first.id && l.next.some(i=>!lanes[i].road.startsWith("west-ridge-"))));
      assert.ok(lanes.some(l=>!l.road.startsWith("west-ridge-") && l.next.some(i=>lanes[i].road===first.id)));
    }
    const edge=original.objects.filter(o=>/^geo-garden--1(?:-|$)/.test(o.id)).flatMap(footprint);
    const seam=Math.min(...edge.map(p=>p[1]));
    const oldFloor=landSurvey(original.objects), newFloor=landSurvey(added.filter(o=>o.id.startsWith("west-ridge-headland-")));
    for (const [x,z] of edge.filter(p=>Math.abs(p[1]-seam)<.01)) {
      const u=x+.003>Math.max(...edge.map(p=>p[0])) ? x-.003 : x+.003;
      assert.ok(Math.abs(oldFloor(u,z+.01)-newFloor(u,z-.01))<.05,"park seam");
    }
  }
});

test("an occupied square, a missing original gateway, an ID conflict or a different map prevents an append",()=>{
  const source=waterfront(),layout=extend(source);
  const lib=layout.objects.find(o=>o.id==="west-ridge-library");
  const place=colliderBox("my-shack","building",lib.position,[10,4,10]);
  function rejected(doc,reason) {
    const snapshot=JSON.stringify(doc);
    const result=previewWestRidge(doc);
    assert.equal(result.ok,false);
    assert.match(result.reason,reason);
    assert.equal(JSON.stringify(doc),snapshot);
  }
  rejected({...source,base:"overlay"},/standalone/);
  rejected({...source,repeat:true},/standalone/);
  rejected({...source,groups:[]},/saved Depot Quarter/);
  rejected({...source,objects:source.objects.filter(o=>o.id!=="geo-junction-8")},/junctions/);
  rejected({...source,objects:[...source.objects,place]},/overlaps/);
  rejected({...source,objects:[...source.objects,{...place,id:"west-ridge-library",position:[800,5,0]}]},/already uses/);
  const outlying={...place,position:[lib.position[0],0,lib.position[2]-180]};
  rejected({...source,objects:[...source.objects,outlying]},/headland/);
});

test("moving, disabling, narrowing or removing an approach slab drops only its stale pavement",()=>{
  const original=extend(waterfront());
  const id="west-ridge-harbor-road-5",bed="west-ridge-harbor-pavement",other="west-ridge-pacific-pavement";
  for (const changed of [
    removePiece(original,id),
    ...[{solid:false},{position:[500,4,500]},{size:[30,.5,8]}].map(edit=>parseLayout({...original,
      objects:original.objects.map(o=>o.id===id?{...o,...edit}:o)})),
  ]) {
    assert.ok(!changed.objects.some(o=>o.id===bed));
    assert.ok(changed.objects.some(o=>o.id===other));
    assert.ok(!changed.groups.some(g=>g.objectIds.includes(bed)));
  }
});
