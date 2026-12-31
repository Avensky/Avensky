import type { MeshStandardMaterial } from "three";

type Hooks = Pick<MeshStandardMaterial,"onBeforeCompile" | "customProgramCacheKey">;
const camaroHooks = new WeakMap<MeshStandardMaterial, Hooks>();

// Keep the switchable atlas coat outermost. A cached car may already have
// it when the workshop attaches, and may leave with a different paint.
export function underCamaroCoat(material: MeshStandardMaterial, mount: () => () => void) {
  const painted = camaroHooks.has(material);
  if (painted) setCamaroPaintMap(material, false);
  const release = mount();
  if (painted) setCamaroPaintMap(material, true);
  return () => {
    setCamaroPaintMap(material, false);
    release();
    if (painted) setCamaroPaintMap(material, true);
  };
}

// This export bakes gray (31/255 sRGB) into the paint AND uses the same atlas for
// signals, emblems and trim. Only normalize the dark neutral band. Do not modify
// shared textures or keep a second atlas. Stock restores the original shader.
export const camaroPaintBand = `
          vec3 atlasRgb = sampledDiffuseColor.rgb;
          float hi = max(atlasRgb.r, max(atlasRgb.g, atlasRgb.b));
          float lo = min(atlasRgb.r, min(atlasRgb.g, atlasRgb.b));
          float neutral = 1.0 - smoothstep(0.002, 0.006, hi - lo);
          float paintBand = smoothstep(0.004, 0.011, lo) * (1.0 - smoothstep(0.016, 0.022, hi));
          diffuseColor.rgb = mix(atlasRgb, avCamaroCoat * atlasRgb / 0.013702, neutral * paintBand);
          // The front fascia shares a thin painted edge of the hood UV island.
          vec2 px = vMapUv * 1024.0;
          if (px.x >= 40.0 && px.x <= 295.0 && px.y >= 335.0 && px.y <= 530.0)
            diffuseColor.rgb = avCamaroCoat;
`;

export function setCamaroPaintMap(material: MeshStandardMaterial, enabled: boolean) {
  const saved = camaroHooks.get(material);
  if (!enabled) {
    if (!saved) return;
    Object.assign(material, saved);
    camaroHooks.delete(material);
  } else {
    if (saved || material.map?.name !== "2017_chevrolet_camaro_ss_ext_nightfall_gray") return;
    const { onBeforeCompile, customProgramCacheKey } = material;
    camaroHooks.set(material, { onBeforeCompile, customProgramCacheKey });
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + "-camaro-2017-coat";
    material.onBeforeCompile = function (shader, renderer) {
      onBeforeCompile.call(this, shader, renderer);
      // A panel clone chains its source's lighting but binds its own coat.
      if (this !== material) return;
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        #ifdef USE_MAP
          vec3 avCamaroCoat = diffuse;
          ${camaroPaintBand}
        #endif
      `);
    };
  }
  material.needsUpdate = true;
}
