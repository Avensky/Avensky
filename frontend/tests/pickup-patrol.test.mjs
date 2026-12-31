import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { fullPatrol, pickupPatrol } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { streetPackage } from "../src/vehicles/cosmetics/streetParts.ts";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { mountPickupPatrol } from "../src/vehicles/tools/borderPatrol.ts";
import { fitStreetPickup } from "../src/vehicles/tools/streetPickup.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

function canvas(t) {
  const previous=globalThis.document;
  const labels=[];
  globalThis.document={createElement:()=>({
    getContext:()=>new Proxy({ fillText(label){labels.push(label);} },{get:(t,k)=>t[k]??(()=>{})}),
  })};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document;});
  return labels;
}
const tacoma="review-tacoma-single-cab", ford="review-cars3-ford-f-150-raptor";
for (const id of [tacoma,ford]) {
  const toyota=id===tacoma;
  const body=toyota?"Tacoma_TRD_SingleCab_LongBed":"F150_Single_Cab";
  const panel=toyota?"cab_06":"F150_Body";
  const slot=toyota?"Deep Ocean Blue | Metallic flake + clearcoat":"Street_Paint";
  test(id+" fits each Border Patrol part independently, preserves paint and releases its resources",t=>{
    const labels=canvas(t);
    const root=new Group(), shell=Object.assign(new Group(),{name:body});
    const source=new MeshStandardMaterial({name:slot,color:"#bc5823"});
    const mesh=Object.assign(new Mesh(undefined,source),{name:panel});
    root.add(shell);
    assert.equal(mountPickupPatrol(root,id,fullPatrol),undefined);
    shell.add(mesh);
    assert.equal(mountPickupPatrol(root,id,fullPatrol),undefined);
    mesh.geometry.setAttribute("position",new Float32BufferAttribute((toyota ? 898 : 35636)*3,3));
    const other=root.clone(true);
    for (const wrong of [toyota?ford:tacoma,"review-tacoma-baja","sierra",""])
      assert.equal(mountPickupPatrol(root,wrong,fullPatrol),undefined);
    for (let mask=0;mask<8;mask++) {
      const parts={graphics:!!(mask&1),lightbar:!!(mask&2),guard:!!(mask&4)};
      const fit=mountPickupPatrol(root,id,parts);
      if(!mask){assert.equal(fit,undefined);continue;}
      assert.ok(fit);
      assert.equal(mountPickupPatrol(root,id,parts),undefined);
      assert.equal(other.getObjectByName(panel).material,source);
      assert.equal(mesh.material!==source,parts.graphics);
      let disposed=0, draws=0;
      shell.getObjectByName("Border Patrol").traverse(n=>{
        if (!n.isMesh) return;
        draws++;
        n.geometry.addEventListener("dispose",()=>disposed++);
      });
      assert.equal(draws,(parts.guard ? 1 : 0)+(parts.lightbar ? 5 : 0));
      if (parts.graphics) {
        assert.equal(mesh.material.color.getHex(),source.color.getHex());
        const shader={uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:"#include <color_fragment>"};
        mesh.material.onBeforeCompile(shader,{});
        assert.match(shader.fragmentShader,/texture2D\(borderArt/);
        assert.match(shader.vertexShader,/borderFrame\*vec4/);
        const art=shader.uniforms.borderArt.value;
        art.addEventListener("dispose",()=>disposed++);
        assert.deepEqual([art.image.width,art.image.height],[1024,512]);
        assert.equal(labels.filter(x=>x==="BP "+pickupPatrol(id).unit).length,2);
        labels.length=0;
      }
      const red=shell.getObjectByName("Patrol red"),blue=shell.getObjectByName("Patrol blue");
      assert.equal(!!shell.getObjectByName("Border brush guard"),parts.guard);
      assert.equal(!!red && !!blue,parts.lightbar);
      assert.equal(fit.update(0,true,false),parts.lightbar);
      if(parts.lightbar){
        assert.ok(red.material.opacity>blue.material.opacity);
        assert.ok(fit.update(1/3,true,false) && red.material.opacity<blue.material.opacity);
        assert.equal(fit.update(1,true,true),false);
        assert.equal(red.material.opacity,blue.material.opacity);
        assert.equal(fit.update(1,false,false),false);
        assert.ok(!red.visible&&!blue.visible);
      }
      fit.dispose();
      assert.equal(disposed,draws+Number(parts.graphics));
      assert.equal(mesh.material,source);
      assert.equal(shell.getObjectByName("Border Patrol"),undefined);
    }
  });
  const path=process.env[toyota?"AVENSKY_STREET_TACOMA_GLB":"AVENSKY_STREET_F150_GLB"];
  if(path)test(id+" private model supports the lightbar and brush guard with stock and street hardware",async t=>{
    canvas(t);
    const {scene}=await loadVehicleGeometry(await readFile(path));
    const bounds=obj=>{obj.updateWorldMatrix(true,true);return new Box3().setFromObject(obj,true);};
    for(const split of [false,true]){
      const truck=scene.clone(true), steering=split?new Group():undefined;
      if (split) assert.equal(normalizedWheels(truck,stagingTestVehicle(id),steering).length,4);
      const release=prepareTrialSurfaces(id,truck,...(split?[steering]:[]));
      const repaint=applyTrialPaint(truck,id,pickupPatrol(id).paint);
      const original=bounds(truck);
      const kit=mountPickupPatrol(truck,id,fullPatrol);
      const guard=truck.getObjectByName("Border brush guard");
      const roof=truck.getObjectByName("Patrol lightbar");
      assert.ok(kit && guard && roof);
      const extent=bounds(guard);
      const bar=bounds(roof);
      assert.ok(bar.min.y>original.max.y-.13 && bar.max.y<original.max.y+.13);
      assert.ok(extent.max.z>original.max.z && extent.max.z<original.max.z+.10);
      assert.ok(extent.max.x<.58 && extent.min.x>-.58);
      const shell=truck.getObjectByName(body);
      const panels=[];
      shell.traverse(obj=>{if(obj.isMesh && !obj.parent?.name.startsWith("Patrol") && !obj.parent?.name.startsWith("Border"))panels.push(obj);});
      for (const side of [-1,1]){
        const foot=shell.localToWorld(new Vector3(.48*side,0,toyota?.31:-.10));
        const cab=new Raycaster(new Vector3(foot.x,3,foot.z),new Vector3(0,-1,0)).intersectObjects(panels,false)[0];
        assert.ok(cab.point.y>bar.min.y && cab.point.y<bar.min.y+.036);
        const mount=shell.localToWorld(new Vector3((toyota?.527:.545)*side,toyota?.755:.703,0));
        const bumper=new Raycaster(new Vector3(mount.x,mount.y,3),new Vector3(0,0,-1)).intersectObjects(panels,false)[0];
        assert.ok(bumper.point.z>extent.min.z && bumper.point.z<extent.max.z);
      }
      const restore=fitStreetPickup(truck,id,streetPackage(id).look.parts,steering);
      assert.ok(restore && bounds(roof).max.y<bar.max.y);
      restore();kit.dispose();
      assert.ok(bounds(truck).equals(original));
      repaint();release();
    }
  });
}
