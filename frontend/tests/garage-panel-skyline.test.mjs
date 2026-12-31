import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { BufferGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { createServer } from "vite";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { cleanRoadMarks } from "../src/vehicles/tools/roadIdentity.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";

const model = "skyline34";
const windowSlot = "rNissan_SkylineGTRR34F2_1999Window_Material1";

test("the road R34 uses one tint only when the matching outer glass is present", () => {
  const make = (name, count) => new Mesh(new BufferGeometry().setIndex(Array(count).fill(0)),
    new MeshStandardMaterial({name}));
  const outer = make(windowSlot,1578), inner = make(windowSlot+".001",654);
  const changed = make(windowSlot+".001",657);
  const root = new Group().add(outer,inner,changed);
  for (const visible of [false,true]) {
    outer.visible = visible;
    const release = cleanRoadMarks(root,model);
    assert.equal(inner.visible,!visible);
    assert.equal(outer.visible,visible);
    assert.ok(changed.visible);
    release();
    assert.ok(inner.visible);
  }
  for (const mesh of root.children) { mesh.geometry.dispose(); mesh.material.dispose(); }
});

test("the installed R34 keeps its mirrors and steering wheel after removing the grille and seat marks", async t => {
  const bytes = await readFile(new URL("../public"+vehicleModelUrl(model),import.meta.url));
  if (bytes.toString("ascii",0,4)!=="glTF" && process.env.REQUIRE_GARAGE_GLB!=="1") return t.skip("Hydrate R34");
  const { scene } = await loadVehicleGeometry(bytes);
  const visual = prepareVehicleVisual(scene,model);
  t.after(() => visual.dispose());
  const trim = visual.root.getObjectByName("Object_1373001_3");
  assert.ok(trim.geometry.attributes.mirrorPane?.array.includes(1));
  for (const [name,count,marks] of [
    ["Object_1373001_3",31164,[[9973,10249],[10295,10296]]],
    ["Object_1373001_9",41235,[[1409,1411]]],
  ]) {
    const index = visual.root.getObjectByName(name).geometry.index;
    assert.equal(index.count,count);
    for (const [start,end] of marks) for (let i=start*3;i<end*3;i++) {
      assert.equal(index.getX(i),index.getX(0),name+" retains part of a mark");
    }
  }
  const windows = [];
  visual.root.traverse(mesh => {
    if (mesh.visible && mesh.material?.name?.startsWith(windowSlot)) windows.push(mesh.material.name);
  });
  assert.deepEqual(windows,[windowSlot]);

  // The road rig owns a scene clone and applies the cabin splits after cleanup.
  const root = scene.clone(true);
  const release = cleanRoadMarks(root,model);
  const vite = await createServer({ root:fileURLToPath(new URL("..",import.meta.url)), configFile:false,
    optimizeDeps:{noDiscovery:true}, appType:"custom", logLevel:"error",
    server:{middlewareMode:true,hmr:false,ws:false,watch:null} });
  t.after(() => vite.close());
  const { prepareCabinTrim } = await vite.ssrLoadModule("/src/vehicles/cockpit/cabinTrim.ts");
  const cabin = prepareCabinTrim(root,model);
  assert.ok(cabin.steering);
  assert.equal(root.getObjectByName("garage-steering-wheel").children.length,2);
  assert.equal(root.getObjectByName("cabin-mirror-glass").children[0].geometry.index.count,84);
  cabin.dispose();
  release();
  for (const name of ["Object_1373001_3","Object_1373001_9"]) {
    assert.equal(root.getObjectByName(name).geometry,scene.getObjectByName(name).geometry);
  }
});

test("stock R34 has a broad silver highlight and honors custom paint and high gloss",async()=>{
  const {applyShowroomPaint,applyShowroomHighlights} = await import("../src/game/preview/garageVehiclePaint.ts");
  const material = new MeshStandardMaterial({name:"rNissan_SkylineGTRR34F2_1999Paint_Material1"});
  const mesh = new Mesh(new BufferGeometry(),material);
  for (const [body,finish,expected] of [[undefined,"gloss",.42],["#101923","gloss",.28],
    [undefined,"high-gloss",.18],[undefined,"gloss",.42]]) {
    applyShowroomPaint(mesh,model,"factory",body);
    applyShowroomHighlights(mesh,.45,finish,.42,model);
    assert.equal(material.roughness,expected);
  }
});

test("the R34 sweep shares the factory switch and leaves the player's wrap ink intact", async () => {
  const { BoxGeometry, ShaderLib, MeshPhysicalMaterial } = await import("three");
  const { applyShowroomPaint } = await import("../src/game/preview/garageVehiclePaint.ts");
  const { bindGarageWrap } = await import("../src/game/preview/garageWraps.ts");
  for (const type of ["standard","physical"]) {
    const material = type === "standard" ? new MeshStandardMaterial() : new MeshPhysicalMaterial();
    material.name = "rNissan_SkylineGTRR34F2_1999Paint_Material1";
    const mesh = new Mesh(new BoxGeometry(1.8,1.3,4.5),material);
    applyShowroomPaint(mesh,model,"factory");
    const wrap = bindGarageWrap(mesh,model);
    wrap.apply({ id:model, style:4, ink:"#df1209", accent:"#ffeedd" });
    const shader = { ...ShaderLib[type], uniforms:{} };
    material.onBeforeCompile(shader);
    const { avSkylineStock, avStyle, avInk } = shader.uniforms;
    const code = shader.fragmentShader;
    assert.match(code,/avSkylineStock \* smoothstep\(.+avX\)/);
    assert.match(code,/fwidth\(avRibbonDistance\)/);
    assert.doesNotMatch(code,/vec3 avInk\s*=/);
    assert.ok(code.indexOf("avCoverage.z") < code.indexOf("mix(avInk, avAccent"));
    for (const color of [undefined, "#102030", undefined]) {
      applyShowroomPaint(mesh,model,"factory",color);
      assert.equal(avSkylineStock.value,Number(!color));
      assert.equal(avStyle.value,4);
      assert.equal(avInk.value.getHexString(),"df1209");
      assert.equal(material.opacity,1);
      assert.equal(material.transparent,false);
    }
    wrap.dispose();
    mesh.geometry.dispose();
    material.dispose();
  }
});

test("sparse R34 door normals share a crown without changing hard returns or source vertices",async()=>{
  const {Float32BufferAttribute}=await import("three");
  const {smoothSkylinePaint}=await import("../src/vehicles/tools/skylineNormals.ts");
  const p = new Float32BufferAttribute(11926*3,3), n = new Float32BufferAttribute(11926*3,3);
  for(const [i,x,z,dy] of [[0,.86,-.38,-.20],[1,.86,.38,.20],[2,-.86,.38,-.20],[3,.86,.05,.80]]) {
    p.setXYZ(i,x,-.085,z);
    n.setXYZ(i,Math.sign(x)*Math.sqrt(1-dy*dy),dy,0);
  }
  const source = new BufferGeometry().setAttribute("position",p).setAttribute("normal",n).setIndex(Array(40641).fill(0));
  const mesh = new Mesh(source,new MeshStandardMaterial({name:"rNissan_SkylineGTRR34F2_1999Paint_Material1"}));
  const release = smoothSkylinePaint(mesh);
  const normals = mesh.geometry.attributes.normal;
  for(const i of [0,1,2]){
    assert.ok(Math.abs(normals.getY(i))<.04);
    assert.equal(Math.sign(normals.getX(i)),Math.sign(p.getX(i)));
    assert.ok(Math.abs(n.getY(i))>.19);
  }
  assert.equal(normals.getY(3),n.getY(3));
  assert.equal(mesh.geometry.attributes.position,p);
  release();
  assert.equal(mesh.geometry,source);
});

test("the R34 blends the door reflection after interpolation for both paint and clear coat", async()=>{
  const {ShaderLib,ShaderChunk,MeshPhysicalMaterial} = await import("three");
  const {skylinePaint}=await import("../src/game/preview/skylinePaint.ts");
  for(const type of ["standard","physical"]) {
    const material = type==="standard" ? new MeshStandardMaterial() : new MeshPhysicalMaterial();
    const shader = {...ShaderLib[type],uniforms:{}};
    skylinePaint(material,true);
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader,/avSkylineCrown = normalMatrix/);
    const source=shader.fragmentShader.replace("#include <normal_fragment_begin>",ShaderChunk.normal_fragment_begin);
    const begin=source.indexOf("vec3 nonPerturbedNormal = normal;");
    const blend=source.indexOf("normal = normalize(mix(normal,avCrown");
    const coat=source.indexOf("nonPerturbedNormal = normal;",blend);
    assert.ok(begin>0 && blend>begin && coat>blend && coat<source.indexOf("#include <normal_fragment_maps>"));
    assert.match(source,/smoothstep\(.56,.79,dot\(normal,avCrown\)\)/);
    skylinePaint(material,false);
    assert.equal(shader.uniforms.avSkylineStock.value,0);
    material.dispose();
  }
});
