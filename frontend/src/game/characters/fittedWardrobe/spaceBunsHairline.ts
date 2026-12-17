import { Color, type MeshStandardMaterial } from "three";
import type { HairPalette } from "./hairColors";

const frontCards = new Set([
  "Space Buns · Main cards",
  "Space Buns · Fringe cards",
  "Space Buns · Scalp roots",
  "Space Buns · Hairline wisps",
  "Space Buns · Root strands",
]);

// All seven authored card materials pass through the same dye and lighting in portraits and in the garage.
export function softenSpaceBunsCards(material: MeshStandardMaterial) {
  const part = material.name;
  const bun = part === "Space Buns · Bun cards";
  if (!material.map || (!frontCards.has(part) && !bun && part !== "Space Buns · Back cards")) return;
  const added = /Root strands|Hairline wisps|Scalp roots/.test(part);
  material.roughness = Math.max(material.roughness, added ? .84 : .77);
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|space-buns-light-" + part;
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    shader.vertexShader = "varying vec3 vBunOutward;\n" + shader.vertexShader.replace("#include <skinnormal_vertex>", `
      #include <skinnormal_vertex>
      vec3 envelope = ${bun
        ? "position - vec3(position.x < 0. ? -.061 : .057, 1.642, -.035)"
        : "vec3(position.x, max(0., position.y - 1.569)*.70, (position.z - .012)*.78)"};
      #ifdef USE_SKINNING
        envelope = mat3(skinMatrix) * envelope;
      #endif
      vBunOutward = normalMatrix * envelope;
    `);
    shader.fragmentShader = "varying vec3 vBunOutward;\n" + shader.fragmentShader
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        // Compress the charcoal grooves and white peaks before the shared dye reads their luminance.
        float fiberLuma = dot(diffuseColor.rgb, vec3(.2126,.7152,.0722));
        vec3 fiberTint = mix(vec3(1.04,1.,.97), diffuseColor.rgb/max(.009,fiberLuma), .55);
        float fiberLight = .16 * pow(max(fiberLuma,.001)/.16, ${added ? ".50" : ".64"});
        diffuseColor.rgb = mix(diffuseColor.rgb, fiberTint * fiberLight, .82);
      `)
      .replace("#include <normal_fragment_maps>", `
        #include <normal_fragment_maps>
        vec3 outward = normalize(vBunOutward + vec3(.00001));
        float join = smoothstep(.025,.061,vAvenskyHairRest.z)
          * (1.-smoothstep(.055,.087,abs(vAvenskyHairRest.x))) * smoothstep(1.565,1.605,vAvenskyHairRest.y);
        // Align the two faces of each ribbon before smoothing the crown-to-fringe join.
        normal = normalize(normal + outward * (0.28 + .78*max(0.,-dot(normal,outward))));
        normal = normalize(mix(normal, outward, ${added ? ".46" : ".23"} + .24*join));
      `);
  };
  material.needsUpdate = true;
}

export function shapeSpaceBunsFringe(material: MeshStandardMaterial) {
  if (!frontCards.has(material.name)) return;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|space-buns-fringe";
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      // Sweep the front cards forward and down before skinning. Ease out at
      // the crown, temples and brows so the rest of each lock keeps its shape.
      float fringe = smoothstep(0.047, 0.079, position.z)
                   * (1.0 - smoothstep(0.046, 0.079, abs(position.x)))
                   * smoothstep(1.536, 1.584, position.y)
                   * (1.0 - smoothstep(1.602, 1.625, position.y));
      // Leave the roots seated. Only the unsupported part of the forehead cards sweeps forward.
      float shell = length((position - vec3(0.,1.565,.009))/vec3(.074,.102,.088));
      fringe *= smoothstep(.98, 1.17, shell);
      transformed += vec3(0.0, -0.030, 0.014) * fringe;
    `);
  };
  material.needsUpdate = true;
}

export function prepareSpaceBunsHairline(material: MeshStandardMaterial) {
  const tint = { value: new Color("#867568") };
  const base = new Color();
  const visible = { value: 0 };
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();

  material.customProgramCacheKey = () => key + "|space-buns-scalp-tint";
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, { spaceBunsScalpTint: tint, spaceBunsScalpVisible: visible });
    shader.vertexShader = "varying vec3 vSpaceBunsBind;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nvSpaceBunsBind = position;",
    );
    shader.fragmentShader = `varying vec3 vSpaceBunsBind;
      uniform vec3 spaceBunsScalpTint;
      uniform float spaceBunsScalpVisible;
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      // Keep the authored cutouts and tint the real scalp visible between the
      // roots and fringe, with a feathered edge above the forehead.
      vec3 scalp = vSpaceBunsBind;
      float across = abs(scalp.x);
      float hairline = 1.611 - 0.155 * across;
      float join = smoothstep(hairline - 0.005, hairline + 0.004, scalp.y);
      join *= 1.0 - smoothstep(1.651, 1.663, scalp.y);
      join *= 1.0 - smoothstep(0.043, 0.064, across);
      join *= smoothstep(0.044, 0.067, scalp.z);
      float strands = scalp.x * 1700.0 + scalp.y * 280.0;
      float detail = sin(strands) * (1.0 - smoothstep(0.70, 2.6, fwidth(strands)));
      vec3 roots = spaceBunsScalpTint * (0.94 + 0.09 * detail);
      diffuseColor.rgb = mix(diffuseColor.rgb, roots, join * spaceBunsScalpVisible);
    `);
  };
  material.needsUpdate = true;

  return {
    setVisible: (enabled: boolean) => { visible.value = Number(enabled); },
    setPalette: (palette: HairPalette, original = false) => {
      if (original) tint.value.set("#867568");
      else tint.value.set(palette.roots).lerp(base.set(palette.base), .38);
    },
  };
}
