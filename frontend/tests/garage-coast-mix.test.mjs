import assert from "node:assert/strict";
import { test } from "node:test";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { heroAppearanceForSave, normalizeHeroAppearance } from "../src/vehicles/cosmetics/heroLoadouts.ts";
import { assembleCoast, coastVariant } from "../src/vehicles/tools/coastBody.ts";

// Mirror the normalized files' shared material, part masks and separate hardware.
function fixture() {
  const core = new Group(), panels = new Group();
  const body = new MeshStandardMaterial({ name: "Body", color: "#204080" });
  const trim = new MeshStandardMaterial({ name: "Misc", color: "#40454b" });
  function add(group, part, mask = 15, material = body, name = part + mask) {
    const mesh = new Mesh(new BoxGeometry(.2, .1, .1), material);
    mesh.name = name;
    mesh.userData = { coastPart: part, coastMask: mask };
    group.add(mesh);
    return mesh;
  }
  for (const side of [-1, 1]) {
    const door = new Group();
    door.name = side < 0 ? "DoorL" : "DoorR";
    door.position.x = side * .89;
    door.userData.coastHinge = [.0165, .55, .3, 10];
    add(door, "Fixed");
    core.add(door);
    for (const axle of ["F", "R"]) {
      const corner = axle + (side < 0 ? "L" : "R");
      const wheel = new Group();
      wheel.name = "Wheel" + corner;
      core.add(wheel);
      const tire = add(wheel, "Fixed", 15, new MeshStandardMaterial({name: "Tire"}));
      tire.scale.set(1, 6.4, 6.4);
      tire.position.set(side * .81, .32, axle === "F" ? 1.32 : -1.28);
      add(wheel, "Fixed", 15, new MeshStandardMaterial({name: "Rim"}));
      add(wheel, "Fixed", 15, trim);
      add(core, "Fixed", 15, trim, "Caliper" + corner);
    }
  }
  add(core, "Hood");
  add(core, "Hood", 15, trim, "Liner");
  for (const mask of [1, 2, 4, 8]) {
    for (const part of ["Fender", "Frontbumper", "Rearfender", "Rearbumper", "Sideskirt"])
      add(panels, part, mask);
  }
  for (const mask of [1, 2, 12]) add(panels, "Trunk", mask).position.set(0, .95, -1.8);
  for (const mask of [3, 4, 8]) {
    add(panels, "Spoiler", mask).position.set(0, 1.2, -2);
    if (mask !== 8) add(panels, "Spoiler", mask, trim, "Mount" + mask);
    add(panels, "Diffusor", mask);
    for (const name of ["Misc", "TailLens", "TailReflector"])
      add(panels, "Diffusor", mask, new MeshStandardMaterial({name}), name + mask);
  }
  return {core, panels, body};
}

function visible(rig, part) {
  const names = [];
  rig.root.traverseVisible(m => {
    if (m.userData.coastPart === part) names.push(m.name);
  });
  return names.sort();
}

test("Coast wings and diffusers swap independently with all mounting hardware and damage", () => {
  const {core, panels} = fixture();
  const rig = assembleCoast(core, panels);
  try {
    for (const kit of [4, 8]) {
      rig.trunk.rotation.x = Math.PI / 5;
      for (const spoiler of ["track", "sport", "factory", "sport", undefined]) {
        const wing = spoiler === "track" ? 8 : spoiler === "sport" ? 4 : kit;
        const parts = wing === 4 ? ["Mount4", "Spoiler4"] : ["Spoiler8"];
        for (const rearBumper of ["sport", "track", "factory", undefined]) {
          const diffuser = rearBumper === "track" ? 8 : rearBumper === "sport" ? 4 : kit;
          const lower = ["Diffusor", "Misc", "TailLens", "TailReflector"].map(part => part + diffuser);
          const style = { spoiler, rearBumper };
          rig.choose(kit, 0, style);
          assert.deepEqual(visible(rig, "Spoiler"), parts);
          for (const name of parts) assert.equal(rig.root.getObjectByName(name).parent, rig.trunk);
          assert.deepEqual(visible(rig, "Trunk"), ["Trunk12"]);
          assert.ok(Math.abs(rig.trunk.position.y - 1) < 1e-6);
          assert.equal(rig.trunk.rotation.x, Math.PI / 5);
          assert.deepEqual(visible(rig, "Fender"), ["Fender" + kit]);
          assert.deepEqual(visible(rig, "Rearbumper"), ["Rearbumper" + kit]);
          assert.deepEqual(visible(rig, "Diffusor"), lower);
          rig.choose(kit, (3 << 4) | (3 << 6) | (3 << 12), style);
          for (const part of ["Frontbumper", "Rearbumper", "Diffusor", "Hood"])
            assert.deepEqual(visible(rig, part), []);
          assert.deepEqual(visible(rig, "Spoiler"), parts);
          rig.choose(kit, 0, style);
          assert.deepEqual(visible(rig, "Diffusor"), lower);
          assert.equal(visible(rig, "Hood").length, 2);
        }
      }
    }
    for (const kit of [1, 2]) {
      rig.choose(kit, 0, {spoiler: "track", rearBumper: "sport"});
      assert.deepEqual(visible(rig, "Spoiler"), ["Mount3", "Spoiler3"]);
      assert.deepEqual(visible(rig, "Diffusor"), ["Diffusor3", "Misc3", "TailLens3", "TailReflector3"]);
      assert.deepEqual(visible(rig, "Trunk"), ["Trunk" + kit]);
    }
    assert.equal(coastVariant({coast_base: "brz", spoiler: "track"}), 0);
    assert.ok(panels.children.every(mesh => mesh.visible));
  } finally { rig.dispose(); }
});

test("saved panel coats stay separate on shared body paint, inherit cleanly and release once", () => {
  const {core, panels, body} = fixture();
  const rig = assembleCoast(core, panels), other = assembleCoast(core, panels);
  const mat = (name, instance = rig) => instance.root.getObjectByName(name).material;
  const color = (name, instance) => mat(name, instance).color.getHexString();
  const owned = new Set();
  rig.root.traverse(m => { if (m.isMesh) owned.add(m.material); });
  let disposed = 0;
  for (const m of owned) m.addEventListener("dispose", () => { disposed++; });
  try {
    const draft = normalizeHeroAppearance({
      coast_base: "frs", coast_kit: "v2", spoiler: "sport", rearBumper: "sport", body: "#654321",
      hoodColor: "#991122", trunkColor: "#225588", spoilerColor: "#559911",
      metallic: .63, finish: "satin",
    }, "brz");
    const saved = heroAppearanceForSave(draft, "brz");
    rig.choose(coastVariant(saved), 0, saved);
    rig.paint(saved, "clear");
    assert.deepEqual(visible(rig, "Spoiler"), ["Mount4", "Spoiler4"]);
    assert.equal(visible(rig, "Diffusor")[0], "Diffusor4");
    for (const [name, hex] of [["Hood15","991122"], ["Trunk12","225588"], ["Spoiler4","559911"], ["Fender8","654321"]]) {
      assert.equal(color(name), hex);
      assert.equal(mat(name).metalness, .63);
      assert.equal(mat(name).roughness, .48);
      assert.equal(color(name, other), "204080");
    }
    for (const name of ["Liner", "Mount4"]) assert.equal(color(name), "40454b");
    assert.equal(body.color.getHexString(), "204080");
    rig.paint({...saved, spoilerColor: "factory", hoodColor: "bad"}, "clear");
    assert.equal(color("Spoiler4"), "225588");
    assert.equal(color("Hood15"), "654321");
    rig.paint({body: "#112233"}, "clear");
    assert.equal(color("Spoiler8"), "112233");
    rig.paint({body:"#096d74", skin:"tideglass", hoodColor:"#112233"}, "clear");
    for (const name of ["Trunk12","Fender8"]) assert.ok(mat(name).defines.AV_VEYRITE);
    for (const name of ["Hood15","Spoiler4","Spoiler8","Liner","Mount4"])
      assert.equal(mat(name).defines.AV_VEYRITE,undefined);
    assert.equal(mat("Fender8",other).defines.AV_VEYRITE,undefined);
    rig.paint({}, "clear");
    assert.equal(mat("Fender8").defines.AV_VEYRITE,undefined);
    for (const name of ["Hood15", "Trunk12", "Spoiler4", "Spoiler8", "Fender8"])
      assert.equal(color(name), "204080");
  } finally { rig.dispose(); other.dispose(); }
  assert.equal(disposed, owned.size);
});
