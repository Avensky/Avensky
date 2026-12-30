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


test("STI badges keep their printed image without the duplicate normal map", () => {
  const root = new Group(), material = new MeshStandardMaterial({ name: "Emblem", map: new Texture(), normalMap: new Texture() });
  for (const [name, count, indices] of [["Front_Logo", 1385, 6912], ["Rear_Logo", 1334, 7104], ["Other", 1385, 6912]]) {
    const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(3 * count), 3));
    geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
    root.add(Object.assign(new Mesh(geometry, material), { name }));
  }
  const release = prepareTrialSurfaces("review-wrx-sti-sti", root);
  for (const mesh of root.children.slice(0, 2)) {
    assert.equal(mesh.material.map, material.map);
    assert.equal(mesh.material.normalMap, null);
  }
  assert.equal(root.children[2].material, material);
  release();
  assert.ok(material.normalMap && root.children.every(mesh => mesh.material === material));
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
