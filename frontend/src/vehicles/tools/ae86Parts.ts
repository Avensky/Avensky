import { Group, Mesh, MeshStandardMaterial, type BufferGeometry, type Object3D } from "three";
import type { HeroAppearance } from "../cosmetics/heroLoadouts.ts";
import type { Ae86Slot } from "../cosmetics/ae86Parts.ts";
import { ae86PartFinish } from "./ae86Finishes.ts";
import { setVeyrite, shadeVeyrite, veyriteSkin } from "../../game/preview/garageVehiclePaint.ts";
import { ae86PartNodes, ae86Surfaces, fitAe86Surface } from "./ae86PartGeometry.ts";

export { ae86PartNodes };
const sources = {pandem:"review-trueno-ae86-pandem-v1", mesa:"review-trueno-ae86-project-d"};
type Donor = keyof typeof sources;
type Donors = Partial<Record<Donor, Object3D>>;

/** Attach root beside the stock AE86 body. Both packs are independently
 * optional. The hero keeps its original driver, door, wheels and pop-ups. */
export function assembleAe86Parts(donors: Donors) {
  const root = new Group();
  const groups = { wing:new Group(), hood:new Group(), fogs:new Group(), arches:new Group(), skirts:new Group() };
  const installed = new Map<Ae86Slot, Donor>();
  const surfaces: Mesh<BufferGeometry,MeshStandardMaterial>[] = [];
  const paintable: { slot: Ae86Slot; material: MeshStandardMaterial; original: MeshStandardMaterial["color"] }[] = [];
  let reflector: MeshStandardMaterial | undefined;
  let glass: MeshStandardMaterial | undefined;
  function dispose() {
    for (const m of surfaces.splice(0)) {
      m.geometry.dispose();
      m.material.dispose();
    }
    root.clear();
  }
  function addDonor(donor: Donor, scene: Object3D) {
    scene.updateMatrixWorld(true);
    const byId = new Map<string, Mesh>();
    scene.traverse(m => {
      if (!(m instanceof Mesh) || !(m.material instanceof MeshStandardMaterial)) return;
      const node = m.userData.avenlab?.id ?? m.parent?.userData.avenlab?.id;
      byId.set(node + "/" + m.material.userData.avenlab?.id, m);
    });
    for (const part of ae86Surfaces) {
      if (!(part.slot in ae86PartNodes[donor])) continue;
      const id = "node_" + String(part.node).padStart(5,"0") + "/material_" + part.material;
      const source = byId.get(id);
      if (!source || !(source.material instanceof MeshStandardMaterial)) throw Error("Missing AE86 " + part.slot);
      const geometry = fitAe86Surface(source, part);
      const material = ae86PartFinish(source.material, sources[donor]);
      if (part.slot === "fogs") {
        if (part.material === 6) reflector = material;
        if (part.material === 15) glass = material;
      }
      // Slot 7 is the painted arch and skirt shell. The hood is carbon.
      if (part.material === 7) material.onBeforeCompile = shader => shadeVeyrite(shader);
      const m = new Mesh(geometry,material);
      m.name = "ae86-" + part.slot + "-" + part.node + "-" + part.material;
      m.castShadow = !material.transparent;
      m.receiveShadow = true;
      surfaces.push(m);
      const group = groups[part.slot];
      if (!installed.has(part.slot)) {
        group.name = "ae86-" + part.slot;
        group.visible = false;
        root.add(group);
        installed.set(part.slot,donor);
      }
      group.add(m);
      if (part.material === 7 || (part.slot === "wing" && part.material === 12))
        paintable.push({slot:part.slot,material,original:material.color.clone()});
    }
  }
  try {
    if (donors.pandem) addDonor("pandem", donors.pandem);
    if (donors.mesa) addDonor("mesa", donors.mesa);
  } catch (error) {
    dispose();
    throw error;
  }
  const setFogPower = reflector && glass ? mesaFogPower(reflector, glass) : undefined;
  function choose(style: Partial<HeroAppearance>, damage = 0, paint?: MeshStandardMaterial) {
    const parts = style.ae86_parts;
    const skin = veyriteSkin(style);
    for (const [slot, donor] of installed) {
      groups[slot].visible = parts?.[slot] === donor &&
        !(slot === "hood" && (damage >> 12 & 3) === 3) &&
        !(slot === "fogs" && (damage >> 4 & 3) === 3);
    }
    if (!groups.fogs.visible) setFogPower?.(false);
    for (const {slot,material,original} of paintable) {
      const wing = slot === "wing";
      if (!wing) setVeyrite(material,skin);
      const color = wing ? style.spoilerColor : style.body;
      if (color && /^#[0-9a-f]{6}$/i.test(color)) material.color.set(color);
      else material.color.copy(!wing && paint ? paint.color : original);
      if (!wing && paint) {
        material.metalness = paint.metalness;
        material.roughness = paint.roughness;
      }
    }
  }
  return {root,wing:groups.wing,hood:groups.hood,choose,setFogPower,dispose};
}

// Only the isolated cup and glass receive power. Keep the reflector pattern,
// tinted glass and mounting hardware intact, with no extra light or draw.
function mesaFogPower(cup: MeshStandardMaterial, glass: MeshStandardMaterial) {
  cup.emissiveMap = cup.map;
  cup.emissive.setHex(0xffda72);
  glass.emissive.setHex(0xffc438);
  cup.emissiveIntensity = glass.emissiveIntensity = 0;
  return (powered: boolean) => {
    cup.emissiveIntensity = powered ? 3.2 : 0;
    glass.emissiveIntensity = powered ? .38 : 0;
  };
}
