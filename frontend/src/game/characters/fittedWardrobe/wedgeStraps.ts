import {
  Box3, BufferGeometry, DoubleSide, Float32BufferAttribute, MathUtils, Ray, SkinnedMesh,
  Uint16BufferAttribute, Vector2, Vector3, type Intersection,
} from "three";
import { MeshBVH } from "three-mesh-bvh";
import { wardrobeCoverageSurface } from "../wardrobeCoverage.ts";

// The original pair shares a mirrored texture atlas. These islands contain the
// slingback, its overlapping tail and its buckle. The wedge and insole have their own islands.
function isSlingback(u: number, v: number) {
  const x = .5 + Math.abs(u - .5), y = 1 - v;
  return y > .954 || (x > .947 && y > .924)
    || (x < .737 && y > .86 + Math.min(.058, (x - .5) * .53))
    || (x > .956 && y > .85 && y < .9);
}

// Adjacent leather and the two small side keepers are sewn to the ends.
function joinsSlingback(u: number, v: number) {
  const x = .5 + Math.abs(u - .5), y = 1 - v;
  return (x < .742 && y < .46) || (y > .83 && y < .905
    && ((x > .645 && x < .664) || (x > .704 && x < .723)));
}

type StrapPoint = { mesh: SkinnedMesh; vertex: number; p: Vector3 };
type ShoeSurface = { mesh: SkinnedMesh; tree: MeshBVH };
type ShoeHit = { hit: Intersection; mesh: SkinnedMesh };
// Preserve the index order and bounds of GLBs shared by the wardrobe and roster.
const shoeTreeOptions = { indirect: true, setBoundingBox: false };

function seatSlingback(points: StrapPoint[], joins: StrapPoint[], skin: MeshBVH, edited: Map<SkinnedMesh, BufferGeometry>) {
  const bounds = new Box3().setFromPoints(points.map(row => row.p));
  const center = bounds.getCenter(new Vector3());
  // The open end faces the instep. Rays through the curved end point behind the heel.
  center.z = MathUtils.lerp(bounds.min.z, bounds.max.z, .72);
  const ray = new Ray(), outward = new Vector3();
  const bins = 48, shift = new Float32Array(bins);
  const samples = points.map(({ p }) => {
    outward.set(p.x - center.x, 0, p.z - center.z).normalize();
    const bin = (Math.atan2(outward.z, outward.x) / (Math.PI * 2) + 1) * bins % bins;
    // Stop at the midline when casting toward the inner ankle.
    const reach = p.x * outward.x < 0 ? Math.min(.09, -p.x / outward.x) : .09;
    ray.origin.copy(p).addScaledVector(outward, reach);
    ray.direction.copy(outward).negate();
    const hit = skin.raycastFirst(ray, DoubleSide, 0, reach + .01);
    // Apply one offset across the thickness of the band and its overlapping fastener.
    if (hit) {
      const penetration = reach - hit.distance;
      // A long chord between two deeply inset vertices can still cut the curved heel.
      const amount = Math.max(0, .003 + penetration + .12 * Math.max(0, penetration));
      const lo = Math.floor(bin), hi = (lo + 1) % bins;
      shift[lo] = Math.max(shift[lo], amount);
      shift[hi] = Math.max(shift[hi], amount);
    }
    return { bin, dir: outward.clone() };
  });
  function move({ mesh, vertex, p }: StrapPoint, offset: Vector3) {
    if (offset.lengthSq() < .00005 ** 2) return;
    let geometry = edited.get(mesh);
    if (!geometry) {
      geometry = mesh.geometry.clone();
      edited.set(mesh, geometry);
    }
    const moved = p.clone().add(offset);
    geometry.getAttribute("position").setXYZ(vertex, moved.x, moved.y, moved.z);
  }
  const offsets = samples.map(({ bin, dir }, i) => {
    const lo = Math.floor(bin);
    const offset = dir.multiplyScalar(MathUtils.lerp(shift[lo], shift[(lo + 1) % bins], bin - lo));
    move(points[i], offset);
    return offset;
  });
  bounds.expandByScalar(.012);
  for (const join of joins) {
    if (!bounds.containsPoint(join.p)) continue;
    let nearest = -1, distance = .012 ** 2;
    for (let i = 0; i < points.length; i++) {
      const d = join.p.distanceToSquared(points[i].p);
      if (d < distance) { nearest = i; distance = d; }
    }
    if (nearest >= 0) move(join, offsets[nearest].clone().multiplyScalar(
      1 - MathUtils.smoothstep(Math.sqrt(distance), .003, .012)));
  }
}

function postAttachments(surfaces: ShoeSurface[], x: number, z: number, ray: Ray) {
  ray.origin.set(x, .28, z);
  const hits: ShoeHit[] = surfaces.flatMap(({ tree, mesh }) =>
    tree.raycast(ray, DoubleSide, 0, .35).map(hit => ({ hit, mesh })));
  hits.sort((a, b) => b.hit.point.y - a.hit.point.y);
  // At a crossing there is air between the underside of a strap and the top
  // of the footbed. The thickness of the solid sole is never a valid opening.
  for (let i = 1; i < hits.length; i++) {
    const top = hits[i - 1], bottom = hits[i], height = top.hit.point.y - bottom.hit.point.y;
    if (top.hit.face && bottom.hit.face && top.hit.face.normal.y < -.12 && bottom.hit.face.normal.y > .12
      && height > .008 && height < .055) return { top, bottom };
  }
}

function toePost(bounds: Box3, side: number, skin: MeshBVH, surfaces: ShoeSurface[]) {
  const width = bounds.max.x - bounds.min.x, length = bounds.max.z - bounds.min.z;
  const medial = side > 0 ? bounds.min.x : bounds.max.x;
  const ray = new Ray(new Vector3(), new Vector3(0, -1, 0));
  function onSkin(x: number, z: number) {
    ray.origin.set(x, .28, z);
    return skin.raycastFirst(ray, DoubleSide, 0, .33) !== null;
  }
  // Scan from the inner edge. Only the first space after a full big toe is
  // eligible. A closed toe gap or a missing overhead strap gets no post.
  for (let row = 0; row < 48; row++) {
    const z = bounds.min.z + length * (.73 + row * .004);
    let firstSkin: number | undefined, gapStart: number | undefined;
    for (let d = 0; d <= width * .56; d += .00085) {
      if (!onSkin(medial + side * d, z)) {
        if (firstSkin !== undefined) gapStart ??= d;
        continue;
      }
      if (gapStart === undefined) { firstSkin ??= d; continue; }
      const gap = d - gapStart, bigToe = gapStart - firstSkin!;
      if (bigToe < width * .12 || bigToe > width * .43 || gap < .0025 || gap > .014) break;
      const x = medial + side * (gapStart + (gap - .00085) / 2);
      const radius = Math.min(.0018, (gap - .00085) * .4);
      const clear = [-radius, 0, radius].every(dx =>
        [-.001, 0, .001].every(dz => !onSkin(x + dx, z + dz)));
      const anchors = clear && postAttachments(surfaces, x, z, ray);
      if (anchors) return makePost(anchors.top, anchors.bottom, radius);
      break;
    }
  }
}

function makePost(top: ShoeHit, bottom: ShoeHit, radius: number) {
  const vertices: number[] = [], uv: number[] = [], joints: number[] = [], weights: number[] = [], indices: number[] = [];
  const swatch = top.hit.uv ?? new Vector2();
  const sides = 8;
  for (const [ring, { hit, mesh }] of [bottom, top].entries()) {
    const { a, b, c } = hit.face!;
    const skinIndices = mesh.geometry.getAttribute("skinIndex"), skinWeights = mesh.geometry.getAttribute("skinWeight");
    const blend = new Map<number, number>();
    for (const [corner, vertex] of [a, b, c].entries()) {
      const fraction = hit.barycoord!.getComponent(corner);
      for (let k = 0; k < 4; k++) {
        const joint = skinIndices.getComponent(vertex, k);
        const weight = fraction * skinWeights.getComponent(vertex, k);
        if (weight > 0) blend.set(joint, (blend.get(joint) ?? 0) + weight);
      }
    }
    const influences = [...blend].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = influences.reduce((sum, entry) => sum + entry[1], 0);
    for (let i = 0; i < sides; i++) {
      const angle = i * 2 * Math.PI / sides, dx = Math.cos(angle), dz = Math.sin(angle);
      vertices.push(hit.point.x + radius * dx, hit.point.y + (ring ? .0006 : -.0006), hit.point.z + .001 * dz);
      uv.push(swatch.x + dx * .0007, swatch.y + ring * .001);
      for (let k = 0; k < 4; k++) {
        joints.push(influences[k]?.[0] ?? 0);
        weights.push(influences[k] ? influences[k][1] / total : 0);
      }
      if (!ring) {
        const j = (i + 1) % sides;
        indices.push(i, i + sides, j, j, i + sides, j + sides);
      }
    }
  }
  const geometry = new BufferGeometry().setIndex(indices)
    .setAttribute("position", new Float32BufferAttribute(vertices, 3))
    .setAttribute("uv", new Float32BufferAttribute(uv, 2))
    .setAttribute("skinIndex", new Uint16BufferAttribute(joints, 4))
    .setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
  geometry.computeVertexNormals();
  const post = top.mesh.clone(false);
  post.name = top.hit.point.x > 0 ? "wedge-toe-post-left" : "wedge-toe-post-right";
  post.geometry = geometry;
  if (Array.isArray(post.material)) {
    const index = top.hit.faceIndex! * 3;
    const group = top.mesh.geometry.groups.find(g => index >= g.start && index < g.start + g.count);
    post.material = post.material[group?.materialIndex ?? 0];
  }
  return post;
}

export function fitWedgeStraps(meshes: SkinnedMesh[], body: SkinnedMesh) {
  const geometry = body.geometry, morphIndex = body.morphTargetDictionary?.WedgeFootFit;
  const morph = morphIndex === undefined ? undefined : geometry.morphAttributes.position?.[morphIndex];
  const skin = wardrobeCoverageSurface(geometry, [-.06, .32]);
  if (!skin) return;
  if (morph) {
    const rest = geometry.getAttribute("position"), posed = rest.clone(), p = new Vector3(), delta = new Vector3();
    for (let i = 0; i < rest.count; i++) {
      if (rest.getY(i) > .36) continue;
      p.fromBufferAttribute(morph, i);
      if (geometry.morphTargetsRelative) p.add(delta.fromBufferAttribute(rest, i));
      posed.setXYZ(i, p.x, p.y, p.z);
    }
    skin.geometry.setAttribute("position", posed);
    skin.refit();
  }
  const edited = new Map<SkinnedMesh, BufferGeometry>(), posts: SkinnedMesh[] = [];
  const feet = [-1, 1].map(side => ({ side, bounds: new Box3(), strap: [] as StrapPoint[], joins: [] as StrapPoint[] }));
  const surfaces: ShoeSurface[] = [];
  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute("position"), uv = mesh.geometry.getAttribute("uv");
    if (!uv || !mesh.geometry.index) continue;
    const tree = new MeshBVH(mesh.geometry, shoeTreeOptions);
    surfaces.push({ mesh, tree });
    const p = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const foot = feet[p.x > 0 ? 1 : 0];
      foot.bounds.expandByPoint(p);
      const u = uv.getX(i), v = uv.getY(i);
      if (isSlingback(u, v)) foot.strap.push({ mesh, vertex: i, p: p.clone() });
      else if (joinsSlingback(u, v)) foot.joins.push({ mesh, vertex: i, p: p.clone() });
    }
  }
  for (const { side, bounds, strap, joins } of feet) {
    if (!strap.length) continue;
    seatSlingback(strap, joins, skin, edited);
    const postName = side > 0 ? "wedge-toe-post-left" : "wedge-toe-post-right";
    const post = !meshes.some(mesh => mesh.name === postName || mesh.parent?.name === postName)
      && toePost(bounds, side, skin, surfaces);
    if (post) posts.push(post);
  }
  for (const [mesh, fitted] of edited) {
    const source = mesh.geometry;
    fitted.computeVertexNormals();
    if (source.hasAttribute("tangent") && fitted.hasAttribute("uv")) fitted.computeTangents();
    // Preserve the authored shading on every untouched part of the shoe.
    const before = source.getAttribute("position"), after = fitted.getAttribute("position");
    const normal = source.getAttribute("normal"), tangent = source.getAttribute("tangent");
    const newNormal = fitted.getAttribute("normal"), newTangent = fitted.getAttribute("tangent");
    for (let i = 0; i < before.count; i++) {
      if (before.getX(i) !== after.getX(i) || before.getZ(i) !== after.getZ(i)) continue;
      if (normal) newNormal.setXYZ(i, normal.getX(i), normal.getY(i), normal.getZ(i));
      if (tangent && newTangent) newTangent.setXYZW(i, tangent.getX(i), tangent.getY(i), tangent.getZ(i), tangent.getW(i));
    }
    fitted.computeBoundingBox();
    fitted.computeBoundingSphere();
    mesh.geometry = fitted;
  }
  skin.geometry.dispose();
  return { posts, geometries: [...edited.values(), ...posts.map(post => post.geometry)] };
}
