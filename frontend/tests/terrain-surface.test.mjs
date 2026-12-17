import assert from "node:assert/strict";
import test from "node:test";
import { Color, ShaderLib } from "three";
import { coastalTrails } from "../src/worldBuilder/generation/coastalTrails.ts";
import { cloudNoise } from "../src/world/cloudNoise.ts";
import { terrainPatch, terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";
import { naturalSurface, terrainGeometry, terrainShader } from "../src/worldBuilder/scene/terrainSurface.ts";
import { checkWeatherGl, webGL } from "./helpers/weatherGl.mjs";

const ridge = terrainPatch("ridge", "Slope", [
  [[-4,0,0],[0,0,0],[4,0,0]],
  [[-2,1,9],[2,1,9],[6,1,9]],
  [[0,3,20],[4,3,20],[8,3,20]],
], "#708749", "terrain-grid", "grass");

test("ground finish leaves paving, structural lining and water alone", () => {
  for (const surface of ["dirt", "grass", "sand", "firm", undefined]) {
    const item = {...ridge, terrain: {...ridge.terrain, surface}};
    assert.equal(naturalSurface(item), surface === "firm" ? undefined : surface);
    for (const piece of ["tunnel-lining", "coastal-water-visual", "road"]) {
      assert.equal(naturalSurface({...item, piece}), undefined);
    }
  }
});

test("ground and trail shading keep the exact low-detail vertices, normals and collision diagonal", () => {
  const source = structuredClone(ridge);
  const plain = terrainGeometry(ridge, "plain");
  for (const mode of ["soil", "tracks"]) {
    const mesh = terrainGeometry(ridge, mode);
    assert.deepEqual([...mesh.index.array], terrainIndices(ridge.terrain));
    for (const name of ["position", "normal"]) {
      assert.deepEqual(mesh.attributes[name].array, plain.attributes[name].array);
    }
    assert.equal(mesh.hasAttribute("color"), false);
    assert.equal(mesh.hasAttribute("crossTrack"), mode === "tracks");
    if (mode === "tracks") {
      mesh.attributes.crossTrack.array.forEach((v, i) => assert.ok(Math.abs(v - (i%3-1)*4) < .00001));
    }
    mesh.dispose();
  }
  assert.deepEqual(ridge, source);
  plain.dispose();
});

test("both shoulders pick up adjacent terrain paint without bleeding across the lane centers", () => {
  const {items} = coastalTrails();
  const bluff = items.find(o => o.id === "trail-bluff");
  const bank = id => new Color(items.find(o => o.id === id).color).toArray();
  const mesh = terrainGeometry(bluff, "tracks", items);
  const colors = mesh.attributes.bankColor.array;
  assert.deepEqual(colors.slice(0, 12), new Float32Array([
    ...bank("coast-basin"), 1, 0, 0, 0, 0, ...bank("coast-bluff"), -1,
  ]));
  mesh.dispose();
  const solo = terrainGeometry(bluff, "tracks", []);
  assert.ok(solo.attributes.bankColor.array.every(v => v === 0));
  solo.dispose();
});

test("grass turns to rock on steep faces and both sandy travel lanes carry wheel tracks", webGL, async () => {
  const field = cloudNoise();
  const variants = [false, true].map(tracks => {
    const shader = { ...ShaderLib.standard, uniforms: {} };
    terrainShader(field, tracks ? "sand" : "grass", tracks)(shader);
    assert.equal(shader.uniforms.landField.value, field);
    assert.equal(shader.uniforms.looseSand.value, Number(tracks));
    assert.ok(shader.vertexShader.includes("modelMatrix * vec4(position"));
    // Run the exact fragment extension in isolation, controlling world
    // normals and offsets so the slope and track masks can be read back.
    const declarations = shader.fragmentShader.split("#define STANDARD")[0];
    const code = shader.fragmentShader.split("#include <normal_fragment_maps>")[1].split("#include")[0];
    return {declarations, code, tracks};
  });
  const input = { variants, size: field.image.width, noise: Buffer.from(field.image.data).toString("base64") };
  field.dispose();
  const [terrain, road] = await checkWeatherGl(input, ({ gl, program, render }, { variants, size, noise }) => {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE,
      Uint8Array.from(atob(noise), c => c.charCodeAt(0)));
    gl.generateMipmap(gl.TEXTURE_2D);
    return variants.map(({declarations, code, tracks}) => {
      const shader = program(`
        #define varying in
        #define texture2D texture
        ${declarations}
        out vec4 pixel;
        void main() {
          mat4 viewMatrix = mat4(1.);
          float roughnessFactor = .95;
          vec4 diffuseColor = vec4(.16, .32, .08, 1.);
          vec3 normal = gl_FragCoord.y < 80. ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
          ${code}
          pixel = diffuseColor;
        }`, `
        out vec3 landPoint;
        out float trackOffset;
        out vec4 bank;
        void main() {
          vec2 uv = vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
          gl_Position=vec4(uv,0.,1.);
          landPoint=vec3(uv.x*4.,0.,uv.y*20.);
          trackOffset=uv.x*4.;
          bank=vec4(0.);
        }`);
      for (const name of ["bareSoil", "looseSand"]) gl.uniform1f(gl.getUniformLocation(shader, name), Number(tracks));
      const pixels = render();
      function mean(x0, x1, y0, y1) {
        let sum = 0;
        for (let x=x0; x<x1; x++) for (let y=y0; y<y1; y++) sum += pixels[(y*240+x)*4+1];
        return sum / ((x1-x0)*(y1-y0));
      }
      return { flat:mean(0,240,0,80), cliff:mean(0,240,80,160),
        strips:[-2.75,-1.09,1.09,2.75,0,-1.92,1.92].map(x=>mean(Math.round(120+x*30)-2, Math.round(120+x*30)+2,0,80)) };
    });
  });
  assert.ok(terrain.cliff < terrain.flat * .85);
  assert.ok(road.strips.slice(0,4).every(track => track < Math.min(...road.strips.slice(4)) * .83));
});
