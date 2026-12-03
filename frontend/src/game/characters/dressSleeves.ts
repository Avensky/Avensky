import { blendGownSkin } from "./gownDrape";
import { gownOuterSurface } from "./gownFacings";
import { Float32BufferAttribute, MathUtils, SkinnedMesh, type Object3D, Uint16BufferAttribute, Vector3, type BufferGeometry, type Skeleton } from "three";
import { rebuildShortSkirtFabricNormals as rebuildClothNormals } from "./shortSkirtFabric";

function sleeveArm(skeleton: Skeleton, side: "l" | "r") {
  const names = ["upperarm", "lowerarm", "hand"].map(name => `${name}_${side}`);
  const [upper, lower, hand] = names.map(name => skeleton.bones.findIndex(bone => bone.name === name));
  if (Math.min(upper, lower, hand) < 0) return;
  const [shoulder, elbow, wrist] = [upper, lower, hand].map(joint =>
    new Vector3().setFromMatrixPosition(skeleton.boneInverses[joint].clone().invert()));
  const upperAxis = elbow.clone().sub(shoulder);
  const forearm = wrist.clone().sub(elbow);
  const upperLengthSquared = upperAxis.lengthSq(), lowerLengthSquared = forearm.lengthSq();
  if (Math.min(upperLengthSquared, lowerLengthSquared) < 1e-8) return;
  const bendAxis = upperAxis.clone().normalize().add(forearm.clone().normalize()).normalize();
  const joints = skeleton.bones.map(({ name }) => /^(?:upperarm|lowerarm|hand)(?:_twist_\d+)?_[lr]$/.test(name) && name.endsWith(`_${side}`));
  return { upper, lower, hand, shoulder, elbow, upperAxis, forearm, bendAxis, joints,
    upperLengthSquared, lowerLengthSquared };
}

type SleeveArm = NonNullable<ReturnType<typeof sleeveArm>>;
const profileSteps = 16;

function armCoordinates(arm: SleeveArm, point: Vector3, scratch: Vector3, center: Vector3) {
  scratch.copy(point).sub(arm.elbow);
  const bend = scratch.dot(arm.bendAxis);
  const forearm = scratch.dot(arm.forearm) / arm.lowerLengthSquared;
  const upper = scratch.copy(point).sub(arm.shoulder).dot(arm.upperAxis) / arm.upperLengthSquared;
  // Blend the centerlines at the bend so the crease has no jump across the seam.
  center.copy(arm.shoulder).addScaledVector(arm.upperAxis, MathUtils.clamp(upper, 0, 1));
  scratch.copy(arm.elbow).addScaledVector(arm.forearm, MathUtils.clamp(forearm, 0, 1.1));
  center.lerp(scratch, MathUtils.smoothstep(bend, -.04, .04));
  const segment = bend < 0 ? MathUtils.clamp(upper, 0, .999) : 1 + MathUtils.clamp(forearm, 0, .999);
  return { bend, forearm, upper, section: segment * profileSteps };
}

function armInfluence(arm: SleeveArm, geometry: BufferGeometry, vertex: number) {
  const joints = geometry.getAttribute("skinIndex"), weights = geometry.getAttribute("skinWeight");
  let influence = 0;
  for (let channel = 0; channel < 4; channel++) {
    if (arm.joints[joints.getComponent(vertex, channel)]) influence += weights.getComponent(vertex, channel);
  }
  return influence;
}

function rearProfile(arm: SleeveArm, skin: BufferGeometry) {
  const position = skin.getAttribute("position");
  const bins = new Float32Array(profileSteps * 2);
  const point = new Vector3(), scratch = new Vector3(), center = new Vector3();
  for (let vertex = 0; vertex < position.count; vertex++) {
    if (armInfluence(arm, skin, vertex) < .72) continue;
    point.fromBufferAttribute(position, vertex);
    const { section } = armCoordinates(arm, point, scratch, center);
    const bin = Math.floor(section);
    bins[bin] = Math.max(bins[bin], center.z - point.z);
  }
  return bins.map((depth, i) => Math.max(.021, depth, bins[i - 1] ?? 0, bins[i + 1] ?? 0));
}

function profileAt(rear: Float32Array, section: number) {
  const sample = MathUtils.clamp(section - .5, 0, rear.length - 1);
  const lo = Math.floor(sample), hi = Math.min(lo + 1, rear.length - 1);
  return MathUtils.lerp(rear[lo], rear[hi], sample - lo);
}

/** Fit to the actor's open arms in bind space, including the sleeve root at the shoulder. */
export function prepareDressSleeves(skeleton: Skeleton, fittedLinen: boolean, body?: BufferGeometry) {
  const left = sleeveArm(skeleton, "l"), right = sleeveArm(skeleton, "r");
  if (!left || !right) return;
  const rearLeft = fittedLinen && body && rearProfile(left, body);
  const rearRight = fittedLinen && body && rearProfile(right, body);
  const point = new Vector3(), offset = new Vector3(), center = new Vector3();

  return (source: BufferGeometry, fitted?: BufferGeometry, sleeveBinding = false, lacedLinenSleeve = false) => {
    const position = source.getAttribute("position"), joints = source.getAttribute("skinIndex"), weights = source.getAttribute("skinWeight");
    if (!position || !joints || !weights) return fitted;
    const skin = fitted ?? source;
    const skinJoints = skin.getAttribute("skinIndex"), skinWeights = skin.getAttribute("skinWeight");
    let result = fitted;
    let indices: Uint16BufferAttribute | undefined, influences: Float32BufferAttribute | undefined;
    let reshaped = false;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);
      const across = Math.abs(point.x);
      if (point.y < .84 || point.y > 1.44 || across < (fittedLinen ? .129 : .147)) continue;
      const arm = point.x > 0 ? left : right;
      const rear = point.x > 0 ? rearLeft : rearRight;
      const { bend, forearm, upper, section } = armCoordinates(arm, point, offset, center);
      const radius = offset.copy(point).sub(center).length();
      // Use the bind-space joint positions here. Wide corners can be far from
      // the skin and still belong below the elbow, even with old upper-arm weights.
      const shoulder = MathUtils.smoothstep(upper, .035, .42) * MathUtils.smoothstep(across, .147, .22);
      const axisSupport = shoulder * (1 - MathUtils.smoothstep(radius, .042, .09));
      const sleeve = Math.max(MathUtils.smoothstep(armInfluence(arm, source, i), .37, .85), .8 * axisSupport);
      // The far corners of this flared cuff were exported with pelvis and
      // thigh influences. Use the sleeve's shape to find the entire cuff.
      const flare = lacedLinenSleeve
        ? MathUtils.smoothstep(across, .155, .215) * (1 - MathUtils.smoothstep(point.y, 1.16, 1.28))
        : 0;
      const amount = Math.max(flare, sleeve * Math.max(.88 * shoulder, MathUtils.smoothstep(bend, -.12, -.015)));
      const linenFit = fittedLinen ? sleeve * MathUtils.smoothstep(upper, .09, .42) : 0;
      // The rear shoulder fold spans the sleeve and clavicle. Fit that seam
      // even where the authored torso weights dilute its arm influence.
      const rearShoulder = rear ? MathUtils.smoothstep(across, .129, .159) * MathUtils.smoothstep(point.y, 1.235, 1.303)
        * (1 - MathUtils.smoothstep(point.y, 1.371, 1.414)) : 0;
      const rearFit = rear ? Math.max(rearShoulder, sleeve * MathUtils.smoothstep(upper, .015, .25)
        * MathUtils.smoothstep(across, .147, .202)) : 0;
      if (Math.max(amount, linenFit, rearFit) < .001) continue;
      const lower = Math.max(MathUtils.smoothstep(bend, -.042, .062), flare * MathUtils.smoothstep(bend, -.07, .003));
      const wrist = (1 - flare) * .48 * MathUtils.smoothstep(forearm, .67, 1.12);
      const blend = new Map<number, number>();
      for (let channel = 0; channel < 4; channel++) {
        const joint = skinJoints.getComponent(i, channel);
        const weight = skinWeights.getComponent(i, channel) * (1 - amount);
        if (weight > 0) blend.set(joint, (blend.get(joint) ?? 0) + weight);
      }
      blend.set(arm.upper, (blend.get(arm.upper) ?? 0) + amount * (1 - lower));
      blend.set(arm.lower, (blend.get(arm.lower) ?? 0) + amount * lower * (1 - wrist));
      blend.set(arm.hand, (blend.get(arm.hand) ?? 0) + amount * lower * wrist);
      const strongest = [...blend].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4);
      const total = strongest.reduce((sum, [, weight]) => sum + weight, 0);
      result ??= source.clone();
      indices ??= new Uint16BufferAttribute(Array.from({ length: position.count * 4 },
        (_, j) => skinJoints.getComponent(j >> 2, j % 4)), 4);
      influences ??= new Float32BufferAttribute(Array.from({ length: position.count * 4 },
        (_, j) => skinWeights.getComponent(j >> 2, j % 4)), 4);
      for (let channel = 0; channel < 4; channel++) {
        const [joint, weight] = strongest[channel] ?? [0, 0];
        indices.setComponent(i, channel, joint);
        influences.setComponent(i, channel, weight / total);
      }
      if (Math.max(linenFit, rearFit) < .001) continue;
      const clearance = MathUtils.lerp(.044, .034, MathUtils.clamp(forearm, 0, 1));
      // Narrow the ballooning cloth and keep the original band a separate,
      // slightly raised layer. Move its UVs with the cloth.
      const ease = Math.max(0, radius - clearance) * .65 * linenFit;
      const allowance = sleeveBinding ? .005 * linenFit : 0;
      if (radius < .001) continue;
      point.addScaledVector(offset, (allowance - ease) / radius);
      if (rear) {
        const depth = Math.max(profileAt(rear, section), .046 * rearShoulder);
        const excess = center.z - point.z - depth - .007 - allowance;
        point.z += Math.max(0, excess) * rearFit;
      }
      result.getAttribute("position").setXYZ(i, point.x, point.y, point.z);
      reshaped = true;
    }
    if (result && indices && influences) {
      result.setAttribute("skinIndex", indices);
      result.setAttribute("skinWeight", influences);
      if (reshaped) {
        rebuildClothNormals(source, result);
        result.computeBoundingBox();
        result.computeBoundingSphere();
      }
    }
    return result;
  };
}

/** Use the continuous joined blouse sleeve in place of the slashed over-sleeve.
 * The underlying blouse shares its armhole with the shoulder and has a separate
 * cuff pattern. Keep that band, stopping before the ruffle over the fingers. */
export function rebuildCourtSleeves(garment: Object3D) {
  const blouse = garment.getObjectByName("CLOTH_MEDIEVAL_04_2_1");
  const dress = garment.getObjectByName("CLOTH_MEDIEVAL_04_3_1");
  if (!(blouse instanceof SkinnedMesh) || !(dress instanceof SkinnedMesh)) return;
  const source = blouse.geometry, index = source.getIndex(), uv = source.getAttribute("uv");
  const left = sleeveArm(blouse.skeleton, "l"), right = sleeveArm(blouse.skeleton, "r");
  if (!index || !uv || !left || !right) return;
  const faces: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    if (uv.getX(a) > .493 && uv.getY(a) > .94) continue;
    faces.push(a, index.getX(i + 1), index.getX(i + 2));
  }
  if (!faces.length || faces.length === index.count) return;
  const bodice = gownOuterSurface(dress.geometry, "court-overdress");
  if (!bodice) return;
  const fitted = source.clone().setIndex(faces);
  const position = fitted.getAttribute("position");
  const point = new Vector3(), center = new Vector3(), radial = new Vector3();
  for (const arm of [left, right]) {
    const side = Math.sign(arm.shoulder.x);
    const across = new Vector3().crossVectors(arm.forearm, new Vector3(0, 0, 1)).normalize().multiplyScalar(side);
    const forward = new Vector3().crossVectors(arm.forearm, across).normalize().multiplyScalar(side);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);
      if (point.x * side < .18) continue;
      const { bend, upper, forearm } = armCoordinates(arm, point, radial, center);
      const radius = radial.subVectors(point, center).length();
      if (radius < .001) continue;
      // Carry the fullness up the arm, ease the sharp fold at the elbow, and
      // retain the authored gathers on the forearm leading into the band.
      const blend = MathUtils.smoothstep(Math.abs(point.x), .18, .221) * MathUtils.smoothstep(upper, .08, .3);
      const puff = 1 - MathUtils.smoothstep(bend, -.09, .001);
      const fullness = .052 + .014 * puff + .006 * MathUtils.smoothstep(bend, .025, .095);
      const target = MathUtils.lerp(radius, fullness, blend * .65);
      point.copy(center).addScaledVector(radial, target / radius);
      if (uv.getX(i) > .493 && uv.getY(i) < .94) {
        // The two cuff islands run in opposite directions around the wrist.
        const t = MathUtils.clamp((uv.getY(i) - .886) / .05, 0, 1);
        const angle = -.65 - side * 2 * Math.PI * (uv.getX(i) - (side > 0 ? .4976 : .6005)) / .0901;
        const band = MathUtils.smoothstep(t, .05, .60);
        const r = .044 - .010 * t;
        center.copy(arm.elbow).addScaledVector(arm.forearm, .82 + .207 * t)
          .addScaledVector(across, r * Math.cos(angle)).addScaledVector(forward, r * Math.sin(angle));
        point.addScaledVector(arm.forearm, (.82 + .207 * t - forearm) * MathUtils.smoothstep(t, .02, .28));
        center.x -= side * .004 * t;
        center.z += .003 * t;
        point.lerp(center, band);
        const hand = .24 * t;
        blendGownSkin(fitted, i, new Map([[arm.lower, band * (1 - hand)], [arm.hand, band * hand]]), 1 - band);
      }
      position.setXYZ(i, point.x, point.y, point.z);
    }
  }
  relaxCourtSeams(source, fitted, faces);
  rebuildClothNormals(source, fitted);
  fitted.computeBoundingBox();
  fitted.computeBoundingSphere();
  blouse.geometry = fitted;
  dress.geometry = bodice;
  return [fitted, bodice];
}

function relaxCourtSeams(source: BufferGeometry, fitted: BufferGeometry, faces: number[]) {
  const position = fitted.getAttribute("position"), uv = fitted.getAttribute("uv");
  const joints = fitted.getAttribute("skinIndex"), weights = fitted.getAttribute("skinWeight");
  const point = new Vector3(), center = new Vector3();
  // UV seams have independent vertices. Give both copies the same bind position
  // and bone weights, including where the sleeve gathers into the cuff.
  const original = source.getAttribute("position");
  const sewn = new Map<string, number>();
  const seam = new Uint32Array(position.count);
  const vertices = new Set(faces);
  for (const i of vertices) {
    seam[i] = i;
    if (Math.abs(original.getX(i)) < .13) continue;
    const key = [original.getX(i), original.getY(i), original.getZ(i)].map(x => Math.round(x * 1e5)).join(",");
    const twin = sewn.get(key);
    if (twin === undefined) sewn.set(key, i);
    else {
      seam[i] = twin;
      for (let k = 0; k < 4; k++) {
        joints.setComponent(i, k, joints.getComponent(twin, k));
        weights.setComponent(i, k, weights.getComponent(twin, k));
      }
    }
  }
  // Relax the narrow creases on the one continuous surface, pinning the shoulder
  // and the finished edge. Accumulate across UV splits before moving any point.
  const sums = new Float32Array(position.count * 4);
  for (let pass = 0; pass < 3; pass++) {
    sums.fill(0);
    for (let i = 0; i < faces.length; i++) {
      const a = seam[faces[i]], b = seam[faces[i % 3 === 2 ? i - 2 : i + 1]];
      if (Math.abs(original.getX(a)) < .18) continue;
      sums[4 * a] += position.getX(b);
      sums[4 * a + 1] += position.getY(b);
      sums[4 * a + 2] += position.getZ(b);
      sums[4 * a + 3]++;
    }
    for (let i = 0; i < position.count; i++) {
      const count = sums[4 * i + 3];
      if (!count) continue;
      const hem = uv.getX(i) > .493 ? MathUtils.smoothstep(uv.getY(i), .92, .934) : 0;
      const mix = .55 * MathUtils.smoothstep(Math.abs(original.getX(i)), .18, .218) * (1 - hem);
      point.fromBufferAttribute(position, i).lerp(center.fromArray(sums, 4 * i).divideScalar(count), mix);
      position.setXYZ(i, point.x, point.y, point.z);
    }
  }
  for (const i of vertices) {
    const twin = seam[i];
    if (i !== twin) position.setXYZ(i, position.getX(twin), position.getY(twin), position.getZ(twin));
  }
}
