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
  material.customProgramCacheKey = () => "surveyed-ground-detail-v3";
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
        // Surveyed built-up cells include both pavement and the strips of soil
        // around it. Paved surfaces are separate geometry. Stabilized road cuts
        // and gentle slopes keep a continuous mat of green beneath the shrubs.
        float planted = smoothstep(.18,.42,cover.r);
        float vegetation = smoothstep(.12,.66,cover.r + .32*planted + .30*vEarthwork
          + (turfPatch-.5)*.49 + (soil.a-.5)*.28 - sand);
        float light = dot(turf.rgb,vec3(.26,.57,.17));
        vec3 leafLitter = mix(vec3(.057,.079,.031), vec3(.096,.132,.047),turfPatch);
        turf.rgb = mix(turf.rgb,leafLitter*clamp(.59+2.65*light,.60,1.65),.76*max(planted,vEarthwork));
        vec4 top = mix(soil, turf, vegetation);
        top.rgb = mix(top.rgb, soil.rgb * vec3(1.55, 1.48, 1.36), sand);
        float exposure = smoothstep(.21,.59,1.0-groundNormal.y);
        if (exposure > 0.0) {
          // Project the rock across the face, blending both vertical axes to
          // retain the measured strata even where a bank turns through a bend.
          float side = groundNormal.x * groundNormal.x;
          side /= max(.0001, side + groundNormal.z * groundNormal.z);
          vec4 stone = mix(texture2D(groundRock, pos.xy / 3.35),
                           texture2D(groundRock, pos.zy / 3.35), side);
          top = mix(top, stone, exposure);
        }
        // The north-facing pocket exposes banded sandstone on both flanks.
        // The linear beach at Kellogg Park stays sand up to the dry strand.
        vec2 cove = pos.xz - vec2(-1269.0955, -1860.4075);
        float pocket = 1.0 - smoothstep(.70,1.03,length((cove-vec2(0.,8.))/vec2(42.,49.)));
        float westEdge = -1084.0 - max(0.0,pos.z+1984.0)*.48;
        float strand = (1.0-smoothstep(29.,47.,abs(pos.x-westEdge))) *
          smoothstep(-2115.,-2090.,pos.z) * (1.0-smoothstep(-1948.,-1924.,pos.z)) *
          (1.0-smoothstep(2.8,5.5,pos.y));
        float beach = max(pocket,strand);
        if (beach > .001) {
          float grains = .83 + .30*soil.a;
          float waterline = smoothstep(-.45,1.55,pos.y+.26*(soil.a-.5));
          vec3 beachSand = mix(vec3(.22,.165,.095),vec3(.70,.58,.40),waterline)*grains;
          float sidewall = smoothstep(6.,17.,abs(cove.x)) * smoothstep(.6,2.5,pos.y) *
            (.30+.70*smoothstep(.035,.32,1.-groundNormal.y));
          vec3 face = texture2D(groundRock,(vec2(cove.x+.38*cove.y,pos.y)+vec2(2.2,.4))/3.5).rgb;
          float pits = dot(face,vec3(.30,.56,.14));
          float drift = texture2D(groundRock,pos.xz/6.5).a;
          float layers = pos.y*5.4 + .064*cove.x + .83*sin(pos.y*2.2+.018*cove.y) + 1.8*drift;
          float seam = smoothstep(.60,.97,sin(layers))*(.36+.64*drift);
          vec3 stone = vec3(.54,.386,.229) * (.73+1.05*sqrt(pits)) * (.94+.13*seam);
          top.rgb = mix(top.rgb,mix(beachSand,stone,sidewall*pocket),beach);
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
