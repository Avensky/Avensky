import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, ShaderLib, Texture } from "three";
import { applyShowroomPaint, setVeyrite, shadeVeyrite, veyriteSkin } from "../src/game/preview/garageVehiclePaint.ts";
import { mountWorkshopPaint } from "../src/vehicles/cosmetics/panelFinish.ts";
import { fleetPanelFits } from "../src/vehicles/cosmetics/fleetPanelFits.ts";

const teal = {skin:"tideglass",body:"#096D74"};
const purple = {skin:"nightfall",body:"#342965"};
function compile(material) {
  const shader = {...(material.isMeshPhysicalMaterial ? ShaderLib.physical : ShaderLib.standard),
    defines:material.defines,uniforms:{}};
  material.onBeforeCompile(shader,{});
  return shader;
}

test("only a matched skin and pigment select a Veyrite program, including remote paint", () => {
  const source = new MeshStandardMaterial(), owned = source.clone();
  owned.onBeforeCompile = shader => shadeVeyrite(shader);
  const factory = compile(owned).fragmentShader;
  for (const style of [undefined, {}, {...teal,skin:"factory"}, {...teal,body:purple.body}, {...purple,body:"factory"}]) {
    assert.equal(veyriteSkin(style),undefined);
  }
  const programs = new Set();
  for (const style of [teal,purple]) {
    setVeyrite(owned,veyriteSkin(style));
    const version = owned.version;
    setVeyrite(owned,veyriteSkin(style));
    assert.equal(owned.version,version);
    const shader = compile(owned).fragmentShader;
    programs.add(shader);
    assert.match(shader,/dot\(normal,viewDir\)/);
    assert.match(shader,/isOrthographic/);
    assert.match(shader,/dot\(delta,delta\)/);
    assert.equal(owned.opacity,1);
    assert.equal(owned.transparent,false);
    assert.equal(source.defines.AV_VEYRITE,undefined);
  }
  assert.equal(programs.size,2);
  setVeyrite(owned);
  assert.deepEqual(owned.defines,source.defines);
  assert.equal(compile(owned).fragmentShader,factory);
  source.dispose(); owned.dispose();
});

test("fitted road bodies switch independently of lamps, glass and factory liveries", async () => {
  const box = new BoxGeometry(), map = new Texture();
  map.name = "2017_chevrolet_camaro_ss_ext_nightfall_gray";
  for (const [model,fit] of Object.entries(fleetPanelFits)) {
    const paint = new MeshPhysicalMaterial({name:fit.surfaces[0].material});
    if (model === "camaro") paint.map = map;
    const excluded = ["window","headlight","tail_lens","trim","tyre"].map(name => new MeshStandardMaterial({name}));
    const root = new Mesh(box,[paint,...excluded]);
    const layer = mountWorkshopPaint(root,model);
    assert.ok(layer,model);
    for (const style of [teal,purple,{},teal,{}]) {
      await layer.update(style);
      applyShowroomPaint(root,model,"factory",style.body);
      const {fragmentShader,uniforms} = compile(paint);
      assert.equal(fragmentShader.includes("vec3 pearl"),!!style.skin,model);
      assert.ok(excluded.every(m => !m.defines.AV_VEYRITE),model);
      assert.equal(paint.opacity,1);
      if (model === "skyline34") {
        assert.equal(uniforms.avSkylineStock.value,Number(!style.skin));
        assert.match(fragmentShader,/nonPerturbedNormal = normal/);
        if (style.skin) assert.ok(fragmentShader.indexOf("avCrown") < fragmentShader.indexOf("vec3 pearl"));
      }
      if (model === "camaro") assert.equal(fragmentShader.includes("paintBand"),!!style.skin);
    }
    await layer.update(teal);
    layer.dispose();
    assert.equal(paint.defines.AV_VEYRITE,undefined);
    paint.dispose(); excluded.forEach(m => m.dispose());
  }
  box.dispose(); map.dispose();
});

test("rear pearl masks follow measured deck islands and skip the standalone BRZ spoiler", async () => {
  for (const model of ["camaro","brz","supra","supra-1998"]) {
    const spec = fleetPanelFits[model].surfaces.at(-1);
    const geometry = new BufferGeometry().setIndex(Array(spec.indices).fill(0));
    geometry.setAttribute("position",new Float32BufferAttribute(spec.vertices*3,3));
    const source = new MeshStandardMaterial({name:spec.material});
    const mesh = new Mesh(geometry,source);
    mesh.name = spec.mesh;
    const root = new Group().add(mesh);
    const layer = mountWorkshopPaint(root,model);
    await layer.update(purple);
    applyShowroomPaint(root,model,"factory",purple.body);
    const {fragmentShader} = compile(mesh.material);
    if (model === "brz") assert.doesNotMatch(fragmentShader,/vec3 pearl/);
    else assert.match(fragmentShader,/avPanelSide < -.5 && shade/);
    assert.equal(source.defines.AV_VEYRITE,undefined);
    layer.dispose();
    assert.equal(mesh.material,source);
    source.dispose(); geometry.dispose();
  }
});
