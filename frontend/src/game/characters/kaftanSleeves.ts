import { BufferGeometry, MathUtils, Vector3, type SkinnedMesh } from "three";
import { blendGownSkin, fitHangingCuffs } from "./gownDrape";
import { outerKaftanTrimIndices } from "./kaftanSurfaces";
import { rebuildShortSkirtFabricNormals as rebuildClothNormals } from "./shortSkirtFabric";

type Edge = { a: number; b: number; inside: number };

/** Account for UV duplicates without welding the authored attributes. */
function clothTopology(geometry: BufferGeometry, preserveUvs = false) {
  const position = geometry.getAttribute("position"), index = geometry.getIndex();
  if (!position || !index) return;
  const keys = new Map<string, number>(), vertices = new Uint32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map(value => Math.round(value * 1e5)).join(",");
    if (!keys.has(key)) keys.set(key, i);
    vertices[i] = keys.get(key)!;
  }
  const edges = new Map<string, Edge & { count: number }>();
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    for (let j = 0; j < 3; j++) {
      const a = vertices[face[j]], b = vertices[face[(j + 1) % 3]];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      const edge = edges.get(key);
      if (edge) edge.count++;
      else edges.set(key, { a: preserveUvs ? face[j] : a, b: preserveUvs ? face[(j + 1) % 3] : b,
        inside: face[(j + 2) % 3], count: 1 });
    }
  }
  return { boundary: [...edges.values()].filter(edge => edge.count === 1) };
}

function edgeSample(point: Vector3, geometry: BufferGeometry, edges: readonly Edge[]) {
  const position = geometry.getAttribute("position"), start = new Vector3(), axis = new Vector3(), offset = new Vector3();
  let nearest: { edge: Edge; along: number; distance: number } | undefined;
  for (const edge of edges) {
    start.fromBufferAttribute(position, edge.a);
    axis.fromBufferAttribute(position, edge.b).sub(start);
    const along = MathUtils.clamp(offset.copy(point).sub(start).dot(axis) / Math.max(axis.lengthSq(), 1e-12), 0, 1);
    const distance = offset.copy(start).addScaledVector(axis, along).distanceTo(point);
    if (!nearest || distance < nearest.distance) nearest = { edge, along, distance };
  }
  return nearest;
}

function addSkin(target: Map<number, number>, geometry: BufferGeometry, vertex: number, amount: number) {
  const joints = geometry.getAttribute("skinIndex"), weights = geometry.getAttribute("skinWeight");
  for (let channel = 0; channel < 4; channel++) {
    const joint = joints.getComponent(vertex, channel), weight = weights.getComponent(vertex, channel) * amount;
    if (weight > 0) target.set(joint, (target.get(joint) ?? 0) + weight);
  }
}

/** Carry the original sleeve fullness into the final bodice seam, including its motion. */
function attachArmholes(source: BufferGeometry, current: BufferGeometry, bodySource: BufferGeometry, body: BufferGeometry) {
  const sleeveEdges = clothTopology(source)?.boundary.filter(({ a, b }) =>
    source.getAttribute("position").getY(a) > 1.20 && source.getAttribute("position").getY(b) > 1.20);
  const bodyEdges = clothTopology(bodySource)?.boundary.filter(({ a, b }) => {
    const p = bodySource.getAttribute("position");
    return p.getY(a) > 1.20 && p.getY(b) > 1.20 && Math.abs(p.getX(a)) > .12 && Math.abs(p.getX(b)) > .12;
  });
  if (!sleeveEdges?.length || !bodyEdges?.length) return;
  const sourcePosition = source.getAttribute("position");
  const bodyPosition = body.getAttribute("position"), point = new Vector3(), target = new Vector3(), inside = new Vector3();
  const attachments = new Map<number, { displacement: Vector3; skin: Map<number, number> }>();
  for (const vertex of new Set(sleeveEdges.flatMap(({ a, b }) => [a, b]))) {
    point.fromBufferAttribute(sourcePosition, vertex);
    const match = edgeSample(point, bodySource, bodyEdges);
    if (!match || match.distance > .045) continue;
    const { edge, along } = match;
    target.fromBufferAttribute(bodyPosition, edge.a).lerp(inside.fromBufferAttribute(bodyPosition, edge.b), along);
    inside.fromBufferAttribute(bodyPosition, edge.inside);
    // The two armholes have different edge counts. A 2 mm overlap hides the
    // small chord differences while both surfaces follow the same body joints.
    const overlap = Math.min(.2, .002 / Math.max(target.distanceTo(inside), .001));
    target.lerp(inside, overlap);
    const skin = new Map<number, number>();
    addSkin(skin, body, edge.a, (1 - along) * (1 - overlap));
    addSkin(skin, body, edge.b, along * (1 - overlap));
    addSkin(skin, body, edge.inside, overlap);
    attachments.set(vertex, { displacement: target.sub(point).clone(), skin });
  }
  if (!attachments.size) return;
  const fitted = current.clone(), position = fitted.getAttribute("position");
  let attached = false;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(sourcePosition, i);
    if (point.y < 1.18) continue;
    const sample = edgeSample(point, source, sleeveEdges);
    if (!sample || sample.distance >= .055) continue;
    const a = attachments.get(sample.edge.a), b = attachments.get(sample.edge.b);
    if (!a || !b) continue;
    const amount = 1 - MathUtils.smoothstep(sample.distance, 0, .055);
    target.copy(a.displacement).lerp(b.displacement, sample.along).multiplyScalar(amount);
    position.setXYZ(i, position.getX(i) + target.x, position.getY(i) + target.y, position.getZ(i) + target.z);
    const skin = new Map<number, number>();
    for (const [joint, weight] of a.skin) skin.set(joint, weight * (1 - sample.along) * amount);
    for (const [joint, weight] of b.skin) skin.set(joint, (skin.get(joint) ?? 0) + weight * sample.along * amount);
    blendGownSkin(fitted, i, skin, 1 - amount);
    attached = true;
  }
  if (!attached) { fitted.dispose(); return; }
  return fitted;
}

/** The imported cuff has intersecting inward copies of the already double-sided outer bands. */
function outerCuff(source: BufferGeometry, fabric: BufferGeometry, fitted: BufferGeometry) {
  const indices = outerKaftanTrimIndices(source, fabric);
  if (indices) fitted.setIndex(indices);
}

/** A few inner bell corners were exported on the pelvis/spine, beside arm-bound cloth. */
function releaseBellAnchors(mesh: SkinnedMesh) {
  const geometry = mesh.geometry, position = geometry.getAttribute("position");
  const joints = geometry.getAttribute("skinIndex"), weights = geometry.getAttribute("skinWeight");
  const armSide = mesh.skeleton.bones.map(bone =>
    /^(upperarm|lowerarm|hand)(?:_twist_\d+)?_l$/.test(bone.name) ? 1
      : /^(upperarm|lowerarm|hand)(?:_twist_\d+)?_r$/.test(bone.name) ? -1 : 0);
  const donors: { vertex: number; point: Vector3; side: number }[] = [];
  const anchors: { vertex: number; point: Vector3; side: number }[] = [];
  for (let vertex = 0; vertex < position.count; vertex++) {
    if (position.getY(vertex) >= 1.18) continue;
    const point = new Vector3().fromBufferAttribute(position, vertex), side = Math.sign(point.x);
    let arm = 0;
    for (let c = 0; c < 4; c++) {
      if (armSide[joints.getComponent(vertex, c)] === side) arm += weights.getComponent(vertex, c);
    }
    if (arm > .9999) donors.push({ vertex, point, side });
    else if (arm < .999) anchors.push({ vertex, point, side });
  }
  for (const anchor of anchors) {
    const nearby = donors.filter(donor => donor.side === anchor.side)
      .map(donor => ({ vertex: donor.vertex, distance: donor.point.distanceToSquared(anchor.point) }))
      .filter(donor => donor.distance < .04 * .04)
      .sort((a, b) => a.distance - b.distance).slice(0, 4);
    if (!nearby.length) continue;
    const total = nearby.reduce((sum, donor) => sum + 1 / Math.max(donor.distance, 1e-8), 0);
    const amount = 1 - MathUtils.smoothstep(anchor.point.y, 1.14, 1.18), skin = new Map<number, number>();
    for (const donor of nearby) addSkin(skin, geometry, donor.vertex, amount / (Math.max(donor.distance, 1e-8) * total));
    // Keep the local elbow blend. Assigning every straggler to the forearm
    // would introduce a new crease where its neighbors still use the upper arm.
    blendGownSkin(geometry, anchor.vertex, skin, 1 - amount);
  }
}

function attachCuffWeights(source: BufferGeometry, fitted: BufferGeometry, fabricSource: BufferGeometry, fabric: BufferGeometry) {
  const edges = clothTopology(fabricSource, true)?.boundary.filter(({ a, b }) =>
    fabricSource.getAttribute("position").getY(a) < 1.17 && fabricSource.getAttribute("position").getY(b) < 1.17);
  const boundary = clothTopology(fitted, true)?.boundary, index = fitted.getIndex();
  const uv = source.getAttribute("uv"), fabricUv = fabricSource.getAttribute("uv");
  if (!edges?.length || !boundary || !index || !uv || !fabricUv) return;
  const position = source.getAttribute("position"), fabricPosition = fabricSource.getAttribute("position"), point = new Vector3();
  const used = [...new Set(index.array)];
  for (const side of [1, -1]) {
    const vertices = used.filter(vertex => Math.sign(position.getX(vertex)) === side);
    if (!vertices.length) continue;
    const minV = Math.min(...vertices.map(vertex => uv.getY(vertex))), maxV = Math.max(...vertices.map(vertex => uv.getY(vertex)));
    const midV = (minV + maxV) * .5;
    // V crosses the authored band width; U follows its closed opening. Only
    // the low-V boundary is sewn to fabric. The free edge can be 5 cm away.
    const sewn = new Set(boundary.filter(({ a, b }) => Math.sign(position.getX(a)) === side
      && uv.getY(a) < midV && uv.getY(b) < midV).flatMap(({ a, b }) => [a, b]));
    const sideEdges = edges.filter(({ a }) => Math.sign(fabricPosition.getX(a)) === side);
    const samples: { u: number; skin: Map<number, number> }[] = [];
    for (const vertex of sewn) {
      const u = uv.getX(vertex), aligned: Edge[] = [];
      let uvDistance = Infinity;
      for (const edge of sideEdges) {
        const a = fabricUv.getX(edge.a), b = fabricUv.getX(edge.b);
        if (Math.abs(a - b) < 1e-8) continue;
        const distance = Math.max(Math.min(a, b) - u, u - Math.max(a, b), 0);
        if (distance < uvDistance - 1e-8) { aligned.length = 0; uvDistance = distance; }
        if (distance <= uvDistance + 1e-8) aligned.push(edge);
      }
      point.fromBufferAttribute(position, vertex);
      const nearest = edgeSample(point, fabricSource, sideEdges);
      let sample = edgeSample(point, fabricSource, aligned) ?? nearest;
      // Coarse mobile UV segments can miss a close physical seam. Preserve
      // that attachment instead of pulling it to a distant part of the arc.
      if (nearest && sample && sample.distance > nearest.distance + .005) sample = nearest;
      if (!sample) continue;
      const skin = new Map<number, number>();
      addSkin(skin, fabric, sample.edge.a, 1 - sample.along);
      addSkin(skin, fabric, sample.edge.b, sample.along);
      samples.push({ u, skin });
    }
    samples.sort((a, b) => a.u - b.u);
    if (samples.length < 2) continue;
    for (const vertex of vertices) {
      const u = uv.getX(vertex);
      let a = samples[0], b = samples[samples.length - 1];
      if (u <= a.u) b = a;
      else if (u >= b.u) a = b;
      else for (let i = 0; i + 1 < samples.length; i++) {
        if (u >= samples[i].u && u <= samples[i + 1].u) { a = samples[i]; b = samples[i + 1]; break; }
      }
      const along = a === b ? 0 : (u - a.u) / Math.max(b.u - a.u, 1e-8), skin = new Map<number, number>();
      for (const [joint, weight] of a.skin) skin.set(joint, weight * (1 - along));
      for (const [joint, weight] of b.skin) skin.set(joint, (skin.get(joint) ?? 0) + weight * along);
      blendGownSkin(fitted, vertex, skin, 0);
    }
  }
  // Keep the two UV ends of the closed band sewn without welding its shading.
  const twins = new Map<string, number[]>();
  for (const vertex of used) {
    const key = [position.getX(vertex), position.getY(vertex), position.getZ(vertex)]
      .map(value => Math.round(value * 1e5)).join(",");
    const group = twins.get(key);
    if (group) group.push(vertex); else twins.set(key, [vertex]);
  }
  for (const group of twins.values()) {
    if (group.length < 2) continue;
    const skin = new Map<number, number>();
    for (const vertex of group) addSkin(skin, fitted, vertex, 1 / group.length);
    for (const vertex of group) blendGownSkin(fitted, vertex, new Map(skin), 0);
  }
}

function hangBellSleeves(meshes: readonly SkinnedMesh[]) {
  const rig = meshes[0].skeleton, maxDrop = .30;
  const original = meshes.map(mesh => ({ joints: mesh.geometry.getAttribute("skinIndex").clone(),
    weights: mesh.geometry.getAttribute("skinWeight").clone() }));
  const release = fitHangingCuffs(meshes, maxDrop);
  if (!release) return;
  const arms = ["l", "r"].map(side => {
    const forearm = rig.bones.findIndex(bone => bone.name === `lowerarm_${side}`);
    const hand = rig.bones.findIndex(bone => bone.name === `hand_${side}`);
    const elbow = new Vector3().setFromMatrixPosition(rig.boneInverses[forearm].clone().invert());
    const axis = new Vector3().setFromMatrixPosition(rig.boneInverses[hand].clone().invert()).sub(elbow);
    return { forearm, elbow, axis, horizontalLengthSq: axis.x * axis.x + axis.z * axis.z };
  });
  for (const [part, mesh] of meshes.entries()) {
    const geometry = mesh.geometry, position = geometry.getAttribute("position");
    // Reuse the proven world-gravity rig. This bell crosses the long gowns'
    // x=.23 sleeve boundary, so its influence must fade along the forearm.
    geometry.setAttribute("skinIndex", original[part].joints);
    geometry.setAttribute("skinWeight", original[part].weights);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i), side = x > 0 ? 0 : 1;
      const { forearm, elbow, axis, horizontalLengthSq } = arms[side];
      const along = ((x - elbow.x) * axis.x + (z - elbow.z) * axis.z) / horizontalLengthSq;
      const belowArm = elbow.y + MathUtils.clamp(along, 0, 1) * axis.y - y;
      const free = MathUtils.smoothstep(belowArm, .028, .085) * MathUtils.smoothstep(along, -.5, 0);
      if (free <= .0001) continue;
      // Full gravity over-pulls the folded opening during a hand raise. Retain
      // forearm support for its relief while the lower folds still hang down.
      const drop = .65 * MathUtils.clamp((belowArm - .030) / maxDrop, 0, 1), helper = rig.bones.length + side;
      blendGownSkin(geometry, i, new Map([[forearm, free * (1 - drop)], [helper, free * drop]]), 1 - free);
    }
  }
  return release;
}

/** Rejoin the separate sleeves after a kaftan bodice fit; only 04 has the free bell cuff. */
export function fitKaftanSleeves(meshes: readonly SkinnedMesh[], sources: ReadonlyMap<string, BufferGeometry>) {
  const fabric = meshes.find(mesh => /^CLOTH_KAFTAN_0[1-5]_SLEEVE_FABRIC$/.test(mesh.name));
  if (!fabric) return;
  const style = /^CLOTH_KAFTAN_(0[1-5])_/.exec(fabric.name)![1], prefix = `CLOTH_KAFTAN_${style}_`;
  const bodyName = prefix + "BODY_FABRIC", trimName = prefix + "SLEEVE_TRIM";
  const body = meshes.find(mesh => mesh.name === bodyName);
  const trim = meshes.find(mesh => mesh.name === trimName);
  const bodySource = sources.get(bodyName), fabricSource = sources.get(fabric.name), trimSource = sources.get(trimName);
  if (!body || !bodySource || !fabricSource) return;
  if (![body.geometry, fabric.geometry].every(geometry => geometry.hasAttribute("skinIndex") && geometry.hasAttribute("skinWeight"))) return;
  const geometries: BufferGeometry[] = [], cuffs = [fabric];
  let fitted = attachArmholes(fabricSource, fabric.geometry, bodySource, body.geometry);
  // 05 has a closed shoulder cap; its lower sleeve opening is not an armhole.
  if (!fitted) {
    if (style !== "04") return;
    fitted = fabric.geometry.clone();
  }
  rebuildClothNormals(fabricSource, fitted);
  fitted.computeBoundingBox();
  fitted.computeBoundingSphere();
  fabric.geometry = fitted;
  geometries.push(fitted);
  if (style === "04") releaseBellAnchors(fabric);
  if (style === "04" && trim && trimSource && trim.geometry.hasAttribute("skinIndex") && trim.geometry.hasAttribute("skinWeight")) {
    const binding = trim.geometry.clone();
    outerCuff(trimSource, fabricSource, binding);
    rebuildClothNormals(trimSource, binding);
    binding.computeBoundingBox();
    binding.computeBoundingSphere();
    trim.geometry = binding;
    geometries.push(binding);
    cuffs.push(trim);
  }
  const release = style === "04" ? hangBellSleeves(cuffs) : undefined;
  // The binding follows the final fabric field. Recomputing gravity separately
  // on its offset rim leaves a visibly different drop along the same seam.
  if (style === "04" && cuffs.length > 1 && trim && trimSource) {
    attachCuffWeights(trimSource, trim.geometry, fabricSource, fitted);
  }
  let active = true;
  return { geometries, disposeCuffs() { if (active) { active = false; release?.(); } } };
}
