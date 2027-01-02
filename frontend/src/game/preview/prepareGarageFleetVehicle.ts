import { fitBrzFuelDoor } from "../../vehicles/tools/brzFuelDoor.ts";
import {garageSurfaces} from "../../vehicles/tools/garageSurfaces.ts";
import {DEFAULT_WINDOW_TONE,WINDOW_TONES,type WindowTone} from "./windowTones.ts";
import { CARBON, installWeave } from "../../vehicles/cosmetics/carbonWeave.ts";
import { ae86LensMaterial } from "../../vehicles/tools/ae86Lamps.ts";
import { Color, DoubleSide, Material, Mesh, MeshStandardMaterial, type Group } from "three";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { applyPaintFinish, setVeyrite, veyriteSkin } from "./garageVehiclePaint";
import { garagePaintedFinish } from "./garagePaintedFinish";
import { prepareGaragePointLights } from "./garagePointLights";
import { brzFleetWindowGroups } from "./brzFleetWindowGroups";
import { prepareGarageMirrorTrim } from "./garageMirrors";

function fleetGlass(tone: WindowTone): MeshStandardMaterial["onBeforeCompile"] {
  return shader => {
  shader.uniforms.garagePaneColor = {value:new Color(WINDOW_TONES[tone].color)};
  shader.uniforms.garagePaneAlpha = {value:WINDOW_TONES[tone].opacity};
  shader.fragmentShader = "uniform vec3 garagePaneColor; uniform float garagePaneAlpha;\n" + shader.fragmentShader;
  // Older fleet GLBs export opaque glass. Their window tint is baked into
  // vertex RGB, alongside brighter red/clear lamp covers in the same draw.
  // Correct only the dark glazing, keeping those lamps and shared geometry.
  shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `
    #include <color_fragment>
    float garageWindow = 1.0;
    #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
      garageWindow = 1.0 - step(.13, max(max(vColor.r, vColor.g), vColor.b));
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, garagePaneColor, garageWindow);
    diffuseColor.a = mix(diffuseColor.a, garagePaneAlpha, garageWindow);
  `).replace("#include <emissivemap_fragment>", `
    #include <emissivemap_fragment>
    totalEmissiveRadiance += diffuseColor.rgb * vec3(.31, .28, .24) * (1.0 - garageWindow);
  `);
  };
}

/** Fleet geometry/textures remain shared. The garage owns only its cloned
 * materials, so previewing a finish cannot recolor traffic or another car. */
export function prepareGarageFleetVehicle(source: Group, model?: string, tone: WindowTone = DEFAULT_WINDOW_TONE) {
  const garageFleetGlass = fleetGlass(tone);
  const root = source.clone(true);
  if (model === "brz") fitBrzFuelDoor(root);
  let lens: MeshStandardMaterial | undefined;
  let panes: MeshStandardMaterial | undefined;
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
        if(model && (glass || material.name==="trim"))
          garageSurfaces(material,model,glass?"glass":"trim");
        if (!glass && model && node.name === "trim" && material.name === "trim")
          prepareGarageMirrorTrim(node.geometry, model, material);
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
    if (model === "brz" && node.name === "trim" && !Array.isArray(node.material)) {
      const grouped = brzFleetWindowGroups(node.geometry);
      if (grouped) {
        // Each side and rear pane has an inner and outer skin. Together
        // their alpha matches the cabin tint in garageFleetGlass.
        panes ??= new MeshStandardMaterial({
          color: new Color(WINDOW_TONES[tone].color), roughness: .2, metalness: 0,
          transparent: true, opacity: 1-Math.sqrt(1-WINDOW_TONES[tone].opacity), side: DoubleSide, depthWrite: false,
        });
        panes.forceSinglePass = true;
        node.geometry = grouped;
        node.material = [node.material, panes];
      }
    }
    if (node.geometry.userData.ae86LensGroup && !Array.isArray(node.material)) {
      lens ??= ae86LensMaterial();
      node.material = [node.material, lens];
    }
  });
  prepareGaragePointLights(root);
  const weave = {value:false};
  for (const {material} of finishes) installWeave(material,weave);
  return {
    root,
    paint(appearance: HeroAppearance) {
      weave.value = appearance.body?.toLowerCase() === CARBON;
      const skin = veyriteSkin(appearance);
      for (const { material, factory } of finishes) {
        if (/^#[0-9a-f]{6}$/i.test(appearance.body)) material.color.set(appearance.body);
        else material.color.copy(factory);
        applyPaintFinish(material, .45, appearance.finish, appearance.metallic);
        setVeyrite(material, skin);
      }
    },
    dispose() { panes?.dispose(); lens?.dispose(); for (const variants of materials.values()) for (const material of variants.values()) material.dispose(); },
  };
}
