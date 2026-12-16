import { ae86LensMaterial } from "../../vehicles/tools/ae86Lamps.ts";
import { Color, DoubleSide, Material, Mesh, MeshStandardMaterial, type Group } from "three";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { applyPaintFinish } from "./garageVehiclePaint";
import { garagePaintedFinish } from "./garagePaintedFinish";
import { prepareGaragePointLights } from "./garagePointLights";

const garageFleetGlass: MeshStandardMaterial["onBeforeCompile"] = shader => {
  // Older fleet GLBs export opaque glass. Their window tint is baked into
  // vertex RGB, alongside brighter red/clear lamp covers in the same draw.
  // Correct only the dark glazing, keeping those lamps and shared geometry.
  shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `
    #include <color_fragment>
    float garageWindow = 1.0;
    #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
      garageWindow = 1.0 - step(.13, max(max(vColor.r, vColor.g), vColor.b));
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.138, .175, .205), garageWindow);
    diffuseColor.a = mix(diffuseColor.a, .24, garageWindow);
  `).replace("#include <emissivemap_fragment>", `
    #include <emissivemap_fragment>
    totalEmissiveRadiance += diffuseColor.rgb * vec3(.31, .28, .24) * (1.0 - garageWindow);
  `);
};

/** Fleet geometry/textures remain shared. The garage owns only its cloned
 * materials, so previewing a finish cannot recolor traffic or another car. */
export function prepareGarageFleetVehicle(source: Group) {
  const root = source.clone(true);
  let lens: MeshStandardMaterial | undefined;
  const materials = new Map<Material, Map<boolean, Material>>();
  const finishes: Array<{ material: MeshStandardMaterial; factory: Color }> = [];
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const own = (sourceMaterial: Material) => {
      const glass = node.name === "glass" || sourceMaterial.name === "glass";
      let variants = materials.get(sourceMaterial);
      if (!variants) { variants = new Map(); materials.set(sourceMaterial, variants); }
      const existing = variants.get(glass);
      if (existing) return existing;
      const material = sourceMaterial.clone();
      if (material instanceof MeshStandardMaterial) {
        material.onBeforeCompile = glass ? garageFleetGlass : garagePaintedFinish;
        if (glass) {
          material.transparent = true;
          material.depthWrite = false;
          material.alphaTest = 0;
          material.side = DoubleSide;
          material.forceSinglePass = true;
        } else if (node.name === "paint" || material.name === "paint")
          finishes.push({ material, factory: material.color.clone() });
      }
      variants.set(glass, material);
      return material;
    };
    node.material = Array.isArray(node.material) ? node.material.map(own) : own(node.material);
    if (node.geometry.userData.ae86LensGroup && !Array.isArray(node.material)) {
      lens ??= ae86LensMaterial();
      node.material = [node.material, lens];
    }
  });
  prepareGaragePointLights(root);
  return {
    root,
    paint(appearance: HeroAppearance) {
      for (const { material, factory } of finishes) {
        if (/^#[0-9a-f]{6}$/i.test(appearance.body)) material.color.set(appearance.body);
        else material.color.copy(factory);
        applyPaintFinish(material, .45, appearance.finish, appearance.metallic);
      }
    },
    dispose() { lens?.dispose(); for (const variants of materials.values()) for (const material of variants.values()) material.dispose(); },
  };
}
