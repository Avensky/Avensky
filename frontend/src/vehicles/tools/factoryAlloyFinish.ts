import { Mesh, MeshStandardMaterial, type Object3D } from "three";
import { finishRegisteredAlloy } from "./fleetFinish.ts";

// Exact material slots from the installed exports. Mixed wheel/tyre atlases,
// spare wheels, hub badges and brake hardware are deliberately not registered.
// The BRZ and A80 have their own topology-aware preparation.
const spin = /^SPIN_([FR][LR])(?:_|$)/i;
const slots: Record<string, { names: readonly string[]; part?: RegExp }> = {
  supra: { names: ["rim_Mat"] },
  ae86: { names: ["RimMaterial.002"], part: /^Wheel_([FR][LR])(?:_|$)/i },
  camaro: { names: ["wheel.001"], part: /^([FR][LR])_RIM(?:_|$)/i },
  mini: { names: ["Rim", "Rim_Face"], part: spin },
  cx30: { names: ["rim", "rim_second"], part: spin },
  sierra: { names: ["BlackPaint"], part: spin },
  landcruiser: { names: ["landcruiser_black_metal", "roof_secondary"], part: spin },
  fortuner: { names: ["fortuner_ext_metg"], part: spin },
  skyline34: { names: ["rim", "riminside",
    "rNissan_SkylineGTRR34F2_1999_Wheel1A_3D_3DWheel1A_Material1.013"], part: spin },
};

/** Apply after existing surface repairs; keep one owned copy per source.
 * Require all four instances for every registered slot; a partial/revised LOD
 * must retain its original finish rather than produce mismatched axles. */
export function prepareRegisteredAlloys(model: string, roots: readonly (Object3D | null)[]) {
  const fit = slots[model];
  if (!fit) return;
  const matches = new Map<string, Mesh[]>();
  const corners = new Map<string, Set<string>>();
  const seen = new Set<Mesh>();
  for (const root of roots) root?.traverse(node => {
    if (!(node instanceof Mesh) || seen.has(node)) return;
    seen.add(node);
    const source = node.material;
    if (!(source instanceof MeshStandardMaterial) || !fit.names.includes(source.name) ||
        source.alphaMap || source.alphaTest || source.emissiveMap) return;
    if (fit.part) {
      let corner: string | undefined;
      for (let part: Object3D | null = node; part && !corner; part = part.parent)
        corner = fit.part.exec(part.name)?.[1]?.toUpperCase();
      if (!corner) return;
      const found = corners.get(source.name) ?? new Set<string>();
      found.add(corner); corners.set(source.name, found);
    }
    const list = matches.get(source.name) ?? [];
    list.push(node); matches.set(source.name, list);
  });
  if (fit.names.some(name => matches.get(name)?.length !== 4 || fit.part && corners.get(name)?.size !== 4)) return;
  const originals = new Map<Mesh, MeshStandardMaterial>();
  const copies = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  for (const list of matches.values()) for (const mesh of list) {
    const source = mesh.material as MeshStandardMaterial;
    let copy = copies.get(source);
    if (!copy) {
      copy = source.clone();
      copy.onBeforeCompile = source.onBeforeCompile;
      const key = source.customProgramCacheKey();
      copy.customProgramCacheKey = () => key;
      // Preserve the existing showroom repair for these two reused paint slots
      // on the road as well. The non-wheel instances never reach this branch.
      if (model === "sierra" && source.name === "BlackPaint") copy.color.set("#626f7d");
      if (model === "landcruiser" && source.name === "roof_secondary") copy.color.set("#8996a4");
      finishRegisteredAlloy(copy);
      copies.set(source, copy);
    }
    originals.set(mesh, source);
    mesh.material = copy;
  }
  return () => {
    for (const [mesh, source] of originals) {
      if (mesh.material === copies.get(source)) mesh.material = source;
    }
    for (const copy of copies.values()) copy.dispose();
    originals.clear(); copies.clear();
  };
}
