import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

// Small synthetic triangles at opposite corners of each measured chamber.
// Keep independent vertices for a broken-triangle test.
function triangles(count, [x,y,z], [u,v,w], centre = false) {
  const points = [];
  for (const sign of centre ? [1] : [1,-1]) for (let i = 0; i < count; i++)
    points.push(sign*x,y,z, sign*u,y,z, sign*x,v,w);
  return points;
}

function piece(name, xyz, indices = 0) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz,3));
  if (indices) geometry.setIndex(Array.from({length:indices}, (_,i) => i%3));
  return new Mesh(geometry, new MeshStandardMaterial({name}));
}

test("4xe keeps reverse, fender signals and high stop separate from primary lights", () => {
  const root = new Group();
  const signals = piece("Outer_white_gls",[
    ...triangles(142,[.704,.922,1.882],[.910,.979,1.955]),
    ...triangles(360,[.396,.908,1.893],[.579,1.091,1.928]),
  ]);
  const reverse = piece("white_gls",triangles(208,[.685,1.023,-2.199],[.774,1.066,-2.186]));
  root.add(signals,reverse,
    piece("projector_lamp",triangles(220,[.46,.976,1.895],[.511,1.024,1.911])),
    piece("red_ridges_tex",triangles(196,[.69,.951,-2.215],[.814,1.137,-2.197])),
    piece("TB_light",triangles(24,[-.0995,1.472,-2.258],[.0995,1.509,-2.257],true)));
  const id = "review-wrangler-rubicon-4xe-2024";
  const draw = prepareReviewLampDraw(id,root);
  const {lensRole, position, turnEdge, lampState} = draw.mesh.geometry.attributes;
  assert.deepEqual([...new Set(lensRole.array)].sort((a,b)=>a-b), [1,4,5,6,7,11]);
  const head = [...draw.mesh.geometry.index.array].filter(i => lensRole.getX(i) === 1);
  assert.equal(head.length, 720 * 3);
  for (let i = 0; i < lensRole.count; i++) {
    const role = lensRole.getX(i);
    if (role === 1) assert.equal(turnEdge.getX(i), 0);
    if (role === 6 || role === 7) assert.equal(position.getX(i)>0, role===6);
  }
  draw.update(VehicleFlags.BLINKER_LEFT, SERVICE_BRAKE_LAMP, .1, true);
  assert.deepEqual([...lampState.array], [0,1,2,0]);
  assert.equal(draw.mesh.material.uniforms.reversePower.value,1);
  draw.update(VehicleFlags.HAZARDS, 0, .7, false);
  assert.equal(draw.mesh.visible,false);
  assert.equal(draw.mesh.material.uniforms.reversePower.value,0);
  draw.dispose();

  // Preserve counts and bounds while joining two triangles across sides.
  const p = signals.geometry.attributes.position;
  p.setX(0,-p.getX(0));
  p.setX(426,-p.getX(426));
  root.add(reverse.clone());
  const damaged = prepareReviewLampDraw(id,root);
  assert.deepEqual([...new Set(damaged.mesh.geometry.attributes.lensRole.array)].sort((a,b)=>a-b), [1,4,5]);
  assert.equal(damaged.mesh.material.uniforms.reversePower,undefined);
  damaged.dispose();
});

test("Adventure restores red lenses without tinting clear reverse windows or unrelated trim", () => {
  const root = new Group();
  const tail = piece("t_light_d.001",Array(86*3).fill(0),258);
  const reverse = piece("t_light_d.002",Array(4*3).fill(0),6);
  const other = piece("t_light_d.001",Array(86*3).fill(0),261);
  root.add(tail,reverse,other);
  const originals = root.children.map(mesh => mesh.material);
  const restore = prepareTrialSurfaces("review-wrangler-adventure-rubicon",root);
  assert.ok(tail.material.userData.opticalInsert && tail.material.color.r > 2*tail.material.color.g);
  assert.ok(reverse.material.userData.opticalInsert && reverse.material.color.b > reverse.material.color.r);
  assert.equal(other.material.userData.opticalInsert,undefined);
  restore();
  root.children.forEach((mesh,i) => assert.equal(mesh.material,originals[i]));
});

test("2013 isolates headlights, lower indicators and four roof spots on the shared glow draw", () => {
  const id = "review-wrangler-unlimited-rubicon-2013";
  const root = new Group();
  const atlas = (vertices, indices, cells) => {
    const xyz = [], faces = [];
    for (const [count, min, max] of cells) {
      const start = xyz.length/3;
      xyz.push(...triangles(1,min,max));
      for (const side of [0,3]) for (let i=0; i<count; i++)
        faces.push(start+side,start+side+1,start+side+2);
    }
    const piece3d = piece("glows", [...xyz,...Array(vertices*3-xyz.length).fill(0)]);
    piece3d.geometry.setIndex([...faces,...Array(indices-faces.length).fill(0)]);
    return piece3d;
  };
  const front = atlas(256,780,[
    [50,[.394,1.0065,1.85],[.5638,1.1761,1.8967]],
    [16,[.4336,.8313,1.9107],[.593,.9928,1.9285]],
    [26,[.0668,2.013,.4016],[.5159,2.1785,.4231]],
  ]);
  // Unused fragments of this atlas are behind the grille.
  const positions = front.geometry.attributes.position;
  const faces = front.geometry.index;
  for (let i=2*(50+16+26)*3; i<faces.count; i++) faces.setX(i,positions.count-1);
  root.add(front,atlas(92,228,[[38,[.6259,1.0273,-2.1865],[.8126,1.2378,-2.0513]]]));
  const draw = prepareReviewLampDraw(id,root);
  const {index,attributes:{lensRole}} = draw.mesh.geometry;
  const counts = {};
  for (let i=0; i<index.count; i+=3) {
    const role = lensRole.getX(index.getX(i));
    counts[role] = (counts[role] ?? 0) + 1;
  }
  assert.deepEqual(counts,{1:100,4:76,6:16,7:16,12:52});
  draw.dispose();
  root.add(front.clone());
  assert.equal(prepareReviewLampDraw(id,root),undefined);
});
