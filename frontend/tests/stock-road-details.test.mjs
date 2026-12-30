import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { auditReviewLamps, measureReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";

const mission = "review-camry-stock-car-nascar-2015", gt = "review-supra-jza80-bomex", gts = "review-supra-jza80-versus";
function draw(name, vertices, indices, material = name) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(new Float32Array(vertices * 3), 3));
  g.setIndex(Array(indices).fill(0));
  const mesh = new Mesh(g, new MeshStandardMaterial({ name: material }));
  mesh.name = name;
  return mesh;
}

test("Mission headlights follow the switch, retain fog inserts and reject changed geometry", () => {
  const parent = new Group(), root = new Group();
  parent.position.set(34,1,-73);
  parent.rotation.y = .75;
  parent.add(root);
  const mesh = draw("bumper",280,1266,"camry:Vehicle_Exterior_mm_lights1");
  root.add(mesh);
  const source = mesh.material, g = mesh.geometry, p = g.attributes.position;
  for (const [base, x] of [[1,-.8433],[4,.8443]]) {
    p.setXYZ(base,x,.5510,1.6397);
    p.setXYZ(base+1,x*.62,.62,2.1383);
    p.setXYZ(base+2,x*.87,.7387,1.87);
    for (let i=0;i<121;i++) g.index.array.set([base,base+1,base+2],(base-1)*121+i*3);
  }
  assert.deepEqual(auditReviewLamps(mission,root),{ok:true,headlights:320,brakes:0});
  const lights = prepareReviewLampDraw(mission,root);
  assert.equal(lights.mesh.visible,false);
  lights.update(VehicleFlags.HEADLIGHTS,0);
  assert.equal(lights.mesh.visible,true);
  lights.update(0,0);
  assert.equal(lights.mesh.visible,false);
  lights.dispose();
  const restore = prepareTrialSurfaces(mission,root);
  assert.equal(mesh.material[0],source);
  assert.equal(mesh.geometry.groups[0].count,540);
  assert.ok(mesh.material[1].userData.opticalCover);
  assert.ok(root.getObjectByName("Mission projector assemblies").material.userData.opticalInsert);
  restore();
  assert.equal(mesh.geometry,g);
  assert.equal(mesh.material,source);
  assert.equal(root.children.length,1);
  p.setZ(2,2.12);
  p.setZ(5,2.12);
  assert.equal(measureReviewLamps(mission,root),undefined);
});

test("Mission removes the complete race kit as a unit and restores the original cabin", () => {
  const root = new Group();
  const parts = [
    draw("camryLOD_A_INTERIOR_mm_cab",1542,3918),
    draw("camry_intLOD_A_INT_INTERIOR_mm_int",19258,61947),
    draw("camry_intLOD_A_INT_INTERIOR_mm_mat02",474,1812),
    draw("camry_intLOD_A_INT_INTERIOR_mm_mat04",481,2346),
    draw("camry_intLOD_A_INT_WINDOW_NET_mm_int",3153,6342),
    draw("camryLOD_A_CHASSIS_mm_badges",195,576),
  ];
  const window = draw("camryLOD_A_GLASS_FRONT_mm_windows",24,72,"camry:Vehicle_Exterior_mm_windows1");
  root.add(window,...parts.slice(1));
  const partial = prepareTrialSurfaces(mission,root);
  assert.ok(parts.every(m=>m.visible));
  partial();
  root.add(parts[0]);
  const restore = prepareTrialSurfaces(mission,root);
  assert.ok(parts.every(m=>!m.visible));
  assert.equal(root.getObjectByName("Mission driver window").material,window.material);
  assert.ok(root.getObjectByName("Mission road cabin").geometry.attributes.position.count < 22000);
  restore();
  assert.ok(parts.every(m=>m.visible));
  assert.equal(root.children.length,7);
});

test("Solana GT front lenses bypass window tint while the grille retains its bumper slots", () => {
  const root = new Group();
  const pane = draw("panes",3036,11520,"T:Toyota_SupraMKIVF1_1994Window_Material1");
  const grille = draw("grille",388,1224,"T:Toyota_SupraMKIVF1_1994Grille1A_Material1");
  pane.geometry.index.array.fill(1797,7278);
  grille.geometry.index.array.fill(268,864);
  root.add(pane,grille);
  const glass = pane.material, vent = grille.material;
  const restore = prepareTrialSurfaces(gt,root);
  assert.ok(pane.material[0].userData.cabinWindow);
  assert.ok(pane.material[1].userData.opticalCover);
  assert.equal(grille.material[0],vent);
  assert.equal(grille.material[1].transparent,false);
  assert.equal(grille.geometry.groups[1].count,864);
  restore();
  assert.equal(grille.material,vent);
  assert.equal(pane.material,glass);
});

test("GT-S painted center insert follows custom paint and leaves side trim and non-hood grilles intact", () => {
  const root = new Group();
  const paint = draw("hood",30719,119745,"supra:FnF_SupraMKIVF2_1994Paint_Material1");
  const insert = draw("engine window",708,3474,"Glas_R");
  const grille = draw("grilles",507,1614,"supra:FnF_SupraMKIVF2_1994GrilleAlpha1A_Material1");
  insert.geometry.index.array.fill(644,3282);
  grille.geometry.index.array.fill(96,324,708);
  grille.geometry.index.array.fill(350,1068);
  root.add(insert,paint,grille);
  const original = insert.geometry;
  const restore = prepareTrialSurfaces(gts,root);
  const cap = root.getObjectByName("Solana painted hood insert");
  assert.equal(cap.material,paint.material);
  assert.equal(insert.geometry.drawRange.count,192);
  assert.equal(grille.geometry.groups[1].count,930);
  const undo = applyTrialPaint(root,gts,{color:"#24865a",finish:"Gloss"});
  assert.equal(cap.material.color.getHex(),0x24865a);
  assert.equal(cap.material,paint.material);
  undo();
  restore();
  assert.equal(insert.geometry,original);
  assert.equal(insert.children.length,0);
});
