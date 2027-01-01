import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";

test("AE86 wheel color and depth come from instance-owned material", () => {
  const texture = new Texture({ width: 1, height: 1 });
  const authored = new MeshStandardMaterial({ map: texture, transparent: true, metalness: 1 });
  authored.name = "SteeringWheel.002";
  const root = new Group(), geometry = new BoxGeometry();
  root.add(new Mesh(geometry, authored));
  const prepared = prepareVehicleVisual(root, "ae86");
  try {
    const wheel = prepared.root.children[0].material;
    assert.equal(wheel.color.getHexString(), "292a2d");
    assert.equal(wheel.roughness, .78);
    assert.equal(wheel.metalness, 0);
    assert.equal(wheel.transparent, false);
    assert.equal(wheel.depthWrite, true);
    assert.equal(wheel.map, texture);
    assert.equal(authored.transparent, true);
    assert.equal(authored.color.getHexString(), "ffffff");
  } finally {
    prepared.dispose(); geometry.dispose(); authored.dispose(); texture.dispose();
  }
});

test("garage diagnostics use measured mounts and preserve live controls and shared glass", async t => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  const load = path => server.ssrLoadModule(`/src/${path}`);
  try {
    const { useGarageDiagnostics, EMPTY_GARAGE_TEST, garageLampState, garageMounts } = await load("game/preview/garageDiagnosticsStore.ts");
    const { useInputStore } = await load("store/input/inputStore.ts");
    const { lensProfiles, exhaustOutlets, AE_HINGE } = await load("vehicles/tools/roadLamps.ts");
    const { prepareGarageHeadlightGlass } = await load("game/preview/garageHeadlightGlass.ts");
    const { createVehiclePartRig, advanceVehiclePartRig } = await load("game/preview/vehiclePartRig.ts");
    await t.test("FR-S and Camaro brake-only faces use the measured glass and diffuser islands", async () => {
      const { prepareRoadLampSurface } = await load("vehicles/tools/roadLampSurface.ts");
      const { canonicalVehicleId } = await load("vehicles/vehicleIdentity.ts");
      const { lampSignal } = await load("vehicles/tools/roadLamps.ts");
      // Source bounds in millimetres, including the 1 mm outward depth bias.
      const boxes = {
        "SCION_FR-S": [
          [-36, 240, -2036, 55, 266, -2036],
          ...[[-80,-44], [-34,1], [12,48], [57,93]].map(([x0,x1]) => [x0,976,-1400,x1,997,-1400]),
        ],
        "camaro-2017": [
          [-620,441,-2371,-433,470,-2296], [387,441,-2371,574,470,-2296],
          [-179,982,-2371,133,1011,-2357],
        ],
      };
      for (const [id, bounds] of Object.entries(boxes)) {
        const lamp = prepareRoadLampSurface(lensProfiles[canonicalVehicleId(id)], 2);
        try {
          const { position, lensRole } = lamp.geometry.attributes;
          const triangles = lamp.geometry.index.array;
          const seen = new Set();
          for (let i = 0; i < triangles.length; i += 3) {
            const ids = triangles.subarray(i, i + 3);
            if (!ids.some(index => lensRole.getX(index) === 5)) continue;
            assert(ids.every(index => lensRole.getX(index) === 5), "turn and brake faces cannot share a triangle");
            const match = bounds.findIndex(box => ids.every(index => [0,1,2].every(axis => {
              const mm = Math.round(position.getComponent(index, axis) * 1000);
              return mm >= box[axis] && mm <= box[axis + 3];
            })));
            assert(match >= 0, id + " brake triangle escaped its lens");
            seen.add(match);
          }
          assert.equal(seen.size, bounds.length, id + " every lens must be drawn");
          const test = { ...EMPTY_GARAGE_TEST, lights: "low", signal: "hazards" };
          lamp.state.setXYZW(0, ...garageLampState({ ...test, brake: true }, .25));
          lamp.state.setXYZW(1, ...garageLampState(test, .75));
          assert.deepEqual([...lamp.state.array], [1,1,2,2, 1,0,1,1]);
          assert.equal(lampSignal("stop", true, Boolean(lamp.state.getY(0))), "stop");
          lamp.state.setXYZW(0, ...garageLampState(test, .25));
          assert.equal(lampSignal("stop", true, Boolean(lamp.state.getY(0))), null);
          assert.equal(lampSignal("tail", true, Boolean(lamp.state.getY(0))), "tail");
        } finally { lamp.dispose(); }
      }
    });
    await t.test("light, hazard and exhaust adjustments belong to the previewed model", () => {
      const input = useInputStore.getState().input;
      const diagnostics = useGarageDiagnostics.getState();
      const original = garageMounts("ae86", "exhaust");
      assert.equal(original[0][1], exhaustOutlets.ae86[0][1] + lensProfiles.ae86.floor);
      assert.deepEqual(garageMounts("ae86", "headlights"), lensProfiles.ae86.mounts);
      assert.equal(EMPTY_GARAGE_TEST.reverse, false);
      diagnostics.update("ae86", { lights: "high", signal: "hazards", brake: true, reverse: true, nitrous: true });
      diagnostics.adjust("ae86", "exhaust", 0, 2, -2.22);
      diagnostics.adjust("ae86", "exhaust", 0, 2, NaN);
      const test = useGarageDiagnostics.getState().tests.ae86;
      assert.equal(test.markers, true);
      assert.equal(test.reverse, true);
      assert.equal((useGarageDiagnostics.getState().tests.brz ?? EMPTY_GARAGE_TEST).reverse, false);
      assert.deepEqual(garageMounts("ae86", "exhaust", test), [[original[0][0], original[0][1], -2.22]]);
      assert.deepEqual(garageLampState(test, .25), [2, 1, 2, 2]);
      assert.deepEqual(garageLampState(test, .75), [2, 1, 1, 1]);
      assert.deepEqual(garageLampState({ ...EMPTY_GARAGE_TEST, signal: "right" }, .25), [0, 0, 0, 2]);
      assert.deepEqual(garageLampState(useGarageDiagnostics.getState().tests.brz ?? EMPTY_GARAGE_TEST, .25), [0, 0, 0, 0]);
      assert.equal(useInputStore.getState().input, input);
      diagnostics.reset("ae86");
      assert.equal(useGarageDiagnostics.getState().tests.ae86, undefined);
      assert.deepEqual(garageMounts("ae86", "exhaust"), original);
    });
    await t.test("measured lamp coordinates preserve signal roles and model-specific optics", async () => {
      const { prepareRoadLampSurface } = await load("vehicles/tools/roadLampSurface.ts");
      const { lensGeometry } = await load("vehicles/tools/roadLamps.ts");
      for (const [id, profile] of Object.entries(lensProfiles)) {
        const lamp = prepareRoadLampSurface(profile, 2);
        const base = lensGeometry(profile);
        try {
          const { lensLocal, lensRole, position } = lamp.geometry.attributes;
          assert.deepEqual(lamp.geometry.index.array, base.index.array);
          assert.deepEqual(position.array, base.attributes.position.array);
          assert.deepEqual(lensRole.array, base.attributes.lensRole.array);
          if (["brz", "camaro", "ae86", "charger70"].includes(id)) {
            if (id === "charger70") {
              assert.equal(lamp.material.defines.CHARGER_OPTICS, 1);
              assert.equal(lamp.geometry.attributes.reversing.count, 2);
              assert.equal(lamp.geometry.attributes.reversing, lamp.reverse);
            }
            assert.equal(lensLocal, undefined);
            assert.equal(lamp.material.defines.FITTED_LENSES, undefined);
            continue;
          }
          assert.equal(lamp.material.defines.FITTED_LENSES, 1);
          assert.equal(lensLocal.count, position.count);
          assert.equal(lensLocal.itemSize, 2);
          assert(lensLocal.array.every(Number.isFinite));
          for (let i = 0; i < lensLocal.count; i++) {
            if ([3, 6, 7, 10].includes(lensRole.getX(i))) {
              assert.equal(lensLocal.getX(i), 0, id + " unrelated lens");
              assert.equal(lensLocal.getY(i), 0);
            }
          }
        } finally { base.dispose(); lamp.dispose(); }
      }
    });
    await t.test("GR Supra rear cover owns the plate bulbs and leaves the high stop in place", async () => {
      const { prepareRoadLampSurface } = await load("vehicles/tools/roadLampSurface.ts");
      const lamp = prepareRoadLampSurface(lensProfiles.supra, 2);
      try {
        assert.equal(lamp.material.defines.SUPRA_PLATE, 1);
        assert.equal(lamp.material.defines.PROJECTOR_OPTICS, undefined);
        const { lensRole, position, lostCovers } = lamp.geometry.attributes;
        assert.equal(lostCovers, lamp.covers);
        assert.equal(lostCovers.count, 2);
        assert(lensRole.array.includes(10) && lensRole.array.includes(5));
        for (let i = 0; i < lensRole.count; i++) {
          if (lensRole.getX(i) === 10) assert(position.getZ(i) < -2 && position.getY(i) < .7);
          if (lensRole.getX(i) === 5) assert(position.getY(i) > 1);
        }
      } finally { lamp.dispose(); }
    });
    await t.test("Camaro trunk carries the upper stop and leaves the diffuser lamps fixed", async () => {
      const { prepareRoadLampSurface } = await load("vehicles/tools/roadLampSurface.ts");
      const root = new Group(), geometry = new BoxGeometry(.3, .03, .05), material = new MeshStandardMaterial();
      for (const name of ["TRUNK", "CENTER_BREAK_LIGHT", "REAR_BRAKES_BOOT", "REARBUMPER_lights"]) {
        const part = new Mesh(geometry, material);
        part.name = name;
        part.position.set(0, name === "REARBUMPER_lights" ? .45 : 1, name === "TRUNK" ? -1.8 : -2.36);
        root.add(part);
      }
      const [trunk] = createVehiclePartRig(root, "camaro", ["trunk"]);
      const lamp = prepareRoadLampSurface(lensProfiles.camaro, 1, trunk.pivot.position);
      try {
        assert.equal(trunk.axis, "x");
        assert(lamp.material.uniforms.hinge.value.equals(trunk.pivot.position));
        assert.equal(root.getObjectByName("REARBUMPER_lights").parent, root);
        for (const name of ["CENTER_BREAK_LIGHT", "REAR_BRAKES_BOOT"]) {
          assert.equal(root.getObjectByName(name).parent, trunk.pivot);
        }
      } finally { lamp.dispose(); geometry.dispose(); material.dispose(); }
    });
    await t.test("headlight covers stay separate from rear glass and follow the AE86 pop-ups", () => {
      const root = new Group(), lid = new Group();
      const geometry = new BoxGeometry(.3, .3, .1), glass = new MeshStandardMaterial({ transparent: true, opacity: .42 });
      const body = new MeshStandardMaterial();
      glass.name = "LampCovers.002";
      lid.name = "Headlights";
      lid.add(new Mesh(geometry, body));
      const cover = new Mesh(geometry, glass), rear = new Mesh(geometry, glass);
      const at = garageMounts("ae86", "headlights")[0];
      cover.name = "HeadlightLenses"; cover.position.fromArray(at);
      rear.name = "LightLenses"; rear.position.z = -2;
      root.add(lid, cover, rear);
      const fit = prepareGarageHeadlightGlass(root, garageMounts("ae86", "headlights"));
      try {
        assert.equal(fit.count, 1);
        fit.apply("hidden");
        assert.equal(cover.material.visible, false);
        assert.equal(rear.material, glass);
        assert.equal(glass.visible, true);
        fit.apply("clear");
        assert.equal(cover.material.opacity, .16);
        assert.equal(cover.material.depthWrite, false);
        fit.apply("factory");
        assert.equal(cover.material.opacity, .42);
        assert.equal(cover.material.visible, true);
        const [popup] = createVehiclePartRig(root, "ae86");
        assert.deepEqual(popup.pivot.position.toArray(), [...AE_HINGE]);
        assert.equal(popup.pivot.children.length, 2, "all lid and lens primitives swing together");
        advanceVehiclePartRig([popup], { headlights: false }, 1, undefined, true);
        assert.ok(popup.angle < -1, "garage headlight circuit opens the pop-up");
        assert.equal(lid.parent, root);
      } finally {
        fit.dispose(); geometry.dispose(); glass.dispose(); body.dispose();
      }
    });
  } finally { await server.close(); }
});
