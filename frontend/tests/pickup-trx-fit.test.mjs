import test from "node:test";
import assert from "node:assert/strict";
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { trxPatrolId as id } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { equipmentBounds } from "../src/vehicles/tools/cargoEquipment.ts";
import { mountTrxPatrol } from "../src/vehicles/tools/mesa38.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";

// Reproduce the two sets of asymmetric triangle counts with independent
// corners. Unrelated faces mimic the tailgate camera in the clear draw.
function truck(far) {
  const root=new Group(), cab=new Group();
  cab.name="TRX_Crew_Cab";
  root.add(cab);
  function panel(name,material,count,faces,groups=[]) {
    const positions=new Float32BufferAttribute(count*3,3), index=[];
    let i=0;
    for(const [left,right,x,y,z,X,Y,Z] of groups) {
      for(const [side,n] of [[-1,left],[1,right]]) {
        if(!n)continue;
        const sign=right ? side : 1;
        positions.setXYZ(i,sign*x,y,z);
        positions.setXYZ(i+1,sign*X,Y,Z);
        positions.setXYZ(i+2,sign*X,y,Z);
        for(let k=0;k<n;k++)index.push(i,i+1,i+2);
        i+=3;
      }
    }
    positions.setXYZ(i,0,1.4,-3.05);
    while(index.length<faces*3)index.push(i,i,i);
    assert.equal(index.length,faces*3);
    const geo=new BufferGeometry().setAttribute("position",positions).setIndex(index);
    const mesh=new Mesh(geo,new MeshStandardMaterial({name:material}));
    mesh.name=name;
    cab.add(mesh);
  }
  panel("TRX_Body","TRX_Paint",far?5380:13549,0);
  panel("TRX_ClearLens","Lens",far?439:1651,far?595:2691,[
    [far?65:172,far?72:187,.5794,1.0502,2.2699,.9575,1.1994,2.6923],
    [far?93:576,far?99:624,.8329,1.1358,-2.9674,.9479,1.2569,-2.8261],
    [far?27:83,far?30:82,.7499,.6931,2.4833,.9154,.746,2.6174],
    [far?12:56,far?10:58,.3045,.717,-3.046,.3249,.7399,-2.9867],
    [far?2:12,far?2:14,1.0521,.8467,-2.3861,1.0712,.8555,-2.3477],
    [far?23:92,far?27:92,1.1208,1.4884,.8478,1.2554,1.5345,1.0148],
  ]);
  panel("TRX_AmberLens","Amber lens",far?54:130,far?60:164,[
    [far?4:9,far?6:9,1.0101,.8079,2.3306,1.0388,.8163,2.3664],
    [far?17:51,far?18:56,.1309,1.4293,2.4014,.1757,1.4397,2.4052],
    [far?15:39,0,-.0224,1.4323,2.4017,.0224,1.4417,2.4052],
  ]);
  panel("TRX_RubyLens","Ruby lens",far?261:1040,far?379:1721,[
    [far?183:820,far?186:842,.8005,1.005,-2.9739,.9530,1.3765,-2.7305],
    [far?10:59,0,-.1041,1.9219,-1.0746,.1041,1.9597,-1.057],
  ]);
  for(const [side,sign] of [["Left",1],["Right",-1]]) {
    for(const [part,x,y,z] of [["Roof",.47,1.99381,.21],["BrushGuard",.48,.755,2.79961]]) {
      const socket=new Group();
      socket.name="Socket_"+part+side;
      socket.position.set(sign*x,y,z);
      cab.add(socket);
    }
  }
  return root;
}

for (const far of [false,true]) {
  const label=far?"road":"garage";
  test("stock TRX "+label+" keeps repeaters, fog, marker and plate lamps in the original light draw",()=>{
    const root=truck(far);
    root.position.set(50,.075,-200);
    root.rotation.y=1.125;
    const draw=prepareReviewLampDraw(id,root);
    assert.ok(draw);
    const {geometry,material}=draw.mesh;
    const {lensRole,position,lampState,turnEdge}=geometry.attributes;
    assert.equal(material.defines.TRX_LAMPS,1);
    const counts={}, sides=new Set(), headEdges=new Set();
    for (const i of geometry.index.array) {
      const role=lensRole.getX(i),x=position.getX(i),z=position.getZ(i);
      counts[role]=(counts[role]??0)+1;
      if(role===1 && turnEdge.getX(i)>.7)headEdges.add(Math.sign(x));
      if(role===15) {
        assert.ok(Math.abs(x)>1.1 && z>0 && z<1.1);
        sides.add(Math.sign(x));
      }
      if(role!==1 && role!==4)assert.equal(turnEdge.getX(i),0);
      assert.ok(z>-3 || Math.abs(x)>.3,"camera stays dark");
    }
    assert.deepEqual([...sides].sort(),[-1,1]);
    assert.deepEqual([...headEdges].sort(),[-1,1]);
    const faces=Object.fromEntries(Object.entries(counts).map(([role,n])=>[role,n/3]));
    assert.deepEqual(faces,far ?
      {1:137,3:57,4:369,5:10,10:22,11:192,13:60,14:4,15:50} :
      {1:359,3:165,4:1662,5:59,10:114,11:1200,13:164,14:26,15:184});
    for(const [mask,l,r] of [[VehicleFlags.BLINKER_LEFT,2,0],[VehicleFlags.BLINKER_RIGHT,0,2],[VehicleFlags.HAZARDS,2,2]]) {
      draw.update(mask|VehicleFlags.HEADLIGHTS,SERVICE_BRAKE_LAMP,.15,true);
      assert.deepEqual([...lampState.array],[1,1,l,r]);
      assert.equal(material.uniforms.reversePower.value,1);
      draw.update(mask,8,.65,false);
      assert.deepEqual([...lampState.array],[2,0,l/2,r/2]);
      assert.equal(material.uniforms.reversePower.value,0);
      draw.update(mask,0,.85,false);
      assert.equal(draw.mesh.visible,false);
    }
    draw.dispose();
  });

  test("TRX "+label+" loses only a displaced or missing accessory",()=>{
    const root=truck(far),amber=root.getObjectByName("TRX_AmberLens");
    for(const change of [()=>amber.position.y+=.02,()=>amber.removeFromParent()]) {
      change();
      const draw=prepareReviewLampDraw(id,root);
      const roles=new Set(draw.mesh.geometry.attributes.lensRole.array);
      assert.deepEqual(roles,new Set([1,3,4,5,10,11,14,15]));
      draw.dispose();
    }
    root.getObjectByName("TRX_ClearLens").position.x=.1;
    assert.equal(prepareReviewLampDraw(id,root),undefined);
  });

  test("Mesa 38 "+label+" only draws supported hardware within a fixed inspection frame",()=>{
    const root=truck(far),get=name=>root.getObjectByName(name);
    const box=new Box3(new Vector3(-1.256,0,-3.092),new Vector3(1.256,2.073,2.846));
    const before=box.clone(),bounds=equipmentBounds(box,id);
    assert.ok(box.equals(before));
    assert.ok(equipmentBounds(box,"review-w09-trx-recovery").equals(before));
    const roof=get("Socket_RoofLeft"), nose=get("Socket_BrushGuardRight");
    const parts={lightbar:true,guard:true,graphics:false};
    const kit=mountTrxPatrol(root,parts,"38");
    const fit=new Box3().setFromObject(get("Border Patrol"),true);
    assert.ok(fit.max.y>box.max.y && fit.max.z>box.max.z && bounds.containsBox(fit));
    const guard=get("Mesa brush guard"),red=get("Mesa red"),blue=get("Mesa blue"),housing=get("Mesa roof housing");
    assert.equal(kit.update(0,true),true);
    roof.visible=false;
    assert.equal(kit.update(.1,true),false);
    assert.ok(guard.visible && !housing.visible && !red.visible && !blue.visible);
    assert.equal(red.material.emissiveIntensity+blue.material.emissiveIntensity,0);
    roof.visible=true;
    nose.position.z-=.02;
    assert.equal(kit.update(.2,true),true);
    assert.ok(!guard.visible && housing.visible && red.visible && blue.visible);
    nose.position.z+=.02;
    roof.removeFromParent();
    assert.equal(kit.update(.3,true),false);
    assert.ok(guard.visible && !red.visible);
    kit.dispose();
    assert.equal(mountTrxPatrol(root,parts,"38"),undefined);
    assert.equal(get("Border Patrol"),undefined);
  });
}
