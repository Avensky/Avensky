import { MathUtils, Matrix4, SkinnedMesh, type BufferGeometry, type Object3D, Vector3 } from "three";
import { wardrobeFitCache } from "./wardrobeFitCache";
import { warpWardrobeGeometry } from "./warpWardrobeGeometry";

const { smoothstep } = MathUtils;
type Part = "jacket" | "waist" | "starter" | "belt" | "shirt" | "tie";

// The original Rook outfits share the same upright, metre-scale bind frame.
// Keep the jacket's snaps and zipper on exactly the same warp as the leather.
function fitting(part: Part, layered: boolean) {
  return (x: number, y: number, z: number, out: Vector3) => {
    const side = Math.abs(x);
    out.set(x, y, z);
    if (part === "jacket") {
      const hem = (1 - smoothstep(y, 1.1, 1.23)) * (1 - smoothstep(side, .186, .25));
      out.x += x * .072 * hem;
      out.z += (z - .053) * .088 * hem;
      out.y += .024 * hem * smoothstep(z, .025, .12);
      if (layered) {
        const facing = smoothstep(y, 1.25, 1.46) * (1 - smoothstep(side, .07, .16)) * smoothstep(z, .04, .11);
        out.z += .018 * facing;
        out.x += x * .46 * facing;
        const lapel = smoothstep(y, 1.37, 1.46) * (1 - smoothstep(y, 1.5, 1.57))
          * (1 - smoothstep(side, .025, .12)) * smoothstep(z, .055, .11);
        out.x += Math.sign(x) * .015 * lapel;
      }
    } else if (part === "waist" || part === "starter" || part === "belt") {
      const tuck = smoothstep(y, .931, 1.024) * (part === "belt" ? 2.15 : 1);
      const upper = smoothstep(y, .992, 1.06);
      out.x -= x * (.078 * tuck + .211 * upper);
      out.z -= (z - .054) * (.095 * tuck + .085 * upper);
    } else {
      const tuck = 1 - smoothstep(y, 1.48, 1.56);
      const chest = smoothstep(y, 1.38, 1.46) * (1 - smoothstep(y, 1.48, 1.52));
      out.z -= (.033 - .018 * chest * (1 - smoothstep(side, .022, .055))) * tuck * smoothstep(z, .038, .09);
      out.z += .016 * (1 - smoothstep(z, -.015, .02));
      out.x -= x * (.112 * tuck + (.17 - .132 * smoothstep(y, 1.545, 1.58)) * (1 - smoothstep(z, .05, .09)));
    }
    return out;
  };
}

// Only the collar and bib are exposed by the jacket. Cut away the covered
// panels, including the free end of the tie, on the actor's copy only.
function cutUnderlayer(geometry: BufferGeometry) {
  const p = geometry.getAttribute("position"), index = geometry.index;
  if (!index) return;
  const exposed = (i: number) => p.getY(i) > 1.34 && p.getZ(i) > .025 && Math.abs(p.getX(i)) < (p.getY(i) < 1.445 ? .067 : .094)
    || p.getY(i) > 1.49 && Math.abs(p.getX(i)) < .075 && p.getZ(i) > -.04;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (exposed(a) && exposed(b) && exposed(c)) kept.push(a, b, c);
  }
  geometry.setIndex(kept);
}

// When seated the tops of the thighs push up the front of the jacket.
// Keep the back at its fitted length. Only the blend changes during play.
function addLapFold(mesh: SkinnedMesh, part: Part) {
  const geometry = mesh.geometry;
  if (Object.keys(geometry.morphAttributes).length || !mesh.skeleton) return;
  const index = (name: string) => mesh.skeleton.bones.findIndex(b => b.name === name);
  const pelvis = index("pelvis"), left = index("thigh_l"), right = index("thigh_r");
  if (Math.min(pelvis, left, right) < 0) return;
  const folded = warpWardrobeGeometry((x, y, z, out) => {
    if (part === "waist" || part === "starter" || part === "belt") {
      const rise = smoothstep(y, .956, 1.075) * smoothstep(z, .005, .095);
      // The starter trousers are about 20 mm wider on each thigh than
      // the jacket's jeans. Pull the outer seam inside the seated fold.
      const seam = part === "starter" ? smoothstep(y, .56, .72) * (1 - smoothstep(y, .94, 1.035)) : 0;
      return out.set(x * (1 - .1 * rise - .13 * seam), y + .13 * rise, z - .025 * rise - .013 * seam * smoothstep(z, .02, .12));
    }
    const front = smoothstep(z, .01, .115) * (1 - smoothstep(Math.abs(x), .185, .25));
    const lap = front * (1 - smoothstep(y, 1.04, 1.345));
    return out.set(x, y + .151 * lap * (.77 + .23 * smoothstep(Math.abs(x), .012, .062)), z - .022 * lap);
  })(geometry);
  if (!folded) return;
  geometry.morphTargetsRelative = false;
  geometry.morphAttributes.position = [folded.attributes.position];
  if (folded.attributes.normal) geometry.morphAttributes.normal = [folded.attributes.normal];
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const previous = mesh.onBeforeRender, shadow = mesh.onBeforeShadow;
  const weights = mesh.morphTargetInfluences, dictionary = mesh.morphTargetDictionary;
  mesh.updateMorphTargets();
  const hips = new Matrix4(), joint = new Matrix4(), down = new Vector3();
  const read = (id: number) => joint.multiplyMatrices(mesh.skeleton.bones[id].matrixWorld, mesh.skeleton.boneInverses[id]);
  const lift = (id: number) => {
    down.set(0, -1, 0).transformDirection(read(id)).transformDirection(hips);
    return smoothstep(down.y, -.1, .86) * smoothstep(down.z, 0, .25);
  };
  const update = () => {
    hips.copy(read(pelvis)).invert();
    mesh.morphTargetInfluences![0] = Math.max(lift(left), lift(right));
  };
  mesh.onBeforeRender = function (...args) { previous.call(this, ...args); update(); };
  mesh.onBeforeShadow = function (...args) { shadow.call(this, ...args); update(); };
  return () => {
    mesh.onBeforeRender = previous;
    mesh.onBeforeShadow = shadow;
    mesh.morphTargetInfluences = weights;
    mesh.morphTargetDictionary = dictionary;
  };
}

export function prepareRookLeatherFit(root: Object3D) {
  const targets: { mesh: SkinnedMesh; source: BufferGeometry; part: Part }[] = [];
  root.traverse(node => {
    if (!(node instanceof SkinnedMesh) || !node.visible) return;
    const { originalOutfitId, clothingPiece } = node.userData;
    let part: Part | undefined;
    if (originalOutfitId === "rook-leather-jacket" && clothingPiece === "coat") part = "jacket";
    else if (clothingPiece === "pants") part = originalOutfitId ? "waist" : "starter";
    else if (clothingPiece === "belt") part = "belt";
    else if (originalOutfitId === "dorian-original-03") {
      if (clothingPiece === "shirt") part = "shirt";
      if (clothingPiece === "collar") part = "tie";
    }
    if (part) targets.push({ mesh: node, source: node.geometry, part });
  });
  if (!targets.some(t => t.part === "jacket")) return;
  const layered = targets.some(t => t.part === "shirt");
  const variant = targets.map(t => t.part).join("/");
  const fitted = wardrobeFitCache.fit(prepareRookLeatherFit, variant, targets.map(t => t.source), [], () =>
    targets.map(({ source, part }) => warpWardrobeGeometry(fitting(part, layered), undefined, { reuseExactPositions: true })(source)));
  const reset = targets.map(({ mesh, part }, i) => {
    const geometry = fitted[i];
    if (!geometry) return;
    if (part === "shirt" || part === "tie") cutUnderlayer(geometry);
    mesh.geometry = geometry;
    if (part !== "shirt" && part !== "tie") return addLapFold(mesh, part);
  });
  return () => targets.forEach(({ mesh, source }, i) => {
    reset[i]?.();
    mesh.geometry = source;
    fitted[i]?.dispose();
  });
}

