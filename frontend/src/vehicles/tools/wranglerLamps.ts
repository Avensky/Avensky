import { Box3, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";

export const equippedWrangler = "review-wrangler-unlimited-rubicon-2013";
// Bounds in the resting chassis frame, mirrored across X except for the
// centre stop. The two JL exports are unindexed. The Adventure has separate
// left/right meshes, while the 2013 shares one draw across several circuits.
type Cell = [slot: string, vertices: number, indices: number, role: 1|4|5|6|11|12,
  trianglesPerSide: number, min: [number,number,number], max: [number,number,number]];
const cells = new Map<string, Cell[]>([
  ["review-wrangler-sport-s-1941-2025", [
    ["Outer_glass",5586,0,6,419,[.7053,.8564,1.5572],[.9184,.9197,1.7102]],
    ["White_Glass",456,0,11,76,[.6749,.931,-1.9299],[.78,.9822,-1.9234]],
    ["Red_Texture",180,0,5,60,[-.1132,1.3878,-1.9713],[.0858,1.4244,-1.9693]],
  ]],
  ["review-wrangler-rubicon-4xe-2024", [
    // Fit the shared round cover, as on the Sport. The 48 mm recessed
    // bulbs alone produce pinpoints in the 182 mm headlight housings.
    ["Outer_white_gls",3012,0,1,360,[.3965,.9083,1.8933],[.5789,1.0906,1.9284]],
    ["Outer_white_gls",3012,0,6,142,[.7037,.9215,1.8817],[.9098,.9787,1.9551]],
    ["white_gls",1248,0,11,208,[.6851,1.0227,-2.1989],[.7742,1.0662,-2.1859]],
    ["TB_light",72,0,5,24,[-.0995,1.4715,-2.2584],[.0995,1.5088,-2.2569]],
  ]],
  ["review-wrangler-adventure-rubicon", [
    ["t_light_d",14,36,6,12,[.6975,.9438,1.8723],[.9038,.9713,1.916]],
    ["t_light_d.002",4,6,11,2,[.71,.9894,-2.2277],[.7787,1.0231,-2.2252]],
    ["univ-glass",126,660,5,220,[-.078,1.4981,-2.3108],[.078,1.5288,-2.3063]],
  ]],
  [equippedWrangler, [
    // The back-position and brake draws contain coincident tail lenses.
    // Use just one copy. The four roof spots are on the high circuit only.
    ["glows",256,780,1,50,[.394,1.0065,1.85],[.5638,1.1761,1.8967]],
    ["glows",92,228,4,38,[.6259,1.0273,-2.1865],[.8126,1.2378,-2.0513]],
    ["glows",256,780,6,16,[.4336,.8313,1.9107],[.593,.9928,1.9285]],
    ["glows",256,780,12,26,[.0668,2.013,.4016],[.5159,2.1785,.4231]],
    ["glows",130,294,5,22,[-.1187,1.5108,-2.2633],[.112,1.6146,-2.2159]],
    ["car_suv_jeep_wrangler_rubicon:None1",63,132,11,22,[.626,1.0169,-2.193],[.8122,1.0885,-2.1416]],
  ]],
]);

export function wranglerLamps(id: string, root: Object3D, local: Matrix4) {
  const plan = cells.get(id);
  if (!plan) return;
  const draws: {mesh: Mesh, name: string}[] = [];
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible) return;
    const name = mesh.material.name;
    if (plan.some(c => c[0] === name)) draws.push({mesh, name});
  });

  const xyz: number[] = [], roles: number[] = [], faces: number[] = [];
  const v = new Vector3(), frame = new Matrix4(), box = new Box3(), limit = new Box3();
  let headlights = 0, brakes = 0, backup = false;
  for (const [name, vertices, indices, code, triangles, min, max] of plan) {
    const start = roles.length, first = faces.length;
    let valid = true;
    limit.min.fromArray(min);
    limit.max.fromArray(max);
    limit.expandByScalar(.002);
    for (const sign of code === 5 ? [1] : [1,-1]) {
      const count = faces.length, weld = new Map<string,number>();
      box.makeEmpty();
      for (const {mesh, name: slot} of draws) {
        const { attributes:{position}, index, drawRange, groups } = mesh.geometry;
        if (slot !== name || groups.length || drawRange.start || drawRange.count < (indices || vertices) ||
            position?.itemSize !== 3 || position.count !== vertices || (index?.count ?? 0) !== indices) continue;
        frame.multiplyMatrices(local,mesh.matrixWorld);
        let inside = false;
        for (let i = 0; i < (indices || vertices); i++) {
          v.fromBufferAttribute(position, index?.getX(i) ?? i).applyMatrix4(frame);
          v.x *= sign;
          if (!Number.isFinite(v.x + v.y + v.z)) valid = false;
          const hit = limit.containsPoint(v);
          if (i % 3 === 0) inside = hit;
          else if (inside !== hit) valid = false;
          if (!hit) continue;
          box.expandByPoint(v);
          const key = v.toArray().join(",");
          if (!weld.has(key)) {
            weld.set(key,roles.length);
            xyz.push(sign*v.x,v.y,v.z);
            roles.push(code === 6 && sign < 0 ? 7 : code);
          }
          faces.push(weld.get(key)!);
        }
      }
      if (faces.length - count !== triangles*3 || box.min.distanceTo(v.fromArray(min)) > .002 ||
          box.max.distanceTo(v.fromArray(max)) > .002) valid = false;
    }
    // A missing optional pair must not disable the working primaries or
    // leave a single floating signal on a partially repacked export.
    if (!valid) {
      xyz.length = 3*start;
      roles.length = start;
      faces.length = first;
      if (id === equippedWrangler && (code === 1 || code === 4)) return;
    } else if (code === 11) backup = true;
    else if (code === 1) headlights += 2*triangles;
    else if (code === 4 || code === 5) brakes += (faces.length-first)/3;
  }
  return { xyz, roles, faces, headlights, brakes, backup };
}
