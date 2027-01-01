import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture } from "three";
import { prepareAmbulanceSurfaces, shvanAmbulance, vitoAmbulance } from "../src/vehicles/ems/surfaces.ts";
import { sharedFleetRoughness } from "../src/vehicles/tools/fleetMaterialLibrary.ts";

function compile(m) {
  const shader={...ShaderLib.standard};
  m.onBeforeCompile(shader);
  assert.ok(shader.fragmentShader.includes("#include <lights_physical_fragment>"));
  return shader;
}

for (const id of [vitoAmbulance,shvanAmbulance]) {
  test(id+" keeps wheel detail on the detached hubs without retexturing other surfaces",()=>{
    const vito=id===vitoAmbulance, cab=new Group(), hubs=new Group();
    const materials=new Map(), before=new Map();
    let textureDisposals=0;
    function add(group,node,name) {
      if (!materials.has(name)) {
        const map=new Texture(), packed=vito ? null : new Texture();
        for (const t of [map,packed]) t?.addEventListener("dispose",()=>textureDisposals++);
        materials.set(name,new MeshStandardMaterial({name,map,roughnessMap:packed,metalnessMap:packed}));
      }
      const part=new Mesh(new BufferGeometry(),materials.get(name));
      part.name=node;
      group.add(part);
      before.set(part,part.material);
      return part;
    }
    const wheels=["FL","FR","BL","BR"].map(side=>[
      add(hubs,"Wheel_"+side+(vito?"_Chrome_Matte":"_1"),vito?"Chrome_Matte":"rim"),
      add(hubs,"Wheel_"+side+(vito?"_tire":"_2"),"tire"),
    ]);
    const cap=vito && add(hubs,"Wheel_FL_Plastic","Plastic");
    const liner=vito ? add(cab,"Body_Plastic","Plastic") : add(cab,"Bumper_front","bottom");
    const seat=vito ? add(cab,"Body_v_interior","v_interior") : add(cab,"Interior","interior");
    const unrelated=add(cab,"Body_Chrome_Matte","Chrome_Matte");
    const undo=prepareAmbulanceSurfaces(id,cab,hubs);
    assert.equal(unrelated.material,before.get(unrelated));
    const [rim,tire]=wheels[0].map(part=>part.material);
    for (const [r,t] of wheels) {
      assert.equal(r.material,rim);
      assert.equal(t.material,tire);
      assert.equal(r.material.map,before.get(r).map);
      assert.equal(t.material.map,before.get(t).map);
    }
    assert.ok(rim.metalness>.7 && rim.customProgramCacheKey().includes("turned-alloy"));
    assert.match(compile(rim).vertexShader,/alloyPosition=position/);
    assert.equal(tire.metalness,0);
    assert.ok(tire.roughness>.8 && tire.bumpScale>0);
    assert.match(compile(tire).vertexShader,/fitting = position/);
    assert.match(compile(tire).fragmentShader,/fwidth\(radius\)/);
    assert.equal(seat.material.emissiveMap,before.get(seat).map);
    assert.match(compile(seat.material).fragmentShader,/if \(panel\) totalEmissiveRadiance/);
    if (vito) {
      assert.notEqual(cap.material,liner.material);
      assert.equal(liner.material.map,cap.material.map);
      assert.equal(liner.material.bumpMap,liner.material.map);
      assert.equal(tire.bumpMap,tire.map);
      assert.equal(tire.roughnessMap,sharedFleetRoughness("rubber-micrograin"));
      assert.equal(rim.roughnessMap,sharedFleetRoughness("brushed-alloy"));
    } else {
      for (const m of [tire,rim,liner.material,seat.material]) {
        assert.equal(m.bumpMap,materials.get(m.name).roughnessMap);
        assert.equal(m.roughnessMap,m.metalnessMap);
      }
      assert.notEqual(liner.material.customProgramCacheKey(),seat.material.customProgramCacheKey());
    }
    const copies=new Set([...before.keys()].map(n=>n.material).filter(m=>m!==unrelated.material));
    let disposed=0;
    for (const copy of copies) copy.addEventListener("dispose",()=>disposed++);
    undo();
    undo();
    assert.equal(disposed,copies.size);
    assert.equal(textureDisposals,0);
    for (const [part,m] of before) assert.equal(part.material,m);
  });
}
