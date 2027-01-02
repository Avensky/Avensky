import { BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  SkinnedMesh, Uint8BufferAttribute, Vector3, type Object3D } from "three";
import { clearLamp } from "./fleetFinish.ts";

// Keep all original triangles and UVs. Give the second surface a separate
// draw on the local copy and return the borrowed materials to their owners.
function split(mesh: Mesh, first: number[], second: number[], a: MeshStandardMaterial, b: MeshStandardMaterial) {
  const geometry = mesh.geometry, material = mesh.material, copy = geometry.clone();
  copy.setIndex(first.concat(second));
  copy.addGroup(0, first.length, 0);
  copy.addGroup(first.length, second.length, 1);
  const slots = [a, b];
  mesh.geometry = copy;
  mesh.material = slots;
  return () => {
    if (mesh.geometry === copy) mesh.geometry = geometry;
    if (mesh.material === slots) mesh.material = material;
    copy.dispose();
  };
}

// The 2500 HD puts seats, wheel, console, headliner, dash and inner doors in
// the paint atlas. The front grille and rear steps reuse part of its UV band.
// Bound it in mesh space as well, allowing for the dashboard's forward edge.
export function sierraPaint(mesh: Mesh, coat: MeshStandardMaterial) {
  const source = mesh.material, g = mesh.geometry;
  const shell = mesh.name === "chassis_carpaint003";
  if (!shell && mesh.name !== "detach_door_L_carpaint001" && mesh.name !== "detach_door_R_carpaint001") return;
  const p = g.getAttribute("position"), uv = g.getAttribute("uv"), index = g.index;
  if (!(source instanceof MeshStandardMaterial) || source.name !== "Material.001" || !source.map ||
      g.groups.length || p?.count !== (shell ? 11449 : 796) || uv?.count !== p.count ||
      !index || (shell ? index.count !== 48504 && index.count !== 47460 : index.count !== 3633)) return;
  const interior = new Uint8Array(p.count);
  let vertices = 0;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), v = uv.getY(i), z = p.getZ(i);
    const cabin = shell ? u > .185 && u < .339 && v > .339 && v < .385 && z > -.13 && z < (u < .256 ? .29 : .27)
      : u > .23 && u < .255 && v > .36 && v < .382;
    if (cabin) { interior[i] = 1; vertices++; }
  }
  if (vertices !== (shell ? 905 : 98)) return;
  const paint: number[] = [], trim: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (a >= p.count || interior[a] !== interior[b] || interior[a] !== interior[c]) return;
    (interior[a] ? trim : paint).push(a, b, c);
  }
  if (trim.length !== (shell ? 3234 : 336)) return;
  return split(mesh, paint, trim, coat, source);
}

// All eight windows and both pairs of lamp covers share Sierra_Window.
// Use the same island check on the original draw and after tint sorting.
const glassName = "glasses_glass003";
function glassRegions(g: BufferGeometry) {
  const index = g.index, p = g.getAttribute("position");
  if (!index || index.count !== 2850 || p?.count !== 629 || p.itemSize !== 3 ||
      g.drawRange.start || g.drawRange.count < index.count) return;
  const windows: number[] = [], covers: number[] = [], counts = [0, 0, 0, 0, 0];
  const role = (i: number) => {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y > 0 && y < .082 && z > -.132 && z < .297 && Math.abs(x) < .155) return 0;
    if (y < -.014 && y > -.082 && Math.abs(x) > .10 && Math.abs(x) < .168) {
      if (z > .458 && z < .501) return x < 0 ? 1 : 2;
      if (z < -.46 && z > -.501) return x < 0 ? 3 : 4;
    }
    return -1;
  };
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2), part = role(a);
    if (part < 0 || role(b) !== part || role(c) !== part) return;
    counts[part]++;
    (part ? covers : windows).push(a, b, c);
  }
  if ([224, 176, 176, 187, 187].some((n, i) => counts[i] !== n)) return;
  return {windows, covers};
}

export function sierraGlazing(mesh: Mesh) {
  const pane = mesh.material;
  if (mesh.name !== glassName || !(pane instanceof MeshStandardMaterial) ||
      pane.name !== "Sierra_Window" || !pane.userData.cabinWindow || mesh.geometry.groups.length) return;
  const regions = glassRegions(mesh.geometry);
  if (!regions) return;
  const {windows, covers} = regions;
  const lens = new MeshStandardMaterial({ name: "Sierra HD lamp covers" });
  clearLamp(lens);
  lens.userData.opticalCover = true;
  const restore = split(mesh, windows, covers, pane, lens);
  return () => { restore(); lens.dispose(); };
}

export const sierraHd = "review-sierra-2500-hd-double-cab";

// The stock covers have no independent material for the two reverse panes.
// Six triangles per side form the clear center between the red chambers.
// Split only the overlay vertices on that seam, never the source window mesh.
export function measureSierraLamps(root: Object3D) {
  const panes: Mesh[] = [];
  root.traverseVisible(node => {
    if (node instanceof Mesh && node.name === glassName) panes.push(node);
  });
  const mesh = panes[0];
  if (panes.length !== 1 || mesh instanceof SkinnedMesh || mesh instanceof InstancedMesh) return;
  const {geometry:g, material} = mesh;
  const pane = Array.isArray(material) ? material[0] : material;
  if (!(pane instanceof MeshStandardMaterial) || pane.name !== "Sierra_Window" || !pane.visible) return;
  if (Array.isArray(material)) {
    const [windows, lamps] = g.groups;
    if (material.length !== 2 || !material[1].visible || !material[1].userData.opticalCover ||
        g.groups.length !== 2 || windows.start !== 0 || windows.count !== 672 || windows.materialIndex !== 0 ||
        lamps.start !== 672 || lamps.count !== 2178 || lamps.materialIndex !== 1) return;
  } else if (g.groups.length) return;
  const regions = glassRegions(g);
  if (!regions) return;
  const {covers} = regions, p = g.getAttribute("position");
  mesh.updateWorldMatrix(true, false);
  const frame = root.parent ? root.parent.matrixWorld.clone().invert().multiply(mesh.matrixWorld) : mesh.matrixWorld;
  const reversePane = (i: number) => Math.abs(p.getX(i)) > .136 && Math.abs(p.getX(i)) < .154 &&
    p.getY(i) > -.059 && p.getY(i) < -.036 && p.getZ(i) < -.497;
  const xyz: number[] = [], roles: number[] = [], faces: number[] = [], reverse = [0,0];
  const vertices = new Map<number,number>(), point = new Vector3();
  let headlights = 0, brakes = 0;
  for (let i = 0; i < covers.length; i += 3) {
    const a = covers[i], front = p.getZ(a) > 0;
    const role = front ? 1 : reversePane(a) && reversePane(covers[i+1]) && reversePane(covers[i+2]) ? 11 : 4;
    if (front) headlights++;
    else if (role === 4) brakes++;
    else reverse[p.getX(a) < 0 ? 0 : 1]++;
    for (let j = i; j < i+3; j++) {
      const v = covers[j], key = role * p.count + v;
      if (!vertices.has(key)) {
        point.fromBufferAttribute(p,v).applyMatrix4(frame);
        const {x,y,z} = point;
        if (!(Math.abs(x) > .56 && Math.abs(x) < 1 && y > 1.16 && y < 1.61 &&
            (front ? z > 2.46 && z < 2.78 : z < -2.78 && z > -3.08))) return;
        vertices.set(key,roles.length);
        xyz.push(x,y,z);
        roles.push(role);
      }
      faces.push(vertices.get(key)!);
    }
  }
  if (reverse[0] !== 6 || reverse[1] !== 6) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(xyz,3));
  geometry.setAttribute("lensRole",new Uint8BufferAttribute(roles,1));
  geometry.setIndex(faces);
  geometry.userData.reverseLamps = true;
  return {geometry, headlights, brakes};
}
