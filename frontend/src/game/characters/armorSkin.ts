import { BufferGeometry, DoubleSide, Float32BufferAttribute, MathUtils, Ray, Triangle, Uint16BufferAttribute, Vector3, type Skeleton } from "three";
import { MeshBVH } from "three-mesh-bvh";

type Influence = [joint: number, weight: number];
const centerZ = .018;

/** Anchor the sleeveless armor's lower armholes to its torso without changing its shoulder straps. */
export function prepareArmorSkin(body: BufferGeometry, skeleton: Skeleton) {
  const arm = skeleton.bones.map(bone => /^(?:upperarm|lowerarm|hand)(?:_twist_\d+)?_[lr]$/.test(bone.name));
  const torso = skeleton.bones.map(bone => /^(?:pelvis|spine_\d+)$/.test(bone.name));
  const anchors = skeleton.bones.flatMap((_, joint) => {
    if (!torso[joint] || !skeleton.boneInverses[joint]) return [];
    const y = new Vector3().setFromMatrixPosition(skeleton.boneInverses[joint].clone().invert()).y;
    return Number.isFinite(y) ? [{ joint, y }] : [];
  }).sort((a, b) => a.y - b.y || a.joint - b.joint);
  const bodyPosition = body.getAttribute("position"), bodyIndex = body.getIndex();
  const bodyJoints = body.getAttribute("skinIndex"), bodyWeights = body.getAttribute("skinWeight");
  let surface: BufferGeometry | undefined, tree: MeshBVH | undefined, disposed = false;
  if (bodyPosition?.itemSize === 3 && bodyIndex?.count && bodyJoints?.itemSize === 4 && bodyWeights?.itemSize === 4
    && bodyJoints.count === bodyPosition.count && bodyWeights.count === bodyPosition.count && !bodyJoints.normalized) {
    // The acceleration structure owns its indices, never the donor's cached buffers.
    surface = new BufferGeometry().setAttribute("position", bodyPosition).setIndex(bodyIndex.clone());
    tree = new MeshBVH(surface);
  }
  const ray = new Ray(), point = new Vector3(), triangle = new Triangle(), barycentric = new Vector3();

  function fallback(y: number): Influence[] {
    if (!anchors.length) return [];
    const upper = anchors.findIndex(anchor => anchor.y >= y);
    if (upper <= 0) return [[anchors[upper < 0 ? anchors.length - 1 : 0].joint, 1]];
    const low = anchors[upper - 1], high = anchors[upper];
    const amount = MathUtils.clamp((y - low.y) / Math.max(1e-6, high.y - low.y), 0, 1);
    return [[low.joint, 1 - amount], [high.joint, amount]].filter(([, weight]) => weight > 1e-7) as Influence[];
  }

  function donor(position: Vector3): Influence[] {
    const index = surface?.getIndex();
    if (tree && index && bodyPosition && bodyJoints && bodyWeights) {
      ray.origin.set(0, position.y, centerZ);
      ray.direction.set(position.x, 0, position.z - centerZ);
      if (ray.direction.lengthSq() > 1e-8) {
        ray.direction.normalize();
        // Start inside the torso. A closest-point query here can choose the nearby arm instead.
        const hit = tree.raycastFirst(ray, DoubleSide, 0, .28);
        if (hit?.faceIndex !== undefined) {
          const vertices = [0, 1, 2].map(corner => index.getX(hit.faceIndex! * 3 + corner));
          triangle.setFromAttributeAndIndices(bodyPosition, vertices[0], vertices[1], vertices[2]);
          if (triangle.getBarycoord(hit.point, barycentric)) {
            const weights = new Map<number, number>();
            for (let corner = 0; corner < 3; corner++) for (let channel = 0; channel < 4; channel++) {
              const joint = bodyJoints.getComponent(vertices[corner], channel);
              const weight = bodyWeights.getComponent(vertices[corner], channel) * Math.max(0, barycentric.getComponent(corner));
              if (torso[joint] && weight > 0) weights.set(joint, (weights.get(joint) ?? 0) + weight);
            }
            const total = [...weights.values()].reduce((sum, weight) => sum + weight, 0);
            if (total > .05) return [...weights].map(([joint, weight]) => [joint, weight / total]);
          }
        }
      }
    }
    return fallback(position.y);
  }

  return {
    fit(source: BufferGeometry, fitted?: BufferGeometry): BufferGeometry | undefined {
      if (disposed || !arm.some(Boolean) || !anchors.length) return fitted;
      const current = fitted ?? source, position = source.getAttribute("position");
      const joints = current.getAttribute("skinIndex"), weights = current.getAttribute("skinWeight");
      if (!position || joints?.itemSize !== 4 || weights?.itemSize !== 4 || joints.normalized
        || position.count !== joints.count || position.count !== weights.count) return fitted;
      let result: BufferGeometry | undefined, outJoints: Uint16BufferAttribute | undefined, outWeights: Float32BufferAttribute | undefined;
      for (let vertex = 0; vertex < position.count; vertex++) {
        point.fromBufferAttribute(position, vertex);
        const amount = MathUtils.smoothstep(point.y, .86, .95) * (1 - MathUtils.smoothstep(point.y, 1.29, 1.39));
        if (amount <= 0) continue;
        const kept = new Map<number, number>();
        let diverted = 0, valid = true;
        for (let channel = 0; channel < 4; channel++) {
          const joint = joints.getComponent(vertex, channel), weight = weights.getComponent(vertex, channel);
          if (!Number.isInteger(joint) || joint < 0 || joint >= skeleton.bones.length || !Number.isFinite(weight) || weight < 0) { valid = false; break; }
          const transfer = arm[joint] ? weight * amount : 0;
          diverted += transfer;
          if (weight - transfer > 1e-8) kept.set(joint, (kept.get(joint) ?? 0) + weight - transfer);
        }
        if (!valid || diverted < 1e-8) continue;
        const local = donor(point).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
        if (!local.length) continue;
        // Keep the original torso/clavicle blend. Only use free channels for additional donor joints.
        // If all four surviving channels are arm joints, merge the weakest arm channel before adding torso support.
        if (kept.size >= 4 && ![...kept.keys()].some(joint => torso[joint])) {
          const arms = [...kept].filter(([joint]) => arm[joint]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
          if (arms.length < 2) continue;
          const [joint, weight] = arms[0];
          kept.delete(joint); kept.set(arms[1][0], (kept.get(arms[1][0]) ?? 0) + weight);
        }
        let available = 4 - kept.size;
        const eligible = local.filter(([joint]) => {
          if (kept.has(joint)) return true;
          if (available <= 0) return false;
          available--; return true;
        });
        // A source with an existing torso channel still has a safe local support when that donor face uses another spine level.
        if (!eligible.length) for (const [joint, weight] of kept) if (torso[joint]) eligible.push([joint, weight]);
        const totalDonor = eligible.reduce((sum, [, weight]) => sum + weight, 0);
        if (totalDonor <= 1e-8) continue;
        for (const [joint, weight] of eligible) kept.set(joint, (kept.get(joint) ?? 0) + diverted * weight / totalDonor);
        const influences = [...kept].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
        const total = influences.reduce((sum, [, weight]) => sum + weight, 0);
        if (total <= 1e-8 || influences.length > 4) continue;
        if (!result) {
          result = fitted && fitted !== source ? fitted : source.clone();
          outJoints = new Uint16BufferAttribute(Array.from({ length: joints.count * 4 }, (_, i) => joints.getComponent(i >> 2, i % 4)), 4);
          outWeights = new Float32BufferAttribute(Array.from({ length: weights.count * 4 }, (_, i) => weights.getComponent(i >> 2, i % 4)), 4);
        }
        for (let channel = 0; channel < 4; channel++) {
          const [joint, weight] = influences[channel] ?? [0, 0];
          outJoints!.setComponent(vertex, channel, joint); outWeights!.setComponent(vertex, channel, weight / total);
        }
      }
      if (result && outJoints && outWeights) {
        result.setAttribute("skinIndex", outJoints); result.setAttribute("skinWeight", outWeights);
      }
      return result ?? fitted;
    },
    dispose() {
      if (disposed) return;
      disposed = true; surface?.dispose(); tree = undefined; surface = undefined;
    },
  };
}
