import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { VehicleFlags as F } from "../src/store/input/protocol/inputMasks.ts";
import { tacticalId } from "../src/vehicles/stagingTestVehicles.ts";
import { mountValleyAppearance, prepareValleySurfaces } from "../src/vehicles/tools/valleyAppearance.ts";
import { fullPatrol, valleyPolice } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { bindLampFit, fittedBeamHeight, fittedBeamMounts } from "../src/vehicles/tools/completeRoadLamps.ts";
import { auditReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";

// Use two triangles per cell in CI. The asset test also covers the uneven
// tessellation at the seams in the actual atlas.
function fixture() {
  const root = new Group(), atlas = new Texture();
  function add(name, panes) {
    const pos = [], uv = [], index = [];
    for (const [x0,x1,y0,y1,z=-3.4243] of panes) {
      const n = pos.length/3;
      pos.push(x0,y0,z, x1,y0,z, x1,y1,z, x0,y1,z);
      uv.push(0,0, 1,0, 1,1, 0,1);
      index.push(n,n+1,n+2, n,n+2,n+3);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos,3));
    g.setAttribute("uv", new Float32BufferAttribute(uv,2));
    g.setIndex(index);
    const mesh = new Mesh(g, new MeshStandardMaterial({name, map:atlas}));
    mesh.name = name;
    root.add(mesh);
  }
  const pair = (x0,x1,...rest) => [[x0,x1,...rest],[-x1,-x0,...rest]];
  add("low", pair(.9439,1.2427,1.0485,1.1895,2.9));
  add("stop", [1.0333,1.5035,1.9808].flatMap(y=>pair(.9885,1.0576,y,y+.0641)));
  add("reverse", pair(.9885,1.0576,1.1901,1.2613));
  const [l,r] = pair(.9608,1.0922,.5631,.5987);
  add("turnL", [l,[1.027,1.1538,.8947,.9258,3.013]]);
  add("turnR", [r,[-1.1522,-1.0354,.8941,.9293,3.011]]);
  add("body",pair(.92828,1.13519,2.76464,2.90319,1.39854));
  const shell = new Group(), panel = root.getObjectByName("body");
  shell.name = "Body_Shell";
  root.add(shell);
  shell.add(panel);
  for (const i of [2,3,6,7]) panel.geometry.attributes.position.setZ(i,1.43127);
  add("beaconL", [[.3,.4,2.82,2.9,.1]]);
  return root;
}

function check(root, headlights, brakes) {
  const parent = new Group();
  parent.position.set(-8,2,4);
  parent.rotation.y = .87;
  root.position.y = .03;
  parent.add(root);
  assert.deepEqual(auditReviewLamps(tacticalId,root), { ok:true, headlights, brakes });
  const draw = prepareReviewLampDraw(tacticalId,root);
  const other = prepareReviewLampDraw(tacticalId,root.clone(true));
  const {geometry,material} = draw.mesh;
  const {position,lensRole,lensLocal,lampState,turnEdge} = geometry.attributes;
  assert.equal(material.defines.TACTICAL_LAMPS,1);
  assert.ok(turnEdge.array.every(x => x === 0));
  assert.ok(geometry.userData.tacticalRoof);
  const corners = new Set();
  const roof = [0,0], markers = [0,0,0];
  for (const i of geometry.index.array) {
    const code = lensRole.getX(i), left = position.getX(i)>0, front = position.getZ(i)>0;
    assert.ok(Math.max(Math.abs(lensLocal.getX(i)),Math.abs(lensLocal.getY(i))) < 1.02);
    if (code===13) {
      assert.ok(front && Math.abs(position.getY(i)-2.76)<.025);
      markers[1+Math.round(position.getX(i))]++;
      continue;
    }
    if (code===12) {
      assert.ok(front && position.getY(i)>2.76);
      roof[Number(left)]++;
      continue;
    }
    corners.add([code,left?"L":"R",front?"F":"B"].join(""));
  }
  assert.deepEqual(roof,[6,6]);
  if (headlights===8) assert.deepEqual(markers,[60,60,60]);
  assert.deepEqual(corners, new Set(["1LF","1RF","4LB","4RB","6LF","6LB","7RF","7RB","11LB","11RB"]));
  for (const [flags,bits,t,reverse,expected] of [
    [F.HEADLIGHTS,0,0,false,[1,0,0,0]],
    [F.BLINKER_LEFT,8,.2,false,[2,0,2,0]],
    [F.BLINKER_LEFT,0,.6,false,[0,0,1,0]],
    [F.BLINKER_RIGHT,SERVICE_BRAKE_LAMP,.1,true,[0,1,0,2]],
    [F.HAZARDS,0,.4,false,[0,0,2,2]],
    [F.HAZARDS,0,.7,false,[0,0,1,1]],
    [0,0,0,true,[0,0,0,0]],
    [0,0,0,false,[0,0,0,0]],
  ]) {
    draw.update(flags,bits,t,reverse);
    assert.deepEqual([...lampState.array],expected);
    assert.equal(material.uniforms.reversePower.value,Number(reverse));
    assert.equal(draw.mesh.visible,Boolean(reverse || expected[0] || expected[1] || expected[2]===2 || expected[3]===2));
    assert.equal(other.mesh.visible,false);
    assert.equal(other.mesh.material.uniforms.reversePower.value,0);
  }
  const unbind = bindLampFit("carrier",tacticalId,geometry,0,root.position);
  const mounts = fittedBeamMounts("carrier",tacticalId);
  assert.equal(mounts.length,2);
  for (const [x,y,z] of mounts) {
    assert.ok(Math.abs(Math.abs(x)-1.0933)<.001 && Math.abs(y-1.119)<.001 && z>2.90 && z<3);
  }
  root.position.y = -.05;
  assert.equal(fittedBeamHeight("carrier",tacticalId),-.05);
  unbind();
  assert.equal(fittedBeamMounts("carrier",tacticalId),undefined);
  draw.dispose();
  other.dispose();
}

test("Tactical road lamps stay isolated from the roof bar and follow the chassis",()=>{
  const root = fixture(), beacon = root.getObjectByName("beaconL");
  const original = beacon.material;
  check(root,4,12);
  assert.equal(beacon.material,original);
  assert.equal(beacon.visible,true);
});

test("A broken roof pair cannot light the housings or disable the road lamps",()=>{
  for (const mutate of [
    m=>{m.visible=false;},
    m=>{m.geometry.attributes.position.setZ(0,1.33);},
    m=>{m.geometry.index.array.set([0,1,2],3);},
    m=>{m.geometry.setDrawRange(0,6);},
  ]) {
    const root=fixture();
    mutate(root.getObjectByName("body"));
    const draw=prepareReviewLampDraw(tacticalId,root);
    assert.equal(auditReviewLamps(tacticalId,root).ok,false);
    assert.equal(draw.mesh.geometry.userData.tacticalRoof,false);
    assert.ok(!draw.mesh.geometry.attributes.lensRole.array.includes(12));
    draw.update(0,SERVICE_BRAKE_LAMP);
    assert.ok(draw.mesh.visible);
    draw.dispose();
  }
});

test("A missing cell, crossed signal or invalid surface fails the tactical fit",()=>{
  for (const mutate of [
    root=>{ root.getObjectByName("reverse").visible=false; },
    root=>{ root.getObjectByName("turnL").scale.x=-1; },
    root=>{ root.getObjectByName("low").geometry.attributes.uv.array.fill(0); },
    root=>{ root.getObjectByName("stop").geometry.setDrawRange(0,30); },
    root=>{ const g=root.getObjectByName("stop").geometry; g.setIndex([...g.index.array.slice(6)]); },
    root=>{ root.add(root.getObjectByName("low").clone()); },
  ]) {
    const root = fixture();
    mutate(root);
    assert.equal(prepareReviewLampDraw(tacticalId,root),undefined);
  }
});

test("Fitted Tactical Transport has independent lamps on all four corners",{
  skip: !process.env.AVENSKY_TACTICAL_GLB,
},async()=>{
  const {scene} = await loadVehicleGeometry(await readFile(process.env.AVENSKY_TACTICAL_GLB));
  const reset=prepareValleySurfaces(scene,true);
  for (const parts of [undefined,fullPatrol,valleyPolice]) {
    const kit=mountValleyAppearance(scene,parts,true);
    const bar=scene.getObjectByName("Lightbar"), cells=[];
    bar.traverseVisible(n=>{if (n.material?.name.startsWith("beacon")) cells.push(n.material);});
    assert.equal(cells.length,parts ? 2 : 0);
    for (const [t,on,reduced] of [[.1,true,false],[.7,true,false],[.7,true,true],[.7,false,false]]) {
      kit.update(t,on,reduced);
      for (const cell of cells) {
        const red = (cell.name==="beaconL") === !!parts.policeLightbar;
        assert.equal(cell.emissive.getHex(),red ? 0xff1428 : 0x146bff);
        assert.equal(cell.emissiveIntensity,!on ? 0 : reduced ? 2 : red===(t<.54) ? 3.8 : .15);
      }
    }
    check(scene,8,14);
    kit.dispose();
  }
  reset();
});
