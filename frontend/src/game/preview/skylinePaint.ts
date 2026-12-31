import { MeshPhysicalMaterial, type MeshStandardMaterial } from "three";

const stock = new WeakMap<MeshStandardMaterial, {value: number}>();

export function hasSkylineLivery(material: MeshStandardMaterial) {
  return stock.get(material)?.value === 1;
}

// The original silver coat, sponsor placards and tire ads share one image.
// Work in vehicle metres so UV seams and texture quality cannot bend the lines.
export function skylinePaint(material: MeshStandardMaterial, factory: boolean) {
  const control = stock.get(material);
  if (control) {
    control.value = Number(factory);
    return;
  }
  const enabled = { value: Number(factory) };
  stock.set(material, enabled);
  material.map = material.normalMap = material.metalnessMap = material.roughnessMap = null;
  material.color.set("#c4cdd8");
  material.metalness = .32;
  material.roughness = .42;
  if (material instanceof MeshPhysicalMaterial) {
    material.clearcoat = .12;
    material.clearcoatRoughness = .38;
  }
  const key = material.customProgramCacheKey(), previous = material.onBeforeCompile;
  material.customProgramCacheKey = () => key + "|skyline-silver-v1";
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.avSkylineStock = enabled;
    shader.vertexShader = "varying vec3 avSkylinePoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\navSkylinePoint = position;");
    shader.fragmentShader = "varying vec3 avSkylinePoint; uniform float avSkylineStock;\n" +
      shader.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        vec3 avBody = avSkylinePoint;
        float avX = abs(avBody.x);
        float avGap = abs(avX - .169);
        float avAA = max(.0007, fwidth(avGap));
        float avDeck = smoothstep(-.09,.025,avBody.y);
        float avBand = 1. - smoothstep(.099-avAA,.099+avAA,avGap);
        float avKeyline = 1. - smoothstep(.005-avAA,.005+avAA,abs(avGap-.115));
        float avSide = abs(avBody.y + .292 + .027 * avBody.z);
        float avEdge = max(.001, fwidth(avSide));
        float avSill = smoothstep(.76,.84,avX) * (1. - smoothstep(.022-avEdge,.022+avEdge,avSide));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.016,.058,.188),
          avSkylineStock * max(avBand * avDeck, avSill));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.055,.31,.64),
          avSkylineStock * avKeyline * avDeck);
      `);
  };
  material.needsUpdate = true;
}
