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
  material.color.set("#929fae");
  material.metalness = .32;
  material.roughness = .42;
  if (material instanceof MeshPhysicalMaterial) {
    material.clearcoat = .12;
    material.clearcoatRoughness = .38;
  }
  const key = material.customProgramCacheKey(), previous = material.onBeforeCompile;
  material.customProgramCacheKey = () => key + "|skyline-pacific-break-v5";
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
      "#ifndef USE_NORMALMAP_OBJECTSPACE\nuniform mat3 normalMatrix;\n#endif\n" +
      shader.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        vec3 avBody = avSkylinePoint;
        float avX = abs(avBody.x);
        float avGap = abs(avX - .169);
        float avAA = max(.0007, fwidth(avGap));
        float avDeck = smoothstep(-.09,.025,avBody.y);
        float avBand = 1. - smoothstep(.099-avAA,.099+avAA,avGap);
        float avKeyline = 1. - smoothstep(.005-avAA,.005+avAA,abs(avGap-.115));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.009,.039,.32),
          avSkylineStock * avBand * avDeck);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03,.255,.87),
          avSkylineStock * avKeyline * avDeck);

        // Pacific Break. Project both sides in car space, independent of UV seams.
        float avAft = -avBody.z;
        float avFlow = smoothstep(-1.06, 1.54, avAft);
        float avSpine = -.262 + .385 * avFlow;
        float avAcross = avBody.y - avSpine;
        float avTip = min(.133 * (avAft + .965), .184 * (1.955 - avAft));
        // Round off the transition from the pointed tips to the wide body.
        float avRound = max(.083 - abs(avTip - .102), 0.);
        float avWidth = min(avTip, .102) - avRound * avRound / .332;
        float avSweep = avWidth - abs(avAcross);
        float avCrest = min(.012, min(.016 * (avAft + .78), .048 * (1.41 - avAft)))
          - abs(avAcross - avWidth - .023);

        // A narrow silver gap separates the two strokes. Keep the upper
        // edge of the cobalt band continuous across the angled cuts.
        float avRake = avAft - .79 * avBody.y;
        float avLower = -.336 + .275 * smoothstep(.11, 1.52, avAft);
        float avBlade = min(-avAcross - avWidth - .019, avBody.y - avLower);
        avBlade = min(avBlade, min(.23 * (avAft + .68) + avBody.y + .296, 1.18 - avRake));
        float avCuts = min(abs(avRake - .445) - .024, abs(avRake - .575) - .009);
        avSweep = min(avSweep, max(avCuts, avAcross - .026));
        avBlade = min(avBlade, avCuts);
        // A pair of tapered blue flashes emerge from the other side of the arch.
        float avTrail = avBody.y - .53 * (avAft - 1.90);
        float avWake = min(avAft - 1.56, min(.094, .39 * (2.012 - avAft)) - abs(avTrail + .077));
        avWake = min(avWake, abs(avTrail + .091) - .011);
        avBlade = max(avBlade, avWake);

        vec3 avRibbonDistance = vec3(avSweep, avBlade, avCrest);
        vec3 avFeather = max(vec3(.0007), fwidth(avRibbonDistance) * .60);
        vec3 avCoverage = smoothstep(-avFeather, avFeather, avRibbonDistance)
          * (avSkylineStock * smoothstep(.749,.795,avX));
        vec3 avRoyal = mix(vec3(.006,.017,.32),vec3(.010,.055,.48),avFlow);
        diffuseColor.rgb = mix(diffuseColor.rgb, avRoyal, avCoverage.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.004,.016,.116), avCoverage.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.023,.255,.87), avCoverage.z);
      `).replace("#include <normal_fragment_begin>", `
        // Soften the clear reflection over the satin vinyl, leaving body finishes alone.
        float avVinyl = max(avCoverage.x, max(avCoverage.y, avCoverage.z));
        roughnessFactor = mix(roughnessFactor, min(1., roughnessFactor + .10), avVinyl);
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
        // The bonnet presses, arch shoulders and top of each side skirt
        // meet at long, thin triangles on this shell. Follow the panel
        // profile at the pixel and leave sharp back-facing returns alone.
        float avY = avBody.y, avZ = avBody.z, avW = abs(avZ);
        vec3 avShape = vec3(0.);
        float avFit = 0.;
        if (avZ > .83 && avX < .75 && avY > .023 && avY < .31) {
          float along = avZ - 1.1;
          float press = avX - .551 + .09 * along + .04 * along * along;
          float ridge = smoothstep(-.105,-.035,press) * (1. - smoothstep(.006,.063,press));
          avShape = vec3(.19 * avBody.x + .12 * sign(avBody.x) * ridge, 1.,
            .128 + .183 * along * along + .12 * smoothstep(1.68,2.26,avZ) + .085 * avX * avX);
          avFit = smoothstep(.83,1.02,avZ) * (1. - smoothstep(2.02,2.16,avZ))
            * smoothstep(.023,.064,avY) * (1. - smoothstep(.279,.31,avY))
            * (1. - smoothstep(.62,.75,avX));
        } else if (avX > .734 && avW > .64 && avW < 2.01 && avY > -.31 && avY < .264) {
          bool frontArch = avZ > 0.;
          float flare = smoothstep(.66,1.29,avW) * (1. - smoothstep(1.41,2.02,avW));
          avShape = vec3(sign(avBody.x),
            frontArch ? (avY+.13) * (1. + 2.6 * flare) + .13 * smoothstep(.04,.14,avY)
                      : (avY+.13) * (1.02 + .87 * flare),
            frontArch ? -.085 + .34 * smoothstep(1.10,1.65,avZ)
                      : .044 - .09 * smoothstep(.91,1.69,avW) - .17 * smoothstep(1.71,1.98,avW));
          avFit = smoothstep(.64,.99,avW) * (1. - smoothstep(1.81,2.01,avW))
            * smoothstep(-.31,-.14,avY) * smoothstep(.734,.791,avX)
            * (1. - (frontArch ? smoothstep(.078,.15,avY) : smoothstep(.176,.264,avY)));
        } else if (avX > .81 && avW < .89 && avY > -.431 && avY < -.36) {
          avShape = vec3(sign(avBody.x), 1.05 + 5. * (avY + .38) - .42 * smoothstep(.45,.88,avW), -.055 * avZ);
          avFit = smoothstep(-.431,-.422,avY) * (1. - smoothstep(-.377,-.36,avY))
            * smoothstep(.81,.835,avX) * (1. - smoothstep(.68,.89,avW));
        }
        if (avFit > 0.) {
          vec3 avProfile = normalize(normalMatrix * avShape);
          avFit *= .96 * smoothstep(.56,.79,dot(normal,avProfile));
          normal = normalize(mix(normal,avProfile,avFit));
          nonPerturbedNormal = normal;
        }
      `);
  };
  material.needsUpdate = true;
}
