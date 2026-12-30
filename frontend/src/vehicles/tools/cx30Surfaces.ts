import {
  BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, type Object3D,
} from "three";
import { applyFleetSurface, sharedFleetRoughness } from "./fleetMaterialLibrary.ts";

// The release has no UVs. Keep the grille and the surrounding cladding in
// one draw. Each repeat represents one cell of the pressed diamond mesh.
let lattice: DataTexture | undefined;
function grilleTexture() {
  if (lattice) return lattice;
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const x = (col + .5) / size, y = (row + .5) / size;
      const edge = Math.min(x, y, 1 - x, 1 - y);
      const ridge = Math.max(0, 1 - edge / .115);
      const facing = Math.min(x, y) < .5 && Math.min(x, y) === edge;
      const shade = Math.round(5 + ridge * (facing ? 246 : 95));
      data.set([shade, shade, shade, 255], (row * size + col) * 4);
    }
  }
  const texture = new DataTexture(data, size, size);
  texture.name = "cx30-diamond-grille";
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return lattice = texture;
}

const projections = new WeakMap<BufferAttribute, BufferAttribute>();
function project(source: BufferGeometry, grille: boolean) {
  const p = source.attributes.position as BufferAttribute;
  let uv = projections.get(p);
  if (!uv) {
    uv = new BufferAttribute(new Float32Array(p.count * 2), 2);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (!grille) {
        // Continuous micrograin across the door seams, bonnet and roof.
        uv.setXY(i, (x + z * .62) / .102, (y - z * .83) / .102);
      } else if (i >= 9222 && i < 11294) {
        uv.setXY(i, x / .035 + y / .019, y / .019 - x / .035);
      } else {
        // A fixed swatch on the ridge leaves the mouldings unpatterned.
        uv.setXY(i, .066, .5);
      }
    }
    projections.set(p, uv);
  }
  const geometry = new BufferGeometry().setIndex(source.index);
  for (const [name, attr] of Object.entries(source.attributes)) geometry.setAttribute(name, attr);
  return geometry.setAttribute("uv", uv);
}

export function fitCx30Surfaces(model: string, root: Object3D, carriers: readonly (Object3D | null)[] = []) {
  if (model !== "cx30") return;
  const body = root.getObjectByName("BODYWORK_MESH"), trim = root.getObjectByName("bottom001");
  if (!(body instanceof Mesh) || !(trim instanceof Mesh) ||
      body.material.name !== "body" || body.geometry.attributes.position?.count !== 40329 ||
      body.geometry.index?.count !== 226536 || trim.material.name !== "black" ||
      trim.geometry.attributes.position?.count !== 16639 ||
      ![80433, 77007].includes(trim.geometry.index?.count) ||
      body.geometry.groups.length || trim.geometry.groups.length ||
      body.geometry.attributes.uv || trim.geometry.attributes.uv) return;

  const restore: (() => void)[] = [];
  const materials = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const fit = (node: Object3D) => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const original = node.material;
    const opaque = original instanceof MeshPhysicalMaterial && original.transmission === 1 &&
      !original.transparent && !original.alphaTest && !/glass/i.test(original.name);
    const lens = /^light_panel_part001_[24]$/.test(node.name);
    const reflector = node.name === "light_panel_part001_1" && original.name === "chrome";
    const wheel = /^Mazda_CX_30_2020_brakedisk_/.test(node.name);
    if (!opaque && node !== trim && node !== body && !lens && !reflector && !wheel && original.name !== "black") return;
    // Black trim shares a material with cabin and lamp parts. Only the
    // exterior mesh has the grille UVs. Keep its finish independent.
    const separate = node === trim || node === body || lens || reflector;
    let material = separate ? undefined : materials.get(original);
    if (!material) {
      material = original.clone();
      if (!separate) materials.set(original, material);
      const owned = material;
      restore.push(() => owned.dispose());
      if (material instanceof MeshPhysicalMaterial) material.transmission = 0;
      if (node === body || node === trim) {
        const source = node.geometry;
        const mapped = project(source, node === trim);
        node.geometry = mapped;
        restore.push(() => { node.geometry = source; mapped.dispose(); });
        if (node === body) {
          material.color.setHex(0x6f101f);
          material.roughness = .25;
          material.metalness = .51;
          material.roughnessMap = sharedFleetRoughness("rubber-micrograin");
          if (material instanceof MeshPhysicalMaterial) {
            material.clearcoat = .26;
            material.clearcoatRoughness = .18;
          }
        } else {
          material.color.setHex(0x434952);
          material.map = grilleTexture();
          material.roughness = .57;
          material.metalness = .18;
        }
      } else if (reflector) {
        material.color.setHex(0x75818c);
        material.metalness = .82;
        material.roughness = .24;
      } else if (lens) {
        const red = material.name === "redglass";
        applyFleetSurface(material, "lamp-clear");
        if (red) material.color.setHex(0xae0715);
        material.opacity = red ? .68 : .13;
        material.transparent = true;
        material.depthWrite = false;
        material.forceSinglePass = true;
      } else if (wheel && material.name === "tire") applyFleetSurface(material, "tire-rubber");
      else if (wheel && material.name === "rim") applyFleetSurface(material, "rim-alloy");
      else if (wheel && material.name === "rim_second") applyFleetSurface(material, "rim-painted");
      else if (material.name === "black") {
        material.color.setHex(0x1b1e22);
        material.roughness = .61;
      }
    }
    node.material = material;
    restore.push(() => { node.material = original; });
  };
  root.traverse(fit);
  for (const carrier of carriers) if (carrier && !root.getObjectById(carrier.id)) carrier.traverse(fit);
  return () => { for (let i = restore.length - 1; i >= 0; i--) restore[i](); };
}
