import test from "node:test";
import assert from "node:assert/strict";
import { cityParcels, parcelBlocks, parcelDefault, parcelIndex, sites } from "../src/worldBuilder/generation/cityParcels.ts";
import { shopFascia } from "../src/worldBuilder/generation/exchangeStreet.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { nearbyParcels, parcelFiles } from "../src/worldBuilder/scene/parcelPack.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { liveDrivingMap, liveCircuit, parkingBays } from "../src/navigation/lanes/liveDrivingMap.ts";

test("Seven walkable blocks hold independent units with setbacks on every street",()=>{
  for(const shops of [2,3,4]){
    const recipe={...parcelDefault,shops},blocks=parcelBlocks(recipe);
    assert.equal(blocks.length,7);
    assert.deepEqual(blocks,parcelBlocks(recipe));
    assert.notDeepEqual(blocks,parcelBlocks({...recipe,seed:42}));
    const units=blocks.flatMap(b=>b.buildings);
    assert.equal(units.filter(o=>o.piece==="parcel-shop").length,shops*4);
    assert.equal(new Set(units.map(o=>o.id)).size,shops*4+7);
    for(const {pad,buildings} of blocks) for(const o of buildings){
      const shop=o.piece==="parcel-shop";
      assert.equal(o.position[1],.04);
      if(shop){
        assert.equal(o.yaw,Math.sign(o.position[0]-pad.position[0])*90);
        assert.equal(o.parts.filter(p=>p.solid!==false).length,1);
        const sign=shopFascia(o);
        assert.ok(sign.position[1]*o.size[1]>3.85 && sign.size[1]*o.size[1]>.8);
      }else assert.deepEqual(o.size,sites[parcelIndex(o.piece)].size);
      for(const p of o.parts) for(const axis of [0,2]){
        const i=shop?2-axis:axis;
        const extent=(Math.abs(p.position[i])+p.size[i]/2)*o.size[i];
        assert.ok(Math.abs(o.position[axis]-pad.position[axis])+extent+3<pad.size[axis]/2,o.id);
      }
    }
  }
  for(const bad of [{shops:1},{shops:5},{seed:-1},{seed:1.1},{seed:2**32},{below:3},{start:"roof"}])
    assert.throws(()=>cityParcels({...parcelDefault,...bad}));
});

test("The saved Exchange grid connects in both directions to Civic Center and every bay",()=>{
  const street={x:2.5,y:0,z:-278};
  for(const below of [1,2]){
    const layout=cityParcels({...parcelDefault,below,shops:4});
    const map=parseMapText(mapExport(lakeMap(layout))),doc=map.authored_layout;
    assert.ok(Buffer.byteLength(JSON.stringify({action:"editor_apply",document:map}))<1024*1024);
    assert.equal(doc.groups.filter(g=>g.parentId==="exchange-district").length,7);
    for(const o of doc.objects.filter(o=>o.piece==="parcel-shop" || parcelIndex(o.piece)!==undefined)){
      const unit=doc.groups.find(g=>g.id==="unit-"+o.id);
      assert.deepEqual(unit.objectIds,[o.id]);
      assert.ok(unit.parentId.startsWith("exchange-block-"));
    }
    const graph=liveDrivingMap(map,"",0,0),lap=liveCircuit(graph).track;
    assert.equal(lap.name,"Downtown Circuit");
    assert.ok(lap.metres>1620 && lap.metres<1630);
    const lanes=graph.lanes.filter(l=>l.road.startsWith("parcel-road-"));
    assert.equal(lanes.length,44);
    for(const {start:a,end:b,road} of lanes){
      const point={x:(a.x+b.x)/2,y:0,z:(a.z+b.z)/2};
      assert.ok(drivingDirections(graph,street,Math.PI,point),road);
      assert.ok(drivingDirections(graph,point,undefined,street),road);
    }
    const bays=parkingBays(graph);
    assert.equal(bays.length,32*(1+below));
    for(const {id,position:[x,y,z]} of bays){
      const place={x,y:y-.003,z,parkingBayId:id};
      const to=drivingDirections(graph,street,Math.PI,place),from=drivingDirections(graph,place,undefined,street);
      assert.ok(to && from && Math.abs(to.at(-1).y-place.y)<.01 && Math.abs(from[0].y-place.y)<.01,id);
    }
    const closed=liveDrivingMap(map,"parcel-road-civic",0,0);
    assert.ok(!drivingDirections(closed,street,Math.PI,lap.points[0]));
    assert.ok(liveCircuit(closed).track);
  }
});

test("Local detail checks the archive and streams two nearby rotated footprints with hysteresis",async()=>{
  await assert.rejects(parcelFiles(new Blob(["bad"])),/original/);
  await assert.rejects(parcelFiles({size:75735022,slice:()=>new Blob(["bad"])}),/Foundry/);
  const items=parcelBlocks(parcelDefault).flatMap(b=>b.buildings).filter(o=>parcelIndex(o.piece)!==undefined);
  assert.equal(items.length,7);
  assert.deepEqual(nearbyParcels(items,2.5,-278,[]),["parcel-arcade","parcel-flatironsouth"]);
  assert.deepEqual(nearbyParcels(items,-600,-600,[]),[]);
  assert.deepEqual(nearbyParcels(items,-49,-373,[]),["parcel-crowneast","parcel-crownwest"]);
  assert.deepEqual(nearbyParcels(items,21,-326,[]),["parcel-flatironnorth","parcel-flatironsouth"]);
  const joined=parcelBlocks({...parcelDefault,split:false}).flatMap(b=>b.buildings).filter(o=>parcelIndex(o.piece)!==undefined);
  assert.equal(joined.length,5);
  assert.deepEqual(nearbyParcels(joined,2.5,-278,[]),["parcel-arcade","parcel-flatiron"]);
  await assert.rejects(parcelFiles({size:77214826,slice:()=>new Blob(["bad"])}),/Foundry/);
  const long={...joined.at(-1),position:[0,0,0],yaw:90};
  assert.deepEqual(nearbyParcels([long],130,0,[]),[long.id]);
  assert.deepEqual(nearbyParcels([long],0,100,[]),[]);
  assert.deepEqual(nearbyParcels([long],0,100,[long.id]),[long.id]);
});


test("Split landmarks leave two open passages and have independent transforms and scopes",()=>{
  const layout=cityParcels(),find=id=>layout.objects.find(o=>o.id==="parcel-"+id);
  for(const [a,b,axis] of [["crownwest","crowneast",0],["flatironnorth","flatironsouth",2]]){
    const left=find(a),right=find(b);
    const gap=right.position[axis]-right.size[axis]/2-left.position[axis]-left.size[axis]/2;
    assert.ok(gap>1.99 && gap<6);
    const units=[left,right].map(o=>layout.groups.find(g=>g.id==="unit-"+o.id));
    assert.equal(units[0].parentId,units[1].parentId);
    assert.notEqual(units[0].id,units[1].id);
    assert.notEqual(left.parts,right.parts);
    for(const o of [left,right])for(const part of o.parts.filter(p=>p.solid))
      for(const i of [0,2])assert.ok(Math.abs(part.position[i])+part.size[i]/2<=.501,o.id);
  }
});

test("Furnishing stays on the walk, leaves doors clear and preserves roads, shops and spawns",()=>{
  for(const shops of [2,3,4]){
    const recipe={...parcelDefault,shops,below:2};
    const full=cityParcels(recipe),bare=cityParcels({...recipe,furnished:false});
    const byId=new Map(full.objects.map(o=>[o.id,o]));
    assert.deepEqual(full.spawns,bare.spawns);
    for(const o of bare.objects.filter(o=>o.id.startsWith("parcel-") || o.piece==="parcel-shop"))
      assert.deepEqual(byId.get(o.id),o);
    assert.equal(bare.objects.filter(o=>o.piece==="street-planter").length,0);
    assert.equal(full.objects.filter(o=>o.piece==="street-planter").length,36+4*shops);
    assert.equal(full.objects.filter(o=>o.piece==="street-bench").length,14);
    assert.equal(full.objects.filter(o=>o.id.startsWith("exchange-zebra-")&&!o.solid).length,8);
    for(const block of full.groups.filter(g=>g.parentId==="exchange-district")){
      const [pad,...items]=block.objectIds.map(id=>byId.get(id));
      assert.equal(pad.piece,"sidewalk");
      if(pad.size[2]>100)for(const o of items)
        assert.ok(Math.abs(o.position[2]+325.5)-Math.max(o.size[0],o.size[2])/2>3,o.id);
      const solids=items.filter(o=>o.solid);
      const bounds=solids.flatMap(o=>o.parts.filter(p=>p.solid!==false).map(p=>{
        const a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
        const [x,,z]=p.position.map((v,i)=>v*o.size[i]);
        const [w,,d]=p.size.map((v,i)=>v*o.size[i]);
        return {id:o.id,x:o.position[0]+c*x+s*z,z:o.position[2]-s*x+c*z,
          dx:(Math.abs(c*w)+Math.abs(s*d))/2,dz:(Math.abs(s*w)+Math.abs(c*d))/2};
      }));
      for(const b of bounds){
        assert.ok(Math.abs(b.x-pad.position[0])+b.dx<pad.size[0]/2,b.id);
        assert.ok(Math.abs(b.z-pad.position[2])+b.dz<pad.size[2]/2,b.id);
        for(const door of full.objects.filter(o=>o.piece==="parcel-shop"))
          assert.ok(Math.abs(door.position[2]-b.z)>b.dz+1.25 || Math.abs(door.position[0]-b.x)>16+b.dx,b.id);
        for(const other of bounds)if(other.id!==b.id)
          assert.ok(Math.abs(other.x-b.x)>other.dx+b.dx || Math.abs(other.z-b.z)>other.dz+b.dz,b.id+" vs "+other.id);
      }
    }
  }
});
