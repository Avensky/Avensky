import { DoubleSide, FrontSide, MeshStandardMaterial, type Mesh } from "three";
import { clearLamp } from "./fleetFinish.ts";

export function usesMoldedLamps(id: string) {
  return id === "review-civic-ek9-spoon" || id === "review-wrx-sti-sti" || id === "review-wrx-sti-spec-c" ||
    id === "review-camry-xv70-hybrid" || id === "review-model-3-realistic-graphics" ||
    id === "review-model-3-standard-source";
}

const inserts = {
  projector: [0x7898b7, .12, .48],
  reflector: [0xc3cdd6, .21, .77],
  tail: [0xb4091a, .235, .24],
  backing: [0x68050c, .28, .30],
  signal: [0xe98b1c, .21, .24],
} as const;

// Molded optics sit under the lens in the ordinary material pass. Work in
// millimetres along the imported axes, independent of vehicle yaw and camera.
// Fade detail before it aliases into flashing pixels at driving distance.
function moldedPrisms(insert: MeshStandardMaterial) {
  insert.customProgramCacheKey = () => "garage-lamp-prisms-v1";
  insert.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec3 avLensMM;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
      avLensMM = position * 1000. * vec3(length(modelMatrix[0].xyz),
        length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));`);
    shader.fragmentShader = "varying vec3 avLensMM;\n" + shader.fragmentShader.replace(
      "#include <lights_physical_fragment>", `{
        vec2 wave = vec2(avLensMM.x + .5 * avLensMM.z, avLensMM.y - .7 * avLensMM.z) * vec2(.92,1.25);
        vec2 resolved = 1. - smoothstep(vec2(.8),vec2(3.),fwidth(wave));
        vec2 ridge = cos(wave) * resolved;
        float relief = ridge.x * ridge.y;
        diffuseColor.rgb *= 1. + .25 * relief + .09 * ridge.y;
        roughnessFactor = clamp(roughnessFactor + .055 * relief, .14, .37);
      }
      #include <lights_physical_fragment>`);
  };
}

// Only call for dedicated, measured surfaces. Start without the donor's
// baked emission, transmission or alpha maps. The existing road lamp draw
// still owns all brake, running, signal and headlight power.
export function lampHardware(mesh: Mesh, name: string, role: keyof typeof inserts | "clear" | "rear") {
  const material = new MeshStandardMaterial({ name, flatShading: !mesh.geometry.hasAttribute("normal") });
  material.emissiveIntensity = 0;
  if (role === "clear" || role === "rear") {
    clearLamp(material);
    material.userData.opticalCover = true;
    material.side = FrontSide;
    material.opacity = role === "rear" ? .23 : .085;
    if (role === "rear") material.color.setHex(0xb91020);
    return material;
  }
  const [color, roughness, metalness] = inserts[role];
  material.userData.opticalInsert = true;
  material.side = role === "backing" ? FrontSide : DoubleSide;
  material.color.setHex(color);
  material.roughness = roughness;
  material.metalness = metalness;
  if (role !== "projector") moldedPrisms(material);
  return material;
}

// The Marisma's silver reflector fills the whole housing, including the
// area behind the red glass. Both share a vertical axis with the two
// clear inserts (599–663 mm locally, 706–770 mm above the road). Use
// that axis before any showroom transforms so the seams stay registered.
export function marismaChamber(mesh: Mesh, name: string, pane = false) {
  const material = lampHardware(mesh, name, pane ? "rear" : "tail");
  if (pane) {
    material.opacity = .84;
    material.side = DoubleSide;
    material.forceSinglePass = true;
    moldedPrisms(material);
  }
  const prepare = material.onBeforeCompile;
  material.customProgramCacheKey = () => "marisma-chamber-v1-" + (pane ? "pane" : "cup");
  material.onBeforeCompile = function (shader, renderer) {
    prepare.call(this, shader, renderer);
    shader.vertexShader = "varying float marismaHeight;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
      marismaHeight = position.y * 1000.;`);
    shader.fragmentShader = "varying float marismaHeight;\n" + shader.fragmentShader.replace(
      "#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
      {
        float y = marismaHeight;
        float aa = clamp(fwidth(y), .6, 5.);
        float clearBand = smoothstep(599.-aa,599.+aa,y) * (1.-smoothstep(663.-aa,663.+aa,y));
        float seam = min(abs(y-599.), abs(y-663.));
        float rim = min(y-520., 830.-y);
        float edge = 1.-smoothstep(1.6, 3.2+aa, min(seam, rim-3.));
        vec3 ruby = mix(vec3(.30,.001,.007), vec3(.48,.002,.012), smoothstep(628.,644.,y));
        diffuseColor.rgb = mix(mix(ruby, vec3(.57,.62,.65), clearBand), vec3(.022,.003,.006), edge);
        metalnessFactor = mix(.24,.72,clearBand) * (1.-edge);
        roughnessFactor = mix(.22,.34,edge);
        ${pane ? "diffuseColor.a = mix(opacity, .065, clearBand*(1.-edge));" : ""}
      }`);
  };
  return material;
}
