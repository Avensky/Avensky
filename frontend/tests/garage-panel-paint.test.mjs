import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Group, Mesh, MeshStandardMaterial, BoxGeometry, Float32BufferAttribute, Texture, TextureLoader } from "three";
import { fleetPanelFits } from "../src/vehicles/cosmetics/fleetPanelFits.ts";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { visibleParts } from "../scripts/garage-tire-fit.mjs";
import { mountPanelPaint, panelSurface } from "../src/vehicles/cosmetics/panelFinish.ts";
import { mountGarageWrap } from "../src/vehicles/cosmetics/garageWrap.ts";
import { FACTORY_APPEARANCE as stock } from "../src/vehicles/cosmetics/heroLoadouts.ts";
import { applyShowroomPaint } from "../src/game/preview/garageVehiclePaint.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { splitAe86DriverDoor } from "../src/game/preview/ae86DriverDoor.ts";

function compile(material) {
  const shader = {uniforms:{},vertexShader:"#include <begin_vertex>",
    fragmentShader:"#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>"};
  material.onBeforeCompile(shader,{});
  return shader;
}
for (const id of ["camaro","brz","ae86"]) {
  test(id + " uses only its measured paint surfaces and retains the neutral rig", async t => {
    const raw = await readFile(new URL("../public" + vehicleModelUrl(id),import.meta.url));
    if (raw.toString("ascii",0,4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1") return t.skip("Hydrate " + id);
    const {scene} = await loadVehicleGeometry(raw);
    const car = prepareVehicleVisual(scene,id);
    const split = id === "ae86" ? splitAe86DriverDoor(car.root) : undefined;
    const before = visibleParts(car.root);
    const saved = new Map();
    car.root.traverse(m => {if (m.isMesh) saved.set(m,[m.material,m.geometry]);});
    const panels = mountPanelPaint(car.root,id);
    const changed = [...saved.keys()].filter(m => m.material !== saved.get(m)[0]);
    assert.deepEqual(changed.map(m=>m.name).sort(),({
      camaro:["HOOD_2","TRUNK_WING"],brz:["HOOD","TRUNK","TRUNK_03","TRUNK_SPOILER"],ae86:["Plane012_3"]
    })[id]);
    assert.deepEqual(visibleParts(car.root),before);
    const look = {...stock,body:"#26bb47",hoodColor:"#b0aa78",hoodArt:"rally",trunkArt:"heritage",trunkAccent:"#7722da"};
    await panels.update(look);
    applyShowroomPaint(car.root,id,"factory",look.body);
    const shaders = changed.map(m=>compile(m.material));
    const hood = shaders.find(s=>s.uniforms.avhoodColor);
    const trunk = shaders.find(s=>s.uniforms.avtrunkColor);
    assert.equal(hood.uniforms.avhoodColor.value.getHexString(),"b0aa78");
    assert.equal(hood.uniforms.avhoodDesign.value,2);
    assert.equal(trunk.uniforms.avtrunkColor.value.getHexString(),"26bb47");
    assert.equal(trunk.uniforms.avtrunkAccent.value.getHexString(),"7722da");
    if (id === "ae86") {
      assert.equal(hood,trunk);
      assert.match(hood.vertexShader,/gl_VertexID/);
      assert.equal([...saved.keys()].find(m=>m.material.name==="Secondary.002").material.color.getHex(),0);
      const body = changed[0].geometry.index.array;
      const role = i => i>=12908 && i<=14539 ? 1 : i>=14865 && i<=15667 ? 2 : 0;
      for(let i=0;i<body.length;i+=3) {
        assert.equal(role(body[i]),role(body[i+1]));
        assert.equal(role(body[i]),role(body[i+2]));
      }
    }
    applyShowroomPaint(car.root,id,"factory");
    await panels.update(stock);
    assert.equal(hood.uniforms.avhoodDesign.value,0);
    if(id==="camaro") {
      assert.equal(hood.uniforms.avhoodColor.value.getHexString(),"1f1f1f");
      assert.ok(changed.every(m=>m.material.map===null));
    } else {
      assert.ok(hood.uniforms.avhoodColor.value.r < 0);
      assert.ok(changed[0].material.color.equals(saved.get(changed[0])[0].color));
    }
    panels.dispose();
    for (const [mesh,[material,geometry]] of saved) {
      assert.equal(mesh.material,material);
      assert.equal(mesh.geometry,geometry);
    }
    split?.();car.dispose();
  });
}

test("the two panels and a side print share the same image until the last removal", async t => {
  const texture = new Texture();
  let loads = 0, releases = 0;
  texture.addEventListener("dispose",()=>releases++);
  t.mock.method(TextureLoader.prototype,"loadAsync",async()=>{ loads++; return texture; });
  const root = new Group(), geometry = new BoxGeometry(), body = new MeshStandardMaterial({name:"body"});
  for (const name of ["HOOD","TRUNK","DOOR_LEFT","HOOD_VENT"]) {
    const m = new Mesh(geometry,body);m.name=name;root.add(m);
    const fit = fleetPanelFits.brz.surfaces.find(s => s.mesh === name);
    if (fit) {
      assert.equal(panelSurface(m,"brz"),undefined, "name alone must not grant a paint binding");
      m.geometry = geometry.clone();
      m.geometry.setAttribute("position",new Float32BufferAttribute(new Float32Array(fit.vertices*3),3));
      m.geometry.setIndex(new Array(fit.indices).fill(0));
    }
  }
  const originals = root.children.map(m=>m.geometry);
  assert.equal(panelSurface(root.children[3],"brz"),undefined);
  const panels = mountPanelPaint(root,"brz");
  const look = {...stock,hoodArt:"lone-wolf",trunkArt:"lone-wolf"};
  const pending = panels.update(look);
  const print = mountGarageWrap(root,"brz","lone-wolf");
  await Promise.all([pending,print.ready]);
  const shader = compile(root.children[0].material);
  assert.equal(shader.uniforms.avhoodImage.value,texture);
  assert.equal(shader.uniforms.avenskyPrint.value,texture);
  assert.equal(loads,1);
  await panels.update({...look,hoodCrop:"portrait",trunkCrop:"circle"});
  assert.equal(shader.uniforms.avhoodShape.value,2);
  assert.equal(loads,1);
  await panels.update({...look,hoodArt:"factory"});
  assert.equal(shader.uniforms.avhoodImage.value,null);
  assert.equal(releases,0);
  print.dispose();
  assert.equal(releases,0);
  panels.dispose();await Promise.resolve();
  assert.equal(releases,1);
  assert.ok(root.children.every((m,i)=>m.material===body && m.geometry===originals[i]));
  body.dispose();for(const g of new Set(originals))g.dispose();
});
