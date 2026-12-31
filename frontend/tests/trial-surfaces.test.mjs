import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BoxGeometry, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, NormalBlending, Raycaster, Texture, Vector3 } from "three";
import { lensGeometry, lensProfiles } from "../src/vehicles/tools/roadLensData.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { applyWindowTone, DEFAULT_WINDOW_TONE, WINDOW_TONES } from "../src/game/preview/windowTones.ts";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import { projectShowroomModel } from "../src/game/preview/showroomProjection.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";

test("GT-R Patrol paint and tires ignore surface alpha without removing glazing, cutouts or markings", () => {
  const body = new Group(), wheels = new Group(), geo = new BoxGeometry();
  const map = new Texture(), mask = new Texture();
  const source = new MeshPhysicalMaterial({ color: "#384356", opacity: .12, transparent: true,
    transmission: 1, depthWrite: false, map, alphaMap: mask });
  const mesh = (name, material = source) => Object.assign(new Mesh(geo, material), { name });
  const paint = mesh("Body"), tire = mesh("TireRubber"), glass = mesh("Windscreen");
  const excluded = ["WindshieldWiper", "WindowFrame", "Grille", "WheelBadge", "BodyDecal", "Red_Glass", "Headlight"].map(n => mesh(n));
  const cutout = new MeshStandardMaterial({ name: "Body", map, alphaTest: .35 });
  const slots = [cutout, new MeshStandardMaterial({ name: "R35Paint_Material1", transparent: true }),
    new MeshStandardMaterial({ name: "window", color: 0 }), new MeshStandardMaterial({ name: "badge", transparent: true })];
  const assembly = mesh("Body", slots);
  body.add(paint, glass, assembly, ...excluded);
  wheels.add(tire);
  const release = prepareTrialSurfaces("stage-nissan-gt-r-black-edition", body, wheels);
  for (const material of [paint.material, tire.material, assembly.material[1]]) {
    assert.equal(material.transparent, false);
    assert.ok(material.depthWrite && material.opacity === 1 && !material.alphaMap && !material.transmission);
  }
  assert.equal(paint.material, tire.material);
  assert.equal(paint.material.map, map);
  assert.equal(paint.material.color.getHex(), source.color.getHex());
  assert.equal(assembly.material[0], cutout);
  assert.equal(assembly.material[3], slots[3]);
  for (const part of excluded) assert.equal(part.material, source, part.name);
  for (const pane of [glass.material, assembly.material[2]]) {
    assert.ok(pane.transparent && !pane.depthWrite && pane.opacity > 0 && pane.opacity < .4);
    assert.notEqual(pane.color.getHex(), 0);
  }
  assert.ok(source.transparent && source.alphaMap === mask && source.transmission === 1);
  let releases = 0;
  for (const m of [paint.material, glass.material, ...assembly.material, source, map, mask])
    m.addEventListener("dispose", () => releases++);
  release(); release();
  assert.equal(releases, 4);
  assert.equal(assembly.material, slots);
  assert.ok([paint, tire, glass].every(m => m.material === source));
  prepareTrialSurfaces("stage-van", body, wheels)();
  assert.equal(tire.material, source);
});

test("scaled ship keeps multiple hull colors, paint maps, glazing and navigation light materials", () => {
  const root = new Group(), map = new Texture();
  const hull = new MeshStandardMaterial({ color: "#be2427", map });
  const glass = new MeshStandardMaterial({ transparent: true, opacity: .24 });
  const signal = new MeshStandardMaterial({ emissive: "#ffff99" });
  const slots = [hull, glass, signal], ship = new Mesh(new BoxGeometry(), slots);
  root.add(ship, new Mesh(ship.geometry, hull));
  const original = hull.onBeforeCompile;
  const releaseLight = prepareGaragePointLights(root, "vehicle");
  const releaseProjection = projectShowroomModel(root);
  assert.equal(ship.material, slots);
  assert.equal(hull.map, map);
  assert.equal(hull.color.getHexString(), "be2427");
  assert.equal(signal.emissive.getHexString(), "ffff99");
  assert.doesNotMatch(glass.customProgramCacheKey(), /showroom-rim/);
  const shader = { fragmentShader: "#include <lights_fragment_maps>\n#include <opaque_fragment>" };
  hull.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /vehicleNormal/);
  assert.equal(shader.fragmentShader.match(/float rim/g)?.length, 1);
  releaseProjection();
  assert.doesNotMatch(hull.customProgramCacheKey(), /showroom-rim/);
  releaseLight();
  assert.equal(hull.onBeforeCompile, original);
});

test("the installed A80 trial uses its color palette and a transparent windshield", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("supra-1998"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF") return t.skip("Git LFS model unavailable");
  const { scene } = await loadVehicleGeometry(bytes);
  const copy = scene.clone(true);
  const release = prepareTrialSurfaces("stage-supra-1998", copy);
  const materials = new Map();
  copy.traverse(node => { if (node.isMesh) materials.set(node.material.name, node.material); });
  assert.equal(materials.get("wigeon").color.getHexString(), "ea510e");
  assert.equal(materials.get("wigeon_glass").transparent, true);
  assert.equal(materials.get("wigeon_glass").depthWrite, false);
  release();
  copy.traverse(node => { if (node.isMesh) assert.equal(node.material, scene.getObjectByName(node.name).material); });
});

test("Patrol generic and unlit slots stay solid, transparent overlays and glazing survive",async()=>{
  const {MeshBasicMaterial}=await import('three');
  const paint=new MeshBasicMaterial({name:"Texture_15",transparent:true,opacity:.2,depthWrite:false});
  const brake=new MeshStandardMaterial({name:"breaks",transparent:true});
  const glass=new MeshStandardMaterial({name:"Window",transparent:true});
  const logo=new MeshStandardMaterial({name:"PoliceDecal",transparent:true});
  const slots=[paint,brake,glass,logo],mesh=new Mesh(new BoxGeometry(),slots);
  const restore=prepareTrialSurfaces("stage-nissan-gt-r-black-edition",mesh);
  for(const m of mesh.material.slice(0,2))assert.ok(m.opacity===1 && !m.transparent && m.depthWrite);
  assert.ok(mesh.material[2].transparent);
  assert.equal(mesh.material[3],logo);
  restore();
  assert.equal(mesh.material,slots);
  assert.equal(paint.opacity,.2);
});

test("archive covers, cabin glazing and metal reflector use independent surfaces",async t=>{
  const bytes=await readFile(new URL("../public"+vehicleModelUrl("supra-1998"),import.meta.url));
  if(bytes.toString("ascii",0,4)!=="glTF" && !process.env.REQUIRE_GARAGE_GLB)return t.skip("Install A80");
  const {scene}=await loadVehicleGeometry(bytes);
  const {prepareVehicleVisual}=await import("../src/vehicles/tools/vehicleMaterials.ts");
  const preview=prepareVehicleVisual(scene,"supra-1998");
  const release=prepareTrialSurfaces("stage-supra-1998",scene);
  for(const root of [preview.root,scene]){
    const lens=root.getObjectByName("stiv_r34_headlightglass_L").material;
    const glass=root.getObjectByName("stiv_r34_windshield").material;
    const reflector=root.getObjectByName("head_light001_1").material;
    assert.ok(lens.transparent && lens.opacity<glass.opacity && !lens.depthWrite);
    assert.ok(glass.transparent && glass.opacity<.5);
    assert.ok(!reflector.transparent && reflector.metalness>.7);
    assert.ok(root.getObjectByName("wheel004").material.color.r<.04);
  }
  release();preview.dispose();
});

test("blank rolling surfaces are isolated from shared body, paint and markings",()=>{
  const root=new Group(), source=new MeshStandardMaterial(),geo=new BoxGeometry();
  const [tire,rim,body,letter,steering]=["TR2x_027_tire","rim","Body","Tire_letters","steering_rim"]
    .map(name=>Object.assign(new Mesh(geo,source),{name}));
  root.add(tire,rim,body,letter,steering);
  const release=prepareTrialSurfaces("stage-nissan-gt-r-black-edition",root);
  assert.equal(tire.material.color.getHexString(),"1d2023");
  assert.equal(rim.material.metalness,.78);
  for(const m of [body,letter,steering])assert.equal(m.material,source);
  release();
  for(const m of root.children)assert.equal(m.material,source);
});

for(const id of ["enforcer","interceptor"])test(id+" roof lenses alternate and release without touching tail lamps",async t=>{
  const {mountPatrolBar}=await import("../src/vehicles/tools/patrolBar.ts");
  const bytes=await readFile(new URL("../public"+vehicleModelUrl(id),import.meta.url));
  if(bytes.toString("ascii",0,4)!=="glTF" && !process.env.REQUIRE_GARAGE_GLB)return t.skip("Install "+id);
  const {scene}=await loadVehicleGeometry(bytes);
  const bar=mountPatrolBar(scene,id);
  const slots = new Map();
  scene.traverse(node => { if (node.isMesh) slots.set(node.material.name, node.material); });
  const marking = slots.get(id === "enforcer" ? "livvery" : "Livery");
  assert.ok(marking?.map && marking.map.anisotropy >= 4, id+" door markings retain filtered texture");
  assert.ok(!marking.transparent && marking.depthWrite, id+" markings stay solid");
  const glass = slots.get(id === "enforcer" ? "windows" : "Windshield glass");
  assert.ok(glass.transparent && glass.opacity > 0 && glass.opacity < .5, id+" cabin remains visible");
  const [red,blue]=["Patrol red","Patrol blue"].map(n=>scene.getObjectByName(n));
  for(const m of [red,blue]){
    assert.ok(m);
    assert.equal(m.material.blending,NormalBlending);
    const zones = new Set(), p = m.geometry.attributes.position;
    for (let i=0;i<p.count;i++) {
      const x=Math.abs(p.getX(i)), y=p.getY(i), z=p.getZ(i);
      if (y>.5 && Math.abs(z)<.65) zones.add("roof");
      else if (id==="interceptor" && z>2.1 && y<-.28 && x>.47 && x<.63) zones.add("grille");
      else if (id==="interceptor" && z< -2.13 && y<-.11 && x>.48 && x<.61) zones.add("rear");
      else assert.fail(id+" unexpected emergency lens at "+[x,y,z]);
    }
    assert.deepEqual(zones,new Set(id==="interceptor" ? ["roof","grille","rear"] : ["roof"]));
  }
  assert.ok(bar.update(0,true,false));
  assert.ok(red.material.opacity>blue.material.opacity);
  bar.update(1/3,true,false);
  assert.ok(blue.material.opacity>red.material.opacity);
  assert.equal(bar.update(0,true,true),false);
  assert.equal(red.material.opacity,blue.material.opacity);
  bar.update(0,false,false);
  assert.ok(!red.visible && !blue.visible);
  bar.dispose();
  assert.equal(red.parent,null);
});

test("Interceptor projectors use the inner bezel and leave the amber turns and bumper strobes separate", async t=>{
  const {interceptor} = lensProfiles;
  const lens = lensGeometry(interceptor), p = lens.attributes.position, roles = lens.attributes.lensRole;
  const front = new Set();
  for (let i=0;i<p.count;i++) {
    if (p.getZ(i)<0) continue;
    const x=p.getX(i), role=roles.getX(i);
    assert.ok(p.getZ(i)>2 && p.getY(i)>-.25, "no recessed or emergency lenses");
    if (role===1) assert.ok(Math.abs(x)<.616);
    else {
      assert.equal(role,x>0?6:7);
      assert.ok(Math.abs(x)>.614);
    }
    front.add(role);
  }
  assert.deepEqual(front,new Set([1,6,7]));
  lens.dispose();

  const bytes=await readFile(new URL("../public"+vehicleModelUrl("interceptor"),import.meta.url));
  if(bytes.toString("ascii",0,4)!=="glTF" && !process.env.REQUIRE_GARAGE_GLB)return t.skip("Install interceptor");
  const {scene}=await loadVehicleGeometry(bytes);
  scene.updateMatrixWorld(true);
  for (const [x,y,z] of interceptor.mounts) {
    const ray=new Raycaster(new Vector3(x,y,3),new Vector3(0,0,-1));
    const [cover]=ray.intersectObject(scene);
    assert.equal(cover.object.material.name,"Light_glass","no opaque bumper blocking the projected beam");
    assert.ok(Math.abs(cover.point.z-z)<.005);
  }
});

test("authored cabin slots override masks without tinting trim, lamps or adjacent bodywork", () => {
  for (const [id, name, other] of [
    ["review-model-3-realistic-graphics", "glass.0", "tembus_red.0"],
    ["review-model-3-standard-source", "AL_MATERIAL_00005", "AL_MATERIAL_00010"],
    ["review-model-3-standard-source", "AL_MATERIAL_00027", "AL_MATERIAL_00000"],
    ["review-wrx-sti-spec-c", "mat_4", "mat_1"],
    ["review-wrx-sti-sti", "Window Glass", "White Glass"],
    ["stage-nissan-gt-r-black-edition", "windows", "glass_surr"],
  ]) {
    const pane = new MeshStandardMaterial({name, opacity:0, alphaTest:.5, map:new Texture()});
    const trim = new MeshStandardMaterial({name:other});
    const mesh = new Mesh(new BoxGeometry(), [pane,trim]);
    const reset = prepareTrialSurfaces(id,mesh);
    const [glass, untouched] = mesh.material;
    assert.equal(glass.opacity, .32, id);
    assert.ok(glass.transparent && !glass.depthWrite && !glass.alphaTest && !glass.map);
    assert.equal(untouched, trim);
    reset();
    assert.equal(mesh.material[0],pane);
    assert.equal(pane.opacity,0);
  }
});

test("Versus shell and seat upholstery retain diffuse maps and write depth",()=>{
  const materials=["supra:FnF_SupraMKIVF2_1994Paint_Material1","InteriorA_Material1","GrilleAlpha1A_Material1"]
    .map(name=>new MeshStandardMaterial({name,transparent:true,depthWrite:false,map:new Texture()}));
  const car=new Mesh(new BoxGeometry(),materials);
  const reset=prepareTrialSurfaces("review-supra-jza80-versus",car);
  for(const i of [0,1]){
    assert.equal(car.material[i].map,materials[i].map);
    assert.ok(car.material[i].depthWrite && !car.material[i].transparent);
  }
  assert.equal(car.material[2],materials[2]);
  reset();
  assert.equal(car.material,materials);
});

test("Patrol skin keeps garage lighting and opaque depth without altering the cached livery",async()=>{
  const {mountPatrolBar}=await import("../src/vehicles/tools/patrolBar.ts");
  const source=new MeshStandardMaterial({name:"livery",transparent:true,depthWrite:false,map:new Texture()});
  const mesh=new Mesh(new BoxGeometry(),source);
  const root=new Group().add(mesh);
  const release=prepareGaragePointLights(root,"vehicle");
  const bar=mountPatrolBar(root,"stage-nissan-gt-r-black-edition");
  assert.equal(mesh.material.onBeforeCompile,source.onBeforeCompile);
  assert.match(mesh.material.customProgramCacheKey(),/garage-point-lights-vehicle/);
  assert.ok(mesh.material.depthWrite && !mesh.material.transparent);
  assert.equal(mesh.material.map.anisotropy,4);
  assert.ok(source.transparent && !source.depthWrite && source.map.anisotropy===1);
  bar.dispose();
  assert.equal(mesh.material,source);
  release();
});

test("GT-R light_glass flashes only the roof section of the shared lens material", async()=>{
  const {mountPatrolBar}=await import("../src/vehicles/tools/patrolBar.ts");
  const root=new Group(), lens=new MeshStandardMaterial({name:"light_glass"});
  for(const x of [-.3,.3])for(const y of [.8,1.43]){
    const part=new Mesh(new BoxGeometry(.25,.08,.18),lens);
    part.position.set(x,y,0);
    root.add(part);
  }
  const bar=mountPatrolBar(root,"stage-nissan-gt-r-black-edition");
  assert.ok(bar.update(0,true,false));
  const red=root.getObjectByName("Patrol red"),blue=root.getObjectByName("Patrol blue");
  for(const pane of [red,blue]){
    pane.geometry.computeBoundingBox();
    assert.ok(pane.geometry.boundingBox.min.y>1.38);
  }
  assert.ok(red.material.opacity>blue.material.opacity);
  bar.update(1/3,true,false);
  assert.ok(red.material.opacity<blue.material.opacity);
  bar.dispose();
  assert.equal(root.children.length,4);
});

test("police graphics reuse high-resolution pixels while keeping independent texture ownership",async t=>{
  const {patrolGraphics}=await import("../src/vehicles/tools/patrolGraphics.ts");
  const ctx=new Proxy({
    measureText:()=>({width:100,actualBoundingBoxAscent:80,actualBoundingBoxDescent:20})
  },{get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  for(const [model,height] of [["enforcer",2048],["interceptor",1024]]){
    const source=new Texture({width:768,height:height*3/8});
    source.flipY=false;
    const first=patrolGraphics(model,source), second=patrolGraphics(model,source);
    assert.equal(first.image.width,2048);
    assert.equal(first.image.height,height);
    assert.equal(first.flipY,false);
    assert.notEqual(first,second);
    assert.equal(first.source,second.source);
    assert.equal(source.image.width,768);
    assert.equal(patrolGraphics("stage-nissan-gt-r-black-edition",source),undefined);
    first.dispose();second.dispose();source.dispose();
  }
});

test("TRX glass isolates the windshield, smooths coincident normals and preserves the shared slot", () => {
  const cab = new Group(), g = new BufferGeometry(), id = "review-w09-trx-recovery";
  cab.name = "RAM09_Cab";
  const source = new MeshStandardMaterial({ name: "Smoked safety glass", transparent: true, opacity: .18 });
  const mesh = new Mesh(g, source), rear = new Mesh(new BoxGeometry(), source);
  mesh.name = "RAM09_33_Mesh019";
  cab.add(mesh, rear);
  const p = new Float32BufferAttribute(new Float32Array(495 * 3), 3), n = p.clone();
  for (let i = 43; i < 232; i++) {
    p.setXYZ(i, (i % 3 - 1) * .25, i % 3 === 1 ? 1.7 : 1.6, 1.16);
    n.setXYZ(i, i % 2 ? .05 : -.05, -.85, -.52);
  }
  g.setAttribute("position", p);
  g.setAttribute("normal", n);
  g.setIndex(Array.from({length: 1092}, (_,i) => i >= 123 && i < 444 ? 43 + i % 189 : i % 42));
  const other = prepareTrialSurfaces("review-w09-wrecker", cab);
  assert.equal(mesh.material, source);
  other();
  g.index.setX(0, 43);
  const unchanged = prepareTrialSurfaces(id, cab);
  assert.equal(mesh.geometry, g, "reject shared vertices");
  unchanged();
  g.index.setX(0, 0);
  const release = prepareTrialSurfaces(id, cab);
  const [rest, pane] = mesh.material, copy = mesh.geometry;
  assert.equal(rest, source);
  assert.equal(rear.material, source);
  assert.ok(pane instanceof MeshPhysicalMaterial && pane.userData.cabinWindow);
  assert.ok(pane.transparent && pane.forceSinglePass && !pane.depthWrite && pane.side === DoubleSide);
  assert.equal(pane.opacity, WINDOW_TONES[DEFAULT_WINDOW_TONE].opacity);
  assert.deepEqual(copy.groups.map(g => [g.start, g.count, g.materialIndex]), [[0,771,0],[771,321,1]]);
  assert.deepEqual(copy.index.array.slice(771), g.index.array.slice(123,444));
  assert.deepEqual(copy.index.array.slice(0,771), g.index.array.filter((_,i) => i < 123 || i >= 444));
  assert.equal(copy.attributes.normal.getX(43), copy.attributes.normal.getX(46));
  assert.notEqual(n.getX(43), n.getX(46));
  applyWindowTone([pane], "dark-smoke");
  assert.equal(pane.opacity, WINDOW_TONES["dark-smoke"].opacity);
  assert.equal(source.opacity, .18);
  let disposed = 0;
  for (const owned of [pane,copy]) owned.addEventListener("dispose", () => disposed++);
  release(); release();
  assert.equal(disposed, 2);
  assert.equal(mesh.geometry, g);
  assert.equal(mesh.material, source);
});

test("private W09 windshield has a continuous reflection at every split vertex",
  {skip: !process.env.TRX_RECOVERY_GLB}, async () => {
    const {scene} = await loadVehicleGeometry(await readFile(process.env.TRX_RECOVERY_GLB));
    const mesh = scene.getObjectByName("RAM09_33_Mesh019"), g = mesh.geometry;
    const release = prepareTrialSurfaces("review-w09-trx-recovery", scene);
    const {position, normal, uv} = mesh.geometry.attributes, samples = new Map();
    for (let i = 0; i < position.count; i++) {
      // The GLB decoder can interleave positions and UVs with the corrected normals.
      for (const attr of [position, uv]) {
        const orig = attr === position ? g.attributes.position : g.attributes.uv;
        for (let c = 0; c < attr.itemSize; c++) assert.equal(attr.getComponent(i, c), orig.getComponent(i, c));
      }
      const v = new Vector3().fromBufferAttribute(normal, i);
      if (i < 43 || i >= 232) {
        assert.deepEqual(v, new Vector3().fromBufferAttribute(g.attributes.normal, i));
        continue;
      }
      const key = new Vector3().fromBufferAttribute(position, i).toArray().join(",");
      if (samples.has(key)) assert.deepEqual(v, samples.get(key));
      assert.ok(Math.abs(v.length() - 1) < 1e-6 && v.y < 0 && v.z < 0);
      samples.set(key, v);
    }
    assert.equal(samples.size, 99);
    release();
    assert.equal(mesh.geometry, g);
  });
