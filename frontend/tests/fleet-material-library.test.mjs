import "./wrecker-bar.mjs";
import "./wrecker-lamps.mjs";
import "./wrecker-paint.mjs";
import "./wrecker-bumper.mjs";
import "./sierra-surfaces.test.mjs";
import "./baja-panels.test.mjs";
import "./baja-surfaces.test.mjs";
import "./baja-wheels.test.mjs";
import "./review-optics.mjs";
import "./fleet-transfer-coverage.mjs";
import "./model3-glazing.mjs";
import "./driving-model-coverage.mjs";
import "./fleet-normal-coverage.mjs";
import "./fleet-image-coverage.mjs";
import "./fleet-geometry-coverage.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, BufferGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, Texture, LinearMipmapLinearFilter } from "three";
import { prepareLampLenses } from "../src/vehicles/tools/lampLenses.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { garageSurfaces } from "../src/vehicles/tools/garageSurfaces.ts";
import { applyFleetSurface, FLEET_SURFACES, sharedFleetRoughness } from "../src/vehicles/tools/fleetMaterialLibrary.ts";
import { finishWheel, finishBareRim, clearLamp, frontCover, missingWheelFinish } from "../src/vehicles/tools/fleetFinish.ts";

test("fleet role presets retain texture and UV ownership", () => {
  const map = new Texture(), normal = new Texture();
  const m = new MeshStandardMaterial({map, normalMap: normal, color: 0x112233});
  applyFleetSurface(m, "body-gloss", true);
  assert.equal(m.color.getHex(), 0x112233);
  assert.equal(m.map, map);
  assert.equal(m.normalMap, normal);
  assert.equal(m.roughness, FLEET_SURFACES["body-gloss"].roughness);
  assert.equal(m.metalness, FLEET_SURFACES["body-gloss"].metalness);
  m.dispose();
  map.dispose(); normal.dispose();
});

test("shared roughness tiles reuse one texture per role and preserve alloy bytes", () => {
  const a = sharedFleetRoughness("brushed-alloy");
  const b = sharedFleetRoughness("rubber-micrograin");
  assert.equal(a, sharedFleetRoughness("brushed-alloy"));
  assert.equal(b, sharedFleetRoughness("rubber-micrograin"));
  assert.notEqual(a,b);
  assert.equal(a.image.data.length, 64*64*4);
  assert.equal(b.image.data.length, 128*128*4);
  assert.equal(b.minFilter, LinearMipmapLinearFilter);
  assert.equal(b.generateMipmaps, true);
  for (let i=0;i<4096;i++) {
    assert.equal(a.image.data[i*4+1], 192+((i*17+(i>>6)*31)%61));
  }
});

test("legacy neutral wheel finish and lamp presets preserve repaired appearance", () => {
  const wheel = new MeshStandardMaterial();
  const rim = new MeshStandardMaterial();
  const bare = new MeshStandardMaterial({color: 0x123456});
  bare.name = "rim";
  const glass = new MeshStandardMaterial();
  const basic = new MeshBasicMaterial();
  const authored = new MeshStandardMaterial({map: new Texture()});
  authored.name = "tire";
  assert.equal(missingWheelFinish(authored, "tire"), undefined);
  finishWheel(wheel, "rubber");
  finishWheel(rim, "alloy");
  finishWheel(basic, "rubber");
  finishBareRim(bare);
  clearLamp(glass);
  assert.equal(wheel.color.getHex(), 0x1d2023);
  assert.equal(basic.color.getHex(), 0x1d2023);
  assert.equal(wheel.roughness, .88);
  assert.equal(rim.roughness, .32);
  assert.equal(rim.metalness, .78);
  assert.equal(bare.color.getHex(), 0x123456);
  assert.equal(bare.roughness, .36);
  assert.equal(rim.roughnessMap, bare.roughnessMap);
  assert.equal(glass.opacity, .14);
  assert.equal(glass.depthWrite, false);
  [wheel,rim,bare,glass,basic,authored].forEach(m=>m.dispose());
  authored.map.dispose();
});

test("a shared cover gets an independent clear front in the garage and on the road", () => {
  const root = new Group(), geo = new BoxGeometry(), normal = new Texture();
  const source = new MeshPhysicalMaterial({ name: "Glass", normalMap: normal, transmission: 1, roughness: .7 });
  const panels = ["HEADLIGHT_LENS_LEFT", "HEADLIGHT_LENS_RIGHT", "TAILLIGHT_LENS_LEFT"].map(name => {
    const panel = new Mesh(geo, source);
    panel.name = name;
    root.add(panel);
    return panel;
  });
  function check([a, b, tail]) {
    assert.equal(a.material, b.material);
    assert.notEqual(a.material, tail.material);
    assert.equal(a.material.opacity, .14);
    assert.equal(a.material.roughness, .09);
    assert.ok(a.material.transparent && !a.material.depthWrite);
    assert.equal(a.material.transmission, 0);
    assert.equal(a.material.normalMap, normal);
    assert.equal(a.geometry.attributes.uv, geo.attributes.uv);
    assert.equal(tail.material.opacity, .32);
    assert.equal(tail.material.transmission, 1);
  }
  const preview = prepareVehicleVisual(root, "camaro");
  try { check(preview.root.children); } finally { preview.dispose(); }
  const release = prepareLampLenses(root, "camaro");
  let disposals = 0;
  panels[0].material.addEventListener("dispose", () => disposals++);
  try { check(panels); } finally { release(); }
  assert.equal(disposals, 1);
  assert.ok(panels.every(m => m.material === source));
  assert.equal(source.opacity, 1);
  assert.equal(source.transmission, 1);
  geo.dispose(); source.dispose(); normal.dispose();
});

test("only isolated neutral covers opt in, preserving authored artwork and optics", () => {
  const source = new MeshStandardMaterial({ name: "LampCovers.002" });
  assert.equal(frontCover("ae86", source, "HeadlightLenses"), true);
  assert.equal(frontCover("ae86", source, "LightLenses"), false);
  assert.equal(frontCover("brz", source, "HeadlightLenses"), false);
  assert.equal(frontCover("camaro", source, "HEADLIGHT_LENS_LEFT", false), false);
  for (const [model, name] of [["mini", "HeadlightLens"], ["sierra", "glass_clear"],
      ["landcruiser", "lamp_glass"], ["fortuner", "lamp_glass"]]) {
    source.name = name;
    assert.ok(frontCover(model, source, "GLASS_GEO"));
    assert.equal(frontCover(model, source, "rear_lamp"), false);
  }
  const map = new Texture(), geo = new BoxGeometry(), root = new Group();
  const options = [{ color: 0xffa011 }, { map }, { emissive: 0xffffff }, { alphaTest: .5 },
    { alphaMap: map }, { vertexColors: true }, { transparent: true, opacity: .08 }];
  const originals = options.map(option => new MeshStandardMaterial({ name: "HeadlightLens", ...option }));
  const clear = new MeshStandardMaterial({ name: "HeadlightLens", transparent: true, opacity: .56 });
  const mesh = new Mesh(geo, [clear, ...originals]);
  root.add(mesh);
  const restore = prepareTrialSurfaces("review-trueno-ae86-project-d", root);
  try {
    assert.equal(mesh.material[0].opacity, .14);
    originals.forEach((material, i) => assert.equal(mesh.material[i+1], material));
  } finally { restore(); }
  assert.equal(mesh.material[0], clear);
  for (const material of [source, clear, ...originals]) material.dispose();
  geo.dispose(); map.dispose();
});

test("simplified garage lenses use the clear preset at the measured front and preserve BRZ", () => {
  for (const [model, opacity] of [["mini", .14], ["brz", .16]]) {
    const material = new MeshStandardMaterial();
    garageSurfaces(material, model, "glass");
    const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <lights_physical_fragment>" };
    material.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms.frontCoverOpacity.value, opacity);
    assert.ok(shader.fragmentShader.includes("uniform float frontCoverOpacity;"));
    assert.ok(shader.fragmentShader.includes("abs(lamp.z)<.32 && spread<.15"));
    assert.ok(shader.fragmentShader.includes("vec4(.70,.82,.91,frontCoverOpacity)"));
    material.dispose();
  }
});

test("TRD Pro headlight inserts and covers keep grille, markers and cabin materials independent", () => {
  const root = new Group();
  const insert = new MeshStandardMaterial({ name: "Light_White_E50.0_", emissive: 0xffffff,
    emissiveIntensity: 3, transparent: true, opacity: .45 });
  const poly = new MeshStandardMaterial({ name: "Clear polycarbonate lamp cover",
    transparent: true, opacity: .18, depthWrite: false });
  function part(name, source, vertices, indices) {
    const group = new Group();
    group.name = name;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
    geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
    const mesh = new Mesh(geometry, source);
    root.add(group.add(mesh));
    return mesh;
  }
  const main = part("headlight_11", insert, 650, 2520);
  const cover = part("headlight_17", poly, 1440, 7464);
  const marker = part("headlight_09", poly, 488, 1656);
  const grille = part("radiator_03", insert, 650, 2520);
  const changed = part("headlight_11", insert, 651, 2520);
  const other = prepareTrialSurfaces("review-tacoma-baja", root);
  assert.equal(main.material, insert);
  assert.equal(cover.material, poly);
  other();
  const restore = prepareTrialSurfaces("review-tacoma-trd-pro-2024", root);
  assert.notEqual(main.material, insert);
  assert.equal(main.material.emissiveIntensity, 0);
  assert.equal(insert.emissiveIntensity, 3);
  assert.equal(cover.material.opacity, .14);
  assert.equal(cover.material.depthWrite, false);
  assert.equal(marker.material, poly);
  assert.equal(changed.material, insert);
  assert.equal(grille.material, insert);
  let disposed = 0;
  main.material.addEventListener("dispose", () => disposed++);
  cover.material.addEventListener("dispose", () => disposed++);
  restore();
  assert.equal(disposed, 2);
  assert.equal(main.material, insert);
  assert.equal(cover.material, poly);
});


function markedPart(root, material, name, vertices, indices) {
  const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(3 * vertices), 3));
  if (indices) geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
  const mesh = Object.assign(new Mesh(geometry, material), { name });
  root.add(mesh);
  return mesh;
}

test("dry van cab gets smoked glass only on the measured untextured pane", () => {
  const root = new Group(), slot = "BigTruck0101Alpha", name = "BigTruck0101Main_BigTruck0101Alpha_0";
  const white = new MeshPhysicalMaterial({ name: slot, metalness: 1, ior: 1.05 });
  const pane = markedPart(root, white, name, 92, 348);
  const changed = markedPart(root, white, name, 94, 348);
  const textured = markedPart(root, new MeshStandardMaterial({ name: slot, map: new Texture() }), name, 92, 348);
  const other = prepareTrialSurfaces("stage-heavy-truck-02", root);
  assert.equal(pane.material, white);
  other();
  const restore = prepareTrialSurfaces("stage-heavy-truck-01", root);
  assert.ok(pane.material.userData.cabinWindow && pane.material.transparent && !pane.material.depthWrite);
  assert.equal(pane.material.metalness, 0);
  assert.equal(pane.material.opacity, .32);
  assert.equal(pane.material.color.getHex(), 0x3d4852);
  assert.equal(changed.material, white);
  assert.ok(textured.material.map && !textured.material.transparent);
  restore();
  assert.equal(pane.material, white);
  assert.ok(white.depthWrite && !white.transparent && white.metalness === 1);
});

test("STI strips printed faces and raised lettering without losing the grille or stock wheel mounts", () => {
  const root = new Group(), wheels = new Group();
  const emblem = new MeshStandardMaterial({ name: "Emblem", map: new Texture(), normalMap: new Texture() });
  const lettering = new MeshStandardMaterial({ name: "Logo" });
  const front = markedPart(root, emblem, "Front_Logo", 1385, 6912);
  const rear = markedPart(root, emblem, "Rear_Logo", 1334, 7104);
  const other = markedPart(root, emblem, "Other", 1385, 6912);
  const grille = markedPart(root, lettering, "Front_Grill_Rod", 66, 240);
  const fender = markedPart(root, lettering, "Left_Side_Logo", 1747, 8616);
  const hub = markedPart(wheels, lettering, "Logo001", 1967, 8616);
  const release = prepareTrialSurfaces("review-wrx-sti-sti", root, wheels);
  assert.equal(front.material, rear.material);
  assert.equal(front.material.map, null);
  assert.equal(front.material.normalMap, null);
  assert.ok(front.material.visible && front.material.depthWrite && !front.material.transparent);
  assert.equal(other.material, emblem);
  assert.equal(grille.material, lettering);
  assert.equal(hub.material, fender.material);
  assert.ok(hub.visible && !hub.material.visible && hub.material.name === "Logo");
  assert.ok(emblem.map && emblem.normalMap && lettering.visible);
  let disposed = 0;
  for (const m of [front.material, hub.material]) m.addEventListener("dispose", () => disposed++);
  release();
  release();
  assert.equal(disposed, 2);
  assert.ok(front.material === emblem && rear.material === emblem && hub.material === lettering && fender.material === lettering);
});

test("debranding requires measured geometry, a dedicated draw and the right export", () => {
  for (const [id, name, slot, vertices, count] of [
    ["review-w09-trx-recovery", "RAM09_2_Mesh023", "RAM_1500TRX_2021BadgeA_Material", 1382, 5313],
    ["stage-semi-truck-white-trailer", "Mesh_9", "TR2x_027_logo", 181, 990],
    ["stage-nissan-gt-r-black-edition", "Ultimatelod2", "Badges", 72, 126],
    ["review-wrangler-rubicon-4xe-2024", "rubicon_logo", "rubicon_logo", 588, 0],
    ["review-granvia-hybrid", "BODY_43", "ELogo", 46, 132],
    ["review-gr86-zn8-xeno-rz", "Mesh", "BBC_Badges", 546, 1320],
    ["review-corvette-stingray-c8-2019", "Corvette_Badge", "Badges", 283, 753],
  ]) {
    const root = new Group(), source = new MeshStandardMaterial({ name: slot, map: new Texture() });
    const mark = markedPart(root, source, name, vertices, count);
    const changed = markedPart(root, source, name, vertices + 1, count);
    const nested = markedPart(root, source, name, vertices, count);
    nested.material = [source, source];
    const undo = prepareTrialSurfaces("stage-city-bus", root);
    assert.equal(mark.material, source);
    undo();
    const release = prepareTrialSurfaces(id, root);
    assert.ok(!mark.material.visible && mark.visible, id);
    assert.equal(changed.material, source);
    assert.deepEqual(nested.material, [source, source]);
    assert.ok(source.map && source.visible);
    release();
    assert.equal(mark.material, source);
  }
});

function recoveryDoors() {
  const doors = new Group();
  doors.name = "RAM09_Livery";
  for (const gold of [false, true]) {
    const letters = gold ? 43 : 31;
    const positions = [], indices = [];
    for (const sign of [1, -1]) for (let q = 0; q < letters + 70; q++) {
      const y = q < letters ? (gold ? .87 : .99) : (gold ? .735 : .775);
      const z = q < letters ? .25 + q * .015 : -.18 + (q - letters) * .013;
      const a = positions.length / 3;
      positions.push(sign,y,z, sign,y,z+.01, sign,y+.02,z+.01, sign,y+.02,z);
      indices.push(a,a+1,a+2, a,a+2,a+3);
    }
    const g = new BufferGeometry().setIndex(indices);
    g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    doors.add(new Mesh(g, new MeshStandardMaterial({name: gold ? "R09 | Safety gold" : "R09 | Ceramic white"})));
  }
  return doors;
}

test("TRX drops AVENSKY from both doors while keeping RECOVERY and both safety stripes", () => {
  const root = new Group(), doors = recoveryDoors(), shared = doors.clone();
  root.add(doors);
  const release = prepareTrialSurfaces("review-w09-trx-recovery", root);
  const [white, gold] = doors.children, [source, service] = shared.children;
  const indices = source.geometry.index.array;
  assert.equal(indices.length, 1212);
  assert.deepEqual([...white.geometry.index.array], [
    ...indices.slice(186, 606), ...indices.slice(792),
  ]);
  assert.equal(white.material, source.material);
  assert.ok(white.visible && white.material.visible);
  assert.equal(gold.geometry, service.geometry);
  assert.equal(gold.geometry.index.count, 1356);
  assert.equal(gold.material, service.material);
  assert.ok(gold.visible && gold.material.visible);
  let disposed = 0;
  white.geometry.addEventListener("dispose", () => disposed++);
  for (const mesh of shared.children) mesh.geometry.addEventListener("dispose", () => assert.fail());
  release();
  release();
  assert.equal(disposed, 1);
  assert.equal(white.geometry, source.geometry);
  assert.equal(gold.geometry, service.geometry);
});

test("both TRX paints stay intact on another truck or if either door draw has drifted", () => {
  for (const change of [
    doors => { doors.name = "Decal"; },
    doors => { doors.children[1].material.name = "Instrument"; },
    doors => { doors.children[0].material.map = new Texture(); },
    doors => { doors.children[0].geometry.attributes.position.setY(807, .88); },
    doors => { doors.children[0].geometry.index.setX(0, 124); },
    doors => { doors.children[0].geometry.addGroup(0, 6); },
  ]) {
    const doors = recoveryDoors(), originals = doors.children.map(m => m.geometry);
    for (const id of ["review-w09-wrecker", "review-w09-trx-recovery"]) {
      if (id === "review-w09-trx-recovery") change(doors);
      const release = prepareTrialSurfaces(id, doors);
      for (const [i, mesh] of doors.children.entries()) assert.equal(mesh.geometry, originals[i]);
      release();
    }
  }
});

test("tank graphics and dash logos can share textures with working instruments", () => {
  for (const [id, slot, name, vertices, count] of [
    ["review-kawasaki-ninja-zx-6r", "Decal", "Tank001", 14, 45],
    ["review-fortuner-sigma4", "In_Decals", "TOYOTA_IN_DASH_LOGO_MESH", 4, 6],
  ]) {
    const root = new Group(), source = new MeshStandardMaterial({ name: slot, map: new Texture(), alphaTest: .5 });
    const mark = markedPart(root, source, name, vertices, count);
    const dashboard = markedPart(root, source, "Dashboard001", vertices, count);
    const release = prepareTrialSurfaces(id, root);
    assert.equal(mark.material.visible, false);
    assert.equal(dashboard.material, source);
    assert.ok(source.map && source.visible && source.alphaTest === .5);
    release();
    assert.equal(mark.material, source);
  }
});

test("only audited grayscale relief maps become height maps, with shared ownership and reversible cleanup", () => {
  for (const [id, part, label, count, indices, size, depth] of [
    ["review-wrx-sti-sti", "Tire", "Tire Rubber", 115603, 550350, 1600, .0007],
    ["review-granvia-hybrid", "luntaiazz", "tire", 550, 2496, 1024, .0007],
    ["review-granvia-hybrid", "BODY_94", "red_reflector", 44, 120, 1024, .00025],
  ]) {
    const root = new Group(), relief = new Texture({ width: size, height: size });
    const source = new MeshStandardMaterial({ name: label, normalMap: relief, map: new Texture() });
    const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
    const add = (name, material = source) => {
      const mesh = Object.assign(new Mesh(geometry, material), { name });
      root.add(mesh);
      return mesh;
    };
    const first = add(part), other = add(part === "BODY_94" ? part : part + "003"), unrelated = add("Other");
    const changed = add(part, source.clone());
    changed.material.normalMap = new Texture({ width: 256, height: 256 });
    const restore = prepareTrialSurfaces(id, root);
    assert.equal(first.material.bumpMap, relief);
    assert.equal(first.material.normalMap, null);
    assert.equal(first.material.bumpScale, depth);
    assert.equal(first.material.map, source.map);
    assert.equal(other.material, first.material);
    assert.equal(unrelated.material, source);
    assert.equal(changed.material.bumpMap, null);
    let disposed = 0;
    first.material.addEventListener("dispose", () => disposed++);
    restore();
    assert.equal(disposed, 1);
    assert.equal(first.material, source);
    assert.equal(source.normalMap, relief);
    assert.equal(source.bumpMap, null);
  }
});
