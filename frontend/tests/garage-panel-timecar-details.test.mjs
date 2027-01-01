import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, ShaderLib, Texture, Vector3 } from "three";
import { createServer } from "vite";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { prepareLampLenses } from "../src/vehicles/tools/lampLenses.ts";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import { fitAdventureSurfaces } from "../src/vehicles/tools/adventureSurfaces.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";

test("Timecar net removal rejects lookalikes and leaves a second car's material intact", () => {
  const original = new MeshStandardMaterial({ map: new Texture(), alphaTest: .28 });
  original.name = "Time:BTTF_TimeMachine1_1985GrilleAlpha7A_Material1";
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(227 * 3), 3));
  const mesh = new Mesh(geometry, original);
  mesh.name = "Mesh046_7";
  geometry.setIndex(new Array(504).fill(0));
  assert.equal(fitAdventureSurfaces("timecar", mesh), undefined);
  geometry.setIndex(new Array(507).fill(0));
  assert.equal(fitAdventureSurfaces("mini", mesh), undefined);
  const other = mesh.clone();
  const release = fitAdventureSurfaces("timecar", mesh);
  assert.equal(mesh.material.visible, false);
  assert.equal(other.material.visible, true);
  assert.equal(fitAdventureSurfaces("timecar", mesh), undefined);
  let disposed = 0;
  mesh.material.addEventListener("dispose", () => disposed++);
  release();
  release();
  assert.equal(disposed, 1);
  assert.equal(mesh.material, original);
  assert.equal(mesh.material.map, other.material.map);
});

async function loadTimecar(t) {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("timecar"), import.meta.url)).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (bytes?.toString("ascii", 0, 4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing Timecar model");
    return t.skip("Install the Timecar GLB");
  }
  return (await loadVehicleGeometry(bytes)).scene;
}

test("Timecar retains its fitted lenses in garage and road initialization order", async t => {
  const scene = await loadTimecar(t);
  if (!scene) return;
  const slot = (root, id) => root.getObjectByName("Mesh046_" + id);
  const original = new Map([2, 16, 22, 23, 24].map(id => [id, slot(scene, id).material]));
  // These two overlapping triangles are the only faces using the six
  // pinned vertices. Moving door trim must not share any of them.
  const trim = slot(scene, 2).geometry;
  const overlap = trim.index.array.filter(i => i >= 8458 && i <= 8463);
  assert.deepEqual([...overlap], [8458, 8459, 8460, 8461, 8462, 8463]);
  for (const v of overlap) {
    assert.ok(trim.attributes.position.getZ(v) > 2.08 && Math.abs(trim.attributes.position.getX(v)) < .352);
  }
  // Only the end faces of the rub strip share the normals of its folds.
  // The same trim draw includes the lights, mirrors and moving door seals.
  const ends = [];
  for (let i = 0; i < trim.attributes.position.count; i++) {
    const { x, y, z } = new Vector3().fromBufferAttribute(trim.attributes.position, i);
    if (Math.abs(x) > .75 && z < (y < -.20 ? -1.87 : -1.88) && z > -2.04 &&
        y > -.225 && y < -.04) ends.push(i);
  }
  assert.deepEqual(ends, [227, 231, 232, 233, 234, 237, 238, 239]);
  const garage = prepareVehicleVisual(scene, "timecar");
  const releaseLights = prepareGaragePointLights(garage.root, "vehicle");
  const road = scene.clone(true);
  const release = fitAdventureSurfaces("timecar", road);
  const covers = [22, 23, 24].map(id => slot(road, id).material);
  const undo = prepareLampLenses(road, "timecar");
  for (const root of [garage.root, road]) {
    for (const id of [22, 23, 24]) {
      const pane = slot(root, id);
      assert.ok(pane.material !== original.get(id));
      assert.ok(pane.material.userData.opticalCover && pane.material.transparent && !pane.material.depthWrite);
      assert.ok(pane.geometry === slot(scene, id).geometry);
      if (root === road) assert.ok(pane.material === covers[id-22], "fallback replaced a fitted cover");
    }
    const shader = { ...ShaderLib.physical, uniforms: {} };
    slot(root, 16).material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /tcHead/);
    assert.match(shader.fragmentShader, /conduit/);
    assert.equal(shader.fragmentShader.match(/#include <lights_physical_fragment>/g)?.length, 1);
    if (root === garage.root) assert.match(shader.fragmentShader, /vehicleNormal/);
    const trimShader = { ...ShaderLib.physical, uniforms: {} };
    slot(root, 2).material.onBeforeCompile(trimShader);
    assert.match(trimShader.vertexShader, /rubberEnd/);
    assert.doesNotMatch(shader.vertexShader, /rubberEnd/);
    // The garage can own a separate wheel-well fit on the same draw.
    // The eight bumper positions must remain identical in both paths.
    const current = slot(root, 2).geometry.attributes.position;
    for (const i of ends) {
      const before = new Vector3().fromBufferAttribute(trim.attributes.position, i);
      assert.ok(before.equals(new Vector3().fromBufferAttribute(current, i)), "rub strip position " + i);
    }
  }
  undo();
  release();
  releaseLights();
  garage.dispose();
  for (const [id, material] of original) {
    assert.ok(slot(road, id).material === material && slot(scene, id).material === material);
    assert.equal(material.userData.opticalCover, undefined);
  }
});

test("Timecar renders one exhaust shell with three folded baffles on either side through a full turn", async t => {
  const scene = await loadTimecar(t);
  if (!scene) return;
  const shell = scene.getObjectByName("Mesh046_4").clone(false);
  const overlay = scene.getObjectByName("Mesh046_25").clone(false);
  const original = shell.material, extra = overlay.material;
  const rig = new Group().add(shell, overlay);
  assert.equal(fitAdventureSurfaces("mini", rig), undefined);
  overlay.removeFromParent();
  assert.equal(fitAdventureSurfaces("timecar", rig), undefined);
  rig.add(overlay);
  const release = fitAdventureSurfaces("timecar", rig);
  assert.equal(overlay.material.visible, false);
  assert.equal(extra.visible, true);
  assert.ok(original.map && original.normalMap);
  assert.equal(shell.material.map, null);
  assert.equal(shell.material.normalMap, null);
  assert.ok(shell.material.flatShading && shell.material.depthWrite && !shell.material.polygonOffset);
  assert.equal(shell.geometry, scene.getObjectByName(shell.name).geometry);
  const cores = shell.getObjectByName("timecar-exhaust-cores");
  assert.ok(cores?.material.visible);
  const visible = rig.children.filter(part => part.material.visible);
  assert.deepEqual(visible, [shell]);
  for (let step = 0; step < 12; step++) {
    rig.rotation.y = step * Math.PI / 6;
    rig.updateMatrixWorld(true);
    for (const side of [-1, 1]) {
      const rear = rig.localToWorld(new Vector3(.269 * side, .3, -3));
      const forward = new Vector3(0, 0, 1).transformDirection(rig.matrixWorld);
      const backing = new Raycaster(rear, forward).intersectObject(shell);
      assert.equal(backing[0].object.name, cores.name);
      assert.ok(Math.abs(backing[0].distance - 1.09) < .001);
      const from = rig.localToWorld(new Vector3(.269 * side, 1, -2.15));
      const hits = new Raycaster(from, new Vector3(0, -1, 0)).intersectObjects(visible, false);
      // Each folded vane has two surfaces roughly four millimetres apart.
      assert.equal(hits.length, 6);
      for (const [row, y] of [.455, .349, .238].entries()) {
        assert.ok(Math.abs(hits[row*2].point.y - y) < .004);
        assert.ok(Math.abs(hits[row*2+1].point.y - y) < .004);
      }
    }
  }
  release();
  assert.equal(cores.parent, null);
  assert.equal(shell.material, original);
  assert.equal(overlay.material, extra);
});

// The garage strip lights respond to the vertical component of the reflected
// view ray. Hold incidence fixed along each row to isolate changes in the
// panel normals from perspective. Row numbers are centimetres above the
// model origin or the specified edge. Repeat across both halves of the orbit.
function checkSteelReflections(skin, side, columns, first, last, tolerance, edge) {
  skin.updateWorldMatrix(true, false);
  let previous;
  for (let row = first; row <= last; row++) {
    const y = row * .01;
    const normals = columns.map((z, i) => {
      const origin = new Vector3(2 * side, y + (edge ? edge(z) : 0), z);
      const [hit] = new Raycaster(origin, new Vector3(-side, 0, 0)).intersectObject(skin);
      assert.ok(hit?.normal, `missing steel at ${side}, ${y}, ${z}`);
      const normal = hit.normal.transformDirection(skin.matrixWorld);
      if (previous) assert.ok(normal.angleTo(previous[i]) < .06, `abrupt change at ${side}, ${y}, ${z}`);
      return normal;
    });
    for (const yaw of [-1, -.55, 0, .55, 1]) {
      const ray = new Vector3(-side * Math.cos(yaw), -.21, Math.sin(yaw)).normalize();
      const band = normals.map(n => ray.clone().reflect(n).y);
      assert.ok(Math.max(...band) - Math.min(...band) < tolerance,
        `wavy highlight at side ${side}, y ${y}, yaw ${yaw}, z ${columns[0]} to ${columns.at(-1)}`);
    }
    if (!edge && row === first && y < -.15) assert.ok(normals.every(n => n.y < -.05), "lower skin slopes in");
    if (row === last) assert.ok(normals.every(n => n.y > .1), "upper skin slopes in");
    previous = normals;
  }
}

test("Timecar keeps its intake, conduits and console visible through steering and gullwing splits", async t => {
  const scene = await loadTimecar(t);
  if (!scene) return;
  const visual = prepareVehicleVisual(scene, "timecar", { deferTimecarMolding: true });
  t.after(() => visual.dispose());
  const slot = id => visual.root.getObjectByName("Mesh046_" + id);
  const overlays = [7, 8, 25, 26, 27];
  for (const id of [3, 4, 5, 6, 14, 15, 16, 20, ...overlays]) {
    const donor = scene.getObjectByName(slot(id).name);
    assert.equal(slot(id).geometry, donor.geometry);
    assert.equal(slot(id).material.map, id === 4 ? null : donor.material.map);
    assert.equal(slot(id).material.visible, !overlays.includes(id));
    assert.equal(donor.material.visible, true);
  }
  const readouts = visual.root.getObjectByName("timecar-readouts");
  assert.equal(readouts.geometry.attributes.position.count, 17*6);
  assert.equal(readouts.material.map, slot(26).material.map);
  assert.ok(readouts.material.visible && !readouts.material.toneMapped);
  assert.ok(slot(6).material.alphaTest > 0);
  assert.ok(slot(15).material.roughness > slot(3).material.roughness);
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  t.after(() => server.close());
  const load = name => server.ssrLoadModule("/src/game/preview/" + name + ".ts");
  const { splitGarageSteering } = await load("splitGarageSteering");
  const { splitTimecarDoors } = await load("timecarDriverDoor");
  const { advanceVehiclePartRig } = await load("vehiclePartRig");
  const originals = new Map();
  visual.root.traverse(mesh => { if (mesh.isMesh) originals.set(mesh, mesh.geometry); });
  const releaseSteering = splitGarageSteering(visual.root, "timecar");
  const doors = splitTimecarDoors(visual.root);
  const { hinges } = doors;
  assert.deepEqual(hinges.map(h => h.part), ["door-left", "door-right"]);
  const { panelSurface } = await server.ssrLoadModule("/src/vehicles/cosmetics/panelFinish.ts");
  assert.equal(panelSurface(slot(18), "timecar"), "hood");
  const steering = visual.root.getObjectByName("garage-steering-wheel");
  const visible = group => group.children.filter(c => c.isMesh && c.material.visible);
  assert.deepEqual(visible(steering).map(m => m.material.name), [slot(15).material.name]);
  assert.deepEqual(hinges.map(h => visible(h.pivot).length), [9, 8]);
  for (const part of [steering, ...hinges.map(h => h.pivot)]) {
    for (const mesh of part.children.filter(c => c.isMesh)) {
      assert.equal(mesh.material.visible, !mesh.material.name.startsWith("map2:"));
    }
  }
  const probes = hinges.map(({ pivot, handle, axis }, i) => {
    assert.equal(axis, "z");
    const side = i === 0 ? 1 : -1;
    assert.ok(pivot.position.y > .47 && Math.abs(pivot.position.x - side * .145) < .003);
    const skin = visible(pivot).find(m => m.material.name === slot(18).material.name);
    checkSteelReflections(skin, side, Array.from({ length: 18 }, (_, i) => -.18 + .04 * i), -18, 2, .04);
    const window = visible(pivot).find(m => m.material.name.includes("1985Window_"));
    assert.ok(window.geometry.index.count > 0);
    // Track the actual roof seam, not just the origin of the rotating group.
    const positions = skin.geometry.attributes.position;
    const vertices = Array.from({ length: positions.count }, (_, n) =>
      skin.localToWorld(new Vector3().fromBufferAttribute(positions, n)));
    const radius = v => Math.hypot(v.x - pivot.position.x, v.y - pivot.position.y);
    const seam = vertices.reduce((a, b) => radius(a) < radius(b) ? a : b);
    assert.ok(radius(seam) < .004);
    const localSeam = skin.worldToLocal(seam.clone());
    const sill = vertices.reduce((a, b) => a.y < b.y ? a : b);
    const localSill = skin.worldToLocal(sill.clone());
    const closed = handle.getWorldPosition(new Vector3());
    return open => {
      const now = handle.getWorldPosition(new Vector3());
      assert.ok(skin.localToWorld(localSeam.clone()).distanceTo(seam) < .005);
      assert.ok(Math.abs(now.z - closed.z) < 1e-6);
      const edge = skin.localToWorld(localSill.clone());
      if (open) {
        assert.ok(now.y > closed.y + 1);
        assert.ok(edge.y > sill.y + 1 && side * (edge.x - sill.x) > .15);
        assert.ok(Math.abs(pivot.rotation.z * side - Math.PI * .39) < 1e-6);
      } else {
        assert.ok(now.distanceTo(closed) < 1e-6);
        assert.ok(edge.distanceTo(sill) < 1e-6);
      }
    };
  });
  const { fitTimecarMolding } = await server.ssrLoadModule("/src/vehicles/tools/timecarMolding.ts");
  const release = fitTimecarMolding(visual.root, hinges);
  assert.equal(panelSurface(slot(18), "timecar"), "hood");
  assert.ok(slot(18).getObjectByName("timecar-side-molding"));
  const bars = hinges.map(({ pivot }) => pivot.getObjectByName("timecar-side-molding"));
  const closed = bars.map(bar => bar.localToWorld(new Vector3(0, -.059, 0)));
  for (const [left, right] of [[true, false], [false, true], [true, true], [false, false]]) {
    advanceVehiclePartRig(hinges, { "door-left": left, "door-right": right }, 2);
    probes[0](left);
    probes[1](right);
    bars.forEach((bar, i) => {
      const current = bar.localToWorld(new Vector3(0, -.059, 0));
      if (i ? right : left) assert.ok(current.distanceTo(closed[i]) > .4);
      else assert.ok(current.distanceTo(closed[i]) < 1e-6);
    });
  }
  release();
  assert.ok(bars.every(bar => bar.parent === null));
  doors.dispose();
  releaseSteering();
  for (const [mesh, geometry] of originals) assert.ok(mesh.geometry === geometry, mesh.name);
});

test("Timecar carries both gullwing reflections across the fenders and quarter panels", async t => {
  const scene = await loadTimecar(t);
  if (!scene) return;
  const donor = scene.getObjectByName("Mesh046_18");
  const body = donor.clone(false);
  const source = donor.geometry;
  const original = source.attributes.position;
  const positions = original.array.slice(), indices = source.index.array.slice();
  assert.equal(fitAdventureSurfaces("mini", body), undefined);
  const release = fitAdventureSurfaces("timecar", body);
  assert.ok(release);
  const fitted = body.geometry;
  const p = fitted.attributes.position;
  assert.ok(fitted !== source && body.material !== donor.material);
  assert.equal(p.count, 2019);
  assert.deepEqual(fitted.index.array, indices);
  assert.equal(fitted.attributes.uv.count, p.count);
  assert.equal(fitAdventureSurfaces("timecar", body), undefined);
  const before = i => new Vector3().fromBufferAttribute(original, i);
  const after = i => new Vector3().fromBufferAttribute(p, i);
  const averaged = fitted.clone();
  averaged.computeVertexNormals();
  t.after(() => averaged.dispose());
  let changed = 0, maxChange = 0, railCount = 0;
  const counts = [0, 0], archError = [[0, 0], [0, 0]];
  for (let i = 0; i < p.count; i++) {
    const a = before(i), b = after(i), distance = a.distanceTo(b);
    const radius = Math.hypot(a.y + .360, a.z - 1.271);
    const opening = Math.abs(a.x) > .75 && a.z > .91 && a.z < 1.65 && radius <= .336;
    // Outside the exterior sheet preserve the normal from the actual folds,
    // even where a neighbouring vertex moved. This includes latch hardware.
    const readNormal = g => new Vector3().fromBufferAttribute(g.attributes.normal, i);
    const rearOpening = Math.hypot(a.y + .336, a.z + 1.161) <= .392;
    const endReturn = (a.z <= -.75 || a.z >= 1.66) &&
      (Math.abs(a.x) < .737 || Math.abs(readNormal(averaged).z) >= .6 || a.y <= -.31);
    // Pin both exterior rows independently of the fitted depth planes.
    // Every recessed return keeps its original fold.
    const rearCrest = (i >= 145 && i <= 152) || (i >= 337 && i <= 343);
    const frontCrest = i === 542 || (i >= 584 && i <= 593) || (i >= 718 && i <= 726);
    // The outer skirt tapers around the trailing edge of the rear arch.
    const rearSkirt = i === 38 || i === 82 || (i >= 137 && i <= 144) || i === 263 || i === 264 ||
      (i >= 344 && i <= 350);
    const fold = readNormal(averaged);
    const rail = Math.abs(a.x) > .55 && a.y > .33 && a.z > -.91 && a.z < .24 &&
      Math.sign(a.x) * fold.x + fold.y > 1.19 &&
      Math.abs(fold.z) < .26 && fold.y > .5;
    // Exposed shoulder points on either side of the gap by each mirror.
    const shoulder = [606, 705, 1160, 1205, 1619, 1642].includes(i);
    if (rail) {
      railCount++;
      const n = readNormal(fitted);
      assert.ok(distance === 0 && Math.sign(a.x) * n.x > .60 && n.y > .6 && Math.abs(n.z) < .03,
        "roof rail fold " + i);
    } else if (shoulder) {
      const n = readNormal(fitted);
      assert.ok(distance === 0 && Math.sign(a.x) * n.x > .92 && n.y > .33 && n.y < .37,
        "folded shoulder " + i);
    } else if (rearSkirt) {
      const outward = readNormal(fitted);
      assert.ok(distance === 0 && a.z < -1.39 && a.z > -1.70);
      assert.ok(Math.sign(a.x) * outward.x > .93 && Math.abs(outward.z) < .14, "folded rear skirt " + i);
    } else if (frontCrest) {
      const outward = readNormal(fitted);
      assert.ok(opening && distance === 0);
      assert.ok(Math.sign(a.x) * outward.x > .96 && Math.abs(outward.y) < .24, "folded front crest " + i);
    } else if (rearCrest) {
      const outward = readNormal(fitted);
      assert.ok(rearOpening && distance === 0 && Math.abs(a.x) > .883);
      assert.ok(Math.sign(a.x) * outward.x > .9 && outward.y > .1, "folded rear crest " + i);
    } else if (a.y >= .13 || opening || rearOpening || endReturn || i >= 1702) {
      assert.ok(readNormal(fitted).distanceTo(readNormal(averaged)) < 1e-5, "protected normal " + i);
    }
    // No changes to the rear arches/quarters, sill, roof, hood, or opening.
    if (a.z <= -.75 || a.z >= 1.65 || a.y <= -.254 || a.y >= .18 || opening || [0, 797, 770].includes(i)) {
      assert.equal(distance, 0, "protected vertex " + i);
    }
    if (distance > 1e-6) {
      changed++;
      maxChange = Math.max(maxChange, distance);
      assert.ok(Math.abs(a.x) > .755);
    }
    if (Math.abs(a.x) > .75 && a.z > .91 && a.z < 1.65 && a.y > -.254 && radius > .342 && radius < .357) {
      const side = a.x > 0 ? 0 : 1;
      counts[side]++;
      archError[side][0] += (radius - .350) ** 2;
      archError[side][1] += (Math.hypot(b.y + .360, b.z - 1.271) - .350) ** 2;
    }
  }
  assert.equal(railCount, 52);
  assert.ok(changed > 90 && changed < 160);
  assert.ok(maxChange > .010 && maxChange < .014);
  for (const side of [0, 1]) {
    assert.ok(counts[side] >= 10);
    assert.ok(archError[side][1] < archError[side][0] * .8, "rounder outer shoulder " + side);
  }
  // No changed triangle can turn inside-out or collapse, including thin
  // triangles at the door seam. Keep the entire original index partition.
  const area = (point, i) => {
    const a = point(indices[i]), b = point(indices[i + 1]), c = point(indices[i + 2]);
    return b.sub(a).cross(c.sub(a));
  };
  for (let i = 0; i < indices.length; i += 3) {
    if (![indices[i], indices[i + 1], indices[i + 2]].some(v => before(v).distanceTo(after(v)) > 1e-6)) continue;
    const a = area(before, i), b = area(after, i);
    assert.ok(a.dot(b) > .5 * a.length() * b.length(), "triangle orientation " + i / 3);
    assert.ok(b.length() > .25 * a.length(), "triangle area " + i / 3);
  }
  // Measure the actual side profile by intersecting the indexed mesh, not
  // the metallic shader. A second difference measures a sudden slope break.
  const donorProbe = donor.clone(false);
  const crossSection = (mesh, side, z) => {
    const xs = [];
    for (let y = -.16; y < .061; y += .01) {
      const hit = new Raycaster(new Vector3(side * 2, y, z), new Vector3(-side, 0, 0)).intersectObject(mesh)[0];
      assert.ok(hit, "missing side surface");
      xs.push(hit.point.x * side);
    }
    return Math.max(...xs.slice(2).map((x, i) => Math.abs(x - 2 * xs[i + 1] + xs[i])));
  };
  for (const side of [-1, 1]) {
    // Reference each fixed section to the door at the same height. Test
    // both sides of each opening, including the folds near the bumpers.
    for (const columns of [
      [-.2, -.62, -.66, -.70, -.74, -.78],
      [-.2, -1.66, -1.70, -1.74, -1.78, -1.82],
      [.44, .76, .80, .84, .88, .92],
      [.44, 1.64, 1.68, 1.72, 1.76],
    ]) {
      checkSteelReflections(body, side, columns, -16, 0, .07);
    }
    // The narrow rail climbs from both window corners, interrupted only
    // by the actual gullwing seam. Sample the moving and fixed sides together.
    const rail = Array.from({ length: 84 }, (_, i) => -.81 + .01 * i)
      .filter(z => z < -.705 || z > -.685);
    checkSteelReflections(body, side, rail, 44, 45, .035, () => .002);
    checkSteelReflections(body, side, [-.68, -.66, -.64, -.62, -.61], 41, 44, .015);
    // Probe both sides of the mirror seam up to the falling hood crease.
    const mirror = Array.from({ length: 25 }, (_, i) => .45 + .01 * i);
    checkSteelReflections(body, side, mirror, 7, 12, .055);
    const upper = Array.from({ length: 57 }, (_, i) => .78 + .01 * i);
    checkSteelReflections(body, side, upper, 5, 7, .04);
    checkSteelReflections(body, side, upper.slice(0, 32), 8, 10, .025);
    // Follow the skirt down to the sill behind each rear tire.
    const skirt = Array.from({ length: 22 }, (_, i) => -1.65 + .005 * i);
    checkSteelReflections(body, side, skirt, -30, 0, .04);
    // Catch reflections on the narrow front lip just below the shoulder.
    const lip = Array.from({ length: 69 }, (_, i) => .94 + .01 * i);
    checkSteelReflections(body, side, lip, -3, 2, .06);
    const shoulder = Array.from({ length: 21 }, (_, i) => .79 + .04 * i);
    checkSteelReflections(body, side, shoulder, 0, 3, .11);
    // Follow the falling hood line, sampling 1–3 cm below the fold.
    const nose = Array.from({ length: 43 }, (_, i) => 1.48 + .01 * i);
    checkSteelReflections(body, side, nose, -3, -1, .12, z => .253 - .124 * z);
    // Sample the steel beneath the conduits all the way to the door.
    // The first continuous row clears the top of both openings by <2 mm.
    const quarter = Array.from({ length: 120 }, (_, i) => -1.87 + .01 * i);
    checkSteelReflections(body, side, quarter, 4, 13, .08);
    for (const z of [-.25, 0, .25, .5]) {
      assert.ok(crossSection(body, side, z) < .65 * crossSection(donorProbe, side, z),
        "door remains sharply creased at " + side + ", " + z);
    }
  }
  assert.deepEqual(original.array, positions);
  assert.deepEqual(source.index.array, indices);
  assert.equal(source.hasAttribute("uv"), false);
  release();
  assert.equal(body.geometry, source);
  assert.equal(body.material, donor.material);
});

test("Timecar keeps the bumper corners and rear bands smooth without softening the lamp recesses", async t => {
  const scene = await loadTimecar(t);
  if (!scene) return;
  const bumper = scene.getObjectByName("Mesh046_17").clone(false);
  const source = bumper.geometry, averaged = source.clone();
  averaged.computeVertexNormals();
  t.after(() => averaged.dispose());
  const release = fitAdventureSurfaces("timecar", bumper);
  assert.ok(release && bumper.geometry !== source);
  const fitted = bumper.geometry;
  assert.deepEqual(fitted.index.array, source.index.array);
  const read = (g, key, i) => new Vector3().fromBufferAttribute(g.attributes[key], i);
  let front = 0, rear = 0;
  for (let i = 0; i < source.attributes.position.count; i++) {
    const p = read(source, "position", i);
    assert.ok(p.equals(read(fitted, "position", i)));
    if (read(fitted, "normal", i).distanceTo(read(averaged, "normal", i)) < 1e-5) continue;
    if (p.z > 0) {
      assert.ok(Math.abs(p.x) > .72 && p.y > -.122 && p.y < .012 && p.z > 1.90 && p.z < 2.05);
      front++;
    } else {
      assert.ok(p.z < -1.87 && (Math.abs(p.x) > .65 || p.y < .012 && p.z < -2.017));
      rear++;
    }
  }
  assert.equal(front, 18);
  assert.equal(rear, 143);
  const sample = (origin, direction) => {
    const [hit] = new Raycaster(origin, direction).intersectObject(bumper);
    assert.ok(hit?.normal, "missing bumper surface at " + origin.toArray());
    return hit.normal.normalize();
  };
  // Check side reflections at 5 mm spacing on both ends of the car.
  for (const side of [-1, 1]) {
    const direction = new Vector3(-side, 0, 0);
    for (const [y, z, rows, cols, limit] of [
      [-.10, 1.92, 19, 22, .02],
      [-.04, -2.00, 31, 23, .012],
      [-.22, -1.98, 3, 11, .012],
    ]) {
      let previous;
      for (let row = 0; row < rows; row++) {
        const normals = [];
        for (let col = 0; col < cols; col++) {
          const n = sample(new Vector3(2 * side, y + .005 * row, z + .005 * col), direction);
          if (previous) assert.ok(n.angleTo(previous[col]) < limit, "vertical jump at " + z);
          if (col) assert.ok(n.angleTo(normals[col - 1]) < limit, "horizontal jump at " + z);
          normals.push(n);
        }
        previous = normals;
      }
    }
  }
  // Check the uninterrupted rear bands. Skip the actual slots in the lower lip.
  const forward = new Vector3(0, 0, 1);
  for (const y of [-.040, -.031, -.010, -.206, -.192]) {
    let previous;
    for (let i = 0; i <= 140; i++) {
      const n = sample(new Vector3(-.70 + .01 * i, y, -3), forward);
      if (previous) assert.ok(n.angleTo(previous) < .01, "wavy rear band at " + y);
      previous = n;
    }
  }
  release();
  assert.equal(bumper.geometry, source);
});

test("Timecar seats the satin strip in the steel on both sides without painting over lamps or arches", async t => {
  const scene = await loadTimecar(t);
  if (!scene) return;
  const { fitTimecarMolding } = await import("../src/vehicles/tools/timecarMolding.ts");
  const parked = prepareVehicleVisual(scene, "timecar");
  const road = scene.clone(true);
  const release = fitAdventureSurfaces("timecar", road);
  const body = road.getObjectByName("Mesh046_18"), trim = road.getObjectByName("Mesh046_2");
  const steel = body.geometry, raw = trim.geometry;
  assert.equal(fitTimecarMolding(scene), undefined);
  const undo = fitTimecarMolding(road);
  assert.equal(fitTimecarMolding(road), undefined);
  assert.equal(raw.index.count - trim.geometry.index.count, 30);
  assert.deepEqual([...trim.geometry.index.array.filter(i => i >= 8458 && i <= 8463)], [8458,8459,8460,8461,8462,8463]);
  for (const root of [road, parked.root]) {
    const skin = root.getObjectByName("Mesh046_18"), bar = skin.getObjectByName("timecar-side-molding");
    assert.equal(bar.material.color.getHex(), 0x222730);
    assert.equal(bar.geometry.index.count, 2167 * 3);
    assert.equal(skin.geometry.index.count + bar.geometry.index.count, 13025 * 3);
    assert.ok(skin.material instanceof MeshStandardMaterial);
    for (let i = 1651; i <= 1701; i++) {
      const p = new Vector3().fromBufferAttribute(skin.geometry.attributes.position, i);
      assert.ok(p.equals(new Vector3().fromBufferAttribute(steel.attributes.position, i)), "hood mask " + i);
    }
    root.updateMatrixWorld(true);
    for (const side of [-1, 1]) {
      const hit = (y, z) => new Raycaster(new Vector3(2 * side, y, z), new Vector3(-side, 0, 0)).intersectObject(skin)[0];
      for (const z of [-1.73, -.57, 0, .76, 1.78]) {
        for (const y of [-.071, -.059, -.047]) assert.equal(hit(y, z)?.object === bar, true, [side, y, z].join());
        for (const y of [-.073, -.045]) assert.equal(hit(y, z)?.object === skin, true, [side, y, z].join());
      }
      for (const z of [-1.161, 1.271]) assert.ok(hit(-.059, z)?.object !== bar);
    }
  }
  let disposed = 0;
  body.getObjectByName("timecar-side-molding").material.addEventListener("dispose", () => disposed++);
  undo();
  undo();
  assert.equal(disposed, 1);
  assert.ok(body.geometry === steel && trim.geometry === raw);
  assert.ok(parked.root.getObjectByName("timecar-side-molding"));
  release();
  parked.dispose();
  assert.ok(body.geometry === scene.getObjectByName(body.name).geometry);
});
