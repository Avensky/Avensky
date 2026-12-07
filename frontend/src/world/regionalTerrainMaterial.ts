import type { MeshStandardMaterial, Texture } from "three";

export interface GroundDetail {
  cover: Texture;
  grass: Texture;
  soil: Texture;
  rock: Texture;
}

// The original map remains the far-field albedo. These world-metre detail
// layers contribute only near the viewer and never change collision vertices.
export function addRegionalGroundDetail(material: MeshStandardMaterial, maps: GroundDetail, range: number) {
  material.userData.regionalGroundDetail = true;
  material.customProgramCacheKey = () => "surveyed-ground-detail-v1";
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      groundCover: { value: maps.cover }, groundGrass: { value: maps.grass },
      groundSoil: { value: maps.soil }, groundRock: { value: maps.rock },
      groundRange: { value: range },
    });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      attribute float earthwork;
      varying vec3 vGroundPosition;
      varying vec3 vGroundNormal;
      varying vec2 vGroundMapUv;
      varying float vEarthwork;`).replace("#include <begin_vertex>", `#include <begin_vertex>
      vGroundPosition = position;
      vGroundMapUv = uv;
      vGroundNormal = normal;
      vEarthwork = earthwork;`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
      uniform sampler2D groundCover, groundGrass, groundSoil, groundRock;
      uniform float groundRange;
      varying vec3 vGroundPosition;
      varying vec3 vGroundNormal;
      varying vec2 vGroundMapUv;
      varying float vEarthwork;`).replace("#include <map_fragment>", `#include <map_fragment>
      float groundRelief = 0.0;
      float localWeight = 1.0 - smoothstep(groundRange * .38, groundRange, length(vViewPosition));
      if (localWeight > 0.0) {
        vec2 cover = texture2D(groundCover, vGroundMapUv).rg;
        vec3 groundNormal = abs(normalize(vGroundNormal));
        vec3 pos = vGroundPosition;
        // Rotate the metre-scale turf pattern against the four-metre soil patch.
        vec4 turf = texture2D(groundGrass, mat2(.8, .6, -.6, .8) * pos.xz / 2.45);
        vec4 soil = texture2D(groundSoil, pos.xz / 4.0);
        // Vary the grass/earth boundary over tens of metres as well as within a tuft.
        float turfPatch = texture2D(groundGrass, pos.xz / 33.0).a;
        float sand = cover.g * (1.0 - smoothstep(.5, 5.5, pos.y));
        float vegetation = smoothstep(.13, .76, cover.r + (turfPatch - .5) * .8
          + (soil.a - .5) * .45 - .21 * vEarthwork - sand);
        vec4 top = mix(soil, turf, vegetation);
        top.rgb = mix(top.rgb, soil.rgb * vec3(1.55, 1.48, 1.36), sand);
        float exposure = smoothstep(.14, .58, 1.0 - groundNormal.y + .10 * vEarthwork);
        if (exposure > 0.0) {
          // Project the rock across the face, blending both vertical axes to
          // retain the measured strata even where a bank turns through a bend.
          float side = groundNormal.x * groundNormal.x;
          side /= max(.0001, side + groundNormal.z * groundNormal.z);
          vec4 stone = mix(texture2D(groundRock, pos.xy / 3.35),
                           texture2D(groundRock, pos.zy / 3.35), side);
          top = mix(top, stone, exposure);
        }
        // Keep broad survey colour shifts, compressing bright roof pixels
        // where the game has graded new plots or carved a different alignment.
        float surveyLight = clamp(dot(diffuseColor.rgb, vec3(.2126,.7152,.0722)) * 1.6 + .83, .84, 1.12);
        diffuseColor.rgb = mix(diffuseColor.rgb, top.rgb * surveyLight, localWeight);
        groundRelief = (top.a - .5) * mix(.045, .18, exposure) * localWeight;
      }`).replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      // The alpha channels hold measured displacement. Use a surface gradient
      // to light it while leaving camera, wheel and road-contact heights intact.
      vec3 ds = dFdx(-vViewPosition), dt = dFdy(-vViewPosition);
      vec3 rs = cross(dt, normal), rt = cross(normal, ds);
      float det = dot(ds, rs);
      vec3 grad = dFdx(groundRelief) * rs + dFdy(groundRelief) * rt;
      normal = normalize(normal - sign(det) * grad / max(abs(det), .000001));`);
  };
}
