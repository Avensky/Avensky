import { withReflector } from "./lampReflector.ts";
import { miataFitId } from "../miataBase.ts";
import { grPane } from "./grSupraLamps.ts";
import { DoubleSide, FrontSide, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Material, type Object3D } from "three";
import { clearLamp } from "./fleetFinish.ts";

const skyline = "rNissan_SkylineGTRR34F2_1999";
const supra = "t:Toyota_GRSupraTNR6_2020";
const mixed = new WeakMap<Material, { value: number }>();

export function lampStyle(material: Material) {
  return mixed.get(material);
}

// Window tint and the two front lenses share one material and primitive.
// Preserve triangle order for detachable doors and bumpers. The A90 is
// exported Y-forward, -Z up, whereas the R34 uses Z forward, Y up.
export function separateOpticalGlass(glass: Material, model: string) {
  const gr = model === "supra" && glass.name === supra + "Window_Material1";
  const r34 = model === "skyline34" && glass.name === skyline + "Window_Material1";
  if (!gr && !r34) return glass;
  const previous = glass.onBeforeCompile, key = glass.customProgramCacheKey();
  const style = { value: 0 };
  mixed.set(glass, style);
  glass.customProgramCacheKey = () => key + "|optical-window-" + model;
  glass.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.opticalStyle = style;
    shader.vertexShader = "varying vec2 opticalPlane;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n opticalPlane = " + (gr ? "vec2(position.y, -position.z);" : "position.zy;"));
    shader.fragmentShader = "varying vec2 opticalPlane; uniform float opticalStyle;\n" +
      shader.fragmentShader.replace("#include <lights_physical_fragment>", `
        if (opticalPlane.x > ${gr ? "1.50" : "1.75"} && opticalPlane.y < ${gr ? ".74" : ".12"}) {
          if (opticalStyle > 1.5) discard;
          diffuseColor = vec4(.70,.80,.88, opticalStyle > .5 ? .07 : .16);
          metalnessFactor = 0.;
          roughnessFactor = .11;
        }
        #include <lights_physical_fragment>`);
  };
  return glass;
}

// The color texture on LightG uses alpha for surface information. Only
// the outside cover should transmit the scene. Leave UVs and maps intact.
function insert(m: MeshStandardMaterial, tint: number, metalness: number, roughness: number) {
  const part = m.clone();
  part.userData.opticalInsert = true;
  part.color.setHex(tint);
  part.metalness = metalness;
  part.roughness = roughness;
  part.emissiveIntensity = 0;
  part.transparent = false;
  part.opacity = 1;
  part.depthWrite = true;
  part.alphaTest = 0;
  part.alphaMap = null;
  part.side = DoubleSide;
  if (part instanceof MeshPhysicalMaterial) {
    part.transmission = 0;
    part.specularIntensity = .65;
    part.specularColor.setHex(0xffffff);
    part.clearcoat = .08;
    part.clearcoatRoughness = .26;
  }
  return part;
}

function coloredCover(m: MeshStandardMaterial, amber = false) {
  const cover = m.clone();
  clearLamp(cover);
  cover.userData.opticalCover = true;
  cover.color.setHex(amber ? 0xe38318 : 0xb20b18);
  cover.opacity = amber ? .53 : .68;
  cover.roughness = .19;
  return cover;
}

// The red lenses share one draw with a single low passive reflector. The
// backing intrudes into the molded rings by up to 4 mm on this export.
function skylineRedCover(m: MeshStandardMaterial) {
  const cover = coloredCover(m);
  cover.emissiveIntensity = 0;
  cover.customProgramCacheKey = () => "skyline-red-cover";
  cover.onBeforeCompile = shader => {
    const varying = "varying float skylineMarker;\n";
    shader.vertexShader = varying + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      skylineMarker = position.y < 0. ? 1. : 0.;
      if (position.y > .07 && abs(position.x) > .38) transformed.z -= .005;
    `);
    shader.fragmentShader = varying + withReflector(shader.fragmentShader, "skylineMarker");
  };
  return cover;
}

// Both 39 mm indicators share the halo texture with the pop-ups. Drive
// their real bulb meshes in place, leaving the clear signal covers fixed.
// Lamp measurement can precede surface preparation, so retain the sockets
// and resolve the current instance material only when applying power.
export function miataIndicators(model: string, root: Object3D) {
  if (miataFitId(model) !== "review-miata-mx5-mx5") return;
  const [left, right] = ["001", ""].map(slot =>
    root.getObjectByName("RLA_miata_signal_R_c" + slot + "_RLA_miata_halo_L_0"));
  if (!(left instanceof Mesh) || !(right instanceof Mesh) ||
      ![left, right].every(mesh => mesh.visible && mesh.geometry.attributes.position?.count === 706 &&
        mesh.geometry.index?.count === 3264 && mesh.material.name === "RLA_miata_halo_L")) return;
  function power(mesh: Mesh, active: boolean) {
    const bulb = mesh.material;
    if (bulb instanceof MeshStandardMaterial && bulb.userData.opticalInsert) {
      bulb.emissiveIntensity = active ? 4 : 0;
    }
  }
  return (l: boolean, r: boolean) => { power(left, l); power(right, r); };
}

export function sportsOptic(model: string, mesh: Mesh, m: Material) {
  if (!(m instanceof MeshStandardMaterial) || m.userData.opticalCover || m.userData.opticalInsert) return;
  const g = mesh.geometry;
  const matches = (slot: string, vertices: number, indices: number) =>
    m.name === slot && g.getAttribute("position")?.count === vertices && g.index?.count === indices;
  const pane = grPane(model, mesh);
  if (pane?.[3] === 4) return grCover(m);
  if (pane?.[3] === 5) return grReflectors(m);
  if (pane?.[3] === 1) {
    const cover = m.clone();
    clearLamp(cover);
    cover.userData.opticalCover = true;
    return cover;
  }
  if (miataFitId(model) === "review-miata-mx5-mx5" && matches("RLA_miata_signal_L", 183, 894)) {
    const pane = m.clone();
    clearLamp(pane);
    pane.vertexColors = false;
    pane.userData.opticalCover = true;
    return pane;
  }
  if (miataFitId(model) === "review-miata-mx5-mx5" && matches("RLA_miata_halo_L", 706, 3264)) {
    const bulb = insert(m, 0xc87932, .25, .22);
    bulb.vertexColors = false;
    bulb.map = bulb.emissiveMap = null;
    bulb.emissive.setHex(0xff6505);
    return bulb;
  }
  if (miataFitId(model) === "review-miata-mx5-mx5" && matches("RLA_miata_brakelight", 622, 1644)) {
    const part = insert(m, 0xffffff, .21, .32);
    // The atlas has a neutral reverse bulb. The imported vertex colors
    // tint it lime green and suppress the red and amber textures.
    part.vertexColors = false;
    return part;
  }
  if (model === "supra") {
    if (matches(supra + "LightG_Material1", 9267, 32544)) return grReflectors(m);
    if (matches("red_glass.001", 468, 1878)) return grCover(m);
  } else if (model === "skyline34") {
    if (matches(skyline + "LightA_Material1", 2913, 7104)) return insert(m, 0x58616c, .46, .32);
    if (matches(skyline + "LightA_Material1.001", 415, 1284)) return insert(m, 0x97acbe, .64, .25);
    if (matches("lightpao", 348, 786)) return insert(m, 0x455971, .49, .16);
    if (matches("red_glass", 596, 2274)) return skylineRedCover(m);
    if (matches("ambar_glass", 157, 696)) return coloredCover(m, true);
  } else if (model === "stage-supra-1998" || model === "supra-1998") {
    if (matches("Toyota_Supra_Light_2", 2172, 7470)) return insert(m, 0x8c9baa, .78, .26);
    if (matches("Toyota_Supra_Light_2", 3214, 6366)) return insert(m, 0x80111a, .30, .24);
    if (matches("wigeon_glass", 348, 1722)) return coloredCover(m);
    if (matches("wigeon_glass", 462, 1314) || matches("wigeon_glass", 381, 1206)) return coloredCover(m, true);
    if (matches("wigeon_glass", 282, 1446) || matches("wigeon_glass", 80, 180)) {
      const cover = m.clone();
      clearLamp(cover);
      cover.userData.opticalCover = true;
      return cover;
    }
  }
}

// The GR atlas shares its reflectors with the headlights and mirrors. Tint
// only the rear buckets, leaving the original optical texture visible.
function grReflectors(source: MeshStandardMaterial) {
  const part = insert(source, 0xffffff, .36, .29);
  part.customProgramCacheKey = () => "gr-reflectors";
  part.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec3 grPoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n grPoint = vec3(abs(position.x), -position.z, position.y);");
    shader.fragmentShader = "varying vec3 grPoint;\n" + shader.fragmentShader.replace(
      "#include <lights_physical_fragment>", `
        if (grPoint.z < -1.7 && grPoint.x > .28 && grPoint.x < .8 && grPoint.y > .58 && grPoint.y < .85) {
          diffuseColor.rgb *= vec3(.72, .015, .024);
          metalnessFactor = .22;
          roughnessFactor = .32;
        }
        #include <lights_physical_fragment>`);
  };
  return part;
}

function grCover(source: MeshStandardMaterial) {
  const cover = coloredCover(source);
  cover.color.setHex(0x89030e);
  cover.opacity = .52;
  cover.roughness = .13;
  cover.side = FrontSide;
  return cover;
}
