import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, FrontSide, Group, Mesh, MeshPhysicalMaterial, Texture } from "three";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { fitPalomarExhaust } from "../src/vehicles/tools/civicPalomar.ts";

const civic = "review-civic-ek9-spoon", palomar = "review-bmw-m3-e46-gtr-2005";

function part(root, slot, name, geometry) {
  const source = new MeshPhysicalMaterial({
    name, transparent: true, opacity: .4, depthWrite: false, map: new Texture(), normalMap: new Texture(),
  });
  source.userData.avenlab = { id: "material_" + slot };
  const mesh = new Mesh(geometry, source);
  root.add(mesh);
  return mesh;
}
function shape(vertices, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
  return geometry;
}
function opaque(material) {
  assert.equal(material.transparent, false);
  assert.equal(material.opacity, 1);
  assert.equal(material.depthWrite, true);
  assert.equal(material.transmission, 0);
}

test("Marisma loses donor lettering but keeps instruments, separate panes and custom paint", () => {
  const root = new Group(), shell = part(root, 7, "EXT_CARPAINT"), paint = shell.material;
  const other = shell.clone();
  root.add(other);
  const decals = [part(root, 10, "stickers_windows"), part(root, 40, "sticker_nokillbabbies")];
  const metal = [part(root, 0, "chrome_lights"), part(root, 34, "int_metal"),
    part(root, 56, "chrome_tails_veryshinyuwu"), part(root, 49, "swheel_badge"), part(root, 51, "rim_badge")];
  const panes = [part(root, 11, "windows"), part(root, 43, "int_glass")];
  const lens = part(root, 18, "glass_lights");
  const retention = [part(root, 25, "INT_battery"), part(root, 13, "blitz_gauge"), part(root, 29, "gaugecluster"), part(root, 15, "Tyre")];
  const grille = part(root, 8, "grille"), original = root.children.map(mesh => mesh.material);
  const undo = prepareTrialSurfaces(civic, root);
  const factory = shell.material;
  assert.equal(factory, other.material);
  assert.equal(factory.color.getHex(), 0x087b79);
  assert.ok(paint.map && paint.transparent);
  for (const {material} of [shell, ...metal]) {
    opaque(material);
    assert.equal(material.map, null);
    assert.equal(material.normalMap, null);
  }
  for (const decal of decals) assert.equal(decal.material.visible, false);
  for (const {material} of retention) {
    opaque(material);
    assert.ok(material.map);
    const shader = { fragmentShader: "#include <map_fragment>\n#include <normal_fragment_maps>" };
    material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /fract\(vMapUv\)/);
    if (material.name === "INT_battery") assert.match(shader.fragmentShader, /diffuse \* vec3/);
    if (material.name === "gaugecluster") assert.match(shader.fragmentShader, /p.y > \.968/);
  }
  for (const pane of panes) {
    assert.equal(pane.material.userData.cabinWindow, true);
    assert.equal(pane.material.side, FrontSide);
    assert.ok(pane.material.transparent && !pane.material.depthWrite);
  }
  assert.ok(lens.material.transparent && !lens.material.userData.cabinWindow);
  assert.equal(grille.material.transparent, true);
  const reset = applyTrialPaint(root, civic, { color: "#7b1536", finish: "Satin" });
  assert.equal(shell.material.color.getHex(), 0x7b1536);
  reset();
  assert.equal(shell.material, factory);
  undo();
  root.children.forEach((mesh, i) => assert.equal(mesh.material, original[i]));
});

test("Marisma cutouts write depth without filling the grille or symbol backgrounds", () => {
  const root = new Group();
  const grille = part(root, 8, "grille", shape(10, 24));
  grille.userData.avenlab = { id: "node_00018" };
  grille.material.map.repeat.set(80, 80);
  const symbols = part(root, 38, "int_swheel_symbols");
  const heater = part(root, 65, "defrost");
  const original = root.children.map(mesh => mesh.material);
  const undo = prepareTrialSurfaces(civic, root);
  for (const [i, mesh] of root.children.entries()) {
    opaque(mesh.material);
    if (mesh !== grille) assert.equal(mesh.material.map, original[i].map);
    assert.equal(mesh.material.alphaTest, mesh === heater ? 0 : .35);
    assert.ok(original[i].transparent);
  }
  assert.equal(symbols.material.normalMap, original[1].normalMap);
  assert.equal(grille.material.map.source, original[0].map.source);
  assert.equal(grille.material.map.repeat.x, 28);
  assert.equal(original[0].map.repeat.x, 80);
  let released = 0;
  grille.material.map.addEventListener("dispose", () => released++);
  undo();
  assert.equal(released, 1);
  root.children.forEach((mesh, i) => assert.equal(mesh.material, original[i]));
});

test("Marisma side art resets with the body and never reaches the wing or mirror mounts", () => {
  const root = new Group(), body = part(root, 7, "EXT_CARPAINT"), source = body.material;
  const shared = (id, vertices, indices) => {
    const mesh = new Mesh(shape(vertices, indices), source);
    mesh.userData.avenlab = { id };
    root.add(mesh);
    return mesh;
  };
  const wing = shared("node_00017", 2379, 12720), mount = shared("node_00012", 1685, 9072);
  const cap = shared("node_00011", 5226, 26526), other = shared("node_00017", 2379, 6);
  const undo = prepareTrialSurfaces(civic, root);
  const factory = body.material, trim = [wing.material, mount.material];
  const shader = { vertexShader: "#include <begin_vertex>", fragmentShader: "#include <map_fragment>" };
  factory.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /marismaPoint = position/);
  assert.match(shader.fragmentShader, /#ifndef AV_MARISMA_SOLID/);
  assert.equal(other.material, factory);
  let disposed = 0;
  for (const m of trim) {
    assert.equal(m.color.getHex(), 0x222d34);
    assert.ok(!m.transparent && m.depthWrite && !m.map);
    m.addEventListener("dispose", () => disposed++);
  }
  for (const finish of ["Gloss", "Satin", "Matte", "Metallic"]) {
    const restore = applyTrialPaint(root, civic, { color: "#ff2010", finish });
    opaque(body.material);
    assert.equal(body.material, cap.material);
    assert.equal(body.material.color.getHex(), 0xff2010);
    assert.equal(body.material.defines.AV_MARISMA_SOLID, 1);
    assert.equal(wing.material, trim[0]);
    assert.equal(mount.material, trim[1]);
    restore();
    assert.equal(body.material, factory);
    assert.equal(factory.defines.AV_MARISMA_SOLID, undefined);
  }
  undo();
  assert.equal(disposed, 2);
  root.children.forEach(mesh => assert.equal(mesh.material, source));
});

test("Palomar solid trim preserves the two edition masks and separates lamp glass from cabin tint", () => {
  const root = new Group(), trim = part(root, 1, "m:MAT_Details_MAT_025");
  const ext = part(root, 2, "m:MAT_Details_EXT_010"), cabin = part(root, 12, "m:MAT_Details_INT_004");
  const lens = part(root, 4, "m:MAT_Glass_013", shape(566, 1890));
  lens.name = "mSM_FrontKit_0000_001";
  const pane = new Mesh(shape(213, 498), lens.material), original = lens.material;
  root.add(pane);
  const undo = prepareTrialSurfaces(palomar, root);
  for (const mesh of [trim, ext, cabin]) opaque(mesh.material);
  for (const mesh of [ext, cabin]) {
    const shader = { fragmentShader: "#include <map_fragment>" };
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /fract\(vMapUv\)/);
  }
  assert.equal(pane.material.userData.cabinWindow, true);
  assert.ok(lens.material.transparent && !lens.material.userData.cabinWindow);
  assert.equal(lens.material.map, null);
  assert.ok(lens.material.opacity < pane.material.opacity);
  undo();
  assert.equal(lens.material, original);
  assert.equal(pane.material, original);
});

test("Palomar moves only the two matched pipe islands and closes the side recess on an owned copy", () => {
  const g = shape(5816, 16650), p = g.attributes.position;
  g.setAttribute("uv", new BufferAttribute(new Float32Array(5816 * 2), 2));
  const root = new Group(), mesh = part(root, 1, "m:MAT_Details_MAT_025", g);
  mesh.name = "mSM_RearKit_0000_001";
  for (const i of [4593, 4615]) p.setXYZ(i, -.759275, -.198421, -.080296);
  for (const [first, last] of [[1425, 1460], [3246, 3353], [4102, 4281], [4551, 4590]]) {
    for (let i = first; i <= last; i++) {
      p.setXYZ(i, -.888, i % 2 ? -.17 : -.262, -.081);
      g.attributes.normal.setXYZ(i, -1, 0, 0);
    }
  }
  p.setX(4590, 0);
  assert.equal(fitPalomarExhaust(mesh), undefined);
  p.setX(4590, -.888);
  const undo = prepareTrialSurfaces(palomar, root);
  const moved = mesh.geometry.attributes.position;
  assert.notEqual(mesh.geometry, g);
  let count = 0;
  for (let i = 0; i < moved.count; i++) {
    if (i === 4593 || i === 4615) assert.ok(moved.getX(i) < -.84);
    else if (moved.getY(i) < -2.17) {
      assert.ok(moved.getX(i) > -.42 && moved.getX(i) < -.31);
      assert.ok(mesh.geometry.attributes.normal.getY(i) < -.99);
      count++;
    } else assert.equal(moved.getX(i), p.getX(i));
  }
  assert.equal(count, 364);
  assert.ok(p.getY(1425) > -.18);
  assert.equal(g.attributes.uv.getX(4593), 0);
  assert.ok(mesh.geometry.attributes.uv.getX(4593) > .68);
  assert.ok(mesh.geometry.attributes.uv.getY(1425) > .83);
  let disposed = 0;
  mesh.geometry.addEventListener("dispose", () => disposed++);
  undo();
  assert.equal(disposed, 1);
  assert.equal(mesh.geometry, g);
});

test("Palomar mirrors reflect only on the three measured islands and leave the atlas shared", () => {
  const root = new Group();
  for (const [count, length, first, end, low, high, x] of [
    [474,1152,369,579,209,282,.85], [19053,53580,15561,15597,7248,7261,.03]
  ]) {
    const g=shape(count,length);
    for (let i=first;i<end;i++) {
      const v=low+(i-first)%(high-low+1);
      g.index.setX(i,v);
      g.attributes.position.setX(v,x);
      g.attributes.normal.setY(v,-.95);
    }
    const mirror=part(root,1,"m:MAT_Details_MAT_025",g), source=mirror.material;
    const restore=prepareTrialSurfaces(palomar,root);
    assert.equal(mirror.material.map,source.map);
    const shader={vertexShader:"#include <begin_vertex>",fragmentShader:"#include <lights_physical_fragment>"};
    mirror.material.onBeforeCompile(shader);
    assert.ok(shader.vertexShader.includes("gl_VertexID >= "+low));
    assert.match(shader.fragmentShader,/palomarFace > .5/);
    restore();
    assert.equal(mirror.material,source);
    g.index.setX(first,low-1);
    const reset=prepareTrialSurfaces(palomar,root);
    assert.ok(!mirror.material.customProgramCacheKey().includes("palomar-mirror"));
    reset();
    root.remove(mirror);
  }
});
