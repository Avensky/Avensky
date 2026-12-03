import { DoubleSide, MathUtils, Ray, Triangle, Vector3, type BufferGeometry, type SkinnedMesh } from "three";
import { splitClothForBends } from "./wardrobeSurface";
import { wardrobeCoverageSurface } from "./wardrobeCoverage";
import { rebuildShortSkirtFabricNormals } from "./shortSkirtFabric";
import { blendGownSkin } from "./gownDrape";

type Layer = "blouse" | "outer" | "cowl" | "hood";
const upperPanels: Readonly<Record<string, Layer>> = {
  CLOTH_LINEN_NIGHTGOWN_2_0: "blouse",
  CLOTH_MEDIEVAL_01_0_0: "blouse", CLOTH_MEDIEVAL_01_1_1: "outer",
  CLOTH_MEDIEVAL_02_0_0: "blouse", CLOTH_MEDIEVAL_02_1_1: "cowl",
  CLOTH_MEDIEVAL_03_2_0: "blouse", CLOTH_MEDIEVAL_03_0_1: "outer",
  CLOTH_MEDIEVAL_04_2_1: "blouse", CLOTH_MEDIEVAL_04_3_1: "outer",
  CLOTH_MEDIEVAL_05_0_0: "hood", CLOTH_MEDIEVAL_05_0_1: "hood",
};

const trimAnchors: Readonly<Record<string, readonly string[]>> = {
  CLOTH_MEDIEVAL_03_0_1: ["CLOTH_MEDIEVAL_03_4_1"],
  CLOTH_MEDIEVAL_04_2_1: ["CLOTH_MEDIEVAL_04_1_0", "CLOTH_MEDIEVAL_04_6_0"],
};

export function triangleWeights(geometry: BufferGeometry, vertices: number[], bary: Vector3, blend: number) {
  const joints = geometry.getAttribute("skinIndex"), weights = geometry.getAttribute("skinWeight");
  const influences = new Map<number, number>();
  for (const [k, vertex] of vertices.entries()) {
    const fraction = blend * bary.getComponent(k);
    for (let j = 0; j < 4; j++) {
      const bone = joints.getComponent(vertex, j);
      influences.set(bone, (influences.get(bone) ?? 0) + fraction * weights.getComponent(vertex, j));
    }
  }
  return influences;
}

export function hasGownFit(id: string) {
  return id === "linen-nightgown" || /^medieval-0[1-5]$/.test(id);
}

/** Seat the neckline on the shoulder and leave a separate clearance for cloth worn over the blouse. */
export function fitGownBodices(meshes: readonly SkinnedMesh[], body: BufferGeometry) {
  const surface = wardrobeCoverageSurface(body, [1.025, 1.48]);
  if (!surface) return [];
  const geometry = surface.geometry, index = geometry.getIndex()!;
  const skin = body.getAttribute("position"), normals = body.getAttribute("normal");
  const p = new Vector3(), n = new Vector3(), tmp = new Vector3(), bary = new Vector3(), tri = new Triangle();
  const hit = { point: new Vector3(), faceIndex: 0, distance: 0 };
  const fitted: BufferGeometry[] = [];
  for (const mesh of meshes) {
    const layer = upperPanels[mesh.name];
    if (!layer) continue;
    const nightdress = mesh.name === "CLOTH_LINEN_NIGHTGOWN_2_0";
    const bell = mesh.name.startsWith("CLOTH_MEDIEVAL_02_");
    const hood = layer === "hood" || layer === "cowl";
    const source = mesh.geometry, position = source.getAttribute("position");
    let copy: BufferGeometry | undefined;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      const across = Math.abs(p.x);
      // Leave the loose folds of the lowered cowl and the standing hood above the opening.
      const opening = hood ? MathUtils.smoothstep(p.z, -.008, .048)
        * (1 - MathUtils.smoothstep(p.y, 1.39, 1.435)) : 1;
      const yStart = nightdress || bell || hood ? 1.265 : 1.09;
      const amount = opening * MathUtils.smoothstep(p.y, yStart, yStart + .05)
        * (1 - MathUtils.smoothstep(p.y, 1.455, 1.475))
        * (1 - MathUtils.smoothstep(across, .146, .206));
      if (amount <= 0 || !surface.closestPointToPoint(p, hit, 0, .075)) continue;
      const face = hit.faceIndex * 3, a = index.getX(face), b = index.getX(face + 1), c = index.getX(face + 2);
      tri.setFromAttributeAndIndices(skin, a, b, c);
      if (!tri.getBarycoord(hit.point, bary)) continue;
      n.set(0, 0, 0);
      const vertices = [a, b, c];
      for (const [k, v] of vertices.entries()) n.addScaledVector(tmp.fromBufferAttribute(normals, v), bary.getComponent(k));
      n.normalize();
      const gap = tmp.subVectors(p, hit.point).dot(n);
      const target = layer === "outer" || layer === "cowl" ? .0145 : layer === "hood" ? .008 : .005;
      copy ??= source.clone();
      p.addScaledVector(n, MathUtils.clamp(target - gap, -.046, .035) * .93 * amount);
      copy.getAttribute("position").setXYZ(i, p.x, p.y, p.z);
      blendGownSkin(copy, i, triangleWeights(body, vertices, bary, amount), 1 - amount);
    }
    if (copy) {
      rebuildShortSkirtFabricNormals(source, copy);
      copy.computeBoundingBox();
      copy.computeBoundingSphere();
      mesh.geometry = copy;
      fitted.push(copy);
    }
  }
  surface.geometry.dispose();
  return fitted;
}

/** Carry the ribbons and fasteners with their original attachment triangle as the supporting cloth moves. */
export function fitGownTrim(meshes: readonly SkinnedMesh[], authored: ReadonlyMap<string, BufferGeometry>) {
  const out: BufferGeometry[] = [];
  const point = new Vector3(), delta = new Vector3(), tmp = new Vector3(), bary = new Vector3(), tri = new Triangle();
  const hit = { point: new Vector3(), faceIndex: 0, distance: 0 };
  for (const panel of meshes) {
    const trimNames = trimAnchors[panel.name], source = authored.get(panel.name);
    if (!trimNames || !source) continue;
    const surface = wardrobeCoverageSurface(source, [1.03, 1.46]);
    if (!surface) continue;
    const index = surface.geometry.getIndex()!, before = source.getAttribute("position");
    const after = panel.geometry.getAttribute("position");
    for (const trim of meshes.filter(mesh => trimNames.includes(mesh.name))) {
      const original = authored.get(trim.name);
      if (!original) continue;
      const positions = original.getAttribute("position");
      let copy: BufferGeometry | undefined;
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i);
        const side = Math.abs(point.x) > .08;
        // Sample the facing under a whole lace crossing or eyelet. Its width, height and
        // relief belong to the trim; only its depth should change with the support.
        if (side) tmp.set(Math.sign(point.x) * .17, point.y, point.z * .35);
        else tmp.set(Math.sign(point.x) * .022, point.y, .18);
        if (!surface.closestPointToPoint(tmp, hit, 0, .18)) continue;
        const face = hit.faceIndex * 3;
        const a = index.getX(face), b = index.getX(face + 1), c = index.getX(face + 2);
        tri.setFromAttributeAndIndices(before, a, b, c);
        if (!tri.getBarycoord(hit.point, bary)) continue;
        const vertices = [a, b, c];
        delta.set(0, 0, 0);
        for (const [k, v] of vertices.entries()) delta.addScaledVector(tmp.fromBufferAttribute(after, v), bary.getComponent(k));
        delta.sub(hit.point);
        if (side) point.x += delta.x;
        else point.z += delta.z;
        copy ??= trim.geometry.clone();
        copy.getAttribute("position").setXYZ(i, point.x, point.y, point.z);
        blendGownSkin(copy, i, triangleWeights(panel.geometry, vertices, bary, 1), 0);
      }
      if (copy) {
        rebuildShortSkirtFabricNormals(original, copy);
        copy.computeBoundingBox();
        copy.computeBoundingSphere();
        trim.geometry = copy;
        out.push(copy);
      }
    }
    surface.geometry.dispose();
  }
  return out;
}

/** Carry a cuff ribbon or a slashed silk panel with the blouse directly underneath it. */
export function fitSleeveOverlay(overlay: SkinnedMesh, blouse: SkinnedMesh, style: "ribbon-cuffs" | "court-panels") {
  const court = style === "court-panels";
  const top = court ? 1.45 : 1.23;
  const surface = wardrobeCoverageSurface(blouse.geometry, [.87, top]);
  if (!surface) return;
  const index = surface.geometry.getIndex()!, sleeve = blouse.geometry.getAttribute("position");
  // A compact silk panel can span 19 cm across the elbow in a single triangle.
  const split = court ? splitClothForBends(overlay.geometry, [-Infinity, .25, .28, .31, Infinity], p => Math.abs(p.x)) : undefined;
  const source = split ?? overlay.geometry, positions = source.getAttribute("position");
  const point = new Vector3(), bary = new Vector3(), triangle = new Triangle(), ray = new Ray();
  let fitted: BufferGeometry | undefined;
  for (const side of ["l", "r"]) {
    const joints = ["upperarm", "lowerarm", "hand"].map(name =>
      overlay.skeleton.bones.findIndex(bone => bone.name === name + "_" + side));
    if (joints.includes(-1)) continue;
    const [shoulder, elbow, wrist] = joints.map(joint =>
      new Vector3().setFromMatrixPosition(overlay.skeleton.boneInverses[joint].clone().invert()));
    const upper = elbow.clone().sub(shoulder), lower = wrist.clone().sub(elbow);
    const offset = new Vector3();
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i);
      const across = point.x * Math.sign(wrist.x);
      if (across < (court ? .135 : .22) || point.y < .87 || point.y > top) continue;
      const above = offset.subVectors(point, elbow).dot(lower) < 0;
      const axis = above ? upper : lower, start = above ? shoulder : elbow;
      const along = offset.subVectors(point, start).dot(axis) / axis.lengthSq();
      const blend = court ? MathUtils.smoothstep(across, .135, .185)
        * (above ? MathUtils.smoothstep(along, -.08, .20) : 1) : 1;
      if (!blend) continue;
      ray.origin.copy(start).addScaledVector(axis, along);
      ray.direction.subVectors(point, ray.origin);
      const radius = ray.direction.length();
      if (radius < .008 || (court && radius > .106)) continue;
      ray.direction.normalize();
      const hits = surface.raycast(ray, DoubleSide, Math.max(0, radius - .035), radius + .035);
      const hit = hits.sort((a, b) => b.distance - a.distance)[0];
      if (hit?.faceIndex == null) continue;
      const face = hit.faceIndex * 3;
      const vertices = [index.getX(face), index.getX(face + 1), index.getX(face + 2)];
      triangle.setFromAttributeAndIndices(sleeve, vertices[0], vertices[1], vertices[2]);
      if (!triangle.getBarycoord(hit.point, bary)) continue;
      fitted ??= source.clone();
      // The long silk strips bridge the elbow curve, especially on the compact mesh.
      const elbowRoom = 1 - MathUtils.smoothstep(Math.abs(above ? 1 - along : along), .09, .54);
      const target = court ? Math.max(radius, hit.distance + .008 + .008 * elbowRoom) : hit.distance + .0035;
      ray.at(MathUtils.lerp(radius, target, blend), point);
      fitted.getAttribute("position").setXYZ(i, point.x, point.y, point.z);
      blendGownSkin(fitted, i, triangleWeights(blouse.geometry, vertices, bary, blend), 1 - blend);
    }
  }
  surface.geometry.dispose();
  if (fitted) {
    rebuildShortSkirtFabricNormals(source, fitted);
    fitted.computeBoundingBox();
    fitted.computeBoundingSphere();
  }
  split?.dispose();
  return fitted;
}
