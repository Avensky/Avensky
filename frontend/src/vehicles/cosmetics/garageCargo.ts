import { colors, mounts, stockBottle } from "../nitrousInventory.ts";
import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Scene-space metres from scripts/garage-fittings.mjs. Each row is one edge
// of both feet on BODY_CHASSIS. Keep the slope across X as well as Z.
export const BRZ_CARGO = {
  z: -1.77, floor: .46, plate: .014,
  xs: [-.135, -.111, .073, .097], halfDepth: .018,
  heights: [
    [.336744083, .336777296, .337031929, .337065142],
    [.322279059, .322312272, .322566905, .322600118],
  ],
  // Center the unequal end caps, resting both straps on the plate.
  bottleX: .001, bottleY: .541,
} as const;

export function bottleProp(style = stockBottle) {
  const xyz: number[] = [], rgb: number[] = [], triangles: number[] = [];
  const sides = 16;
  const blue = new Color(colors[style.color]), metal = new Color(style.mount === "Graphite" ? 0xb5bbc2 : mounts[style.mount]);
  const rubber = new Color(0x232832), gold = new Color(0xbb884c);
  function ring(x: number, radius: number, color: Color) {
    const start = xyz.length / 3;
    for (let i = 0; i < sides; i++) {
      const t = i * Math.PI * 2 / sides;
      xyz.push(x, radius * Math.cos(t), radius * Math.sin(t));
      rgb.push(color.r, color.g, color.b);
      if (!start) continue;
      const a = start + i, b = start + (i + 1) % sides;
      triangles.push(a - sides, b - sides, a, b - sides, b, a);
    }
  }
  for (const [x, r, finish] of [
    [-.228,.001,blue],[-.227,.049,blue],[-.219,.068,blue],[-.202,.075,blue],
    [-.135,.075,blue],[-.134,.08,rubber],[-.131,.081,metal],[-.115,.081,metal],
    [-.112,.08,rubber],[-.111,.075,blue],[.073,.075,blue],[.074,.08,rubber],
    [.077,.081,metal],[.093,.081,metal],[.096,.08,rubber],[.097,.075,blue],
    [.129,.075,blue],[.153,.069,blue],[.171,.052,blue],[.18,.022,blue],
    [.182,.017,gold],[.21,.017,gold],[.211,.026,metal],[.225,.026,metal],[.226,.001,metal],
  ] as const) ring(x, r, finish);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(rgb, 3));
  geometry.setIndex(triangles);
  // Shorten the cylinder without lifting its straps off the plate.
  if (style.size === "Compact") geometry.scale(.72, 1, 1);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .36 }));
  mesh.name = "Nitrous bottle";
  return mesh;
}

const cargoName = "garage-cargo-blue-bottle";

/** One opaque draw for bottle, tray and feet. No changes to the car's buffers. */
export function brzCargoProp(style = stockBottle) {
  const { z, floor, plate, xs, halfDepth, heights, bottleX, bottleY } = BRZ_CARGO;
  const bottle = bottleProp(style);
  bottle.geometry.translate(bottleX, bottleY, z);
  const blocks = [new BoxGeometry(.466, plate, .174).translate(0, floor - plate / 2, z)];
  for (const i of [0, 2]) {
    const foot = new BoxGeometry(1, 1, 1);
    const p = foot.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const side = i + Number(p.getX(j) > 0), forward = p.getZ(j) > 0 ? 1 : 0;
      p.setXYZ(j, xs[side], p.getY(j) > 0 ? floor - plate : heights[forward][side], z + (forward ? halfDepth : -halfDepth));
    }
    foot.computeVertexNormals();
    blocks.push(foot);
  }
  for (const block of blocks) {
    block.deleteAttribute("uv");
    const colors = new Float32Array(block.attributes.position.count * 3);
    const finish = new Color(mounts[style.mount]);
    for (let i=0; i<colors.length; i+=3) finish.toArray(colors,i);
    block.setAttribute("color", new Float32BufferAttribute(colors, 3));
  }
  const pieces = [bottle.geometry, ...blocks];
  const combined = mergeGeometries(pieces);
  for (const g of pieces) g.dispose();
  if (!combined) {
    bottle.material.dispose();
    throw Error("Incompatible cargo buffers");
  }
  const mesh = new Mesh(combined, bottle.material);
  mesh.name = cargoName;
  return mesh;
}

const mounted = new WeakMap<Object3D, { pivot: Object3D; mesh: ReturnType<typeof brzCargoProp> }>();

/** Both panel controls and the driver's hand animation update the same pivot.
 * Read it directly since releasing the grip can leave the lid open. */
export function syncGarageCargo(root: Object3D) {
  const part = mounted.get(root);
  if (part) part.mesh.visible = Math.abs(part.pivot.rotation.x) > .0005;
}

function hasChassis(node: Object3D) {
  const parts = node.userData.staticVehicleParts;
  return node.name === "BODY_CHASSIS" ||
    (Array.isArray(parts) && parts.some(part => part.name === "BODY_CHASSIS"));
}

/** Install after the workshop builds its hinges and batches the fixed body.
 * The measured frame is the scene itself, above the rotated VEHICLE_ROOT.
 * This also works when an ancestor is scaled to zero during the reveal. */
export function mountGarageCargo(root: Object3D, model: string, id?: string, style = stockBottle): (() => void) | undefined {
  if (model !== "brz" || id !== "blue-bottle" || mounted.has(root)) return;
  const pivot = root.children.find(node => node.name === "garage-pivot-trunk");
  const body = root.children.find(node => node.name === "VEHICLE_ROOT");
  if (!pivot || !body?.children.some(hasChassis) || root.children.some(node => node.name === cargoName)) return;
  const mesh = brzCargoProp(style);
  mounted.set(root, { pivot, mesh });
  syncGarageCargo(root);
  root.add(mesh);
  return () => {
    if (mounted.get(root)?.mesh !== mesh) return;
    mounted.delete(root);
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
  };
}
