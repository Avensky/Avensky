import { makeCamera } from "./visual.mjs";
import { poseField } from "./drape.mjs";
import { surface, contacts, nearestSurface, dominantBone } from "./contact.mjs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { prepareVillager } from "../../src/game/characters/villagerModel";
import { rookMedievalOutfit } from "../../src/game/characters/rookWardrobe";
import { createHubVehicleRig } from "../../src/game/hub/hubVehicleRig";
import { samplePoses } from "./poses.mjs";
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath("./draco/"));
async function load(name) {
  return (await loader.loadAsync("./private/" + name + ".glb")).scene;
}
export async function review(number, version, correct = false, pictures = false) {
  if (![1, 4, 5].includes(number)) throw Error("Unsupported outfit");
  const state = rookMedievalOutfit({ id: "jules-okafor", rookWardrobe: { slots: {} } }, number).rookWardrobe;
  const key = state.slots.outer ?? state.slots.mantle;
  const sources = await Promise.all(
    Object.values(state.slots)
      .filter((id) => id.startsWith("rook-medieval:"))
      .map(async (id) => ({
        id,
        scene: await load(id.split(":")[1] + (id === key ? version : "")),
      })),
  );
  const model = prepareVillager(await load("rook-dorian.v1"), {
    female: false,
    fitted: true,
    rookWardrobe: state,
    rookLayers: sources,
  });
  if (!model.layers) throw Error("Rook binding rejected");
  const root = model.root,
    scene = new T.Scene(),
    parent = new T.Group();
  parent.add(root);
  const rig = createHubVehicleRig(await load("brz"), "brz");
  scene.add(parent, rig.root);
  scene.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((m) => {
    if (m.isSkinnedMesh) meshes.push(m);
  });
  const targets = meshes.filter((m) => m.userData.rookLayerId === key);
  if (!targets.length) throw Error("Missing target");
  const original = await load(key.split(":")[1]);
  const source = targets.map((m) => {
    const other = original.getObjectByName(m.name);
    if (!other || other.geometry.index.count !== m.geometry.index.count) throw Error("Source topology mismatch");
    const ref = m.clone(false);
    ref.geometry = other.geometry;
    ref.visible = false;
    root.add(ref);
    return ref;
  });
  // Native harness and base belt are compatibility probes only. Keep them out of the preset.
  const donor = await load("dorian-original-06-native");
  donor.updateMatrixWorld(true);
  const strap = donor.getObjectByName("EXPORT_SKM_SPYMAN_BELTS_Tshirt");
  if (!strap?.isSkinnedMesh) throw Error("Missing Dorian harness");
  const bones = strap.skeleton.bones.map((b) => {
    const bone = root.getObjectByName(b.name);
    if (!bone?.isBone) throw Error("Unmatched harness joint " + b.name);
    return bone;
  });
  const harness = strap.clone(false);
  harness.name = "Dorian06_harness";
  harness.bind(new T.Skeleton(bones, strap.skeleton.boneInverses), strap.bindMatrix);
  root.add(harness);
  harness.visible = false;
  const others = meshes.filter(
    (m) =>
      !targets.includes(m) &&
      (m.userData.rookLayerId ||
        m.userData.bodyPart ||
        ["Rook_Pants", "Rook_Belt", "Rook_Head", "Rook_Hair_Coat"].includes(m.name)),
  );
  others.push(harness);

  for (const required of ["Rook_Pants", "Rook_Head", "Rook_Hair_Coat", "Rook_BODY_Visible", "Rook_Belt"]) {
    if (!others.some((m) => m.name === required)) throw Error("Missing comparison surface " + required);
  }
  const layers = targets.map(surface);
  const baseline = source.map(surface);
  const against = others.map(surface);
  const panels = [];
  rig.door(1)?.pivot.traverse((m) => {
    if (m.isMesh && m.geometry.index) panels.push(surface(m));
  });
  for (const name of ["WINDOW_LEFT", "Mesh140_body_0", "Mesh141_body_0"]) {
    if (!panels.some((s) => s.mesh.name === name)) throw Error("Missing BRZ door surface " + name);
  }
  const handle = panels.find((s) => s.mesh.name === "Mesh141_body_0");
  const paint = panels.find((s) => s.mesh.name === "Mesh140_body_0");
  // A shorter sleeve can expose part of the normally covered shirt region.
  const skin = against.filter(({ mesh }) => mesh.userData.bodyPart && mesh.visible);
  if (!skin.some((s) => s.mesh.name === "Rook_BODY_Visible") ||
      (number === 5 && !skin.some((s) => s.mesh.name === "Rook_BODY_Shirt")))
    throw Error("Missing visible hand or wrist surface");
  const worn = against.filter(({ mesh }) =>
    mesh.userData.rookLayerId || ["Rook_Head", "Rook_Hair_Coat", "Rook_Pants"].includes(mesh.name) ||
    (mesh.userData.bodyPart && mesh.visible),
  );
  const doorSurfaces = [...layers, ...worn];
  const doorCoverage = {
    layers: Object.fromEntries(doorSurfaces.map(({ mesh }) => [mesh.name, mesh.userData.rookLayerId || mesh.name])),
    panels: panels.map(({ mesh }) => mesh.name),
  };
  // A missing shirt or duplicate mesh key would make zero hits ambiguous.
  if (Object.keys(doorCoverage.layers).length !== doorSurfaces.length ||
      new Set(doorCoverage.panels).size !== panels.length ||
      !Object.values(doorCoverage.layers).includes(state.slots.top))
    throw Error("Incomplete or ambiguous door coverage");
  const doorTrace = [];
  const skinTrace = [];
  const scanVest = !correct && number !== 1;
  const skinContacts = (surfaces) => {
    let count = 0;
    for (const s of surfaces) {
      s.update();
      for (const part of skin) count += contacts(s, part).length;
    }
    return count;
  };
  const poses = samplePoses(root, rig, (tick, nearDoor) => {
    if (!scanVest && !nearDoor) return;
    scene.updateMatrixWorld(true);
    // A fingertip can pass through a side slit in a single frame. Compare
    // the two unchanged GLBs before applying any preview displacement.
    if (scanVest) {
      for (const part of skin) part.update();
      const frame = { tick, source: skinContacts(baseline), trial: skinContacts(layers) };
      if (number === 5) {
        const shirt = against.filter((s) => s.mesh.userData.rookLayerId === state.slots.top);
        frame.shirtSkin = skinContacts(shirt);
      }
      skinTrace.push(frame);
    }
    if (!nearDoor) return;
    const field = correct && number !== 1 ? poseField(root) : null;
    for (const panel of panels) panel.update();
    const pairs = {};
    for (const s of doorSurfaces) {
      const layer = s.mesh.userData.rookLayerId;
      s.update(layer === key || layer === state.slots.top ? field : null, layer === key ? "vest" : "shirt");
      for (const panel of panels) {
        const count = contacts(s, panel).length;
        if (count) pairs[s.mesh.name + "|" + panel.mesh.name] = count;
      }
    }
    const frame = { tick, pairs };
    if (tick >= 68 && tick <= 85) {
      const nearest = skin.map((part) => ({ part, ...nearestSurface(handle, part) }))
        .sort((a, b) => a.distance - b.distance)[0];
      frame.grip = {
        handleGapM: nearest.distance,
        paintGapM: Math.min(...skin.map((part) => nearestSurface(paint, part).distance)),
        nearestBone: dominantBone(nearest.part.mesh, nearest.face),
      };
    }
    doorTrace.push(frame);
  });
  const checks = { idle: 0, walk: 0.25, run: 0.1875, "crouch-probe": 0.5, sit: 0, steer: 0.625, enter: 2.8, exit: 2.4 };
  const shot = pictures && makeCamera(scene, root, rig, number);
  const rows = [];
  for (const [kind, t, reach] of poses) {
    scene.updateMatrixWorld(true);
    const field = correct && number !== 1 ? poseField(root) : null;
    for (const s of layers) s.update(field, number === 1 ? "gorget" : "vest");
    for (const s of against) s.update(s.mesh.userData.rookLayerId === state.slots.top ? field : null, "shirt");
    if (!correct) for (const s of baseline) s.update();
    const pairs = {};
    const measure = (tag, surfaces) => {
      for (const outer of surfaces)
        for (const other of against) {
          const hits = contacts(outer, other);
          const name = [tag, outer.mesh.name, other.mesh.name].join("|");
          pairs[name] = hits.length;
        }
    };
    if (!correct) measure("source", baseline);
    measure(correct ? "preview" : "trial", layers);
    rows.push({
      kind, t, pairs,
      ...(reach?.length ? { reach } : {}),
      ...(skinTrace.length ? { skin: skinTrace.splice(0) } : {}),
      ...(kind === "idle" ? { doorCoverage } : {}),
      ...(doorTrace.length ? { door: doorTrace.splice(0) } : {}),
    });
    const extra =
      (kind === "enter" && [1, 1.2, 1.4, 2, 2.4].includes(t)) || (kind === "exit" && [3.4, 4.2, 4.4, 4.6, 4.8, 5].includes(t));
    if (shot && (checks[kind] === t || extra)) {
      const label = extra ? kind + "-" + t : kind;
      // Only the display copies receive new positions and geometric normals.
      const copies = [];
      if (field)
        for (const s of [...layers, ...against.filter((o) => o.mesh.userData.rookLayerId === state.slots.top)]) {
          const clone = new T.Mesh(s.mesh.geometry.clone(), s.mesh.material.clone());
          clone.geometry.setAttribute("position", s.geometry.attributes.position);
          clone.geometry.computeVertexNormals();
          clone.frustumCulled = false;
          scene.add(clone);
          copies.push([s.mesh, clone]);
          s.mesh.visible = false;
        }
      if (kind === "enter" && [1.2, 1.4, 2.4].includes(t)) await globalThis.snapshot(label + "-car", shot(0.74, true));
      if (kind === "exit" && [4.4, 4.6, 4.8, 5].includes(t)) await globalThis.snapshot(label + "-car", shot(2.18, true));
      for (const [side, angle] of [
        ["front", 0.22],
        ["rear", 3.38],
        ["side", 1.48],
      ]) {
        await globalThis.snapshot(label + "-" + side, shot(angle));
        if (!correct && kind === "idle" && side !== "side") {
          harness.visible = true;
          await globalThis.snapshot("harness-" + side, shot(angle));
          harness.visible = false;
        }
        if (!correct) {
          for (const m of targets) m.visible = false;
          for (const m of source) m.visible = true;
          await globalThis.snapshot(label + "-" + side + "-source", shot(angle));
          for (const m of targets) m.visible = true;
          for (const m of source) m.visible = false;
        }
      }
      for (const [m, clone] of copies) {
        m.visible = true;
        clone.removeFromParent();
        clone.geometry.dispose();
        clone.material.dispose();
      }
    }
    if (rows.length % 10 === 1) console.log(kind, t, rows.length);
  }
  return rows;
}
