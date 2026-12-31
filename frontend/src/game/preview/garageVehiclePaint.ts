import { hasSkylineLivery, skylinePaint } from "./skylinePaint.ts";
import { setCamaroPaintMap } from "./camaroPaint.ts";
import { Color, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D } from "three";
import type { PaintFinish } from "../../vehicles/cosmetics/paintFinishes";

/** The AE86 exports pure-white, fairly polished paint. Under HDR garage lamps
 * it blooms across the hood/roof. Calibrate only the owned showroom paint;
 * keep its metallic reflections, glass, cached asset and driving rig intact. */
export function prepareGarageVehiclePaint(root: Object3D, model: string) {
  if (model !== "ae86") return;
  const seen = new Set<MeshStandardMaterial>();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material)
      ? object.material
      : [object.material]) {
      if (
        !(material instanceof MeshStandardMaterial) ||
        !/^Primary(?:\.\d+)?$/.test(material.name) ||
        seen.has(material)
      )
        continue;
      seen.add(material);
      // Leave future colored/custom paint alone. The second call is a no-op.
      if (Math.min(material.color.r, material.color.g, material.color.b) < 0.95)
        continue;
      material.color.multiplyScalar(0.72);
      material.roughness = Math.max(0.42, material.roughness);
    }
  });
}

/** Paint only explicitly identified body materials on instance-owned clones.
 * Texture atlases, glass, lights, trim and cached GLBs are never recolored. */
export function applyShowroomPaint(root: Object3D, model: string, finish: "factory" | "hot-pink" | "pastel-pink", overrideColor?: string) {
  const allowed=vehicleBodyMaterialNames[model]; if(!allowed) return;
  const seen=new Set<MeshStandardMaterial>();
  root.traverse(object => {
    if(!(object instanceof Mesh)) return;
    for(const material of Array.isArray(object.material)?object.material:[object.material]) {
      if(!(material instanceof MeshStandardMaterial)||!allowed.test(material.name)||seen.has(material))continue;
      seen.add(material);
      // Three serializes userData when cloning a panel. A Color would turn
      // into an integer and reset would lose the original linear channels.
      if (model === "skyline34") skylinePaint(material, !overrideColor && finish === "factory");
      const original = material.userData.showroomFactoryColor ??= material.color.toArray();
      if (model === "camaro") setCamaroPaintMap(material, Boolean(overrideColor) || finish !== "factory");
      if (!overrideColor && finish === "factory") material.color.fromArray(original);
      else material.color.set(overrideColor || (finish === "hot-pink" ? "#ed258d" : "#ed9dcc"));
    }
  });
}

export function hasVehicleFinish(name: string,model?:string) {
  if(model)return isVehicleBodyMaterial(name,model);
  return /^(Primary(?:\.\d+)?|body|ext(?:\.\d+)?|chassis(?:\.\d+)?|Paint|paint_2|Metal)$|(?:PaintTNR|Paint)_Material1$/.test(name);
}

const vehicleBodyMaterialNames:Record<string,RegExp>={
  charger70:/^Paint$/,enforcer:/^(chassis|livvery)$/,interceptor:/^(Metal|Livery)$/,skyline34:/^rNissan_SkylineGTRR34F2_1999Paint_Material1$/,
  timecar:/^(Time:BTTF_TimeMachine1_1985Paint_Material1|paint_2)$/,ae86:/^Primary(?:\.\d+)?$/,brz:/^body$/,cx30:/^body$/,mini:/^body$/,
  "supra-1998":/^wigeon$/,
  fortuner:/^body$/,landcruiser:/^body$/,sierra:/^body$/,camaro:/^ext(?:\.\d+)?$/,supra:/PaintTNR_Material1$/,
  "hawaii-rescue":/^Hull(?:\.\d+)?$/i,louisiana:/^asb075_louisiana_1949_154$/i,
};

export function isVehicleBodyMaterial(name:string,model:string){return vehicleBodyMaterialNames[model]?.test(name)??false;}

const veyrite = {
  tideglass: { body: "#096d74", shoulder: "#1cb3af", edge: "#adf9d8" },
  nightfall: { body: "#342965", shoulder: "#b52b89", edge: "#ffba59" },
};
export type VeyriteSkin = keyof typeof veyrite;

/** A matching swatch alone is still ordinary paint. Old saves can also
 * retain a skin ID after the player has repainted the body by hand. */
export function veyriteSkin(style?: { skin?: string; body?: string } | null): VeyriteSkin | undefined {
  const skin = style?.skin;
  return (skin === "tideglass" || skin === "nightfall") &&
    style?.body?.toLowerCase() === veyrite[skin].body ? skin : undefined;
}

// Three includes defines in its program key even when a vinyl layer wraps
// onBeforeCompile. Ordinary paints retain the original shader and key.
export function setVeyrite(material: MeshStandardMaterial, skin?: VeyriteSkin) {
  const { defines } = material as MeshStandardMaterial & { defines: Record<string, number | string> };
  const next = skin === "tideglass" ? 1 : skin === "nightfall" ? 2 : undefined;
  if (defines.AV_VEYRITE === next) return;
  if (next) defines.AV_VEYRITE = next;
  else delete defines.AV_VEYRITE;
  material.needsUpdate = true;
}

/** After the Skyline normal repair and all artwork, shift just the body
 * pigment. Preserve neutral atlas shading, alpha and the physical lighting. */
export function shadeVeyrite(shader: Parameters<MeshStandardMaterial["onBeforeCompile"]>[0], deckOnly = false) {
  const code = shader.defines?.AV_VEYRITE;
  if (!code || (deckOnly && !shader.uniforms.avtrunkFrame)) return;
  const palette = code === 1 ? veyrite.tideglass : veyrite.nightfall;
  const rgb = (hex: string) => "vec3(" + new Color(hex).toArray().map(c => c.toFixed(8)).join(",") + ")";
  shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
    #include <normal_fragment_maps>
    {
      const vec3 pigment = ${rgb(palette.body)};
      float shade = dot(diffuseColor.rgb, pigment) / dot(pigment, pigment);
      vec3 delta = diffuseColor.rgb - shade * pigment;
      if (${deckOnly ? "avPanelSide < -.5 && " : ""}shade > .015 && dot(delta,delta) < .0000003 * shade * shade) {
        vec3 viewDir = isOrthographic ? vec3(0.,0.,1.) : normalize(vViewPosition);
        float tilt = 1. - clamp(dot(normal,viewDir),0.,1.);
        vec3 pearl = mix(pigment, ${rgb(palette.shoulder)}, .76 * smoothstep(.05,.66,tilt));
        diffuseColor.rgb = shade * mix(pearl, ${rgb(palette.edge)}, .86 * smoothstep(.58,.99,tilt));
      }
    }`);
}

/** The full models, portrait bake and instanced fleet share this response. */
export function applyPaintFinish(material: MeshStandardMaterial, softness: number, finish: PaintFinish, metallic: number) {
  const amount=Math.max(0,Math.min(1,softness));
  const metal=Math.max(0,Math.min(1,metallic));
  if(typeof material.userData.showroomFactoryRoughness!=="number")material.userData.showroomFactoryRoughness=material.roughness;
  const authored = material.userData.showroomFactoryRoughness as number;
  const roughness: Record<PaintFinish, number> = {
    factory: Math.max(authored, .24), gloss: .28, satin: Math.max(.44, .2 + amount * .45),
    matte: .82, "high-gloss": .18, metallic: .34,
  };
  material.roughness=roughness[finish];
  material.metalness=finish === "metallic" ? .28 + metal * .62 : finish === "matte" ? metal * .38 : metal * .82;
  if(material instanceof MeshPhysicalMaterial) {
    material.specularColor.setRGB(Math.min(1,material.specularColor.r),Math.min(1,material.specularColor.g),Math.min(1,material.specularColor.b));
    material.specularIntensity=Math.min(1,material.specularIntensity);
    if(typeof material.userData.showroomFactoryClearcoatRoughness!=="number") material.userData.showroomFactoryClearcoatRoughness=material.clearcoatRoughness;
    material.clearcoat=finish === "matte" ? 0 : finish === "high-gloss" ? .32 : .05 + metal * .13;
    material.clearcoatRoughness=finish === "factory" ? Math.max(material.userData.showroomFactoryClearcoatRoughness as number,.24) : material.roughness;
  }
}

export function applyShowroomHighlights(root: Object3D, softness: number, finish: PaintFinish = "satin", metallic = .42, model?:string) {
  const seen=new Set<MeshStandardMaterial>();
  root.traverse(object => {
    if(!(object instanceof Mesh))return;
    for(const material of Array.isArray(object.material)?object.material:[object.material]) {
      if(!(material instanceof MeshStandardMaterial)||seen.has(material)||
          !(model?isVehicleBodyMaterial(material.name,model):hasVehicleFinish(material.name)))continue;
      seen.add(material);
      // The CX-30 export marks even opaque body panels as fully transmissive.
      // Restrict the correction to the owned paint slot, leaving glass alone.
      if (model === "cx30" && material instanceof MeshPhysicalMaterial && material.transmission > 0) {
        material.transmission = 0;
        material.needsUpdate = true;
      }
      // Stock loadouts resolve to gloss. Keep the silver livery's broader
      // reflections without changing repaints or high-gloss finishes.
      const stockSilver = model === "skyline34" && finish === "gloss" && hasSkylineLivery(material);
      applyPaintFinish(material, softness, stockSilver ? "factory" : finish, metallic);
    }
  });
}
