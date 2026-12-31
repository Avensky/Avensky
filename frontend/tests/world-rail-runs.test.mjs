import test from "node:test";
import assert from "node:assert/strict";
import {BufferGeometry,Float32BufferAttribute,Mesh,Vector3,Raycaster,DoubleSide} from "three";
import {railCount,railObjects,railParent,tileDamage} from "../src/worldBuilder/fences/railRuns.ts";
import {stripHighwayEdges} from "../src/worldBuilder/fences/railGeometry.ts";
import {fenceShapes} from "../src/worldBuilder/fences/catalog.ts";
import {transportAssets} from "../src/worldBuilder/models/modelCatalog.ts";
import {measuredPiece} from "../src/worldBuilder/generation/transport.ts";
import {kitAssets} from "../src/worldBuilder/mapKit/catalog.ts";
import {addPiece,emptyLayout,parseLayout} from "../src/worldBuilder/document/layoutDocument.ts";
import {mountainPass} from "../src/worldBuilder/generation/mountainPass.ts";
import meshes from "../../avenlab-server/src/assets/roads/map-kit-colliders.json" with {type:"json"};
import edges from "../../avenlab-server/src/assets/models/highway-rails.json" with {type:"json"};

const blank=emptyLayout("coastal_district");
const place=id=>addPiece(blank,id,[0,0,0]).objects[0];
const fitted=objects=>railObjects(objects).filter(o=>o.id.startsWith("@"));
test("all fitted spans are independent, stable, grade-aware panels",()=>{
  const structures=transportAssets.map(({id})=>measuredPiece(id,id,[0,0,0]));
  const kits=kitAssets.filter(a=>a.id.startsWith("highway_")).map(a=>place("kit-"+a.id));
  for(const [objects,count,total] of [[structures,22,2267],[kits,28,1188]]){
    const panels=fitted(objects);
    assert.equal(new Set(panels.map(o=>railParent(o.id))).size,count);
    assert.equal(railCount(objects),total);
    assert.equal(new Set(panels.map(o=>o.id)).size,total);
    assert.ok(panels.some(o=>o.parts[0].rise));
    for(const p of panels){
      assert.ok(p.destruction.enabled && p.solid && p.size[0]<=3.601,p.id);
      assert.equal(p.parts.filter(a=>a.solid!==false).length,1);
    }
  }
  const exit=structures.find(o=>o.id.endsWith("15m-tunnelexit"));
  const side=fitted([exit]).filter(o=>o.position[0]<0);
  assert.equal(side.length,4);
  assert.ok(side.every(o=>Math.abs(o.position[2])-o.size[0]/2>=.999));
  exit.model.collision.walls=false;
  assert.ok(fitted([exit]).every(p=>!p.solid));
  exit.model.visible.walls=false;
  assert.equal(railCount([exit]),0);
  assert.throws(()=>parseLayout({...blank,objects:Array.from({length:32},(_,i)=>
    measuredPiece("span-"+i,"wb-bridgeset-bridge03",[0,0,0]))}),/4096/);
});
test("Summit keeps editable parking and shoulder pieces, with one new median",()=>{
  const {objects}=mountainPass({seed:41,biome:"forest",levels:2,flicker:false});
  const panels=railObjects(objects);
  assert.equal(railCount(objects),300);
  assert.equal(panels.filter(o=>o.id.startsWith("@viaduct:")).length,65);
  assert.equal(panels.filter(o=>o.id.startsWith("river-rail-")).length,134);
  assert.ok(panels.some(o=>o.id.startsWith("garage-slope-") && o.destruction.enabled));
  const extra={...objects.find(o=>o.id==="viaduct"),id:"other-viaduct"};
  assert.equal(railCount([...objects,extra])-railCount(objects),railCount([extra]));
  // Area placement prefixes every ID, including the editable shoulders.
  const embedded=objects.map(o=>({...o,id:"land-12-"+o.id}));
  assert.equal(railCount(embedded),railCount(objects));
  assert.equal(fitted(embedded).filter(o=>o.id.startsWith("@land-12-viaduct:")).length,65);
});
test("fence variants and legacy straight runs honor placement, overrides and tile damage",()=>{
  for(const id of [...fenceShapes.map(([id])=>id),"downtown-metal-barrier"])
    assert.ok(place(id).destruction.enabled);
  const o=place("highway-guardrail");
  o.parts=o.parts.slice(0,1);
  o.size=[.4,1.05,16];
  o.yaw=90;
  o.position=[2,3,4];
  const parts=railObjects([o]);
  assert.equal(parts.length,5);
  assert.deepEqual(parts.map(o=>+o.position[0].toFixed(2)),[-4.4,-1.2,2,5.2,8.4]);
  assert.deepEqual(parts[2].position.map(Math.round),[2,3,4]);
  assert.equal(railParent(parts[2].id),o.id);
  o.destruction.enabled=false;
  assert.deepEqual(railObjects([o]),[o]);
  assert.equal(tileDamage("1,0/@a:0|-1,2/@b:4|11,0/@c:1",true,1,0),"@a:0");
  assert.equal(tileDamage("old|0,0/@a:0|1,0/@a:1",true,0,0),"old|@a:0");
  assert.equal(tileDamage("@a:0",false,1,0),"@a:0");
});
test("all highway colliders lose raised rails and retain the drivable surface",()=>{
  const down=new Vector3(0,-1,0);
  for(const [id,{runs:[left,right]}] of Object.entries(edges)){
    const {vertices,indices}=meshes.assets.find(a=>a.id===id).colliders[0];
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute(vertices.flat(),3));
    g.setIndex(indices.flat());
    const mesh=new Mesh(g);
    mesh.material.side=DoubleSide;
    const filtered=stripHighwayEdges(id,mesh);
    assert.equal(filtered.length,1,id);
    assert.equal(g.index.count,indices.length*3);
    assert.ok(mesh.geometry.index.count<g.index.count,id);
    for(let i=1;i<left.length-1;i++){
      for(const [a,b] of [[left[i],right.at(-1-i)],[right.at(-1-i),left[i]]]){
        const point=new Vector3(...a),normal=point.clone().sub(new Vector3(...b)).normalize();
        point.y+=.68;
        const hit=new Raycaster(point.addScaledVector(normal,-1),normal,0,2).intersectObject(mesh);
        assert.equal(hit.length,0,id+" blocked at "+i);
      }
      for(const t of [.15,.5,.85]){
        const p=new Vector3(...left[i]).lerp(new Vector3(...right.at(-1-i)),t);
        const ray=new Raycaster(p.clone().addScaledVector(down,-2),down,0,4);
        const hits=ray.intersectObject(mesh);
        assert.ok(hits.some(h=>Math.abs(h.point.y-p.y)<.25),id+" station "+i+" at "+t);
      }
    }
  }
});

test("steel masts stay intact while rail ends and diagonal bend chords disappear",()=>{
  for(const [id,top] of [["kit-highway_29_wide_straight_level",2.99],["kit-highway_27_wide_bend87_level",3.22]]){
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute([
      10,-.35,6,10,top,6,10.2,0,6,
      -1.2,1,6,-1.3,1.1,6,-1.4,1,6,
      0,0,0,1,0,0,1,id.includes("_27_")?2.2:1,1
    ],3));
    g.addGroup(0,6,0);
    g.addGroup(6,3,1);
    const mesh=new Mesh(g);
    stripHighwayEdges(id,mesh);
    assert.deepEqual([...mesh.geometry.index.array],[0,1,2],id);
    assert.deepEqual(mesh.geometry.groups.map(group=>group.count),[3,0]);
    assert.equal(g.index,null);
    assert.equal(g.groups[0].count,6);
  }
});

import './helpers/trolleyGuidePicking.mjs';
