import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, Texture } from "three";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { camryRear, camryFront } from "../src/vehicles/tools/camryLamps.ts";

const id = "review-camry-xv70-hybrid";
const turn = "TOYOTA_CAMRY_EX_FEAT_TAILLAMP_BLINKER_MESH001";

// Synthetic facets leave crossed flare cards, adjacent glass and other cabin
// decals at the origin. The fit must work in an already placed vehicle.
function assembly() {
  const root = new Group(), world = new Group();
  world.position.set(-3,2,10);
  world.rotation.y = .55;
  world.scale.setScalar(.8);
  world.add(root);
  function pair(name, slot, vertices, indices, ranges, [x,y,z,u,v,w]) {
    const geometry = new BufferGeometry(), position = new Float32BufferAttribute(new Float32Array(vertices * 3), 3);
    geometry.setAttribute("position", position);
    geometry.setIndex(new Array(indices).fill(6));
    for (const side of [0,1]) {
      if (side && name === "Mesh002") break;
      const px = a => .00109 + (side ? -a : a);
      const start = 3 * side;
      position.setXYZ(start, px(x), y, z);
      position.setXYZ(start+1, px(u), y, w);
      position.setXYZ(start+2, px(u), v, w);
      for (const range of ranges) {
        for (let i = 0; i < range[2]; i++) geometry.index.setX(range[side] + i, start + i % 3);
      }
    }
    const mesh = new Mesh(geometry, new MeshStandardMaterial({name: slot}));
    mesh.name = name;
    root.add(mesh);
    return mesh;
  }
  pair("Mesh075", "Light_Emiss", 156,444, [[0,222,222]], [.582,.799,-2.366,.822,.924,-1.941]);
  const trunk = pair("Mesh082", "Light_Emiss", 172,492, [[0,246,246]], [.321,.813,-2.420,.610,.919,-2.347]);
  root.add(Object.assign(trunk.clone(), {name: "Mesh081"}));
  pair("Mesh075_1", "Checker_Emiss", 249,564, [[0,282,282]], [.586,.816,-2.360,.724,.838,-2.281]);
  pair("Mesh082_1", "Checker_Emiss", 184,528, [[0,264,264]], [.350,.825,-2.413,.569,.888,-2.359]);
  pair(turn, "Light_Emiss", 1208,3990, [[1524,2757,1233]], [.613,.847,-2.337,.759,.890,-2.208]);
  pair("Mesh085_1", "Glass_Light", 3092,10596, [
    [198,1689,54],[447,1791,126],[753,2130,141],[1068,2481,144],[1395,2823,144],
  ], [.397,.855,-2.411,.483,.893,-2.392]);
  pair("Mesh002", "Decals", 2563,8343, [[2496,null,438]], [-.096,1.123,-1.893,.096,1.142,-1.891]);
  pair("TOYOTA_CAMRY_EX_FEAT_REFLECTOR_MESH001", "Light_Emiss", 96,276,
    [[0,138,138]], [.688,.382,-2.396,.759,.415,-2.325]);
  pair("TOYOTA_CAMRY_EX_FEAT_HEADLAMP_BLINKER_MESH", "Light_Emiss",557,2274,
    [[0,1137,1137]], [.444,.622,2.096,.652,.680,2.228]);
  const fog = pair("Mesh_4", "Glass_Light",19767,54780,
    [[3240,2175,1065],[39303,39306,3]], [.646,.273,2.132,.739,.366,2.167]);
  for (const side of [0,1]) {
    const start = 7 + 3 * side;
    const x = v => .00109 + (side ? -v : v);
    const pos = fog.geometry.attributes.position;
    pos.setXYZ(start,x(.524),.690,2.082);
    pos.setXYZ(start+1,x(.639),.690,2.170);
    pos.setXYZ(start+2,x(.639),.742,2.170);
    for(let i=0; i<78; i++) fog.geometry.index.setX((side ? 38199 : 1074)+i,start+i%3);
  }
  world.updateMatrixWorld();
  return { root, frame: world.matrixWorld.clone().invert() };
}

function verify(fit) {
  assert.ok(fit);
  assert.equal(fit.brakes, 510);
  const { faces, roles, xyz } = fit;
  const count = new Map();
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i], role = roles[a], x = xyz[3*a], y = xyz[3*a+1], z = xyz[3*a+2];
    assert.equal(roles[faces[i+1]], role);
    assert.equal(roles[faces[i+2]], role);
    assert.ok(y > .79 && z < -1.88);
    const key = y > 1.1 ? "high" : Math.sign(x) * role;
    if (key === "high") assert.equal(role, 5);
    if (role === 11) assert.ok(Math.abs(x) < .49);
    if (role === 6 || role === 7) assert.ok(Math.abs(x) > .60);
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  assert.deepEqual(count, new Map([[13,156],[-13,156],[5,182],[-5,182],["high",146],
    [6,411],[-7,411],[11,203],[-11,203]]));
}

test("XV70 fits one set of guides, checker brakes, outboard signals and clear inboard reverse panes", () => {
  const {root, frame} = assembly();
  const index = root.getObjectByName("Mesh085_1").geometry.index;
  const original = index.array.slice();
  verify(camryRear(id, root, frame));
  assert.deepEqual(index.array, original);
  assert.equal(camryRear("other", root, frame), undefined);
  index.setX(198, 3092);
  assert.equal(camryRear(id, root, frame), undefined);
});

test("XV70 rejects displaced or duplicated chambers and keeps both stops if the centre strip fails", () => {
  const {root, frame} = assembly();
  const strip = root.getObjectByName("Mesh002"), amber = root.getObjectByName(turn);
  strip.position.y += .01;
  root.updateMatrixWorld();
  const fit = camryRear(id, root, frame);
  assert.equal(fit.brakes, 364);
  assert.ok(fit.xyz.every((v,i) => i % 3 !== 1 || v < 1.1));
  const copy = amber.clone();
  root.add(copy);
  assert.equal(camryRear(id, root, frame), undefined);
  root.remove(copy);
  amber.position.x += .01;
  root.updateMatrixWorld();
  assert.equal(camryRear(id, root, frame), undefined);
});

test("XV70 keeps the two turn strips, fog lamps and high beams separate without mirrors", () => {
  const { root, frame } = assembly();
  const fit = camryFront(id,root,frame);
  const counts = {};
  for (let i=0; i<fit.faces.length; i+=3) {
    const v = fit.faces[i], role = fit.roles[v];
    if (role === 6 || role === 7) assert.equal(role === 6, fit.xyz[3*v] > 0);
    counts[role] = (counts[role] ?? 0) + 1;
  }
  assert.deepEqual(counts, {3:712, 6:379, 7:379, 12:52});
  root.getObjectByName("Mesh_4").geometry.index.setX(1074,19767);
  assert.equal(camryFront(id,root,frame), undefined);
  assert.equal(camryRear(id,root,frame).brakes,510);
});

function verifyControlStates(scene) {
  const draw = prepareReviewLampDraw(id,scene);
  try {
    const { geometry, material } = draw.mesh;
    const { lampState, turnEdge } = geometry.attributes;
    assert.equal(material.defines.CAMRY_LAMPS,1);
    assert.equal(material.defines.MODEL3_LAMPS,undefined);
    assert.ok(turnEdge.array.every(x=>x === 0));
    for (const lights of [0,1,2]) for (const brake of [0,1]) for (const reverse of [false,true])
      for (const signal of [0,VehicleFlags.BLINKER_LEFT,VehicleFlags.BLINKER_RIGHT,VehicleFlags.HAZARDS])
        for (const elapsed of [.2,.8]) {
          draw.update(signal | (lights === 1 ? VehicleFlags.HEADLIGHTS : 0),
            (lights === 2 ? 8 : 0) | (brake ? SERVICE_BRAKE_LAMP : 0),elapsed,reverse);
          const phase = elapsed < .5 ? 2 : 1;
          assert.deepEqual([...lampState.array], [lights, brake,
            signal & (VehicleFlags.BLINKER_LEFT | VehicleFlags.HAZARDS) ? phase : 0,
            signal & (VehicleFlags.BLINKER_RIGHT | VehicleFlags.HAZARDS) ? phase : 0]);
          assert.equal(material.uniforms.reversePower.value, Number(reverse));
          assert.equal(draw.mesh.visible, Boolean(lights || brake || reverse || (signal && phase === 2)));
        }
  } finally {
    draw.dispose();
  }
}

for (const [mode, file] of [["garage",process.env.AVENSKY_CAMRY_GLB], ["road",process.env.AVENSKY_CAMRY_ROAD_GLB]]) {
  if (!file) continue;
  test("installed XV70 " + mode + " lights follow the controls after normal surface preparation", async () => {
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    const { prepareTrialSurfaces } = await import("../src/vehicles/tools/trialSurfaces.ts");
    // Both releases are uncompressed. Skip image decoding for this geometry test.
    const loader = new GLTFLoader().register(() => ({
      name: "headless-materials", loadTexture: async () => new Texture(),
    }));
    const bytes = await readFile(file);
    const { scene } = await loader.parseAsync(bytes.byteOffset || bytes.length !== bytes.buffer.byteLength ?
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) : bytes.buffer, "");
    scene.updateMatrixWorld(true);
    verify(camryRear(id, scene, new Matrix4()));
    const restore = prepareTrialSurfaces(id, scene);
    try {
      scene.updateMatrixWorld(true);
      verify(camryRear(id, scene, new Matrix4()));
      verifyControlStates(scene);
      const lens = scene.getObjectByName("Mesh085_3").material;
      assert.ok(lens.transparent && !lens.depthWrite && lens.opacity < .3);
      for (const name of ["Mesh075","Mesh082","Mesh075_1","Mesh082_1","TOYOTA_CAMRY_EX_FEAT_REFLECTOR_MESH001"]) {
        const material = scene.getObjectByName(name).material;
        assert.ok(material.userData.opticalInsert);
        assert.equal(material.emissiveIntensity, 0);
      }
    } finally {
      restore();
    }
  });
}
