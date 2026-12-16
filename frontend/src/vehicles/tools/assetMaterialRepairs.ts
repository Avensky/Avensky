import dimensions from "../tuning/dimensions.json" with { type: "json" };
import { MeshPhysicalMaterial, MeshStandardMaterial, type BufferGeometry, type Material } from 'three';

// The source shell has no baseColorFactor. Use the garage's 3E6 red for that
// missing finish. The original black Secondary panels supply the lower stripe.
// Call before loadout paint is applied. Never reclassify a player's white paint.
export function prepareAe86StockPaint(material: MeshStandardMaterial) {
  if (material.map || material.vertexColors ||
      !material.color.toArray().every(channel => channel === 1)) return;
  material.color.set("#c22220");
}

// The simplified AE86 merges the rims into "trim" with missing texture
// samples baked as white. Restrict the repair to the two measured hub discs.
// Run once on newly decoded geometry, before the first upload/share.
export function prepareAe86FleetRims(geometry: BufferGeometry) {
  const point = geometry.getAttribute("position"), color = geometry.getAttribute("color");
  if (!point || !color || color.itemSize !== 3 || point.count !== color.count) return;
  const { front, rear } = dimensions.ae86;
  for (let i = 0; i < color.count; i++) {
    if (color.getX(i) !== 1 || color.getY(i) !== 1 || color.getZ(i) !== 1) continue;
    const z = point.getZ(i), axle = z > 0 ? front : rear;
    if (Math.abs(Math.abs(point.getX(i)) - axle.track / 2) > axle.width / 2000 + .02) continue;
    const radius2 = (z - axle.z) ** 2 + (point.getY(i) - .31) ** 2;
    if (radius2 <= .255 ** 2) color.setXYZ(i, .105, .112, .125);
  }
}

/** Repairs operate only on instance-owned material clones. The AE86 export
 * leaves these surfaces at glTF's white/metallic defaults; authored textures
 * and deliberately colored materials must remain intact. */
export function repairAe86Material(material: Material) {
  if (!(material instanceof MeshStandardMaterial) ||
      Math.min(material.color.r,material.color.g,material.color.b)<.95) return;
  const name=material.name.replace(/\.\d+$/,'');
  if (name === "Primary") {
    prepareAe86StockPaint(material);
    return;
  }
  // The shipped wheel is an opaque leather hub and rim exported in BLEND
  // mode, with a single white texel instead of the original wheel texture.
  const image = material.map?.image as { width?: number; height?: number } | undefined;
  if (name === "SteeringWheel" && (!material.map || image?.width === 1 && image?.height === 1)) {
    material.color.set("#292a2d");
    material.roughness = .78;
    material.metalness = 0;
    material.transparent = false;
    material.opacity = 1;
    material.alphaTest = 0;
    material.depthWrite = true;
    material.needsUpdate = true;
    return;
  }
  if (material.map) return;
  const surfaces: Record<string,[string,number,number]> = {
    TireMaterial:['#191b1e',.92,0], RimMaterial:['#858b94',.4,.8],
    'Brake Disc':['#898e94',.48,.8], BrakeCaliper:['#555c65',.5,.45],
    Interior:['#25272c',.9,0], InteriorPlastic:['#202328',.85,0],
    InteriorPlastic2:['#30343a',.85,0], Seatbelt:['#23252a',.95,0],
    Trim2:['#282c32',.8,0],
  };
  const surface=surfaces[name];if(!surface)return;
  material.color.set(surface[0]);material.roughness=surface[1];material.metalness=surface[2];
}

/** Hard star-like glints are sharp HDR reflections, not a particle effect.
 * Supra ships zero roughness and specularColor > 1. Keep the maps and glass,
 * but bound reflected energy and broaden opaque specular highlights. */
export function repairSupraHighlights(material: Material) {
  if (!(material instanceof MeshStandardMaterial)) return;
  const name=material.name.toLowerCase();
  if(/window|glass|mirror|lightg_material/.test(name) && !/^glass_surr(?:\.|$)/.test(name))return;
  // These Forza-style body textures store surface data in alpha. Treating that
  // channel as transparency reveals the exhaust through the painted rear shell.
  // Grille cutouts, badges, lamp lenses and actual windows keep their own alpha.
  if (/(?:paint(?:tnr)?|base|carbon\d*|coloured|speculartintg|tireblur)_material|^glass_surr(?:\.|$)|^rim_mat$/i.test(name)) {
    material.transparent = false;
    material.opacity = 1;
    material.alphaTest = 0;
    material.alphaMap = null;
    material.depthWrite = true;
    if (material instanceof MeshPhysicalMaterial) material.transmission = 0;
  }
  material.roughness=Math.max(material.roughness,.28);
  if(material instanceof MeshPhysicalMaterial) {
    material.specularColor.setRGB(Math.min(1,material.specularColor.r),Math.min(1,material.specularColor.g),Math.min(1,material.specularColor.b));
    material.specularIntensity=Math.min(1,material.specularIntensity);
    material.clearcoatRoughness=Math.max(.25,material.clearcoatRoughness);
  }
}

// The A80 archive has no images and reuses Blender's 0.8 linear grey for 13 slots.
// Supply a workshop approximation only for these unmapped placeholder materials.
const a80Fallback: Record<string, [string, number, number]> = {
  wigeon: ['#c41b24', .26, .30], // Renaissance Red, 3L2 in the archive palette
  plastic: ['#212227', .62, .05],
  Toyota_Supra_Light_2: ['#c2c4c7', .22, .79],
  undercarriage: ['#16171c', .82, .08],
  Toyota_Supra_Badge: ['#dce0e3', .26, .86],
  Toyota_Supra_Engine: ['#585b60', .59, .57],
  Toyota_Supra_Interior: ['#34353b', .78, .04],
  'frontstpd1j.0': ['#a40b1a', .34, .42],
  'wheel.0': ['#222327', .81, .02],
  'wheel.1': ['#bec3c8', .28, .8],
  'wheel.2': ['#818790', .3, .78],
  'wheel.3': ['#50535a', .46, .69],
};

export function repairArchiveSupra(material: Material) {
  if (!(material instanceof MeshStandardMaterial) || material.map || material.vertexColors ||
      !material.color.toArray().every(x => Math.abs(x - .8) < .0001)) return;
  if (!Object.hasOwn(a80Fallback, material.name)) return;
  const [color, roughness, metalness] = a80Fallback[material.name];
  material.color.set(color);
  material.roughness = roughness;
  material.metalness = metalness;
}
