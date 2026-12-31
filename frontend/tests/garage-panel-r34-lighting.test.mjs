import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Mesh, Raycaster, ShaderLib, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { sportsOptic } from "../src/vehicles/tools/sportsOptics.ts";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { prepareRoadLampSurface } from "../src/vehicles/tools/roadLampSurface.ts";
import { lensProfiles } from "../src/vehicles/tools/roadLensData.ts";

function skyline(t) {
  const draw = prepareRoadLampSurface(lensProfiles.skyline34, 1);
  t.after(() => draw.dispose());
  return new Mesh(draw.geometry, draw.material);
}

function hit(ray, lamps, role) {
  const [face] = ray.intersectObject(lamps);
  assert.ok(face, "missing lamp at " + ray.ray.origin.toArray());
  assert.equal(lamps.geometry.attributes.lensRole.getX(face.face.a), role);
  return face;
}

test("R34 rear turn centers, four tail lamps and high stop have independent circuits", t => {
  const lamps = skyline(t);
  const rear = (x, y) => new Raycaster(new Vector3(x,y,-3), new Vector3(0,0,1), 0, 1.2);
  hit(rear(.044,.285), lamps, 5);
  for (const side of [1, -1]) {
    hit(rear(side*.650,.172), lamps, 4);
    hit(rear(side*.401,.152), lamps, 4);
    hit(rear(side*.457,.152), lamps, side > 0 ? 6 : 7);
    assert.equal(rear(side*.253,-.103).intersectObject(lamps).length, 0, "low insert must stay passive");
  }
});

test("R34 projector cores, front indicators and fender repeaters fit inside the installed lenses", async t => {
  const bytes = await readFile(new URL("../public"+vehicleModelUrl("skyline34"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1")
    return t.skip("Hydrate the R34 model");
  const { scene } = await loadVehicleGeometry(bytes);
  scene.updateMatrixWorld(true);
  const lamps = skyline(t);
  const pane = scene.getObjectByName("Object_1373001_20");
  const bulb = scene.getObjectByName("Object_1373001_15");
  const insert = scene.getObjectByName("Object_1373001_13");
  const between = (ray, backing, role) => {
    const [glass] = ray.intersectObject(pane);
    const [hardware] = ray.intersectObject(backing);
    const light = hit(ray, lamps, role);
    assert.ok(glass.distance < light.distance && light.distance < hardware.distance,
      "light should fit inside the glass at " + ray.ray.origin.toArray());
  };
  for (const side of [1, -1]) {
    const amber = side > 0 ? 6 : 7;
    const front = (x, y) => new Raycaster(new Vector3(side*x,y,3), new Vector3(0,0,-1), 0, 1.2);
    between(front(.472,-.042), bulb, 1);
    between(front(.604,-.034), bulb, 1);
    between(front(.709,-.025), bulb, amber);
    assert.equal(front(.545,-.034).intersectObject(lamps).length, 0, "keep the chrome divider dark");

    // Probe the shallow fender lens at both ends and the center. Limit the
    // ray so the opposite side of the car can never satisfy a missing fit.
    for (const y of [.016,.025,.033]) for (const z of [.841,.860,.879]) {
      const ray = new Raycaster(new Vector3(side,y,z), new Vector3(-side,0,0), 0, .18);
      between(ray, insert, amber);
    }
  }
});

test("R34 red rings clear the backing at every clock position and the low reflector has no powered faces", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("skyline34"), import.meta.url));
  if (bytes.toString("ascii",0,4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1")
    return t.skip("Hydrate the R34 model");
  const { scene } = await loadVehicleGeometry(bytes);
  scene.updateMatrixWorld(true);
  const lamps = skyline(t);
  const backing = scene.getObjectByName("Object_1373001_13");
  const pane = scene.getObjectByName("Object_1373001_21");
  const cover = sportsOptic("skyline34", pane, pane.material);
  t.after(() => cover.dispose());
  const program = { ...ShaderLib.physical };
  cover.onBeforeCompile(program);
  assert.match(program.fragmentShader, /skylineMarker \* smoothstep/);
  assert.equal(cover.emissiveIntensity, 0);
  assert.equal(lamps.material.defines.SKYLINE_OPTICS, 1);
  for (const side of [-1,1]) {
    for (const [x,y,r] of [[.457,.152,.057],[.65,.172,.075]]) {
      for (let i=0; i<24; i++) {
        const theta = 2*Math.PI*i/24;
        const at = new Vector3(side*(x + r*Math.cos(theta)), y + r*Math.sin(theta), -3);
        const ray = new Raycaster(at,new Vector3(0,0,1),0,1.2);
        const point = hit(ray, lamps, 4);
        const [bowl] = ray.intersectObject(backing);
        assert.ok(!bowl || point.distance < bowl.distance, "obstructed red ring at " + at.toArray());
      }
    }
  }
});
