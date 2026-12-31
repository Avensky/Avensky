import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {BoxGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture} from "three";
import {loadVehicleGeometry} from "../scripts/load-vehicle-geometry.mjs";
import {prepareGaragePointLights} from "../src/game/preview/garagePointLights.ts";
import {applyShowroomPaint} from "../src/game/preview/garageVehiclePaint.ts";
import {bindGarageWrap, STRIPES} from "../src/game/preview/garageWraps.ts";
import {vehicleModelUrl} from "../src/vehicles/assetCatalog.ts";
import {prepareVehicleVisual} from "../src/vehicles/tools/vehicleMaterials.ts";
import {camaroStripes} from "../src/vehicles/cosmetics/camaroStripes.ts";
import {panelFit} from "../src/vehicles/cosmetics/fleetPanelFits.ts";
import {applyPanelPrint} from "../src/vehicles/cosmetics/garageWrap.ts";
import {WRAP_FITS} from "../src/vehicles/cosmetics/garageStyles.ts";
import {mountWorkshopPaint} from "../src/vehicles/cosmetics/panelFinish.ts";

function compile(material) {
  const shader = {...ShaderLib.standard, uniforms:{}};
  material.onBeforeCompile(shader, {});
  return shader;
}

test("the stripe projection has its own scope under garage reflections", () => {
  const body = new MeshStandardMaterial({name:"ext.001"});
  const root = new Mesh(new BoxGeometry(2,1,4),body);
  const release = prepareGaragePointLights(root,"vehicle");
  const wrap = bindGarageWrap(root,"camaro");
  const {fragmentShader,uniforms} = compile(body);
  assert.match(fragmentShader,/float side = smoothstep/);
  assert.match(fragmentShader,/<metalnessmap_fragment>\s*\{\s*float across/);
  assert.match(fragmentShader,/mix\(avInk, avAccent, stripe\);\s*\}/);
  for (let style=0; style<STRIPES.length; style++) {
    wrap.apply({id:"camaro",style,ink:"#c51226",accent:"#14161b"});
    assert.equal(uniforms.avStyle.value,style);
    assert.equal(body.transparent,false);
  }
  wrap.dispose();
  assert.doesNotMatch(compile(body).fragmentShader,/avInk/);
  release();
  body.dispose();
  root.geometry.dispose();
});

test("mirror shells inherit the coat, allow separate caps and reopen without double paint", async () => {
  const root = new Group(), map = new Texture();
  map.name = "2017_chevrolet_camaro_ss_ext_nightfall_gray";
  const source = new MeshStandardMaterial({name:"ext.001",map});
  for (const name of ["MIRROR_LEFT","MIRROR_RIGHT","DOOR_LEFT","OTHER"]) {
    const geometry = new BoxGeometry();
    const door = name === "DOOR_LEFT";
    geometry.setAttribute("position",new Float32BufferAttribute(new Float32Array(3*(door ? 682 : 344)),3));
    geometry.setIndex(Array(door ? 2172 : 1182).fill(0));
    const part = new Mesh(geometry,source);
    part.name = name;
    root.add(part);
  }
  const [left,right,door,other] = root.children;
  for (const prepaint of [false,true,false]) {
    if (prepaint) applyShowroomPaint(root,"camaro","factory","#101010");
    const paint = mountWorkshopPaint(root,"camaro");
    for (const {style} of camaroStripes) {
      await paint.update(style);
      applyShowroomPaint(root,"camaro","factory",style.body);
      for (const mesh of [left,right]) {
        const shader = compile(mesh.material);
        const expected = style.mirrorCapsColor === "factory" ? style.body : style.mirrorCapsColor;
        assert.equal(shader.uniforms.avPartColor.value.getHexString(), expected.slice(1));
        assert.match(shader.fragmentShader,/if \(avPartColor.r >= 0.0\) \{\s*diffuseColor.rgb = avPartColor;/);
        assert.notEqual(mesh.material.customProgramCacheKey(),door.material.customProgramCacheKey());
        assert.equal(mesh.material.map,map);
      }
      for (const mesh of [left,right,door,other]) {
        assert.equal(compile(mesh.material).fragmentShader.split("vec3 avCamaroCoat = diffuse;").length,2);
      }
    }
    await paint.update({});
    applyShowroomPaint(root,"camaro","factory");
    assert.ok(compile(left.material).uniforms.avPartColor.value.r < 0);
    assert.doesNotMatch(compile(left.material).fragmentShader,/paintBand/);
    applyShowroomPaint(root,"camaro","factory","#ffeedd");
    paint.dispose();
    assert.ok(root.children.every(mesh => mesh.material === source));
    applyShowroomPaint(root,"camaro","factory");
    assert.doesNotMatch(compile(source).fragmentShader,/avCamaroCoat/);
  }
  root.children.forEach(mesh => mesh.geometry.dispose());
  map.dispose();
  source.dispose();
});

test("the Camaro deck excludes both wing mounts and the blade for every finish",async t=>{
  const file = await readFile(new URL("../public"+vehicleModelUrl("camaro"),import.meta.url));
  if (file.toString("ascii",0,4)!=="glTF" && process.env.REQUIRE_GARAGE_GLB!=="1") return t.skip("Hydrate Camaro");
  const car = prepareVehicleVisual((await loadVehicleGeometry(file)).scene,"camaro");
  t.after(() => car.dispose());
  const scene = car.root;
  const rear = scene.getObjectByName("TRUNK_WING");
  const deck = panelFit("camaro").surfaces.find(s=>s.mesh===rear.name).trunk;
  const isDeck = i => deck.some(([a,b])=>a<=i && i<=b);
  const {index,attributes:{position}} = rear.geometry;
  const blade = [[133,273],[390,456],[571,715],[803,832]];
  let protectedCount = 0;
  for (let i=0;i<position.count;i++) {
    const mount = (3<=i && i<=26) || (719<=i && i<=742);
    const protectedPart = mount || blade.some(([a,b])=>a<=i && i<=b);
    assert.equal(isDeck(i),!protectedPart);
    if (protectedPart) {
      assert.ok(position.getY(i)>1.02);
      protectedCount++;
    }
  }
  assert.equal(protectedCount,431);
  for (let i=0;i<index.count;i+=3) {
    assert.equal(isDeck(index.getX(i)),isDeck(index.getX(i+1)));
    assert.equal(isDeck(index.getX(i)),isDeck(index.getX(i+2)));
  }
  const original = rear.material;
  const paint = mountWorkshopPaint(scene,"camaro");
  const wrap = bindGarageWrap(scene,"camaro");
  const {uniforms,fragmentShader,vertexShader} = compile(rear.material);
  assert.match(vertexShader,/gl_VertexID/);
  assert.ok(fragmentShader.indexOf("mix(avInk, avAccent, stripe)") > 0);
  assert.ok(fragmentShader.indexOf("diffuseColor.rgb = avWingColor") > fragmentShader.indexOf("mix(avInk, avAccent, stripe)"));
  for (const {style} of camaroStripes) {
    await paint.update(style);
    assert.equal(uniforms.avWingColor.value.getHexString(),style.body.slice(1));
    assert.equal(uniforms.avtrunkAccent.value.getHexString(),style.trunkAccent.slice(1));
    if (style.trunkArt === "spear") assert.equal(uniforms.avtrunkDesign.value,6);
  }
  await paint.update({body:"#fafafa",trunkColor:"#101010",trunkArt:"spear"});
  assert.equal(uniforms.avWingColor.value.getHexString(),"fafafa");
  assert.equal(uniforms.avtrunkColor.value.getHexString(),"101010");
  await paint.update({});
  assert.equal(uniforms.avWingColor.value.getHexString(),"1f1f1f");
  wrap.dispose();
  const texture = new Texture();
  const remove = applyPanelPrint(scene,"camaro",WRAP_FITS.camaro,texture,true);
  assert.equal(rear.geometry.hasAttribute("avenskyPanel"),false);
  remove();
  texture.dispose();
  paint.dispose();
  assert.equal(rear.material,original);
});
