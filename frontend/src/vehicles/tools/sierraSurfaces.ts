import { MeshStandardMaterial, type Mesh } from "three";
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
// Wait for the fleet tint pass, then retain it only on the cabin triangles.
export function sierraGlazing(mesh: Mesh) {
  const pane = mesh.material, g = mesh.geometry, index = g.index, p = g.getAttribute("position");
  if (mesh.name !== "glasses_glass003" || !(pane instanceof MeshStandardMaterial) ||
      pane.name !== "Sierra_Window" || !pane.userData.cabinWindow || !index || index.count !== 2850 ||
      p?.count !== 629 || g.groups.length) return;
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
  const lens = new MeshStandardMaterial({ name: "Sierra HD lamp covers" });
  clearLamp(lens);
  lens.userData.opticalCover = true;
  const restore = split(mesh, windows, covers, pane, lens);
  return () => { restore(); lens.dispose(); };
}
