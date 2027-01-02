import { reflectBay } from "./garageMirrors.ts";
import { Mesh, MeshStandardMaterial, ShaderChunk, type Object3D } from "three";

// Three's default path unrolls the BRDF once per point light, even where
// attenuation is already zero. The garage has dozens of short-range emitters.
// Keep the standard lighting equation and its shadow path for shadowed lights.
const pointLights = "#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )";
const garageLighting = ShaderChunk.lights_fragment_begin.replace(pointLights, `
  #if ( NUM_POINT_LIGHTS >= 8 ) && defined( RE_Direct ) && ( NUM_POINT_LIGHT_SHADOWS == 0 )
    for (int i = 0; i < NUM_POINT_LIGHTS; ++i) {
      PointLight lamp = pointLights[i];
      vec3 offset = lamp.position - geometryPosition;
      if (lamp.distance > 0.0 && dot(offset, offset) >= lamp.distance * lamp.distance) continue;
      getPointLightInfo(lamp, geometryPosition, directLight);
      RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
  #elif ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )`);

// The fixture-only probe has bright, narrow emitters surrounded by black. Give the
// subject a soft bounce from those same fixtures without lifting the room or creating lights.
const subjectLighting = `#include <lights_fragment_maps>
  #if defined( USE_ENVMAP ) && defined( RE_IndirectDiffuse )
    iblIrradiance *= 184.0;
  #endif
  #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
    radiance *= 20.0;
  #endif`;
// Broad showroom bounce for dark hulls and metal panels. Use the existing
// material light pass so the garage, glass and floor need no extra lights.
// Keep lighting locals separate from per-vehicle shaders such as Timecar's atlas.
const vehicleBounce = `{
  #if defined( USE_ENVMAP ) && defined( RE_IndirectDiffuse )
    vec3 vehicleNormal = inverseTransformDirection( geometryNormal, viewMatrix );
    float skylight = smoothstep( -0.8, 1.0, vehicleNormal.y );
    iblIrradiance += mix( vec3(0.47, 0.46, 0.46), vec3(1.70, 1.83, 2.10), skylight );
  #endif
  #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
    vec3 reflection = inverseTransformDirection( reflect( -geometryViewDir, geometryNormal ), viewMatrix );
    float strip = smoothstep( 0.78, 0.98, 1.0 - abs( reflection.y - 0.34 ) );
    float shoulder = 1.0 - smoothstep(0.025, 0.10 + 0.21 * material.roughness, abs(reflection.y - 0.58));
    float side = smoothstep(0.35, 0.88, abs(reflection.z));
    radiance += vec3(0.75, 0.86, 1.0) * (0.20 + 0.67 * strip + 1.6 * shoulder * side);
  #endif
}`;
const prepared = new WeakSet<MeshStandardMaterial>();

export function prepareGaragePointLights(room: Object3D, mode: "room" | "subject" | "vehicle" = "room", coverage?: { value: number }) {
  const release: (() => void)[] = [];
  const materials = new Set<MeshStandardMaterial>();
  const collect = (node: Object3D) => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (material instanceof MeshStandardMaterial) materials.add(material);
    }
  };
  // Saved appearance edits can reveal initially hidden garments on the same actor.
  if (mode === "subject") room.traverse(collect);
  else room.traverseVisible(collect);
  for (const material of materials) {
    if (prepared.has(material)) continue;
    prepared.add(material);
    const prepare = material.onBeforeCompile;
    const programKey = material.customProgramCacheKey;
    const mark = material.userData.mirrorMask;
    const mirror = material.userData.mirrorFace ? "" : mark === "palomarFace" || mark === "vMirrorPane" ? mark : undefined;
    const key = material.customProgramCacheKey() + (mirror === undefined ? "" : "|bay-glass-" + mirror);
    material.onBeforeCompile = function (shader, renderer) {
      prepare.call(this, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_begin>", garageLighting);
      if (coverage) {
        shader.uniforms.rigCoverage = coverage;
        // A screen-door dissolve keeps opaque geometry in the depth pass and
        // retains hair alpha masks. All outfit materials share one uniform.
        shader.fragmentShader = "uniform float rigCoverage;\n" + shader.fragmentShader.replace("#include <alphatest_fragment>", `
          #include <alphatest_fragment>
          if (rigCoverage < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > rigCoverage) discard;
        `);
      }
      if (mode === "vehicle" && mirror !== "") {
        const bounce = mirror ? `if (${mirror} <= .99) {
${vehicleBounce}
}` : vehicleBounce;
        shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n" + bounce);
      }
      if (mirror !== undefined) shader.fragmentShader = reflectBay(shader.fragmentShader, mirror);
      if (mode === "subject") shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_maps>", subjectLighting);
    };
    material.customProgramCacheKey = () => key + "|garage-point-lights-" + mode + (coverage ? "-handoff" : "");
    material.needsUpdate = true;
    release.push(() => {
      material.onBeforeCompile = prepare;
      material.customProgramCacheKey = programKey;
      material.needsUpdate = true;
      prepared.delete(material);
    });
  }
  // A selected hero can move to the world with these same owned materials.
  // Restore the original shader hooks; garage bounce/dissolve is scene-local.
  return () => { release.splice(0).forEach(restore => restore()); };
}
