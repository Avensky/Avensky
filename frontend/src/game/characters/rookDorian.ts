import { Bone, Box3, Color, Matrix4, Mesh, MeshStandardMaterial, SkinnedMesh, Vector3, type Object3D } from "three";
import type { CharacterLook } from "./characterCatalog";
import { AUTHORED_IRIS_TINT_GLSL, NATIVE_IRIS_REFERENCE, authoredEye, createAuthoredEyeSelection, registerAuthoredEyes } from "./authoredEyes";
import { resolveEyeAppearance } from "./eyeAppearance";
import { VESPER_IRIS_GLSL } from "./irisPigment";
import { publishNativeIrisImage } from "./nativeEyePreviewStore";
import { rookDorianRoot, type RookFaceFit } from "./driverFaceRig";
import { applySkinTone } from "./skinPigments";
export { rookDorianEnabled } from "./rookVisualState";
export { rookDorianRoot, type RookFaceFit } from "./driverFaceRig";

export const ROOK_STARTER_PIECES = ["shirt", "pants", "belt", "shoes"] as const;
export type RookStarterPiece = typeof ROOK_STARTER_PIECES[number];
// sRGB equivalents of the authored material tint. Each starter piece currently
// has one dyeable material; separate accent controls would have no visible effect.
const starterColors: Record<RookStarterPiece, string> = { shirt: "#525b63", pants: "#505967", belt: "#69482f", shoes: "#2c2824" };
const coverage = ["shirt", "pants", "shoes"];
const requiredBones = ["pelvis", "spine_02", "head", ...["l", "r"].flatMap(side =>
  ["upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball"].map(joint => `${joint}_${side}`))];
const checked = new WeakMap<Object3D, boolean>();

function tag(part: Object3D, key: string): unknown {
  return part.userData[key] ?? (part.parent ? tag(part.parent, key) : undefined);
}

/** A decodable donor, garment or truncated body is not a complete Rook actor. */
export function isCompleteRookDorian(scene: Object3D): boolean {
  const prior = checked.get(scene);
  if (prior !== undefined) return prior;
  const root = rookDorianRoot(scene);
  const fit = root?.userData.faceFit as RookFaceFit | undefined;
  const pieces = new Set<string>(), bodies = new Set<string>(), roles = new Set<string>(), bones = new Set<string>();
  let blink = false, smile = false;
  root?.traverse(part => {
    if (part instanceof Bone) bones.add(part.name);
    if (!(part instanceof SkinnedMesh) || !part.geometry.getAttribute("position")?.count
      || !part.geometry.getAttribute("skinIndex") || !part.geometry.getAttribute("skinWeight") || !part.skeleton.bones.length) return;
    const piece = tag(part, "clothingPiece");
    if (typeof piece === "string") pieces.add(piece);
    if (tag(part, "bodyPart") === true) bodies.add(String(tag(part, "coverageGroup") ?? "visible"));
    for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
      if (typeof material.userData.appearanceRole === "string") roles.add(material.userData.appearanceRole);
    }
    blink ||= part.morphTargetDictionary?.eyeBlinkLeft !== undefined && part.morphTargetDictionary?.eyeBlinkRight !== undefined;
    smile ||= part.morphTargetDictionary?.mouthSmileLeft !== undefined && part.morphTargetDictionary?.mouthSmileRight !== undefined;
  });
  const valid = Boolean(root && root.userData.characterId === "jules-okafor" && root.userData.characterFamily === "dorian"
    && root.userData.fullBody === true && root.userData.wardrobeBundle === "rook-starter-v1"
    && fit && [fit.x, fit.y, fit.z, fit.radius, fit.lip].every(Number.isFinite) && fit.x > 0 && fit.radius > 0
    && ROOK_STARTER_PIECES.every(piece => pieces.has(piece)) && ["visible", ...coverage].every(piece => bodies.has(piece))
    && ["skin", "hair", "iris", "teeth"].every(role => roles.has(role)) && requiredBones.every(bone => bones.has(bone)) && blink && smile);
  checked.set(scene, valid);
  return valid;
}

export function acceptsRookModel(url: string, scene: Object3D) {
  return /\/rook-dorian\.v\d+\.glb(?:[?#]|$)/.test(url) || rookDorianRoot(scene) ? isCompleteRookDorian(scene) : true;
}

function rookStarterDye(look: CharacterLook, piece: RookStarterPiece) {
  const colors = look.appearance.item_colors;
  return colors?.[`${look.outfit.id}:${piece}`]?.color
    ?? (piece === "shirt" ? colors?.[`${look.outfit.id}:coat`]?.color : undefined)
    ?? (piece === "shirt" && (look.appearance.color !== "original" || look.outfit.id === "race-crew") ? look.fabric : undefined)
    ?? (piece === "belt" ? look.appearance.accent : undefined);
}

export function rookStarterColor(look: CharacterLook, piece: RookStarterPiece) {
  return rookStarterDye(look, piece) ?? starterColors[piece];
}

/** Snapshot authored anchors before the runtime starts posing the skeleton. */
export function prepareRookDorian(root: Object3D) {
  const native = rookDorianRoot(root);
  if (!native) return undefined;
  root.updateMatrixWorld(true);
  const fit = native.userData.faceFit as RookFaceFit | undefined;
  if (fit && [fit.x, fit.y, fit.z, fit.radius, fit.lip].every(Number.isFinite)) {
    const toRoot = new Matrix4().copy(root.matrixWorld).invert().multiply(native.matrixWorld);
    const eye = new Vector3(fit.x, fit.y, fit.z).applyMatrix4(toRoot);
    const mouth = new Vector3(0, fit.lip, fit.z).applyMatrix4(toRoot);
    root.userData.rookFaceFit = { x: Math.abs(eye.x), y: eye.y, z: eye.z, radius: fit.radius, lip: mouth.y } satisfies RookFaceFit;
  }
  // All original body faces remain in the asset. Only the fitted bundle's
  // covered partitions are hidden; no destructive geometry masking is needed.
  native.traverse(part => {
    if (part.userData.bodyPart) part.visible = !coverage.includes(String(part.userData.coverageGroup));
    if (ROOK_STARTER_PIECES.includes(part.userData.clothingPiece)) part.visible = true;
  });
  return native;
}

/** Separate native iris pigment from the sclera without changing the source texture. */
export function prepareRookIrisColors(root: Object3D) {
  const dyes: { color: Color; reference: Color; strength: { value: number }; neutral: { value: number } }[] = [];
  const vesperPattern = { value: 0 };
  const prepared = new Set<MeshStandardMaterial>();
  const originalMaps = new Map<MeshStandardMaterial, MeshStandardMaterial["map"]>();
  root.traverse(part => {
    if (!(part instanceof Mesh)) return;
    for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
      if (!(material instanceof MeshStandardMaterial) || material.userData.appearanceRole !== "iris" || prepared.has(material)) continue;
      prepared.add(material);
      originalMaps.set(material, material.map);
      publishNativeIrisImage(material.map?.image);
      const position = part.geometry.getAttribute("position");
      if (!position) continue;
      // GLTFLoader expands geometry.boundingBox for every eye-look morph.
      // The pigment is sampled in the undeformed bind POSITION space, so a
      // morph-expanded front cutoff can sit entirely outside that surface.
      const bounds = new Box3(), vertex = new Vector3();
      for (let i = 0; i < position.count; i++) bounds.expandByPoint(vertex.fromBufferAttribute(position, i));
      // Both eyes share a mesh in the authored bind space. The exported eye
      // bones supply the separation, while the mesh bounds locate its surface.
      const fit = root.userData.rookFaceFit as RookFaceFit | undefined;
      const eyeY = (bounds.min.y + bounds.max.y) / 2;
      const eyeX = fit?.x ?? .02796109;
      const color = new Color(), strength = { value: 0 }, neutral = { value: 0 };
      const reference = new Color(NATIVE_IRIS_REFERENCE);
      dyes.push({ color, reference, strength, neutral });
      material.customProgramCacheKey = () => "rook-dorian-iris-v4";
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, { vesperPattern, rookIrisColor: { value: color }, rookIrisReference: { value: reference }, rookIrisStrength: strength, rookIrisNeutral: neutral });
        shader.vertexShader = "varying vec3 vRookEyeBind;\n" + shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\nvRookEyeBind = position;");
        shader.fragmentShader = "varying vec3 vRookEyeBind;\nuniform vec3 rookIrisColor, rookIrisReference;\nuniform float rookIrisStrength, rookIrisNeutral, vesperPattern;\n" + AUTHORED_IRIS_TINT_GLSL + VESPER_IRIS_GLSL
          + shader.fragmentShader.replace("#include <map_fragment>", `
            #include <map_fragment>
            vec2 eye = vec2(abs(vRookEyeBind.x) - ${eyeX.toFixed(8)}, vRookEyeBind.y - ${eyeY.toFixed(8)}) / ${(fit?.radius ?? .0066).toFixed(8)};
            float radial = length(eye);
            float irisMask = (1.0 - smoothstep(0.90, 1.08, radial)) * step(${(bounds.max.z - .004).toFixed(8)}, vRookEyeBind.z);
            vec3 pigment = tintIrisPigment(diffuseColor.rgb, rookIrisColor, rookIrisReference, rookIrisNeutral);
            diffuseColor.rgb = mix(diffuseColor.rgb, pigment, irisMask * rookIrisStrength);
            #ifdef USE_MAP
              if (vesperPattern > 0.0) {
                // Both eyes use the same full-eyeball UV chart. Its native iris
                // center is slightly offset from the socket's bind-space center.
                vec2 donorEye = (vMapUv - vec2(0.5)) * vec2(sign(vRookEyeBind.x), -1.0) / 0.203;
                float donorMask = 1.0 - smoothstep(0.95, 1.06, length(donorEye));
                diffuseColor.rgb = mix(diffuseColor.rgb, vesperIris(donorEye, rookIrisColor), donorMask);
              }
            #endif
          `);
      };
    }
  });
  const selection = createAuthoredEyeSelection((texture, look) => {
    // This rig was authored against these full eyeball maps. Reuse its exact UVs,
    // including the artist's pupil, limbal ring, veins and sclera detail.
    vesperPattern.value = 0;
    for (const material of prepared) material.map = texture;
    const eyes = resolveEyeAppearance(look.appearance);
    for (const dye of dyes) {
      dye.color.set(look.iris);
      dye.reference.set(authoredEye(eyes.type)?.color ?? NATIVE_IRIS_REFERENCE);
      dye.neutral.value = 1;
      dye.strength.value = eyes.color === "original" ? 0 : 1;
    }
  }, look => {
    const eyes = resolveEyeAppearance(look.appearance);
    vesperPattern.value = eyes.type === "vesper-native" ? 1 : 0;
    for (const [material, map] of originalMaps) material.map = map;
    for (const dye of dyes) {
      dye.color.set(look.iris);
      dye.reference.set(NATIVE_IRIS_REFERENCE);
      dye.neutral.value = 0;
      dye.strength.value = eyes.color === "original" || vesperPattern.value ? 0 : 1;
    }
  }, undefined, () => {
    // A missing variant must not masquerade as the selected eyes. The UI reports
    // that failure while the actor safely returns to its untouched native PNG.
    for (const [material, map] of originalMaps) material.map = map;
    vesperPattern.value = 0;
    for (const dye of dyes) dye.strength.value = 0;
  }, true);
  registerAuthoredEyes(prepared, selection);
  return selection;
}

/** Keep authored maps/PBR values; only selected appearance channels alter pigment. */
export function applyRookDorianColors(palette: Iterable<[MeshStandardMaterial, MeshStandardMaterial]>, look: CharacterLook) {
  for (const [source, material] of palette) {
    material.color.copy(source.color);
    const role = source.userData.appearanceRole;
    if (role === "skin" && look.appearance.skin !== "original"
      && !applySkinTone(material.color, look.appearance.skin, source.color, "rook")) material.color.set(look.skin);
    if (role === "hair") {
      const brows = source.name === "Rook_Brows";
      const color = brows && look.brow ? look.brow
        : look.appearance.hair_color !== "original" || look.appearance.hair_palette?.base ? look.hair : undefined;
      if (color) material.color.set(color);
    }
    if (ROOK_STARTER_PIECES.includes(role)) {
      const dye = rookStarterDye(look, role as RookStarterPiece);
      if (dye) material.color.set(dye);
    }
  }
}
