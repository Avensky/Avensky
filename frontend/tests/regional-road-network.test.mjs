import assert from "node:assert/strict";
import test from "node:test";
import {createServer} from "vite";

test("road auditor covers freeway ramps, U-turns, mountain grades, dead ends, alleys and parking", async () => {
  const vite=await createServer({appType:"custom",logLevel:"error",server:{middlewareMode:true,hmr:false,ws:false}});
  try {
    const {auditRoadNetwork,graphReachable,pathProfile}=await vite.ssrLoadModule("/src/worldBuilder/roads/regionalRoadNetwork.ts");
    const n=(id,kind,x,z,y=0)=>({id,kind,position:[x,y,z]});
    const nodes=[n("interchange","junction",0,0),n("ramp_end","merge",100,0),
      n("avenue","junction",0,100),n("shopping_entrance","parking_access",0,200),
      n("culdesac","cul_de_sac",100,200)];
    const links=[
      {id:"ramp",from:"interchange",to:"ramp_end",kind:"motorway_link",lanes:1,
        direction:"one_way",path:[[0,0,0],[100,0,0]],structure:"ramp"},
      {id:"street",from:"interchange",to:"avenue",kind:"collector",lanes:2,
        direction:"two_way",path:[[0,0,0],[0,0,100]]},
      {id:"lot",from:"avenue",to:"shopping_entrance",kind:"parking_aisle",lanes:2,
        direction:"two_way",path:[[0,0,100],[0,0,200]]},
      {id:"dead_end",from:"shopping_entrance",to:"culdesac",kind:"residential",lanes:2,
        direction:"two_way",path:[[0,0,200],[100,0,200]]},
    ];
    const destinations=[{id:"mall",name:"Shopping Center",category:"shopping_center",
      roadNode:"shopping_entrance",spaces:80}];
    const network={nodes,links,destinations};
    assert.deepEqual(auditRoadNetwork(network),[]);
    assert.ok(graphReachable(network,"interchange").has("culdesac"));
    assert.ok(!graphReachable(network,"ramp_end").has("interchange"),"one-way ramp is not bidirectional");
    assert.equal(pathProfile([[0,20,0],[100,10,0]]).verticalDrop,10);
    assert.equal(pathProfile([[0,20,0],[100,10,0]]).maxGrade,.1);
    const codes=diff=>auditRoadNetwork({...network,...diff}).map(i=>i.code);
    assert.ok(codes({links:[{...links[0],direction:"two_way"},...links.slice(1)]}).includes("ramp_direction"));
    assert.ok(codes({links:[{...links[0],turn:"u_turn",kind:"motorway"},...links.slice(1)]}).includes("illegal_motorway_uturn"));
    assert.ok(codes({links:[{...links[0],path:[[0,0,0],[100,70,0]]},...links.slice(1)]}).includes("steep_grade"));
    assert.ok(codes({destinations:[{...destinations[0],roadNode:"missing"}]}).includes("orphan_destination"));
    assert.ok(codes({nodes:nodes.map(x=>x.id==="culdesac"?{...x,kind:"parking_access"}:x)}).every(x=>x!=="invalid_dead_end"));
    assert.ok(codes({nodes:[...nodes,{...nodes[0]}]}).includes("invalid_or_duplicate_node"));
    assert.ok(codes({links:[{...links[0],path:[[1,0,0],[100,0,0]]},...links.slice(1)]}).includes("detached_endpoint"));
  } finally {await vite.close();}
});
