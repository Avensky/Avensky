import { DoubleSide, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D } from "three";
import { applyWindowTone, DEFAULT_WINDOW_TONE } from "../../game/preview/windowTones.ts";

// The traffic trucks export the cab panes with binary alpha testing. The
// separate Cutout draws on the same trucks contain grilles and equipment.
type Pane = [mesh: string, material: string, vertices: number, indices: number, x0: number, yMid: number, zLast: number];
const panes = new Map<string, Pane>([
  ["stage-garbage-truck", ["GarbageTruck01_GarbageTruck01Alpha_0", "GarbageTruck01Alpha", 38, 90, 113.687, -319.7601, 215.9013]],
  ["stage-heavy-truck-02", ["BigTruck01_BigTruck02Alpha_0", "BigTruck02Alpha", 86, 300, -88.0635, -264.5665, 155.4686]],
  ["stage-heavy-truck-03", ["BigTruck002_BigTruck03Alpha_0", "BigTruck03Alpha", 63, 186, -65.1587, -203.138, 212.4373]],
]);

export function fitServiceGlass(id: string, root: Object3D) {
  const fit = panes.get(id);
  if (!fit) return;
  const [name, material, vertices, indices, x0, yMid, zLast] = fit;
  const mesh = root.getObjectByName(name);
  if (!(mesh instanceof Mesh)) return;
  const { geometry: g, material: source } = mesh;
  const pos = g.attributes.position, index = g.index;
  if (!(source instanceof MeshStandardMaterial) || source.name !== material ||
      !source.map || source.alphaTest !== .5 || source.transparent || source.emissiveMap ||
      g.groups.length || pos?.count !== vertices || index?.count !== indices ||
      !(Math.abs(pos.getX(index.getX(0)) - x0) < .001 &&
        Math.abs(pos.getY(index.getX(indices / 2)) - yMid) < .001 &&
        Math.abs(pos.getZ(index.getX(indices - 1)) - zLast) < .001)) return;

  const glass = new MeshPhysicalMaterial({
    name: material, transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
  });
  glass.userData.cabinWindow = true;
  applyWindowTone([glass], DEFAULT_WINDOW_TONE);
  mesh.material = glass;
  return () => {
    if (mesh.material === glass) mesh.material = source;
    glass.dispose();
  };
}
