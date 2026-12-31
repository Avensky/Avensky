import { ShaderChunk } from "three";

// Return some incident headlight energy toward the source. Use the spotlight
// after attenuation, cookie and shadows, without lighting up in the dark.
export function withReflector(fragment: string, mask = "1.") {
  const lights = ShaderChunk.lights_fragment_begin;
  const spot = lights.indexOf("getSpotLightInfo(");
  if (spot < 0) return fragment;
  const block = lights.slice(0, spot) + lights.slice(spot).replace("RE_Direct(", `
    reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color
      * max(0.,dot(geometryNormal, directLight.direction))
      * (1.9 * ${mask} * smoothstep(.955, .998, dot(geometryViewDir, directLight.direction)));
    RE_Direct(`);
  return fragment.replace("#include <lights_fragment_begin>", block);
}
