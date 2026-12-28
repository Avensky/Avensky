import { ShaderChunk } from "three";

// Normalized image-down UV coordinates. Each column gives the distance from
// the atlas centre and the top/bottom of the painted hair, clear of the lids.
// The garage, portrait and full meshes share these coordinates at different LODs.
type Column = readonly [distance: number, top: number, bottom: number];
export const browAtlases = {
  dorian: {
    centre: .4878, feather: .003,
    columns: [
      [.007, .652, .664], [.016, .646, .661], [.031, .638, .654], [.047, .634, .645],
      [.059, .634, .643], [.073, .636, .645], [.082, .641, .647], [.092, .647, .652],
    ],
  },
  vesper: {
    centre: .5, feather: .005,
    columns: [
      [.034, .512, .527], [.043, .509, .530], [.058, .502, .523], [.077, .499, .517],
      [.105, .491, .510], [.121, .486, .508], [.140, .487, .503], [.163, .493, .501],
    ],
  },
  villager: {
    centre: .5, feather: .004,
    columns: [
      [.013, .220, .242], [.023, .213, .243], [.045, .215, .237], [.073, .218, .239],
      [.095, .223, .239], [.116, .231, .241], [.125, .235, .241],
    ],
  },
} as const satisfies Record<string, { centre: number; feather: number; columns: readonly Column[] }>;

type Rig = keyof typeof browAtlases;

// Last safe row for brow pigment, allowing a texel of separation even on
// the 512px garage head. Vesper's inner lashes start lower than the outer tips.
export const lashLimits = {
  vesper: { outer: .528, drop: .020, start: .043, end: .101 },
  villager: { outer: .256, drop: 0, start: .03, end: .1 },
} as const;

// Emit only the selected head's piecewise linear contour. Avoid another texture,
// per-actor pixel copies or a dynamic uniform array in the portrait worker.
function contour(columns: readonly Column[]) {
  const pair = ([, top, bottom]: Column) => `vec2(${top}, ${bottom})`;
  return columns.slice(1).map((next, i) => {
    const prev = columns[i];
    return `if (x < ${next[0]}) return mix(${pair(prev)}, ${pair(next)},
      max(0.0, (x - ${prev[0]}) / ${(next[0] - prev[0]).toFixed(4)}));`;
  }).join("\n") + `\nreturn ${pair(columns[columns.length - 1])};`;
}

// The villagers have sparse accent hairs. Isolate just their dark fibres and
// move them over the repaired skin. Never clamp a sample to the last hair,
// which would stretch that texel into a second outline on thin/high styles.
function paintedFibres(rig: Exclude<Rig, "dorian">) {
  const vesper = rig === "vesper";
  const { outer, drop, start, end } = lashLimits[rig];
  return `
    float metres = ${vesper ? "0.33 * browDx - 0.005 * smoothstep(0.11, 0.17, browDx)" : "0.55 * browDx - 0.017 * smoothstep(0.02, 0.13, browDx)"};
    vec3 offset = eyebrowTransform(metres);
    vec2 browUv = vMapUv;
    browUv.x -= sign(browUv.x - browCentre) * offset.x * ${vesper ? "3.1" : "2.4"};
    float sourceX = abs(browUv.x - browCentre);
    vec2 sourceBand = browBounds(sourceX);
    float line = 0.5 * (sourceBand.x + sourceBand.y);
    browUv.y = line + (browUv.y - line + offset.y * ${vesper ? "3.35" : "1.78"}) / offset.z;
    float mask = browCoverage(sourceX, browUv.y, sourceBand);
    float lash = ${outer} + ${drop.toFixed(3)} * (1.0 - smoothstep(${start}, ${end}, browDx));
    mask *= 1.0 - smoothstep(lash - 0.005, lash, vMapUv.y);
    if (mask > 0.0) {
      vec3 hair = textureGrad(map, browUv, browGradX, browGradY).rgb;
      vec3 reference = textureGrad(map, vec2(browUv.x, sourceBand.x - browPad), browGradX, browGradY).rgb;
      vec3 luma = vec3(0.2126, 0.7152, 0.0722);
      float ratio = clamp(dot(hair, luma) / max(0.01, dot(reference, luma)), 0.0, 1.0);
      float ink = mask * (1.0 - smoothstep(0.50, 0.91, ratio));
      vec3 pigment = mix(hair, bakedBrowTint * (0.40 + sqrt(ratio)), bakedBrowTintStrength);
      sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, pigment, ink);
    }
  `;
}

function skinShader(rig: Rig) {
  const { centre, feather, columns } = browAtlases[rig];
  const inner = columns[0][0], outer = columns[columns.length - 1][0];
  const minV = Math.min(...columns.map(column => column[1])) - .06;
  const maxV = Math.max(...columns.map(column => column[2])) + .05;
  const declarations = `
    const float browCentre = ${centre};
    const float browPad = ${feather};
    vec2 browBounds(float x) {
      ${contour(columns)}
    }
    float browCoverage(float x, float y, vec2 band) {
      return smoothstep(${inner} - 1.8 * browPad, ${inner}, x)
        * (1.0 - smoothstep(${outer}, ${outer} + 1.8 * browPad, x))
        * smoothstep(band.x - browPad, band.x, y)
        * (1.0 - smoothstep(band.y, band.y + browPad, y));
    }
  `;
  const body = `
    // Use the unwarped derivatives before branching. Filtering across the
    // edge of a moving mask must not pull dark hair or lashes into the donor.
    vec2 browGradX = dFdx(vMapUv), browGradY = dFdy(vMapUv);
    float browDx = abs(vMapUv.x - browCentre);
    if (browDx < ${outer} + 0.025 && vMapUv.y > ${minV.toFixed(3)} && vMapUv.y < ${maxV.toFixed(3)}) {
      vec2 band = browBounds(browDx);
      float coverage = browCoverage(browDx, vMapUv.y, band);
      if (coverage > 0.0) {
        vec2 edges = band + vec2(-browPad, browPad);
        vec3 above = textureGrad(map, vec2(vMapUv.x, edges.x), browGradX, browGradY).rgb;
        vec3 below = textureGrad(map, vec2(vMapUv.x, edges.y), browGradX, browGradY).rgb;
        vec3 skin = mix(above, below, smoothstep(edges.x, edges.y, vMapUv.y));
        sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, skin, coverage);
      }
      ${rig === "dorian" ? "" : paintedFibres(rig)}
    }
    diffuseColor *= sampledDiffuseColor;
  `;
  return { declarations, map: ShaderChunk.map_fragment.replace("diffuseColor *= sampledDiffuseColor;", body) };
}

const skinShaders = { dorian: skinShader("dorian"), vesper: skinShader("vesper"), villager: skinShader("villager") };

// Vesper's normal and packed roughness maps have a wider, forked tail than
// her colour map. Borrow pore detail just above it. Preserve AO, skin lighting,
// the lash line and the standard hooks used later by fitted hairstyles.
export function removeBrowShadow(fragment: string, rig: Rig) {
  const { declarations, map } = skinShaders[rig];
  const skin = declarations + fragment.replace("#include <map_fragment>", map);
  if (rig !== "vesper") return skin;
  return skin.replace("#include <roughnessmap_fragment>", `
    #include <roughnessmap_fragment>
    #ifdef USE_MAP
      float browReliefY = mix(0.524, 0.498, smoothstep(0.016, 0.130, browDx)) + 0.012 * smoothstep(0.14, 0.18, browDx);
      float browRelief = smoothstep(0.017, 0.026, browDx) * (1.0 - smoothstep(0.188, 0.198, browDx))
        * (1.0 - smoothstep(0.015, 0.022, abs(vMapUv.y - browReliefY)));
      vec2 browDonor = vMapUv - vec2(0.0, 0.050);
      #ifdef USE_ROUGHNESSMAP
        if (browRelief > 0.0) {
          float pores = textureGrad(roughnessMap, browDonor, browGradX, browGradY).g;
          roughnessFactor = mix(roughnessFactor, roughness * pores, browRelief);
        }
      #endif
    #endif
  `).replace("#include <normal_fragment_maps>", `
    #include <normal_fragment_maps>
    #if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
      if (browRelief > 0.0) {
        vec3 pores = textureGrad(normalMap, browDonor, browGradX, browGradY).xyz * 2.0 - 1.0;
        pores.xy *= normalScale;
        normal = normalize(mix(normal, normalize(tbn * pores), browRelief));
      }
    #endif
  `);
}
