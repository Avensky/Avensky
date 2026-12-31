import { DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, type Material } from "three";
import { faces } from "./mirrorFits.ts";

// Restrict the finish to dedicated reflecting surfaces. In particular the
// Model 3 uses a mixed mirror slot and is already separated by model3Glazing.
const mirror = /^(?:mirrors?|mirror[ _.-]?(?:face|glass)|(?:side|rearview)[ _.-]?mirror[ _.-]?glass|AE86:MI_Mirror1|b:M_GlassOpaque_Mirror_Max1)$/i;
const silver = /^(?:(?:headlight|headlamp|light|lamp|chrome)[ _.-]reflector(?:[ _.-]normals)?|(?:In|L)_reflector)(?:\.\d+)?$/i;
const civic = /^reflector_(blink|ridges|main|taillights)$/;

export function reflectionRole(id: string, source: Material) {
  if (!(source instanceof MeshStandardMaterial) || source.alphaTest || source.alphaMap ||
      source.emissiveMap || source.userData.cabinWindow || source.vertexColors ||
      (source.emissiveIntensity > 0 && source.emissive.getHex() !== 0)) return;
  if (id === "review-civic-ek9-spoon" && civic.test(source.name))
    return source.name === "reflector_taillights" ? "tail" : "bowl";
  // Let fitVehicleMirrors verify the exact normalized slot and geometry
  // even if a later export happens to strip the original placeholder maps.
  if (mirror.test(source.name) && !source.transparent && source.opacity === 1 &&
      (!source.map || id === "review-wrangler-sport-s-1941-2025") &&
      !faces.get(id)?.some(face => face[4] && face[1] === source.name)) return "mirror";
  if (silver.test(source.name) && (!source.transparent || id === "review-granvia-hybrid")) return "silver";
  if (id === "review-wrangler-rubicon-4xe-2024" && source.name === "reflectors") return "red";
}

// Use the garage capture and the world's existing environment. No render
// target, scene traversal or camera pass is needed while driving.
export function finishReflection(m: MeshStandardMaterial, role: NonNullable<ReturnType<typeof reflectionRole>>) {
  const face = role === "mirror", red = role === "red" || role === "tail";
  if (face || role === "bowl" || role === "tail") {
    // The Civic has flat placeholder maps, including a zero specular mask.
    m.map = m.normalMap = m.roughnessMap = m.metalnessMap = null;
    m.color.set(face ? 0xd7e1eb : red ? 0xb51018 : 0xbac6d1);
    if (m instanceof MeshPhysicalMaterial) {
      m.specularIntensityMap = m.specularColorMap = null;
      m.specularIntensity = 1;
      m.specularColor.set(0xffffff);
      m.transmission = 0;
    }
  }
  m.metalness = face ? .95 : red ? .38 : .82;
  m.roughness = face ? .055 : red ? .23 : .175;
  m.envMapIntensity = face ? 1 : 1.12;
  m.transparent = false;
  m.depthWrite = true;
  m.opacity = 1;
  if (face) {
    // Reflected copies can have the opposite winding. Never let a baked
    // shadow or bump on the original trim hide a dedicated silver face.
    m.side = DoubleSide;
    m.aoMap = m.lightMap = m.bumpMap = null;
    m.userData.mirrorFace = true;
  } else m.userData.opticalInsert = true;
}

// A measured pane gets its own finish, even when its source has a shared
// trim or paint slot. GLTFLoader uses derivative shading without normals.
export function mirrorGlass(name: string, flatShading: boolean) {
  const pane = new MeshStandardMaterial({ name, flatShading });
  finishReflection(pane, "mirror");
  return pane;
}
