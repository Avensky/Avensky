import { pathToFileURL } from 'node:url';
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Quaternion, Triangle, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { loadWardrobeGeometry } from './load-wardrobe-geometry.mjs';
import { inputs, verifiedInput } from './wedge-fit-inputs.mjs';
import { fitWedgeStraps } from '../src/game/characters/fittedWardrobe/wedgeStraps.ts';

function skinnedPositions(mesh) {
  const count = mesh.geometry.attributes.position.count;
  const p = new Vector3();
  return Array.from({ length: count }, (_, i) =>
    mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).clone());
}

function ankleSurface(body) {
  const vertices = skinnedPositions(body), attr = body.geometry.index;
  const tri = [];
  for (let i = 0; i < attr.count; i += 3) {
    const a = attr.getX(i), b = attr.getX(i + 1), c = attr.getX(i + 2);
    if (Math.min(vertices[a].y, vertices[b].y, vertices[c].y) < .36) tri.push(a, b, c);
  }
  const geometry = new BufferGeometry().setIndex(tri)
    .setAttribute('position', new Float32BufferAttribute(vertices.flatMap(p => p.toArray()), 3));
  return new MeshBVH(geometry);
}

function clearance(tree, vertices, faces) {
  const { position } = tree.geometry.attributes, index = tree.geometry.index;
  const normal = new Vector3(), delta = new Vector3(), triangle = new Triangle();
  let minimum = Infinity, inside = 0, samples = 0;
  function sample(p) {
    const hit = tree.closestPointToPoint(p), i = hit.faceIndex * 3;
    triangle.a.fromBufferAttribute(position, index.getX(i));
    triangle.b.fromBufferAttribute(position, index.getX(i + 1));
    triangle.c.fromBufferAttribute(position, index.getX(i + 2));
    const sign = delta.subVectors(p, hit.point).dot(triangle.getNormal(normal)) < 0 ? -1 : 1;
    const distance = sign * hit.distance * 1000;
    minimum = Math.min(minimum, distance);
    if (distance < -.1) inside++;
    samples++;
  }
  for (const [a, b, c] of faces) {
    const p = vertices[a], q = vertices[b], r = vertices[c];
    sample(p); sample(q); sample(r);
    sample(p.clone().add(q).add(r).multiplyScalar(1/3));
    sample(p.clone().lerp(q, .5)); sample(q.clone().lerp(r, .5)); sample(r.clone().lerp(p, .5));
  }
  return { samples, inside, minimumMm: samples ? Number(minimum.toFixed(2)) : null };
}

function shoeVertices(shoes) { return shoes.flatMap(skinnedPositions); }

// Find the separate slingback strips through their triangle connectivity, including
// duplicate vertices at glTF UV/material seams. This check is independent of the UV fit.
function heelFaces(shoes, vertices) {
  const parent = vertices.map((_, i) => i);
  function root(i) {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  }
  const welded = new Map(), faces = [];
  vertices.forEach((p, i) => {
    const key = p.toArray().map(v => Math.round(v * 40000)).join(',');
    if (welded.has(key)) parent[i] = welded.get(key);
    else welded.set(key, i);
  });
  let offset = 0;
  for (const shoe of shoes) {
    const attr = shoe.geometry.index, count = attr?.count ?? shoe.geometry.attributes.position.count;
    for (let i = 0; i < count; i += 3) {
      const face = [i, i + 1, i + 2].map(k => offset + (attr?.getX(k) ?? k));
      for (const index of face.slice(1)) parent[root(index)] = root(face[0]);
      faces.push(face);
    }
    offset += shoe.geometry.attributes.position.count;
  }
  const islands = new Map();
  for (const face of faces) {
    const id = root(face[0]);
    if (!islands.has(id)) islands.set(id, { box: new Box3(), faces: [] });
    const island = islands.get(id);
    island.faces.push(face);
    for (const i of face) island.box.expandByPoint(vertices[i]);
  }
  const selected = [];
  for (const side of [1, -1]) {
    const box = new Box3().setFromPoints(vertices.filter(p => Math.sign(p.x) === side));
    const height = box.max.y - box.min.y, length = box.max.z - box.min.z;
    const bands = [...islands.values()].filter(({ box: part }) => Math.sign(part.min.x) === side
      && part.max.y > box.max.y - height * .18 && part.min.y > box.min.y + height * .05
      && part.max.z - part.min.z > length * .14
      && part.min.z < box.min.z + length * .52 && part.max.z < box.min.z + length * .78);
    const heel = bands.flatMap(b => b.faces);
    console.log(JSON.stringify({ side, bandIslands: bands.length, bandTriangles: heel.length,
      shoeBoundsMm: [box.min, box.max].map(p => p.toArray().map(v => Math.round(1000 * v))) }));
    selected.push(heel);
  }
  return selected;
}

function bindShoes(source, body, root) {
  const shoes = [];
  source.traverse(mesh => {
    if (!mesh.isSkinnedMesh || mesh.material.userData?.runtimeExclude) return;
    if (mesh.skeleton.bones.length !== body.skeleton.bones.length
      || !mesh.skeleton.bones.every((bone, i) => bone.name === body.skeleton.bones[i].name)) {
      throw Error('Sandal skeleton differs from the fitting body');
    }
    const shoe = mesh.clone(false);
    shoe.bind(body.skeleton, mesh.bindMatrix);
    root.add(shoe);
    shoes.push(shoe);
  });
  if (!shoes.length) throw Error('No bindable Wave Wedge meshes');
  return shoes;
}

export function auditPair(shoeScene, bodyScene) {
  const body = bodyScene.getObjectByName('BODY_WARDROBE');
  if (!body?.isSkinnedMesh) throw Error('Missing BODY_WARDROBE');
  const root = new Group();
  bodyScene.add(root);
  const originals = bindShoes(shoeScene, body, root), fitted = bindShoes(shoeScene, body, root);
  const fitIndex = body.morphTargetDictionary?.WedgeFootFit;
  if (fitIndex !== undefined) body.morphTargetInfluences[fitIndex] = 1;
  bodyScene.updateMatrixWorld(true);
  const faces = heelFaces(originals, shoeVertices(originals));
  const results = fitWedgeStraps(fitted, body);
  const bones = ['foot_l', 'foot_r'].map(name => body.skeleton.getBoneByName(name));
  if (bones.some(bone => !bone)) throw Error('Foot bones missing');
  const rest = bones.map(b => b.quaternion.clone());
  const angles = [0, -12, 12];
  let passed = true;
  console.log(JSON.stringify({ shoeMeshes: originals.map((m, i) => ({
    name: m.name, vertices: m.geometry.attributes.position.count, indexed: !!m.geometry.index,
    uv: !!m.geometry.attributes.uv, edited: fitted[i].geometry !== m.geometry,
  })), morphs: Object.keys(body.morphTargetDictionary ?? {}), posts: results?.posts.length ?? 0 }));
  for (const angle of angles) {
    bones.forEach((bone,i) => bone.quaternion.copy(rest[i]).multiply(
      new Quaternion().setFromAxisAngle(new Vector3(1,0,0), angle * Math.PI / 180)));
    bodyScene.updateMatrixWorld(true);
    const tree = ankleSurface(body);
    const before = shoeVertices(originals), after = shoeVertices(fitted);
    for (const [i, selected] of faces.entries()) {
      const current = clearance(tree, after, selected);
      console.log(JSON.stringify({ angle, foot: i ? 'right' : 'left', before: clearance(tree, before, selected), fitted: current }));
      if (!current.samples || current.inside) passed = false;
    }
    tree.geometry.dispose();
  }
  bones.forEach((b,i) => b.quaternion.copy(rest[i]));
  root.removeFromParent();
  results?.geometries.forEach(geometry => geometry.dispose());
  return passed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = process.argv[2];
  if (!directory) throw Error('Supply the directory containing the three private fit inputs');
  const [shoes, ...bodies] = await Promise.all(inputs.map(async row => loadWardrobeGeometry(await verifiedInput(directory, row))));
  let passed = true;
  for (const [i, body] of bodies.entries()) {
    console.log(inputs[i + 1].name);
    if (!auditPair(shoes, body)) passed = false;
  }
  if (!passed) process.exitCode = 1;
}
