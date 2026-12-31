import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {MeshStandardMaterial,MeshPhysicalMaterial,ShaderLib} from "three";
import {loadVehicleGeometry} from "../scripts/load-vehicle-geometry.mjs";
import {vehicleModelUrl} from "../src/vehicles/assetCatalog.ts";
import {sportPanelFits} from "../src/vehicles/cosmetics/sportPanelFits.ts";
import {skylinePaint} from "../src/game/preview/skylinePaint.ts";
import {shadeVeyrite} from "../src/game/preview/garageVehiclePaint.ts";

test("the R34 wing keeps a graphite base under both crystal paints and stock stripes",()=>{
  for(const physical of [false,true]) for(const crystal of [0,1,2]){
    const paint=physical?new MeshPhysicalMaterial():new MeshStandardMaterial();
    skylinePaint(paint,!crystal);
    const shader={...ShaderLib[physical?"physical":"standard"],uniforms:{},defines:{AV_VEYRITE:crystal}};
    paint.onBeforeCompile(shader);
    shadeVeyrite(shader);
    const code=shader.fragmentShader;
    const wing=code.indexOf("if (avBody.z < -1.92 && avBody.y > .40)");
    assert.ok(wing>code.indexOf("avSkylineStock * avKeyline"));
    assert.ok(wing>code.indexOf("#include <metalnessmap_fragment>"));
    const graphite=code.indexOf("diffuseColor.rgb = vec3(.021, .025, .032)");
    assert.ok(graphite>wing && graphite<code.indexOf("#include <normal_fragment_begin>"));
    if(crystal)assert.ok(code.indexOf("vec3 pearl")>graphite);
    paint.dispose();
  }
});

test("the R34 blade and both end plates are isolated from the installed deck",async t=>{
  const bytes=await readFile(new URL("../public"+vehicleModelUrl("skyline34"),import.meta.url));
  if(bytes.toString("ascii",0,4)!=="glTF" && process.env.REQUIRE_GARAGE_GLB!=="1")return t.skip("Hydrate R34");
  const {scene}=await loadVehicleGeometry(bytes);
  const [fit]=sportPanelFits.skyline34.surfaces;
  const mesh=scene.getObjectByName(fit.mesh);
  assert.equal(mesh.material.name,fit.material);
  const {index,attributes:{position:p}}=mesh.geometry;
  assert.equal(p.count,fit.vertices);
  assert.equal(index.count,fit.indices);
  // Compare the shader volume against the three measured, complete islands.
  const graphite=i=>p.getZ(i)<-1.92 && p.getY(i)>.40;
  let count=0;
  for(let i=0;i<p.count;i++){
    assert.equal(graphite(i),i>=1535 && i<=1683,"Unexpected wing boundary at vertex "+i);
    if(graphite(i))count++;
    if(fit.trunk.some(([a,b])=>i>=a && i<=b))assert.ok(!graphite(i));
  }
  assert.equal(count,149);
  for(let i=0;i<index.count;i+=3){
    const wing=graphite(index.getX(i));
    assert.equal(wing,graphite(index.getX(i+1)));
    assert.equal(wing,graphite(index.getX(i+2)));
  }
});
