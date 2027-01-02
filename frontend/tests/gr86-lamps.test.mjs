import assert from "node:assert/strict";
import test from "node:test";
import {BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial} from "three";
import {VehicleFlags} from "../src/store/input/protocol/inputMasks.ts";
import {prepareReviewLampDraw} from "../src/vehicles/tools/reviewLampDraw.ts";
import {SERVICE_BRAKE_LAMP} from "../src/vehicles/tools/roadLensData.ts";
import {auditReviewLamps} from "../src/vehicles/tools/reviewLamps.ts";

// Independent synthetic triangles at the boundaries of each glass island.
// Unused faces represent the reflectors, fog lens, trim and cabin glass.
function fixture(pandem) {
  const root=new Group(), body=new Group();
  root.add(body);
  body.scale.setScalar(.001);
  function lens(name, vertices, faces) {
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute(new Float32Array(vertices*3),3));
    g.setIndex(new Array(faces*3).fill(0));
    const mesh=new Mesh(g,new MeshStandardMaterial({name}));
    body.add(mesh);
    let v=1;
    return {mesh, fill(start,count,side,[x,y,z,X,Y,Z]) {
      g.attributes.position.setXYZ(v,side*x,y,z);
      g.attributes.position.setXYZ(v+1,side*X,y,Z);
      g.attributes.position.setXYZ(v+2,side*X,Y,z);
      for(let i=start*3;i<(start+count)*3;i++) g.index.setX(i,v+i%3);
      v+=3;
    }};
  }
  const red=lens("red_glass",pandem?460:370,pandem?732:572);
  const clear=pandem?lens("light_glass",399,536):lens("Light_Glasss",1218,1806);
  for(const side of [1,-1]) {
    red.fill(side>0?0:223,223,side,pandem?[420,672,-1983,715,805,-1774]:[420,698,-1985,715,830,-1777]);
    if(pandem) {
      clear.fill(side>0?94:203,109,side,[458,517,1569,766,691,1971]);
      clear.fill(side>0?47:0,47,side,[71,217,-2097,224,301,-2063]);
      clear.fill(side>0?312:366,54,side,[455,726,-1937,622,773,-1838]);
    } else {
      clear.fill(side>0?162:271,109,side,[458,553,1567,766,727,1969]);
      clear.fill(side>0?115:68,47,side,[71,242,-2097,224,326,-2064]);
      clear.fill(side>0?434:380,54,side,[455,752,-1939,622,798,-1840]);
    }
  }
  if(pandem) red.fill(572,160,1,[-123,880,-2035,123,896,-2016]);
  else clear.fill(1646,160,1,[-123,905,-2037,123,922,-2018]);
  return {root,body,red:red.mesh,clear:clear.mesh,lens};
}

for (const kit of ["xeno-rz","xeno-wide","pandem-v1"]) {
  const id="review-gr86-zn8-"+kit;
  test(kit+" keeps the reverse pair, stop bar and directional amber chambers independent",()=>{
    const {root,red,clear,body}=fixture(kit==="pandem-v1");
    const parent=new Group();
    parent.position.set(-9,2,3);parent.rotation.y=.5;parent.add(root);
    const draw=prepareReviewLampDraw(id,root);
    const g=draw.mesh.geometry, role=g.attributes.lensRole, counts={};
    for(let i=0;i<g.index.count;i+=3){
      const j=g.index.getX(i),code=role.getX(j);
      counts[code]=(counts[code]??0)+1;
      if(code===4)assert.equal(g.attributes.turnEdge.getX(j),0);
      if(code===6||code===7)assert.equal(g.attributes.position.getX(j)>0,code===6);
    }
    assert.deepEqual(counts,{1:218,4:446,5:160,6:54,7:54,11:94});
    draw.update(0,0,0,true);
    assert.equal(draw.mesh.material.uniforms.reversePower.value,1);
    assert.ok(draw.mesh.visible);
    draw.update(VehicleFlags.BLINKER_LEFT,SERVICE_BRAKE_LAMP,.1);
    assert.equal(draw.mesh.material.uniforms.reversePower.value,0);
    assert.ok(draw.mesh.visible);
    draw.update(0,0);
    assert.ok(!draw.mesh.visible);
    draw.dispose();
    clear.position.y+=4;
    assert.equal(prepareReviewLampDraw(id,root),undefined);
    clear.position.y=0;
    const duplicate=red.clone();
    body.add(duplicate);
    assert.equal(auditReviewLamps(id,root).ok,false);
    duplicate.removeFromParent();
    red.geometry.setDrawRange(0,300);
    assert.equal(prepareReviewLampDraw(id,root),undefined);
  });
}

test("only hide the coincident GR86 light-map copy on a fitted instance",()=>{
  const {root,lens}=fixture(false), id="review-gr86-zn8-xeno-wide";
  const map=lens("emiss:Toyota_GR86TNR1_2023LightEmissiveB_Material1",17592,19946).mesh;
  const reflector=lens("GT86_1:Toyota_GR86TNR1_2023LightB_Material1",17592,19946).mesh;
  const cached=map.clone();
  const draw=prepareReviewLampDraw(id,root);
  assert.ok(!map.visible && reflector.visible && cached.visible);
  draw.dispose();
  assert.ok(map.visible);
  map.geometry.attributes.position.setX(5,1);
  const changed=prepareReviewLampDraw(id,root);
  assert.ok(map.visible && reflector.visible);
  changed.dispose();
});
