import test from "node:test";
import assert from "node:assert/strict";
import { Ray, Vector3 } from "three";
import { linedTunnel, tunnelProxyColliders } from "../src/worldBuilder/models/tunnelProxy.ts";
import { transportAssets } from "../src/worldBuilder/models/modelCatalog.ts";
import { appendTransport, fitPiece, measuredPiece, roadSocket } from "../src/worldBuilder/generation/transport.ts";
import { mountainPass } from "../src/worldBuilder/generation/mountainPass.ts";
import { parkingReturns, stall, aisle, depth } from "../src/worldBuilder/generation/passParking.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { filterTunnels, tunnelDetail, tunnelFamilies } from "../src/worldBuilder/tunnels/tunnelFamilies.ts";
import { addPiece, emptyLayout, parseLayout, PIECES, MAX_LAYOUT_OBJECTS } from "../src/worldBuilder/document/layoutDocument.ts";

import { parkingStructure } from "../src/worldBuilder/generation/parkingStructure.ts";
import { parkingSites, attachParking } from "../src/worldBuilder/generation/parkingPlacement.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { fixturePlan } from "../src/worldBuilder/scene/fixtureLighting.ts";
import { scopeObjects } from "../src/worldBuilder/document/layoutScopes.ts";

const recipe = {seed:41, biome:"forest", levels:2, flicker:false};
const layout = mountainPass(recipe);
const get = id => layout.objects.find(o => o.id === id);
const near = (a,b) => assert.ok(Math.abs(a-b)<.0001, a+" differs from "+b);
function joined(a,b) {
  near(a.width,b.width);
  a.point.forEach((v,i) => near(v,b.point[i]));
  near(Math.sin((a.yaw-b.yaw)*Math.PI/180),0);
}

test("all measured pieces are placeable with versioned structural proxies", () => {
  assert.equal(new Set(transportAssets.map(a => a.id)).size,145);
  assert.equal(transportAssets.filter(a=>a.paths?.length).length,57);
  assert.equal(transportAssets.filter(a=>a.paths?.length===2).length,4);
  for (const asset of transportAssets) {
    const item = measuredPiece("inspect",asset.id,[17,5,-26]);
    assert.equal(item.solid,asset.solid,asset.id);
    assert.deepEqual(item.size,asset.size);
    assert.match(item.model.source_sha256,/^[a-f0-9]{64}$/);
    assert.ok(asset.colliders.length);
    for(const c of asset.colliders) {
      assert.ok(c.indices.length);
      for (const triangle of c.indices) assert.ok(triangle.every(i=>c.vertices[i]?.every(Number.isFinite)));
    }
    for (const [deck,path] of (asset.paths??[]).entries()) {
      for (const end of [true,false]) {
        const socket=roadSocket(item,end,deck);
        near(socket.width,path.width);
        const fit=fitPiece({...item,yaw:34},socket,end,deck);
        joined(socket,roadSocket(fit,end,deck));
      }
    }
  }
});

test("all four tunnel families retain their measured roads, accessories and saved model identities", () => {
  const expected = { BridgeSet: [19,9], Highway: [32,20], "Tunnel System": [18,15], Segments: [4,3] };
  assert.deepEqual(tunnelFamilies.map(f => f.id),Object.keys(expected));
  const all = filterTunnels(PIECES,"all",false);
  assert.equal(all.length,75);
  assert.equal(all.filter(p => !p.model).length,2);
  assert.equal(filterTunnels(PIECES,"all",true).length,47);
  const original = [...all];
  for (const {id} of tunnelFamilies) {
    const pieces = filterTunnels(all,id,false);
    const roads = filterTunnels(all,id,true);
    assert.deepEqual([pieces.length,roads.length],expected[id]);
    assert.deepEqual(pieces.slice(0,roads.length),roads);
    for (const piece of pieces) {
      const placed = addPiece(emptyLayout("coastal_district"),piece.id,[0,0,0]);
      const saved = parseLayout(JSON.parse(JSON.stringify(placed))).objects[0];
      assert.deepEqual(saved.model,piece.model);
      if (roads.includes(piece)) {
        assert.ok(roadSocket(saved,true).width > 0);
        assert.match(tunnelDetail(piece),/ m$/);
      } else assert.match(tunnelDetail(piece),/Detail/);
    }
  }
  assert.deepEqual(all,original);
});

test("rotated and reversed pieces meet at the deck, incompatible widths and hidden floors fail", () => {
  const bend={...measuredPiece("bend","wb-highway-leftc",[22,1,-5]),yaw:142};
  const doc=parseLayout({...emptyLayout("coastal_district"),objects:[bend]});
  for(const start of [true,false]) for(const reverse of [true,false]) {
    const result=appendTransport(doc,bend,"wb-tunnelsystem-rightc",0,start,reverse);
    joined(roadSocket(bend,!start),roadSocket(result.objects.at(-1),reverse));
  }
  assert.equal(doc.objects.length,1);
  assert.throws(()=>appendTransport(doc,bend,"wb-bridgeset-bridge03"),/width/);
  bend.model.visible.floor=false;
  assert.throws(()=>roadSocket(bend,true),/drivable/);
});

test("the garage ramp leads to the freeway without a junction with the upper street", () => {
  const {lanes}=buildDrivingMap(layout.objects);
  const visited=new Set(lanes.flatMap((l,i)=>l.road==="garage-1-aisle"?[i]:[]));
  for(const i of visited) for(const n of lanes[i].next) visited.add(n);
  const reached=new Set([...visited].map(i=>lanes[i].road));
  for(const road of ["garage-ramp","garage-0-aisle","viaduct","descent","bore","evacuation","ascent","city-crossing"])
    assert.ok(reached.has(road),road);
  assert.equal(reached.has("cross-street-0"),false);
  assert.ok(lanes.some(l=>l.road==="cross-street-0"&&l.next.some(i=>lanes[i].road==="city-crossing")));
  joined(roadSocket(get("evacuation"),true),roadSocket(get("ascent"),true));
  joined(roadSocket(get("ascent"),false),roadSocket(get("city-crossing"),false));
});

test("parking has stable deck-specific return positions, an end ramp and individually damaged rails", () => {
  near(stall,2.7432); near(depth,5.4864); near(aisle,7.3152);
  const returns=parkingReturns(layout.objects);
  assert.equal(new Set(returns.map(r=>r.id)).size,64);
  assert.deepEqual(returns.map(r=>r.position[1]).filter(y=>y===4).length,32);
  const single=mountainPass({...recipe,levels:1,seed:5});
  assert.deepEqual(parkingReturns(single.objects),returns.slice(0,32));
  assert.ok(!single.objects.some(o=>o.id==="garage-ramp"));
  const rails=layout.objects.filter(o=>o.id.startsWith("river-rail-"));
  assert.ok(rails.length>=134 && rails.every(o=>o.solid && o.destruction && o.size[0]<=3.601));
});

test("seeded landscape is reproducible, editable and survives a map round trip", () => {
  assert.deepEqual(mountainPass(recipe),layout);
  assert.equal(layout.ground,false);
  assert.ok(layout.objects.filter(o=>o.piece==="scenic-pine").length>1000);
  assert.ok(!layout.objects.some(o=>o.piece==="pass-flicker"));
  for(const biome of ["desert","hills"]) {
    const alt=mountainPass({...recipe,biome,flicker:true});
    assert.ok(alt.objects.some(o=>o.piece==="pass-flicker"));
    assert.equal(alt.objects.some(o=>o.piece==="scenic-pine"),biome==="hills");
    assert.ok(alt.objects.filter(o=>o.terrain).every(o=>o.solid));
    assert.notDeepEqual(alt.objects.find(o=>o.id==="slope-0-2"),get("slope-0-2"));
  }
  const recovered=parseMapText(mapExport({...lakeMap(layout),authored_layout:layout})).authored_layout;
  assert.deepEqual(recovered,layout);
});

test("dense projects leave live-edit headroom and lights sit below the measured roof", () => {
  for (const seed of [0,41,12345,0xffffffff]) {
    const draft=mountainPass({...recipe,seed});
    const file=JSON.parse(mapExport({...lakeMap(draft),authored_layout:draft}));
    assert.ok(file.authored_layout.objects.length<=1900);
    assert.ok(Buffer.byteLength(JSON.stringify(file))<2*1024*1024);
    assert.ok(file.roads.length+file.buildings.length<=512);
  }
  const bore=get("bore"), asset=transportAssets.find(a=>a.id===bore.model.asset);
  const roof=asset.colliders.find(c=>c.role==="roof").vertices[0][1]+bore.position[1];
  const strips=layout.objects.filter(o=>o.id.startsWith("bore-light-"));
  assert.equal(strips.length,22);
  assert.ok(strips.every(o=>o.position[1]+o.size[1]<roof && Math.abs(o.position[0])>o.size[0]/2+.57));
  const walls=asset.colliders.find(c=>c.role==="walls");
  assert.ok(walls.vertices.some(v=>Math.abs(v[0])<.6));
});

test("Spiral Plaza exports street, rooftop and basement bays without a support plane", () => {
  for (const [above,below] of [[2,0],[3,2],[5,0],[5,2]]) {
    const doc=parkingStructure({above,below}), count=above+below;
    assert.ok(!doc.ground && !doc.repeat && doc.objects.length<=2048);
    assert.equal(doc.groups.length,count+2);
    const saved=parseMapText(mapExport(lakeMap(doc))).authored_layout;
    assert.deepEqual(parkingReturns(saved.objects),parkingReturns(doc.objects));
    assert.equal(parkingReturns(saved.objects).length,count*32);
    const faces=fixturePlan(doc.objects,"",null);
    assert.equal(faces.filter(f=>f.id!==f.source && f.id.includes("garage-strip")).length,(count-1)*8);
    const ids=new Set(doc.objects.map(o=>o.id));
    for (const face of faces) assert.ok(ids.has(face.source));
    for (let n=-below;n<above;n++) {
      const floor=doc.groups[n+below+2];
      const items=scopeObjects(doc,floor.id);
      assert.equal(parkingReturns(items).length,32);
      for (const {position:[,y]} of parkingReturns(items)) near(y,n*4);
      const wall=items.find(o=>o.id.endsWith("-well-edge"));
      const arrows=wall.parts.filter(p=>p.rise);
      assert.deepEqual(arrows.map(p=>Math.sign(p.position[0])),[...(n<above-1?[1]:[]),...(n>-below?[-1]:[])]);
      assert.ok(arrows.every(p=>!p.solid));
      const ramps=items.filter(o=>o.piece==="excavated-road").map(excavationRun);
      if (n===above-1) { assert.equal(ramps.length,0); continue; }
      assert.equal(ramps.length,38);
      near(ramps[0].a[1],n*4);near(ramps.at(-1).b[1],(n+1)*4);
      near(ramps[0].a[1],ramps[0].b[1]);near(ramps.at(-1).a[1],ramps.at(-1).b[1]);
      for (const [i,{a,b}] of ramps.entries()) {
        assert.ok(Math.abs(a[1]-b[1])/Math.hypot(a[0]-b[0],a[2]-b[2])<.05);
        if (i) a.forEach((v,j)=>near(v,ramps[i-1].b[j]));
      }
    }
  }
  for (const [above,below] of [[1,0],[6,0],[3,3],[2,-1],[3.5,1]]) assert.throws(()=>parkingStructure({above,below}));
});

test("a rotated street accepts a scoped garage while occupied land and buried entrances are protected", () => {
  const road=colliderBox("street","road",[0,-.3,0],[10,.3,100],"#445566",30);
  const original={...emptyLayout("test"),objects:[road],repeat:false};
  const recipe={above:2,below:0};
  assert.equal(parkingSites(original,recipe,0).length,2);
  const joined=attachParking(original,recipe,0,1);
  assert.equal(original.objects.length,1);
  const members=scopeObjects(joined.doc,joined.id,{recursive:true});
  assert.equal(members.length,joined.doc.objects.length-1);
  assert.equal(parkingReturns(members).length,64);
  assert.equal(fixturePlan(members,"",null).filter(f=>f.id!==f.source && f.id.includes("garage-strip")).length,8);
  const lanes=buildDrivingMap(joined.doc.objects).lanes;
  assert.ok(lanes.some(l=>l.road==="street" && l.next.some(i=>lanes[i].road.endsWith("park-drive"))));
  assert.equal(parkingSites(joined.doc,recipe,0).length,1);
  assert.throws(()=>parkingSites(original,{above:2,below:1},0),/Support ground/);
  const wall=colliderBox("occupied","building",[0,0,0],[160,8,160]);
  assert.throws(()=>parkingSites({...original,objects:[road,wall]},recipe,0),/No clear/);
  assert.throws(()=>parkingSites({...original,repeat:true},recipe,0),/standalone/);
});

test("garage attachment shares the existing layout budget on large worlds", () => {
  const road=colliderBox("budget-street","road",[0,-.3,0],[10,.3,100],"#445566",30);
  const original={...emptyLayout("budget-test"),objects:[road],repeat:false};
  const recipe={above:2,below:0};
  const added=attachParking(original,recipe,0,1).doc.objects.length-1;
  // Decorative pieces far from both road ends, so this exercises the count
  // guard rather than the occupied-site or shape-budget guards.
  const filler=colliderBox("filler","building",[10000,0,10000],[2,2,2]);
  const atCount=count=>({...original,objects:[road,...Array.from({length:count-1},(_,i)=>({...filler,id:"budget-filler-"+i,solid:false}))]});
  const base=atCount(MAX_LAYOUT_OBJECTS-added);
  assert.ok(base.objects.length>2048,"fixture must exceed the retired local guard");
  const joined=attachParking(base,recipe,0,1);
  assert.equal(joined.doc.objects.length,MAX_LAYOUT_OBJECTS);
  assert.equal(base.objects.length,MAX_LAYOUT_OBJECTS-added);
  assert.throws(()=>attachParking(atCount(base.objects.length+1),recipe,0,1),/exceeds the live limit/);
});

import { liveDrivingMap, trailStops } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { railObjects } from "../src/worldBuilder/fences/railRuns.ts";

test("Summit GPS connects each ridge stop to the reserved deck after saving and reopening",()=>{
  for(const [seed,biome,levels] of [[0,"desert",1],[41,"forest",2],[0xffffffff,"hills",2]]) {
    const doc=mountainPass({seed,biome,levels,flicker:true,ridgeLoop:true});
    const world=parseMapText(mapExport(lakeMap(doc)));
    assert.ok(doc.objects.length<=1900);
    assert.ok(Buffer.byteLength(JSON.stringify({action:"editor_apply",document:world}))<1024*1024);
    const graph=liveDrivingMap(world,"",0,0),stops=trailStops(graph);
    assert.deepEqual(stops.map(t=>t.name),biome==="desert"?["Mesa Bend","Sandstone Ridge","Dune Run"]:
      ["Pine Bend","Summit Overlook","River Descent"]);
    const bays=parkingReturns(doc.objects).filter(b=>b.id.endsWith("-W-8"));
    assert.equal(bays.length,levels);
    for(const stop of stops){
      assert.equal(stop.surface,biome==="desert"?"sand":"dirt");
      for(const {id,position:[x,y,z]} of bays){
        const bay={x,y,z,parkingBayId:id};
        const out=drivingDirections(graph,bay,undefined,stop);
        assert.ok(out && Math.hypot(out.at(-1).x-stop.x,out.at(-1).z-stop.z)<2.6);
        const back=drivingDirections(graph,out.at(-1),undefined,bay);
        assert.ok(back && Math.abs(back.at(-1).y-y)<.01,id);
      }
    }
    const closed=liveDrivingMap(world,"summit-ridge",0,0);
    assert.equal(drivingDirections(closed,stops[0],undefined,stops[1]),null);
  }
});

test("Ridge shoulders share collision edges and individual breakaway panels follow the grade",()=>{
  for(const seed of [0,41,1011,0xffffffff]){
    const {objects}=mountainPass({...recipe,seed,ridgeLoop:true});
    const trails=objects.filter(o=>o.terrain?.trail);
    const drive=landSurvey(trails), banks=landSurvey(objects.filter(o=>!o.terrain?.trail));
    for(const {id,terrain:grid,position,size} of objects.filter(o=>o.terrain && o.id.startsWith("summit-"))){
      const idx=terrainIndices(grid);
      for(let i=0;i<idx.length;i+=3){
        const [[x,,z],[u,,v],[a,,b]]=idx.slice(i,i+3).map(j=>grid.points[j]);
        assert.ok((v-z)*(a-x)-(u-x)*(b-z)>0,id);
      }
      if(!grid.trail)continue;
      for(const [i,p] of grid.points.entries()){
        if(i%3===1)continue;
        const [x,y,z]=p.map((v,k)=>position[k]+v*size[k]);
        // Sample one centimetre out onto the bank to avoid rounding an
        // exact shared vertex onto the wrong side of a triangle.
        const center=grid.points[i+(i%3===0?1:-1)];
        const dx=(p[0]-center[0])*size[0],dz=(p[2]-center[2])*size[2];
        if(z>392.01 || (z<392 && x< -19.01 && z> -224.99)) {
          const bank=banks(x+dx*.002,z+dz*.002);
          assert.ok(Math.abs(bank-y)<.01,[id,x,y,z,bank].join(" "));
        }
      }
    }
    for(let x=20;x<250;x+=.5)assert.ok(Math.abs(banks(x,-215.001)-banks(x,-214.999))<.01);
    const runs=objects.filter(o=>o.id.startsWith("summit-edge-"));
    const panels=railObjects(runs);
    assert.ok(panels.length>300 && new Set(panels.map(p=>p.id)).size===panels.length);
    for(const {position:[x,y,z],solid,destruction,size} of panels) {
      assert.ok(solid && destruction.enabled && size[0]<=3.601);
      assert.ok(Math.abs(drive(x,z)-y)<.02,[x,y,z,drive(x,z)].join(" "));
    }
    for(const {position:[x,,z]} of objects.filter(o=>o.id.startsWith("pass-prop-")))
      assert.equal(drive(x,z),undefined);
  }
});

test("Mixed-detail tunnel sockets cover both sidewalks and keep the driving aperture open", () => {
  const assets = transportAssets.filter(a=>linedTunnel(a.id));
  assert.equal(assets.length,4);
  function firstHit(surface, origin, direction) {
    const ray=new Ray(new Vector3(...origin),new Vector3(...direction));
    let nearest=Infinity;
    for (const ids of surface.indices) {
      const [a,b,c]=ids.map(i=>new Vector3(...surface.vertices[i]));
      const hit=ray.intersectTriangle(a,b,c,false,new Vector3());
      if(hit) nearest=Math.min(nearest,hit.distanceTo(ray.origin));
    }
    return nearest;
  }
  for (const asset of assets) {
    const unchanged=structuredClone(asset.colliders);
    const surfaces=tunnelProxyColliders(asset);
    const role=name=>surfaces.find(s=>s.role===name);
    const {points,width}=asset.paths[0], [x,y,z]=points.at(-1);
    // Look forward from detailed concrete across a low-detail seam in both
    // shoulders. The old 12 m collider mesh returned Infinity on these rays.
    for (const side of [-1,1]) {
      assert.ok(firstHit(role("walls"),[x,y+2,z-2],[side,0,0])>width/2+3);
      assert.ok(firstHit(role("walls"),[x,y+2,z-2],[side,0,0])<10);
      assert.ok(firstHit(role("floor"),[x+side*9.3,y+2,z-2],[0,-1,0])<2.1);
      assert.ok(firstHit(role("roof"),[x+side*9.3,y+2,z-2],[0,1,0])<2.5);
      assert.ok(firstHit(role("walls"),[x+side*10,y+2,z+1],[0,0,-1])<1.01);
      assert.ok(firstHit(role("walls"),[x+side*3,y+2,z+1],[0,0,-1])>1);
    }
    if (asset.id.endsWith("-tunnelexit")) {
      const distance=firstHit(role("walls"),[x-3,y+2,0],[-1,0,0]);
      assert.ok(Math.abs(distance-(x-3-asset.bounds.min[0]))<.001);
    }
    if (asset.id.endsWith("entrance")) {
      const [u,h,v]=points[0];
      assert.equal(firstHit(role("roof"),[u,h+1,v+1],[0,1,0]),Infinity);
    }
    assert.deepEqual(asset.colliders,unchanged);
  }
});
