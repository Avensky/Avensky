import { faces, matchesMirrorFace } from "../../vehicles/tools/mirrorFits.ts";
import { mirrorGlass } from "../../vehicles/tools/fleetReflections.ts";
import { Mesh, MeshStandardMaterial, ShaderChunk, type BufferGeometry, type Material, type Object3D } from "three";

// The probe contains only luminous fixtures against black. Fill the dark
// angles with a box projection of the bay, using garageDoorLayout's wall
// limits and shutter spacing. It follows both the orbit and the door hinge.
const bayReflection = `
  vec3 ray = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  vec3 origin = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
  vec2 wall = mix(vec2(-6.64, -6.18), vec2(8.50, 8.75), step(vec2(0.0), ray.xz));
  vec2 span = abs(wall - origin.xz) / max(abs(ray.xz), vec2(.001));
  vec3 hit = origin + min(span.x, span.y) * ray;
  float across = span.x < span.y ? hit.z : hit.x;
  float post = abs(mod(across - .575, 3.775) - 1.8875);
  float panel = smoothstep(.05, .24, post) * smoothstep(.18, .30, hit.y);
  float trim = 1.0 - smoothstep(.025, .10, abs(hit.y - 1.12));
  float band = smoothstep(1.4, 1.55, hit.y) * (1.0 - smoothstep(2.2, 2.4, hit.y));
  // Reflect the shutter ribs, lights and floor markings in world space.
  // A low camera sees the overhead strips while a high camera sees the pad.
  float rib = smoothstep(.78, .99, cos(hit.y * 28.)) * panel;
  vec3 bay = vec3(.015, .020, .026) + vec3(.055, .082, .119) * panel * (1. + rib + 3.8 * band);
  bay += vec3(.91,.57,.24) * trim * panel;
  float ceiling = smoothstep(2.75, 3.7, hit.y);
  vec2 roof = origin.xz + ray.xz * (4.5 - origin.y) / max(.02, ray.y);
  // The polished floor reflects the same strip lights as the ceiling.
  // Project their virtual image below the floor. A high orbit otherwise
  // points both mirrors at a constant dark swatch outside the safety ring.
  float down = max(.02, -ray.y);
  vec2 floorHit = origin.xz + ray.xz * origin.y / down;
  vec2 reflectedRoof = floorHit + ray.xz * (4.5 / down);
  vec2 fixture = abs(mod((hit.y < 0. ? reflectedRoof : roof) + 1.5, 3.) - 1.5);
  float tube = (1. - smoothstep(.07,.16, fixture.x)) * (1. - smoothstep(1.,1.15,fixture.y));
  float spill = (1. - smoothstep(.06,1.45,fixture.x)) * (1. - smoothstep(.65,1.50,fixture.y));
  vec3 lamps = vec3(2.3,2.1,1.75) * tube + vec3(.32,.36,.40) * spill;
  bay = mix(bay, vec3(.10,.13,.17) + lamps, ceiling);
  // Resolve the turntable's staggered tread at the smaller mirror scale.
  vec2 grid = .48 * vec2(1.,1.73205081);
  vec2 a = mod(floorHit + .5*grid,grid) - .5*grid;
  vec2 b = mod(floorHit,grid) - .5*grid;
  vec2 cell = abs(dot(a,a) < dot(b,b) ? a : b);
  float bevel = max(cell.x, dot(cell,vec2(.5,.8660254)));
  float seam = smoothstep(.21,.24,bevel) * (1. - smoothstep(2.68,2.76,length(floorHit)));
  float line = 1. - smoothstep(.04, .12, abs(length(floorHit)-3.25));
  vec3 concrete = (vec3(.10,.125,.15) + .38*lamps) * (1. - .55*seam);
  concrete += vec3(.73,.50,.29) * line;
  radiance += mix(concrete, bay, smoothstep(-.08, .08, hit.y));
`;

// Keep the room projection local to the garage. The moving car samples the
// world's own environment, and the driver's camera feeds stay independent.
export function reflectBay(fragment: string, mask: "" | "vGarageMirror" | "palomarFace" | "vMirrorPane") {
  return fragment.replace("#include <lights_fragment_maps>", `
    ${ShaderChunk.lights_fragment_maps}
    #if defined(RE_IndirectSpecular)
      ${mask ? "if (" + mask + " > .99)" : ""} { ${bayReflection} }
    #endif
  `);
}

// One silver coating per owned preview. Three samples LiveGarage's existing
// fixture probe as the camera moves. No mirror camera or screen texture.
export function prepareGarageMirrors(root: Object3D, model: string, materials: Set<Material>) {
  let mirror: MeshStandardMaterial | undefined;
  for (const face of faces.get(model) ?? []) {
    const [name, slot] = face;
    const mesh = root.getObjectByName(name);
    if (!(mesh instanceof Mesh) || !matchesMirrorFace(mesh, face)) continue;
    if (!mirror) {
      // Preserve the slot name for the AE86 door split. The glass follows
      // its original door and the housing keeps its own paint material.
      mirror = mirrorGlass(slot, !mesh.geometry.hasAttribute("normal"));
      mirror.onBeforeCompile = shader => { shader.fragmentShader = reflectBay(shader.fragmentShader, ""); };
      materials.add(mirror);
    }
    mesh.material = mirror;
  }
  return mirror;
}

// In the light browse models the two sides and center mirror are baked into
// one trim draw. Keep that draw, the BRZ pane groups and the traffic buffers.
const trimLayouts = [
  { model: "brz", vertices: 139901, indices: 299349, ranges: [58951, 58968, 59863, 59884, 90078, 90100] },
  { model: "brz", vertices: 17988, indices: 74760, ranges: [8667, 8678, 8874, 8885, 12291, 12297] },
  { model: "camaro", vertices: 18019, indices: 46392, ranges: [7055, 7078, 7133, 7196, 5880, 5926] },
  { model: "camaro", vertices: 4387, indices: 17631, ranges: [1799, 1807, 1840, 1862, 1493, 1509] },
];

export function prepareGarageMirrorTrim(geometry: BufferGeometry, model: string, material: MeshStandardMaterial) {
  const { position, normal } = geometry.attributes;
  const layout = trimLayouts.find(item => item.model === model &&
    item.vertices === position?.count && item.indices === geometry.index?.count);
  if (!layout || !normal) return;
  // Reject a different decoder order before relying on gl_VertexID.
  const { ranges } = layout;
  for (let i = 0; i < ranges.length; i += 2) {
    for (let j = ranges[i]; j <= ranges[i + 1]; j++) {
      const x = position.getX(j), y = position.getY(j), z = position.getZ(j);
      if (normal.getZ(j) > -.85 || y < .81 || y > 1.26 || z < .13 || z > .36) return;
      if (i === 0 ? x > -.83 : i === 2 ? x < .79 : Math.abs(x) > .13) return;
    }
  }
  const finish = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    finish.call(this, shader, renderer);
    shader.uniforms.garageMirrors = { value: ranges };
    shader.vertexShader = "uniform ivec2 garageMirrors[3];\nvarying float vGarageMirror;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        vGarageMirror = 0.0;
        for (int i = 0; i < 3; ++i) {
          if (gl_VertexID >= garageMirrors[i].x && gl_VertexID <= garageMirrors[i].y) vGarageMirror = 1.0;
        }
      `);
    shader.fragmentShader = "varying float vGarageMirror;\n" +
      reflectBay(shader.fragmentShader, "vGarageMirror").replace("#include <lights_physical_fragment>", `
        if (vGarageMirror > 0.5) {
          diffuseColor.rgb = vec3(.72, .78, .84);
          metalnessFactor = .93;
          roughnessFactor = .06;
          totalEmissiveRadiance = vec3(0.0);
        }
        #include <lights_physical_fragment>
      `);
  };
}
