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
  material.customProgramCacheKey = () => key + "|skyline-pacific-break-v4";
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.avSkylineStock = enabled;
    // Several long door triangles run from a hard crease into the middle of
    // the skin. A vertex-only blend spreads the crease across the whole face.
    // Interpolate a continuous view-space normal and fade at the panel edges
    // per pixel, including the unperturbed normal used by the clear coat.
    const varyings = "varying vec3 avSkylinePoint, avSkylineCrown;\n";
    shader.vertexShader = varyings + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      avSkylinePoint = position;
      avSkylineCrown = normalMatrix * vec3(position.x, .60 * (position.y + .085), .025 * position.z);
    `);
    shader.fragmentShader = varyings + "uniform float avSkylineStock;\n" +
      shader.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        vec3 avBody = avSkylinePoint;
        float avX = abs(avBody.x);
        float avGap = abs(avX - .169);
        float avAA = max(.0007, fwidth(avGap));
        float avDeck = smoothstep(-.09,.025,avBody.y);
        float avBand = 1. - smoothstep(.099-avAA,.099+avAA,avGap);
        float avKeyline = 1. - smoothstep(.005-avAA,.005+avAA,abs(avGap-.115));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.016,.058,.188),
          avSkylineStock * avBand * avDeck);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.055,.31,.64),
          avSkylineStock * avKeyline * avDeck);

        // Pacific Break. The same local distance aft drives both doors.
        // Taper the ribbons to points and carry the crest over the rear arch.
        float avAft = -avBody.z;
        float avRise = smoothstep(-.34,1.55,avAft);
        float avSpine = -.189 + .077 * avAft + .24 * avRise;
        float avAcross = avBody.y - avSpine;
        float avWidth = min(.081, min(.065 * (avAft + .95), .125 * (1.88 - avAft)));
        float avSweep = avWidth - abs(avAcross);
        float avCrest = min(.011, min(.020 * (avAft + .64), .029 * (1.54 - avAft)))
          - abs(avAcross - avWidth - .021);

        // The lower stroke lifts away from the sill. Two staggered silver
        // cuts follow the same rake across the blue ribbons.
        float avFork = min(avSpine - avWidth - .021 - avBody.y,
          avBody.y + .35 - .045 * avAft - .35 * smoothstep(.31,1.34,avAft));
        avFork = min(avFork, avAft + .87 + 2.9 * (avBody.y + .275));
        float avRake = avAft - .66 * avBody.y;
        float avCuts = min(abs(avRake - .735) - .019, abs(avRake - .835) - .009);
        avSweep = min(avSweep, max(avCuts, avAcross - .016));
        avFork = min(avFork, min(avCuts, .99 - avRake));
        vec3 avRibbonDistance = vec3(avSweep, avFork, avCrest);
        vec3 avFeather = max(vec3(.0007), fwidth(avRibbonDistance) * .60);
        vec3 avCoverage = smoothstep(-avFeather, avFeather, avRibbonDistance)
          * (avSkylineStock * smoothstep(.755,.815,avX));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012,.055,.355), avCoverage.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.009,.025,.117), avCoverage.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.035,.30,.84), avCoverage.z);
      `).replace("#include <normal_fragment_begin>", `
        // The raised R34 blade and both end plates share the full shell.
        // The deck ends below .35 m. The blade starts above .45 m.
        // Restore graphite after vinyl and before angle-dependent pigment.
        if (avBody.z < -1.92 && avBody.y > .40) {
          diffuseColor.rgb = vec3(.021, .025, .032);
          metalnessFactor = .28;
          roughnessFactor = .42;
        }
        #include <normal_fragment_begin>
        float avDoor = smoothstep(.735,.79,avX)
          * smoothstep(-.39,-.29,avBody.y) * (1. - smoothstep(.07,.18,avBody.y))
          * (1. - smoothstep(.80,1.04,abs(avBody.z)));
        if (avDoor > 0.) {
          vec3 avCrown = normalize(avSkylineCrown);
          float avSkin = smoothstep(.56,.79,dot(normal,avCrown));
          normal = normalize(mix(normal,avCrown,avDoor * avSkin));
          nonPerturbedNormal = normal;
        }
      `);
  };
  material.needsUpdate = true;
}
