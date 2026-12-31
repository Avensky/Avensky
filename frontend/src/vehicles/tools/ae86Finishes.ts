import { LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, type MeshStandardMaterial, type Texture } from "three";

const mesa = "review-trueno-ae86-project-d";
const pandem = "review-trueno-ae86-pandem-v1";
const trueno = "review-trueno-ae86-1985";

// Each installed part owns its sampler settings. Keep the GLB's decoded
// pixels, UV transform and color space, including the normal map's handedness.
function angledDetail(owner: MeshStandardMaterial, map: Texture | null) {
  if (!map || map.anisotropy >= 8 || !map.generateMipmaps ||
      map.minFilter !== LinearMipmapLinearFilter || map.magFilter !== LinearFilter) return map;
  const detail = map.clone();
  detail.anisotropy = 8;
  function release() {
    owner.removeEventListener("dispose", release);
    detail.dispose();
  }
  owner.addEventListener("dispose", release);
  return detail;
}

function solid(part: MeshStandardMaterial) {
  part.transparent = false;
  part.depthWrite = true;
  part.opacity = 1;
  part.alphaTest = 0;
}

// Both exports set specular color to twice white. Mesa's zero roughness
// also hides the weave and reflector detail under garage lights.
function finish(part: MeshStandardMaterial, roughness: number, metalness: number) {
  part.roughness = roughness;
  part.metalness = metalness;
  if (part instanceof MeshPhysicalMaterial) {
    const specular = part.specularColor;
    specular.setRGB(Math.min(specular.r, 1), Math.min(specular.g, 1), Math.min(specular.b, 1));
    part.specularIntensity = Math.min(1, part.specularIntensity);
  }
}

/** One owned material per fitted donor slot. The hero's paint has a different
 * unwrap, so only its finish transfers. The caller disposes the returned material. */
export function ae86PartFinish(source: MeshStandardMaterial, donorId: string, paint?: MeshStandardMaterial) {
  const part = source.clone();
  const name = source.name;
  const sharedShell = donorId === pandem || donorId === trueno;
  if ((sharedShell && name === "AE86:MI_1163010001_002") ||
      (donorId === mesa && name === "sprinter:MAT__AE86_Carpaint_004")) {
    // Mesa stores the black lower stripe and the light upper panel in
    // the same diffuse image. Its alpha is surface data on a solid shell.
    solid(part);
    if (paint) part.color.copy(paint.color);
    finish(part, paint?.roughness ?? .31, paint?.metalness ?? .27);
    if (part instanceof MeshPhysicalMaterial && paint instanceof MeshPhysicalMaterial) {
      part.clearcoat = paint.clearcoat;
      part.clearcoatRoughness = paint.clearcoatRoughness;
    }
  } else if (donorId === mesa && name === "sprinter:MAT_AE86_TRUENO_Carbon1") {
    // The fitted hood spans 31.5 by 30.6 UV tiles of 128px twill and 256px normals.
    // Lift the nearly black (8–30 sRGB) fibers under a smooth resin layer.
    const image = part.map?.image as { width: number; height: number } | undefined;
    if (image?.width === 128 && image.height === 128) part.color.multiplyScalar(3.2);
    part.map = angledDetail(part, part.map);
    part.normalMap = angledDetail(part, part.normalMap);
    part.normalScale.multiplyScalar(.34);
    finish(part, .35, .12);
    if (part instanceof MeshPhysicalMaterial) {
      part.clearcoat = .48;
      part.clearcoatRoughness = .24;
    }
  } else if (sharedShell && name === "AE86:MI_Decals_Paint1") {
    // The stock wing and lip are satin graphite, independent of body paint.
    finish(part, source.roughness, source.metalness);
  } else if (sharedShell && name === "AE86:MI_Exhaust1") {
    // This atlas also supplies the wing brackets, fasteners and rubber trim.
    solid(part);
    finish(part, .46, .36);
  } else if (donorId === mesa && name === "sprinter:MAT_Details_MAT_016") {
    finish(part, .48, .18);
  } else if ((donorId === mesa && name === "sprinter:MAT_Lights_093") ||
             (sharedShell && name === "AE86:MI_Light1")) {
    solid(part);
    finish(part, .26, .52);
    part.map = angledDetail(part, part.map);
  } else if ((donorId === mesa && (name === "yellow" || name === "orange_glass")) ||
             (sharedShell && name === "AE86:MI_Glass_Light1")) {
    // Preserve the fog lamp's original dye and let the mapped cup show through.
    if (sharedShell && !part.map && part.color.getHex() === 0) {
      part.color.setHex(0xd8e5ed);
      part.opacity = .16;
    }
    part.transparent = true;
    part.depthWrite = false;
    part.forceSinglePass = true;
    finish(part, .16, 0);
  }
  return part;
}
