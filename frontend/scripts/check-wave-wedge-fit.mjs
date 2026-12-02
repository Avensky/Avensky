import { pathToFileURL } from 'node:url';
import { Box3, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Quaternion, Ray, Triangle, Vector3 } from 'three';
import { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';
import { loadWardrobeGeometry } from './load-wardrobe-geometry.mjs';
import { measureRegions, ovalError, referenceProfile, sideRunProfile, toeAlignment } from './wedge-strap-measurements.mjs';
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
  const search = new Box3(), face = new ExtendedTriangle();
  const bounds = new Box3();
  for (const indices of faces) for (const i of indices) bounds.expandByPoint(vertices[i]);
  const center = bounds.getCenter(new Vector3()), backRay = new Ray(new Vector3(), new Vector3(0,0,1));
  const directions = [new Vector3(Math.sign(center.x), .037, -.069), new Vector3(.071, -.997, .043),
    new Vector3(-.053, -.081, .995)].map(v => v.normalize());
  const axis = new Ray();
  let disputedRays = 0;
  function insideAlong(point, direction) {
    axis.set(point, direction);
    const hits = tree.raycast(axis, DoubleSide, 0, .8).sort((a,b) => a.distance - b.distance);
    return hits.filter((hit,i) => !i || hit.distance-hits[i-1].distance>1e-7).length%2;
  }
  let minimum = Infinity, inside = 0, intersections = 0, samples = 0, posteriorGap = Infinity;
  let nearestNormalInside = 0, insideVertices = 0, insideEdges = 0, insideCenters = 0;
  const bad = new Box3();
  function backGap(a, b) {
    if ((a.x - center.x) * (b.x - center.x) > 0 || a.x === b.x) return;
    const mid = a.clone().lerp(b, (center.x - a.x) / (b.x - a.x));
    if (mid.z > bounds.min.z + (bounds.max.z - bounds.min.z) * .35) return;
    backRay.origin.set(mid.x, mid.y, bounds.min.z - .2);
    const heel = tree.raycastFirst(backRay, DoubleSide, 0, .35);
    if (heel) posteriorGap = Math.min(posteriorGap, heel.point.z - mid.z);
  }
  function sample(p, kind) {
    const hit = tree.closestPointToPoint(p), i = hit.faceIndex * 3;
    triangle.a.fromBufferAttribute(position, index.getX(i));
    triangle.b.fromBufferAttribute(position, index.getX(i + 1));
    triangle.c.fromBufferAttribute(position, index.getX(i + 2));
    const sign = delta.subVectors(p, hit.point).dot(triangle.getNormal(normal)) < 0 ? -1 : 1;
    if (sign < 0 && hit.distance > .0001) nearestNormalInside++;
    // A ray grazing a toe seam may see a single tangential crossing. Use
    // independent directions from the same point to disambiguate the sign.
    const side = insideAlong(p,directions[0]), down = insideAlong(p,directions[1]);
    if (side !== down) disputedRays++;
    const enclosed = side === down ? side : insideAlong(p,directions[2]);
    const distance = (enclosed ? -1 : 1) * hit.distance * 1000;
    minimum = Math.min(minimum, distance);
    if (distance < -.1) {
      inside++;
      bad.expandByPoint(p);
      if (kind === 'vertex') insideVertices++;
      if (kind === 'edge') insideEdges++;
      if (kind === 'center') insideCenters++;
    }
    samples++;
  }
  for (const [a, b, c] of faces) {
    const p = vertices[a], q = vertices[b], r = vertices[c];
    face.a.copy(p); face.b.copy(q); face.c.copy(r); face.needsUpdate = true;
    search.setFromPoints([p, q, r]);
    if (tree.shapecast({ intersectsBounds: box => box.intersectsBox(search),
      intersectsTriangle: other => other.intersectsTriangle(face) })) intersections++;
    backGap(p,q); backGap(q,r); backGap(r,p);
    sample(p, 'vertex'); sample(q, 'vertex'); sample(r, 'vertex');
    sample(p.clone().add(q).add(r).multiplyScalar(1/3), 'center');
    sample(p.clone().lerp(q, .5), 'edge'); sample(q.clone().lerp(r, .5), 'edge'); sample(r.clone().lerp(p, .5), 'edge');
  }
  const badRange = bad.isEmpty() ? undefined : [bad.min, bad.max].map(point =>
    point.clone().sub(bounds.min).divide(bounds.getSize(new Vector3())).toArray().map(value => Math.round(100 * value)));
  return { samples, inside, intersections, disputedRays, nearestNormalInside, ...(inside ? {
    insideVertices, insideEdges, insideCenters, affectedBandPercent: badRange,
  } : {}), minimumMm: samples ? Number(minimum.toFixed(2)) : null,
    posteriorGapMm: Number.isFinite(posteriorGap) ? Number((1000 * posteriorGap).toFixed(2)) : null };
}

function shoeVertices(shoes) { return shoes.flatMap(skinnedPositions); }

// Find the separate slingback strips through their triangle connectivity, including
// duplicate vertices at glTF UV/material seams. Measure the original faces before invoking the fitter.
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
  const regions = measureRegions(originals,fitted,faces,shoeVertices(originals));
  for (const post of results?.posts ?? []) root.add(post);
  const bones = ['foot_l', 'foot_r'].map(name => body.skeleton.getBoneByName(name));
  if (bones.some(bone => !bone)) throw Error('Foot bones missing');
  const rest = bones.map(b => b.quaternion.clone());
  const angles = [0, -12, 12];
  let passed = results?.posts.length === 2;
  console.log(JSON.stringify({ shoeMeshes: originals.map((m, i) => ({
    name: m.name, vertices: m.geometry.attributes.position.count, indexed: !!m.geometry.index,
    uv: !!m.geometry.attributes.uv, edited: fitted[i].geometry !== m.geometry,
    maxSkinOffsetMm: Math.round(1000 * Math.max(...skinnedPositions(m).map((p,j) =>
      p.distanceTo(new Vector3().fromBufferAttribute(m.geometry.attributes.position,j))))),
    maxFitOffsetMm: Math.round(1000 * Math.max(...skinnedPositions(m).map((p,j) =>
      p.distanceTo(fitted[i].getVertexPosition(j,new Vector3()).applyMatrix4(fitted[i].matrixWorld))))),
    movedVertices: skinnedPositions(m).filter((p, j) => p.distanceTo(fitted[i].getVertexPosition(j, new Vector3()).applyMatrix4(fitted[i].matrixWorld)) > .00005).length,
  })), morphs: Object.keys(body.morphTargetDictionary ?? {}), posts: results?.posts.length ?? 0 }));
  for (const angle of angles) {
    bones.forEach((bone,i) => bone.quaternion.copy(rest[i]).multiply(
      new Quaternion().setFromAxisAngle(new Vector3(1,0,0), angle * Math.PI / 180)));
    bodyScene.updateMatrixWorld(true);
    const tree = ankleSurface(body);
    const before = shoeVertices(originals), after = shoeVertices(fitted);
    for (const [i, selected] of faces.entries()) {
      const region=regions[i], current = clearance(tree, after, region.heel);
      const toeFaces=region.front.filter(f=>f.some(j=>after[j].z>region.box.min.z+(region.box.max.z-region.box.min.z)*.70));
      const front=clearance(tree,after,toeFaces);
      const post=results?.posts.find(m=>m.name.endsWith(i?'right':'left'));
      const pos=post && skinnedPositions(post), index=post?.geometry.index;
      const postFaces=index? Array.from({length:index.count/3},(_,k)=>[0,1,2].map(j=>index.getX(3*k+j))) : [];
      const divider=pos && clearance(tree,pos,postFaces);
      const alignment=pos && toeAlignment(tree,pos,after,region);
      const oval=angle===0 && ovalError(after,region.heel);
      const sideRuns=angle===0 && sideRunProfile(after,region);
      const profile=angle===0 && referenceProfile(before,after,region);
      console.log(JSON.stringify({ angle, side:region.side, toeTriangles:toeFaces.length,
        toeIntersections:front.intersections, toeInside:front.inside, toeDisputedRays:front.disputedRays, toeMinimumMm:front.minimumMm, toeHitRegion:front.affectedBandPercent,
        postIntersections:divider?.intersections, postInside:divider?.inside, alignment, oval, profile, sideRuns }));
      if (!front.samples || front.intersections || front.inside || !divider?.samples || divider.intersections || divider.inside) passed=false;
      if (angle===0 && (!alignment?.keeperSamples || !alignment.gapOpen || alignment.medialToes!==1
        || !profile.frontPatternSamples || !profile.centerSamples || profile.centerPatternShiftMm>.10 || profile.archRiseToWidth<.48
        || sideRuns.some(run => run.sections!==13 || !(run.maxBendMm<=2) || !(run.soleDistanceMm<=2))
        || current.posteriorGapMm>10)) passed=false;
      console.log(JSON.stringify({ angle, foot: i ? 'right' : 'left', before: clearance(tree, before, selected), fitted: current }));
      if (!current.samples || current.inside || current.intersections || current.posteriorGapMm === null || current.posteriorGapMm < 1) passed = false;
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
