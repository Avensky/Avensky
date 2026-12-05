import test from "node:test";
import assert from "node:assert/strict";
import { cityParcels, parcelBlocks, parcelDefault, parcelIndex, sites } from "../src/worldBuilder/generation/cityParcels.ts";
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
    assert.equal(new Set(units.map(o=>o.id)).size,shops*4+5);
    for(const {pad,buildings} of blocks) for(const o of buildings){
      const shop=o.piece==="parcel-shop";
      assert.equal(o.position[1],.04);
      if(shop){
        assert.equal(o.yaw,Math.sign(o.position[0]-pad.position[0])*90);
        assert.equal(o.parts.filter(p=>p.solid!==false).length,1);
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
  assert.equal(items.length,5);
  assert.deepEqual(nearbyParcels(items,2.5,-278,[]),["parcel-arcade","parcel-flatiron"]);
  assert.deepEqual(nearbyParcels(items,-600,-600,[]),[]);
  const long={...items.at(-1),position:[0,0,0],yaw:90};
  assert.deepEqual(nearbyParcels([long],130,0,[]),[long.id]);
  assert.deepEqual(nearbyParcels([long],0,100,[]),[]);
  assert.deepEqual(nearbyParcels([long],0,100,[long.id]),[long.id]);
});
