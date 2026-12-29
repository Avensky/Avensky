import { DoubleSide, MeshStandardMaterial, MeshPhysicalMaterial, ShaderChunk, type Material } from "three";

// Only resolve dedicated glass and external reflectors. Treat ambiguous atlases,
// sealed lamps, mirrored body paint and internal chrome cups as review items.
const trim = /housing|case|frame|surround|seal|gasket|wiper|trim|backing|socket|bulb|led|emiss|glow|projector|bezel|chrome|mirror.?cap/i;
const lamp = /(?:head|front|rear|tail|brake|stop)[ _.-]?(?:lamp|light)s?/i;
const external = /retro[ _.-]?reflect|(?:bumper|rear|side|fender|door|wheel)[ _.-]?reflector|reflector[ _.-]?(?:bumper|rear|side|fender|door|wheel)|catadiopt/i;
export const airway = /(?:bonnet|hood)[ _.-]?(?:vent|scoop)|(?:air|brake|cooling)[ _.-]?(?:duct|intake|inlet|outlet)|grill(?!e?NoAlpha)e?|louv[e]?r|(?:^|[ ._-])(?:duct|intake|vent|scoop|grate|mesh[ _.-]?grate)s?(?:$|[ ._0-9-])/i;

type Optic = "head" | "tail" | "window" | "mirror" | "reflector";
export function opticRole(slot: string, part = "", normalized = false): Optic | undefined {
  const label = slot + " " + part;
  if (trim.test(slot) || /decal|badge|instrument|dashboard|tire|tyre|numberplate/i.test(slot)) return;
  if (!/paint|body.?shell|plastic|carbon/i.test(slot) && (external.test(label) || /^(?:red[ _-]reflector|reflectors|.*_reflectors)$/i.test(slot)) && !/head.?light|head.?lamp|projector|bulb|cup|brake.?light|tail.?light|housing/i.test(label))
    return "reflector";
  if (/reflector/i.test(label)) return;
  if (normalized && /^(?:mirrors?|mirror_inside(?:\.\d+)?|.*:MI_Mirror\d+|.*:M_GlassOpaque_Mirror_\w+)$/i.test(slot) &&
      !/housing|case|cap|frame|mount|stem|shell/i.test(part)) return "mirror";
  if (/mirror[ _.-]?(?:glass|face|lens)|(?:glass|face)[ _.-]?mirror/i.test(slot) ||
      (!trim.test(part) && !/paint|body|plastic|carbon/i.test(slot) && /mirror[ _.-]?(glass|face)(?:$|[ ._0-9-])/i.test(part)))
    return "mirror";
  if (/mirror/i.test(label)) return;
  const cover = /glass|lens|cover/i;
  if (normalized && /:M_LightGlassNormal_Orange_/i.test(slot)) return "tail";
  if (/tail.?light.?cover.?plate|opaque|blackout|tape/i.test(label)) return;
  if ((lamp.test(slot) && cover.test(slot)) ||
      (lamp.test(part) && !trim.test(part) && (cover.test(slot) || (cover.test(part) && !/paint|body|plastic|carbon/i.test(slot)))))
    return /tail|rear|brake|stop|red|amber/i.test(label) ? "tail" : "head";
  if (/light|lamp|signal|marker/i.test(slot)) return;
  if (/^(?:(?:left|right|front|rear|side|door|quarter|back)[ _.-]?)*(?:wind[ _.-]?(?:screen|shield)|windows?(?:[ _.-]?glass)?|side[ _.-]?glass|rear[ _.-]?glass)(?:[_. -]?\d+)?$/i.test(slot))
    return "window";
}

// Add only a spotlight return, after Three has applied its cone, distance,
// cookies and shadows. It vanishes with the incident beam, even under braking.
const returnLight = ShaderChunk.lights_fragment_begin.replace(
  /(getSpotLightInfo\s*\([\s\S]*?)(RE_Direct\s*\()/,
  `$1
    reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color *
      max(dot(geometryNormal, directLight.direction), 0.0) *
      (1.8 * pow(clamp(dot(geometryViewDir, directLight.direction), 0.0, 1.0), 48.0));
    $2`
);

export function applyReflector(target: MeshStandardMaterial, source: Material) {
  const before = source.onBeforeCompile, key = source.customProgramCacheKey();
  target.customProgramCacheKey = () => key + "-retroreflect-v1";
  target.onBeforeCompile = function(shader, renderer) {
    before.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_begin>", returnLight);
  };
  target.userData.passiveReflector = true;
}

export function finishOptic(m: MeshStandardMaterial, role: "head" | "tail" | "mirror") {
  const mirror = role === "mirror";
  m.side = DoubleSide;
  m.transparent = !mirror;
  m.depthWrite = mirror;
  m.opacity = mirror ? 1 : Math.min(m.opacity || 1, role === "tail" ? .44 : .19);
  m.metalness = mirror ? .94 : 0;
  m.roughness = mirror ? .055 : .1;
  m.forceSinglePass = true;
  if (m instanceof MeshPhysicalMaterial) m.transmission = 0;
  if (mirror) {
    m.color.setRGB(.72, .78, .84);
    m.map = null;
    m.vertexColors = false;
    m.metalnessMap = m.roughnessMap = null;
    m.userData.mirrorFace = true;
  }
}
